-- ============================================================
-- MAQSISTEM · Mantenimientos desde el QR del equipo (mecánicos SIN cuenta)
-- Ejecutar en Supabase → SQL Editor → pegar este archivo → Run.
-- No borra nada (se puede correr de nuevo sin problema).
--
-- Cómo funciona:
--  * En la página del QR, "Soy mecánico" ya no pide iniciar sesión: el mecánico (interno o externo)
--    escribe su nombre y el trabajo que hizo.
--  * El navegador NO escribe directo en equipos_internos (eso sigue siendo solo para usuarios con
--    sesión). Solo puede AGREGAR un mantenimiento con la función registrar_mantto_qr, y solo si
--    conoce el token del QR. No puede leer costos ni borrar o cambiar registros anteriores.
--  * El servidor revisa y limpia cada campo (largo máximo, tipo, fecha) y pone el id del registro.
--  * Límite: 30 registros por QR por día en cada equipo (para que no se llene de basura).
-- ============================================================

-- devuelve el valor si es un arreglo JSON; si no, un arreglo vacío
create or replace function public.arreglo_jsonb_qr(j jsonb)
returns jsonb
language sql immutable set search_path = public
as $$
  select case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end;
$$;

-- Filtros registrados del equipo (para que el mecánico marque los que cambió)
create or replace function public.filtros_equipo_qr(p_token text)
returns jsonb
language sql security definer stable set search_path = public
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', f->>'id', 'tipo', coalesce(f->>'tipo', ''), 'marca', coalesce(f->>'marca', ''), 'parte', coalesce(f->>'parte', ''))
      order by n)
    from jsonb_array_elements(public.arreglo_jsonb_qr(e.data->'filtros')) with ordinality t(f, n)
    where jsonb_typeof(f) = 'object' and coalesce(f->>'id', '') <> ''
  ), '[]'::jsonb)
  from public.equipos_internos e
  where p_token is not null and length(p_token) >= 16 and e.data->>'qrToken' = p_token
  limit 1;
$$;

-- Agrega UN mantenimiento al historial del equipo. Devuelve {ok:true, mid} o {ok:false, error}.
create or replace function public.registrar_mantto_qr(p_token text, p_mantto jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_eq record;
  v_m jsonb := case when jsonb_typeof(p_mantto) = 'object' then p_mantto else '{}'::jsonb end;
  v_hoy date := (now() at time zone 'America/Cancun')::date;
  v_tipo text := v_m->>'tipoMantto';
  v_fecha text := trim(coalesce(v_m->>'fecha', ''));
  v_prox text := trim(coalesce(v_m->>'proximoMantto', ''));
  v_horo text := left(trim(coalesce(v_m->>'horometro', '')), 30);
  v_desc text := left(trim(coalesce(v_m->>'descripcion', '')), 4000);
  v_quien text := left(trim(coalesce(v_m->>'realizadoPor', '')), 120);
  v_ms text := (extract(epoch from clock_timestamp()) * 1000)::bigint::text;
  v_usados jsonb;
  v_fman jsonb;
  v_ins jsonb;
  v_ref jsonb;
  v_ins_txt text;
  v_extras jsonb;
  v_hoy_qr int;
  v_entrada jsonb;
begin
  select id, data into v_eq from public.equipos_internos
   where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token
   limit 1 for update;
  if v_eq.id is null then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  if v_tipo is null or v_tipo not in ('Preventivo', 'Correctivo') then
    return jsonb_build_object('ok', false, 'error', 'Elige Preventivo o Correctivo.');
  end if;
  if v_desc = '' then
    return jsonb_build_object('ok', false, 'error', 'Escribe qué trabajo se hizo.');
  end if;
  if v_quien = '' then
    return jsonb_build_object('ok', false, 'error', 'Escribe el nombre de quien hizo el trabajo.');
  end if;

  select count(*) into v_hoy_qr
    from jsonb_array_elements(public.arreglo_jsonb_qr(v_eq.data->'mantenimientos')) m
   where jsonb_typeof(m) = 'object' and m->>'registradoPorQR' = 'true' and left(coalesce(m->>'registradoEn', ''), 10) = v_hoy::text;
  if v_hoy_qr >= 30 then
    return jsonb_build_object('ok', false, 'error', 'Ya hay muchos registros hoy en este equipo. Avisa a la oficina de MAQSOL.');
  end if;

  -- fechas: AAAA-MM-DD válidas; si no, hoy (fecha) o vacío (próximo)
  begin
    v_fecha := case when v_fecha ~ '^\d{4}-\d{2}-\d{2}$' then v_fecha::date::text else v_hoy::text end;
  exception when others then v_fecha := v_hoy::text;
  end;
  begin
    v_prox := case when v_prox ~ '^\d{4}-\d{2}-\d{2}$' then v_prox::date::text else '' end;
  exception when others then v_prox := '';
  end;

  -- filtros del equipo que se marcaron (solo ids que de verdad tiene el equipo)
  select coalesce(jsonb_agg(f->'id' order by n), '[]'::jsonb) into v_usados
    from jsonb_array_elements(public.arreglo_jsonb_qr(v_eq.data->'filtros')) with ordinality t(f, n)
   where jsonb_typeof(f) = 'object' and coalesce(f->>'id', '') <> ''
     and public.arreglo_jsonb_qr(v_m->'filtrosUsados') ? (f->>'id');

  -- filtros escritos a mano (máx. 30)
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', 'FM-' || v_ms || '-' || n,
           'tipo', left(trim(coalesce(x->>'tipo', '')), 120),
           'marca', left(trim(coalesce(x->>'marca', '')), 120),
           'parte', left(trim(coalesce(x->>'parte', '')), 120)) order by n), '[]'::jsonb) into v_fman
    from jsonb_array_elements(public.arreglo_jsonb_qr(v_m->'filtrosManuales')) with ordinality t(x, n)
   where n <= 30 and jsonb_typeof(x) = 'object'
     and trim(coalesce(x->>'tipo', '') || coalesce(x->>'marca', '') || coalesce(x->>'parte', '')) <> '';

  -- insumos (máx. 50)
  select coalesce(jsonb_agg(jsonb_build_object(
           'descripcion', left(trim(coalesce(x->>'descripcion', '')), 200),
           'cantidad', left(trim(coalesce(x->>'cantidad', '')), 60)) order by n), '[]'::jsonb) into v_ins
    from jsonb_array_elements(public.arreglo_jsonb_qr(v_m->'insumosLista')) with ordinality t(x, n)
   where n <= 50 and jsonb_typeof(x) = 'object'
     and trim(coalesce(x->>'descripcion', '') || coalesce(x->>'cantidad', '')) <> '';

  -- refacciones o materiales (solo en correctivo, máx. 50)
  select coalesce(jsonb_agg(jsonb_build_object(
           'descripcion', left(trim(coalesce(x->>'descripcion', '')), 200),
           'parte', left(trim(coalesce(x->>'parte', '')), 120),
           'cantidad', left(trim(coalesce(x->>'cantidad', '')), 60)) order by n), '[]'::jsonb) into v_ref
    from jsonb_array_elements(case when v_tipo = 'Correctivo' then public.arreglo_jsonb_qr(v_m->'refacciones') else '[]'::jsonb end) with ordinality t(x, n)
   where n <= 50 and jsonb_typeof(x) = 'object'
     and trim(coalesce(x->>'descripcion', '') || coalesce(x->>'parte', '') || coalesce(x->>'cantidad', '')) <> '';

  -- mismo formato que Equipos internos: insumos en texto (un renglón cada uno) y refacciones en "datos adicionales"
  select coalesce(string_agg(concat_ws(' · ', nullif(x->>'descripcion', ''), nullif(x->>'cantidad', '')), E'\n' order by n), '') into v_ins_txt
    from jsonb_array_elements(v_ins) with ordinality t(x, n);
  select coalesce(jsonb_agg(jsonb_build_object('nombre', 'Refacción / material',
           'valor', concat_ws(' · ', nullif(x->>'descripcion', ''), 'No. parte ' || nullif(x->>'parte', ''), 'Cant. ' || nullif(x->>'cantidad', ''))) order by n), '[]'::jsonb) into v_extras
    from jsonb_array_elements(v_ref) with ordinality t(x, n);

  v_entrada := jsonb_build_object(
    'mid', 'M-' || v_ms,
    'tipoMantto', v_tipo,
    'fecha', v_fecha,
    'horometro', v_horo,
    'proximoMantto', v_prox,
    'descripcion', v_desc,
    'filtrosUsados', v_usados,
    'filtrosManuales', v_fman,
    'insumos', v_ins_txt,
    'insumosLista', v_ins,
    'refacciones', v_ref,
    'aceiteDetalle', '',
    'grasaDetalle', '',
    'realizadoPor', v_quien,
    'autorizadoPor', '',
    'lugarRealizado', coalesce(v_eq.data->>'ubicacion', ''),
    'pdfUrl', '',
    'costo', '',
    'extras', v_extras,
    'registradoPorQR', true,
    'registradoEn', to_char(now() at time zone 'America/Cancun', 'YYYY-MM-DD HH24:MI'));

  update public.equipos_internos set
    data = jsonb_set(data, '{mantenimientos}', public.arreglo_jsonb_qr(data->'mantenimientos') || jsonb_build_array(v_entrada))
           || case when v_horo = '' then '{}'::jsonb
                   else jsonb_build_object('horometro',
                     case when coalesce(data->>'horometro', '') ~* 'hrs' and v_horo ~ '^[0-9]+([.,][0-9]+)?$' then v_horo || ' hrs' else v_horo end) end
           || case when v_prox = '' then '{}'::jsonb else jsonb_build_object('proximoMantto', v_prox) end,
    updated_at = now()
  where id = v_eq.id;

  return jsonb_build_object('ok', true, 'mid', 'M-' || v_ms);
end;
$$;

revoke all on function public.arreglo_jsonb_qr(jsonb) from public, anon, authenticated;
revoke all on function public.filtros_equipo_qr(text) from public;
revoke all on function public.registrar_mantto_qr(text, jsonb) from public;
grant execute on function public.filtros_equipo_qr(text) to anon, authenticated;
grant execute on function public.registrar_mantto_qr(text, jsonb) to anon, authenticated;
