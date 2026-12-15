-- ============================================================
-- MAQSISTEM · PORTAL INDECO: CLAVE DE ACCESO
-- Ejecutar en Supabase → SQL Editor → pegar → Run (después de indeco_inventarios.sql).
-- Se puede correr de nuevo. No borra inventarios ni piezas.
--
--  * Todos los usuarios pueden entrar al portal, pero primero escriben la clave.
--  * La clave se guarda cifrada en "secretos": nadie la puede leer, solo la función la compara.
--  * Con la clave correcta ese usuario tiene acceso 12 horas. 5 claves equivocadas = 15 min sin intentar.
--  * Sin acceso, las tablas de INDECO no muestran ni guardan nada (aunque alguien brinque la pantalla).
--  * El QR pegado en la pieza sigue abriendo su información sin clave.
--
-- Para poner o cambiar la clave: escríbela (solo números) en lugar del texto de abajo, en la línea de 'clave_indeco'.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.secretos (clave text primary key, valor_hash text not null);
alter table public.secretos enable row level security;   -- sin políticas: nadie la lee directo

insert into public.secretos (clave, valor_hash)
values ('clave_indeco', extensions.crypt('CLAVE_AQUI', extensions.gen_salt('bf')))
on conflict (clave) do update set valor_hash = excluded.valor_hash;

-- quién tiene acceso y hasta cuándo (y sus intentos fallidos)
create table if not exists public.indeco_acceso (id uuid primary key, hasta timestamptz, fallos int not null default 0, bloqueado_hasta timestamptz);
alter table public.indeco_acceso enable row level security;
revoke all on table public.indeco_acceso from anon, authenticated;

create or replace function public.indeco_tiene_acceso()
returns boolean
language sql security definer stable set search_path = public
as $$
  select exists (select 1 from public.indeco_acceso where id = auth.uid() and hasta is not null and hasta > now());
$$;

create or replace function public.entrar_indeco(p_clave text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_hash text;
  v_acc record;
  v_hasta timestamptz := now() + interval '12 hours';
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'Inicia sesión primero.');
  end if;
  select * into v_acc from public.indeco_acceso where id = auth.uid();
  if v_acc.bloqueado_hasta is not null and v_acc.bloqueado_hasta > now() then
    return jsonb_build_object('ok', false, 'error', 'Demasiados intentos. Espera unos minutos.');
  end if;
  select valor_hash into v_hash from public.secretos where clave = 'clave_indeco';
  if v_hash is null or extensions.crypt(coalesce(p_clave, ''), v_hash) <> v_hash then
    insert into public.indeco_acceso (id, fallos) values (auth.uid(), 1)
    on conflict (id) do update set
      fallos = public.indeco_acceso.fallos + 1,
      bloqueado_hasta = case when public.indeco_acceso.fallos + 1 >= 5 then now() + interval '15 minutes' else null end;
    return jsonb_build_object('ok', false, 'error', 'Clave incorrecta.');
  end if;
  insert into public.indeco_acceso (id, hasta, fallos, bloqueado_hasta) values (auth.uid(), v_hasta, 0, null)
  on conflict (id) do update set hasta = v_hasta, fallos = 0, bloqueado_hasta = null;
  return jsonb_build_object('ok', true, 'hasta', v_hasta);
end;
$$;

revoke all on function public.indeco_tiene_acceso() from public, anon;
revoke all on function public.entrar_indeco(text) from public, anon;
grant execute on function public.indeco_tiene_acceso() to authenticated;
grant execute on function public.entrar_indeco(text) to authenticated;

-- las tablas de INDECO solo para quien escribió la clave
do $$
declare t text;
begin
  foreach t in array array['indeco_inventarios', 'indeco_articulos', 'indeco_fotos'] loop
    execute format('drop policy if exists "%1$s_all_auth" on public.%1$I', t);
    execute format('drop policy if exists "%1$s_con_clave" on public.%1$I', t);
    execute format('create policy "%1$s_con_clave" on public.%1$I for all using (auth.uid() is not null and public.indeco_tiene_acceso()) with check (auth.uid() is not null and public.indeco_tiene_acceso())', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
