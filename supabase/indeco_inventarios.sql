-- ============================================================
-- MAQSISTEM · PORTAL INDECO: INVENTARIOS
-- Ejecutar en Supabase → SQL Editor → pegar → Run. Se puede correr de nuevo. No borra datos.
--
--  * indeco_inventarios: cada inventario (nombre y nota).
--  * indeco_articulos:   cada pieza: Pz, cantidad, N. de parte, descripción, uso en, ubicación,
--                        entradas y salidas (con fecha y quién autorizó) y el código secreto de su QR.
--  * indeco_fotos:       hasta 6 fotos por pieza (aparte, para que la lista cargue rápido).
--  * indeco_articulo_publico(token): lo que se ve al escanear el QR pegado en la pieza
--    (sin cuenta, solo si se conoce el código del QR).
-- ============================================================

create table if not exists public.indeco_inventarios (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
create table if not exists public.indeco_articulos   (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
create table if not exists public.indeco_fotos       (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());

do $$
declare t text;
begin
  foreach t in array array['indeco_inventarios', 'indeco_articulos', 'indeco_fotos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s_all_auth" on public.%1$I', t);
    execute format('create policy "%1$s_all_auth" on public.%1$I for all using (auth.uid() is not null) with check (auth.uid() is not null)', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
  end loop;
end $$;

create index if not exists indeco_articulos_inventario on public.indeco_articulos ((data->>'inventarioId'));
create index if not exists indeco_articulos_qr on public.indeco_articulos ((data->>'qrToken'));
create index if not exists indeco_fotos_articulo on public.indeco_fotos ((data->>'articuloId'));

-- al escanear el QR de la pieza
create or replace function public.indeco_articulo_publico(p_token text)
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  select jsonb_build_object(
    'pz', a.data->>'pz',
    'cantidad', a.data->>'cantidad',
    'numParte', a.data->>'numParte',
    'descripcion', a.data->>'descripcion',
    'usoEn', a.data->>'usoEn',
    'ubicacion', a.data->>'ubicacion',
    'inventario', i.data->>'nombre',
    'movimientos', coalesce((
      select jsonb_agg(m order by m->>'fecha' desc, m->>'en' desc)
      from (select jsonb_build_object('tipo', m->>'tipo', 'cantidad', m->>'cantidad', 'fecha', m->>'fecha',
                                      'autorizo', m->>'autorizo', 'nota', m->>'nota', 'en', m->>'en') m
            from jsonb_array_elements(coalesce(a.data->'movimientos', '[]'::jsonb)) m
            order by m->>'fecha' desc, m->>'en' desc limit 15) x(m)
    ), '[]'::jsonb),
    'fotos', coalesce((
      select jsonb_agg(f.data->>'contenido' order by (f.data->>'orden')::int)
      from public.indeco_fotos f where f.data->>'articuloId' = a.id
    ), '[]'::jsonb)
  )
  from public.indeco_articulos a
  left join public.indeco_inventarios i on i.id = a.data->>'inventarioId'
  where p_token is not null
    and length(p_token) >= 16
    and a.data->>'qrToken' = p_token
  limit 1;
$$;

revoke all on function public.indeco_articulo_publico(text) from public;
grant execute on function public.indeco_articulo_publico(text) to anon, authenticated;

notify pgrst, 'reload schema';
