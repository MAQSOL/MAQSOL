-- ============================================================
-- MAQSISTEM · Asistencia de operadores desde el QR del equipo
-- Ejecutar UNA VEZ en Supabase → SQL Editor → pegar este archivo → Run.
-- No borra nada: solo crea tablas nuevas y funciones (se puede correr de nuevo sin problema).
--
-- Cómo funciona:
--  * En Asistencias, al dar de alta (o editar) a un trabajador se marca si es OPERADOR y se le
--    pone un USUARIO (data.esOperador = true, data.usuarioQR = "darwin").
--  * El NIP es uno general para todos los operadores (de inicio 2018). Se guarda cifrado en
--    public.nip_general_operadores, que nadie puede leer directo (RLS sin políticas).
--    (Si algún día un operador tiene NIP propio en public.nip_operadores, se usa ese.)
--  * En la página del QR, "Soy operador" pide usuario + NIP y marca entrada o salida.
--    La hora la pone el servidor (hora de Cancún), no el celular.
--  * La marca se guarda APARTE de la asistencia manual, en public.asistencias_qr, con la
--    misma clave de semana que la pantalla de Asistencias ("2026-S49", día 0 = lunes):
--    { "<colaborador>": { "<día>": { entrada, salida, marcas: [...] } } }.
--    En Asistencias se ve en la pestaña Semanal y la oficina la confirma (ver asistencia_qr_correccion.sql).
--  * 5 NIP equivocados seguidos de un colaborador = 15 minutos bloqueado.
-- ============================================================

create table if not exists public.asistencias_qr (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
alter table public.asistencias_qr enable row level security;
-- la oficina (usuarios con sesión) la ve y la corrige; el operador solo escribe por la función del QR
drop policy if exists "asistencias_qr_select_auth" on public.asistencias_qr;
create policy "asistencias_qr_select_auth" on public.asistencias_qr for select using (auth.uid() is not null);
drop policy if exists "asistencias_qr_write_auth" on public.asistencias_qr;
create policy "asistencias_qr_write_auth" on public.asistencias_qr for all using (auth.uid() is not null) with check (auth.uid() is not null);

create table if not exists public.nip_operadores (
  colaborador_id text primary key,
  nip_hash text not null,
  actualizado timestamptz default now()
);
alter table public.nip_operadores enable row level security;   -- sin políticas: nadie la lee directo

create table if not exists public.intentos_nip_operador (
  colaborador_id text primary key,
  fallos int not null default 0,
  bloqueado_hasta timestamptz
);
alter table public.intentos_nip_operador enable row level security;

-- NIP general de los operadores (una sola fila). De inicio: 2018.
create table if not exists public.nip_general_operadores (
  id int primary key default 1 check (id = 1),
  nip_hash text not null,
  actualizado timestamptz default now()
);
alter table public.nip_general_operadores enable row level security;   -- sin políticas: nadie la lee directo
insert into public.nip_general_operadores (id, nip_hash)
values (1, extensions.crypt('2018', extensions.gen_salt('bf')))
on conflict (id) do nothing;

-- ---------- Desde el sistema (usuario con sesión): poner, cambiar o quitar el NIP ----------
create or replace function public.asignar_nip_operador(p_colaborador text, p_nip text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'Sin sesión');
  end if;
  if not exists (select 1 from public.colaboradores where id = p_colaborador) then
    return jsonb_build_object('ok', false, 'error', 'No existe ese colaborador');
  end if;
  if p_nip is null or p_nip = '' then
    delete from public.nip_operadores where colaborador_id = p_colaborador;
    return jsonb_build_object('ok', true, 'quitado', true);
  end if;
  if p_nip !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'error', 'El NIP debe ser de 4 números');
  end if;
  insert into public.nip_operadores (colaborador_id, nip_hash, actualizado)
  values (p_colaborador, extensions.crypt(p_nip, extensions.gen_salt('bf')), now())
  on conflict (colaborador_id) do update set nip_hash = excluded.nip_hash, actualizado = now();
  delete from public.intentos_nip_operador where colaborador_id = p_colaborador;
  return jsonb_build_object('ok', true);
end;
$$;

-- ids de los colaboradores que ya tienen NIP (para marcarlos en la pantalla de Asistencias)
create or replace function public.colaboradores_con_nip()
returns jsonb
language sql security definer stable set search_path = public
as $$
  select case when auth.uid() is null then '[]'::jsonb
    else coalesce((select jsonb_agg(colaborador_id) from public.nip_operadores), '[]'::jsonb) end;
$$;

-- ---------- Desde el QR (sin sesión) ----------
-- Solo dice si el QR es válido ({"ok":true}) o no (null). Ya no expone nombres: el operador escribe su usuario.
create or replace function public.operadores_qr(p_token text)
returns jsonb
language sql security definer stable set search_path = public
as $$
  select case when exists (
      select 1 from public.equipos_internos e
      where p_token is not null and length(p_token) >= 16 and e.data->>'qrToken' = p_token)
    then '{"ok":true}'::jsonb else null end;
$$;

-- Usuario → id del colaborador (activo y marcado como operador). null = no existe; '!repetido' = dos con el mismo usuario.
create or replace function public.operador_por_usuario(p_usuario text)
returns text
language sql security definer stable set search_path = public
as $$
  select case count(*) when 0 then null when 1 then min(id) else '!repetido' end
  from public.colaboradores
  where coalesce((data->>'baja')::boolean, false) = false
    and data->>'esOperador' = 'true'
    and lower(trim(data->>'usuarioQR')) = lower(trim(coalesce(p_usuario, '')))
    and trim(coalesce(p_usuario, '')) <> '';
$$;

-- Revisa el NIP (con bloqueo tras 5 fallos). Devuelve null si está bien o el texto del error.
-- Solo la usan las funciones de abajo; nadie la puede llamar directo.
create or replace function public.revisar_nip_operador(p_colaborador text, p_nip text)
returns text
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_hash text;
  v_bloq timestamptz;
begin
  if not exists (select 1 from public.colaboradores
                 where id = p_colaborador and coalesce((data->>'baja')::boolean, false) = false
                   and data->>'esOperador' = 'true') then
    return 'Operador no encontrado';
  end if;
  select bloqueado_hasta into v_bloq from public.intentos_nip_operador where colaborador_id = p_colaborador;
  if v_bloq is not null and v_bloq > now() then
    return 'Demasiados intentos. Espera 15 minutos.';
  end if;
  -- NIP propio si lo tiene; si no, el general
  select nip_hash into v_hash from public.nip_operadores where colaborador_id = p_colaborador;
  if v_hash is null then
    select nip_hash into v_hash from public.nip_general_operadores where id = 1;
  end if;
  if v_hash is null or extensions.crypt(coalesce(p_nip, ''), v_hash) <> v_hash then
    insert into public.intentos_nip_operador (colaborador_id, fallos, bloqueado_hasta) values (p_colaborador, 1, null)
    on conflict (colaborador_id) do update set
      fallos = public.intentos_nip_operador.fallos + 1,
      bloqueado_hasta = case when public.intentos_nip_operador.fallos + 1 >= 5 then now() + interval '15 minutes' else null end;
    return 'Usuario o NIP incorrecto';
  end if;
  delete from public.intentos_nip_operador where colaborador_id = p_colaborador;
  return null;
end;
$$;

-- "Iniciar sesión" del operador en el QR: revisa usuario + NIP y dice cómo va su día de hoy.
-- (antes recibía el id del colaborador; ahora el usuario: se borra la versión vieja)
drop function if exists public.entrar_operador_qr(text, text, text);
create function public.entrar_operador_qr(p_token text, p_usuario text, p_nip text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_err text;
  v_colaborador text;
  v_fecha date := (now() at time zone 'America/Cancun')::date;
  v_lunes date;
  v_reg jsonb;
begin
  if not exists (select 1 from public.equipos_internos
                 where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token) then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  v_colaborador := public.operador_por_usuario(p_usuario);
  if v_colaborador is null then
    return jsonb_build_object('ok', false, 'error', 'Usuario o NIP incorrecto');
  end if;
  if v_colaborador = '!repetido' then
    return jsonb_build_object('ok', false, 'error', 'Ese usuario está repetido. Avisa a la oficina de MAQSOL.');
  end if;
  v_err := public.revisar_nip_operador(v_colaborador, p_nip);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  v_lunes := v_fecha - (extract(isodow from v_fecha)::int - 1);
  select data #> array[v_colaborador, (extract(isodow from v_fecha)::int - 1)::text] into v_reg
    from public.asistencias_qr where id = extract(year from v_lunes)::int || '-S' || extract(week from v_lunes)::int;
  return jsonb_build_object('ok', true,
    'id', v_colaborador,
    'nombre', (select data->>'nombre' from public.colaboradores where id = v_colaborador),
    'fecha', to_char(v_fecha, 'DD/MM/YYYY'),
    'entrada', coalesce(v_reg->>'entrada', ''),
    'salida', coalesce(v_reg->>'salida', ''));
end;
$$;

-- Marca entrada o salida. p_tipo: 'entrada' | 'salida'. p_horometro es opcional.
create or replace function public.marcar_asistencia_qr(p_token text, p_colaborador text, p_nip text, p_tipo text, p_horometro text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_eq record;
  v_col record;
  v_err text;
  v_ahora timestamp := (now() at time zone 'America/Cancun');
  v_fecha date := v_ahora::date;
  v_hora text := to_char(v_ahora, 'HH24:MI');
  v_lunes date;
  v_clave text;
  v_dia text;
  v_datos jsonb;
  v_reg jsonb;
  v_equipo text;
  v_horo text := nullif(trim(coalesce(p_horometro, '')), '');
begin
  if p_tipo not in ('entrada', 'salida') then
    return jsonb_build_object('ok', false, 'error', 'Tipo no válido');
  end if;
  select id, data into v_eq from public.equipos_internos
   where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token limit 1;
  if v_eq.id is null then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  v_err := public.revisar_nip_operador(p_colaborador, p_nip);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  select id, data into v_col from public.colaboradores where id = p_colaborador;

  -- misma clave que la pantalla de Asistencias: año del lunes + semana ISO; día 0 = lunes
  v_lunes := v_fecha - (extract(isodow from v_fecha)::int - 1);
  v_clave := extract(year from v_lunes)::int || '-S' || extract(week from v_lunes)::int;
  v_dia := (extract(isodow from v_fecha)::int - 1)::text;
  v_equipo := trim(concat_ws(' ', v_eq.data->>'tipo', v_eq.data->>'marca', v_eq.data->>'modelo'))
              || case when coalesce(v_eq.data->>'serie', '') <> '' then ' · ' || (v_eq.data->>'serie') else '' end;

  insert into public.asistencias_qr (id, data, updated_at) values (v_clave, '{}'::jsonb, now()) on conflict (id) do nothing;
  select data into v_datos from public.asistencias_qr where id = v_clave for update;
  v_reg := coalesce(v_datos #> array[p_colaborador, v_dia], '{"entrada":"","salida":""}'::jsonb);

  if p_tipo = 'entrada' and coalesce(v_reg->>'entrada', '') <> '' then
    return jsonb_build_object('ok', false, 'error', 'Ya marcaste tu entrada hoy a las ' || (v_reg->>'entrada'), 'nombre', v_col.data->>'nombre');
  end if;

  -- entrada = la primera del día; salida = la última que marque
  -- (una marca nueva deja el día pendiente de que la oficina lo confirme)
  v_reg := (v_reg - 'confirmado' - 'confirmadoEn') || jsonb_build_object(p_tipo, v_hora);
  v_reg := jsonb_set(v_reg, '{marcas}', coalesce(v_reg->'marcas', '[]'::jsonb) ||
    jsonb_build_array(jsonb_build_object('tipo', p_tipo, 'hora', v_hora, 'equipo', v_equipo, 'equipoId', v_eq.id, 'horometro', v_horo)));

  if v_datos ? p_colaborador then
    v_datos := jsonb_set(v_datos, array[p_colaborador, v_dia], v_reg);
  else
    v_datos := v_datos || jsonb_build_object(p_colaborador, jsonb_build_object(v_dia, v_reg));
  end if;
  update public.asistencias_qr set data = v_datos, updated_at = now() where id = v_clave;

  -- el equipo queda con este operador (ÚLTIMO OPERADOR) y, si lo escribió, con el horómetro nuevo
  update public.equipos_internos set
    data = data || jsonb_build_object('operador', v_col.data->>'nombre')
                || case when v_horo is null then '{}'::jsonb
                        else jsonb_build_object('horometro',
                          case when coalesce(data->>'horometro', '') ~* 'hrs' and v_horo ~ '^[0-9]+([.,][0-9]+)?$' then v_horo || ' hrs' else v_horo end) end,
    updated_at = now()
  where id = v_eq.id;

  return jsonb_build_object('ok', true, 'nombre', v_col.data->>'nombre', 'tipo', p_tipo, 'hora', v_hora,
                            'fecha', to_char(v_fecha, 'DD/MM/YYYY'), 'equipo', v_equipo);
end;
$$;

revoke all on function public.asignar_nip_operador(text, text) from public, anon;
revoke all on function public.colaboradores_con_nip() from public, anon;
grant execute on function public.asignar_nip_operador(text, text) to authenticated;
grant execute on function public.colaboradores_con_nip() to authenticated;
revoke all on function public.revisar_nip_operador(text, text) from public, anon, authenticated;
revoke all on function public.operador_por_usuario(text) from public, anon, authenticated;
revoke all on function public.entrar_operador_qr(text, text, text) from public;
grant execute on function public.entrar_operador_qr(text, text, text) to anon, authenticated;
revoke all on function public.operadores_qr(text) from public;
revoke all on function public.marcar_asistencia_qr(text, text, text, text, text) from public;
grant execute on function public.operadores_qr(text) to anon, authenticated;
grant execute on function public.marcar_asistencia_qr(text, text, text, text, text) to anon, authenticated;
