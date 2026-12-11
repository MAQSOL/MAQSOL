-- ============================================================
-- MAQSISTEM · Asistencia por QR: REPORTE DEL DÍA del operador
-- Ejecutar en Supabase → SQL Editor → pegar este archivo → Run. Se puede correr de nuevo.
-- (Va después de asistencia_qr_soporte.sql; no borra datos.)
--
--  * Después de marcar su entrada, el operador llena el reporte de HOY: hora de comida,
--    horas trabajadas, si cargó diésel (litros, fecha y quién se lo cargó), si el equipo
--    estuvo fuera de servicio (horas y motivo), quién estuvo a su cargo, qué trabajos
--    realizó y observaciones. Se guarda en su día (asistencias_qr → reporte).
--  * Lo puede corregir durante el día mientras la oficina no confirme su asistencia.
--  * Si cargó diésel, la carga aparece sola en Cargas de Diésel (diesel_cargas) con
--    origen "qr"; la oficina solo le pone el precio por litro. Si el operador quita la carga
--    y la oficina todavía no le ponía precio, se borra de ahí.
-- ============================================================

create or replace function public.entrar_operador_qr(p_token text, p_usuario text, p_nip text)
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
    'puesto', (select coalesce(data->>'puesto', '') from public.colaboradores where id = v_colaborador),
    'solicitud', coalesce(v_reg->'solicitudCorreccion'->>'hora', ''),
    'confirmado', coalesce((v_reg->>'confirmado')::boolean, false),
    'reporte', coalesce(v_reg->'reporte', 'null'::jsonb),
    'fecha', to_char(v_fecha, 'DD/MM/YYYY'),
    'entrada', coalesce(v_reg->>'entrada', ''),
    'salida', coalesce(v_reg->>'salida', ''));
end;
$$;

-- texto limpio y con tope de largo
create or replace function public.qr_txt(p jsonb, p_campo text, p_max int)
returns text language sql immutable as $$
  select left(regexp_replace(trim(coalesce(p->>p_campo, '')), '\s+', ' ', 'g'), p_max)
$$;

-- texto largo (respeta los saltos de línea)
create or replace function public.qr_txt_largo(p jsonb, p_campo text, p_max int)
returns text language sql immutable as $$
  select left(trim(coalesce(p->>p_campo, '')), p_max)
$$;

-- número '' o 0..p_max (acepta coma decimal); null = inválido
create or replace function public.qr_num(p jsonb, p_campo text, p_max numeric)
returns text language plpgsql immutable as $$
declare v text := replace(trim(coalesce(p->>p_campo, '')), ',', '.');
begin
  if v = '' then return ''; end if;
  if v !~ '^[0-9]{1,5}([.][0-9]{1,2})?$' or v::numeric > p_max then return null; end if;
  return v;
end;
$$;

create or replace function public.guardar_reporte_qr(p_token text, p_colaborador text, p_nip text, p_reporte jsonb)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_eq record;
  v_err text;
  v_ahora timestamp := (now() at time zone 'America/Cancun');
  v_fecha date := v_ahora::date;
  v_hora text := to_char(v_ahora, 'HH24:MI');
  v_lunes date;
  v_clave text;
  v_dia text;
  v_datos jsonb;
  v_reg jsonb;
  v_nombre text;
  v_maquina text;
  p jsonb := coalesce(p_reporte, '{}'::jsonb);
  v_com_ini text := public.qr_txt(p, 'comidaInicio', 5);
  v_com_fin text := public.qr_txt(p, 'comidaFin', 5);
  v_horas text := public.qr_num(p, 'horasTrabajadas', 24);
  v_fuera boolean := coalesce(p->>'fueraServicio', '') = 'true';
  v_horas_fuera text := public.qr_num(p, 'horasFuera', 24);
  v_motivo text := public.qr_txt(p, 'motivoFuera', 300);
  v_diesel boolean := coalesce(p->>'diesel', '') = 'true';
  v_litros text := public.qr_num(p, 'litros', 3000);
  v_fecha_d text := public.qr_txt(p, 'fechaDiesel', 10);
  v_cargo text := public.qr_txt(p, 'cargoDiesel', 120);
  v_encargado text := public.qr_txt(p, 'encargado', 120);
  v_trabajos text := public.qr_txt_largo(p, 'trabajos', 1500);
  v_obs text := public.qr_txt_largo(p, 'observaciones', 1500);
  v_reporte jsonb;
  v_did text;
  v_prev jsonb;
  v_precio numeric;
begin
  select id, data into v_eq from public.equipos_internos
   where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token limit 1;
  if v_eq.id is null then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  v_err := public.revisar_nip_operador(p_colaborador, p_nip);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;

  -- revisar lo que mandó
  if (v_com_ini <> '' and v_com_ini !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') or (v_com_fin <> '' and v_com_fin !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    return jsonb_build_object('ok', false, 'error', 'Escribe la hora de comida como 13:00.');
  end if;
  if (v_com_ini = '') <> (v_com_fin = '') then
    return jsonb_build_object('ok', false, 'error', 'Pon a qué hora empezó y a qué hora terminó tu comida.');
  end if;
  if v_com_ini <> '' and v_com_fin <= v_com_ini then
    return jsonb_build_object('ok', false, 'error', 'La comida tiene que terminar después de empezar.');
  end if;
  if v_horas is null or v_horas_fuera is null then
    return jsonb_build_object('ok', false, 'error', 'Las horas van de 0 a 24 (ej. 8 o 7.5).');
  end if;
  if not v_fuera then v_horas_fuera := ''; v_motivo := ''; end if;
  if v_fuera and v_horas_fuera = '' then
    return jsonb_build_object('ok', false, 'error', 'Pon cuántas horas estuvo fuera de servicio.');
  end if;
  if v_diesel then
    if v_litros is null or v_litros = '' or v_litros::numeric <= 0 then
      return jsonb_build_object('ok', false, 'error', 'Pon cuántos litros de diésel se cargaron (hasta 3000).');
    end if;
    if v_fecha_d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      return jsonb_build_object('ok', false, 'error', 'Pon la fecha de la carga de diésel.');
    end if;
    if v_fecha_d::date > v_fecha or v_fecha_d::date < v_fecha - 7 then
      return jsonb_build_object('ok', false, 'error', 'La fecha del diésel tiene que ser de esta última semana.');
    end if;
    if v_cargo = '' then
      return jsonb_build_object('ok', false, 'error', 'Pon quién te cargó el diésel.');
    end if;
  else
    v_litros := ''; v_fecha_d := ''; v_cargo := '';
  end if;

  -- su día de hoy (tiene que haber marcado su entrada)
  v_lunes := v_fecha - (extract(isodow from v_fecha)::int - 1);
  v_clave := extract(year from v_lunes)::int || '-S' || extract(week from v_lunes)::int;
  v_dia := (extract(isodow from v_fecha)::int - 1)::text;
  select data into v_datos from public.asistencias_qr where id = v_clave for update;
  v_reg := v_datos #> array[p_colaborador, v_dia];
  if v_reg is null or coalesce(v_reg->>'entrada', '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Primero marca tu entrada.');
  end if;
  if coalesce((v_reg->>'confirmado')::boolean, false) then
    return jsonb_build_object('ok', false, 'error', 'La oficina ya confirmó tu día. Si necesitas cambiar algo, contacta a soporte.');
  end if;

  v_nombre := (select data->>'nombre' from public.colaboradores where id = p_colaborador);
  v_maquina := trim(concat_ws(' ', v_eq.data->>'tipo', v_eq.data->>'marca', v_eq.data->>'modelo'));
  v_reporte := jsonb_build_object(
    'comidaInicio', v_com_ini, 'comidaFin', v_com_fin, 'horasTrabajadas', v_horas,
    'fueraServicio', v_fuera, 'horasFuera', v_horas_fuera, 'motivoFuera', v_motivo,
    'diesel', v_diesel, 'litros', v_litros, 'fechaDiesel', v_fecha_d, 'cargoDiesel', v_cargo,
    'encargado', v_encargado, 'trabajos', v_trabajos, 'observaciones', v_obs,
    'equipo', v_maquina || case when coalesce(v_eq.data->>'serie', '') <> '' then ' · ' || (v_eq.data->>'serie') else '' end,
    'equipoId', v_eq.id, 'guardadoEn', v_hora);
  v_datos := jsonb_set(v_datos, array[p_colaborador, v_dia], v_reg || jsonb_build_object('reporte', v_reporte));
  update public.asistencias_qr set data = v_datos, updated_at = now() where id = v_clave;

  -- la carga de diésel también va a Cargas de Diésel (una por operador, equipo y día)
  v_did := 'QRD-' || v_eq.id || '-' || p_colaborador || '-' || to_char(v_fecha, 'YYYYMMDD');
  if v_diesel then
    select data into v_prev from public.diesel_cargas where id = v_did;
    v_precio := case when coalesce(v_prev->>'precioLitro', '') ~ '^[0-9]+([.][0-9]+)?$' then (v_prev->>'precioLitro')::numeric else 0 end;
    insert into public.diesel_cargas (id, data, updated_at)
    values (v_did,
      jsonb_build_object('obra', '', 'recibeTicket', '', 'precioLitro', '', 'importeConIva', '', 'notas', '')
      || coalesce(v_prev, '{}'::jsonb)
      -- la nota automática se actualiza; si la oficina escribió otra nota, se respeta
      || case when coalesce(v_prev->>'notas', '') = '' or v_prev->>'notas' like '% · lo reportó el operador desde el QR'
              then jsonb_build_object('notas', 'Cargó: ' || v_cargo || ' · lo reportó el operador desde el QR')
              else '{}'::jsonb end
      || jsonb_build_object('fecha', v_fecha_d, 'equipoId', v_eq.id, 'maquina', v_maquina,
                            'serie', coalesce(v_eq.data->>'serie', ''), 'operador', coalesce(v_nombre, ''),
                            'cargoPor', v_cargo, 'litros', v_litros, 'total', round(v_litros::numeric * v_precio, 2),
                            'origen', 'qr'),
      now())
    on conflict (id) do update set data = excluded.data, updated_at = now();
  else
    delete from public.diesel_cargas where id = v_did and coalesce(data->>'precioLitro', '') in ('', '0');
  end if;

  return jsonb_build_object('ok', true, 'hora', v_hora, 'reporte', v_reporte);
end;
$$;

revoke all on function public.entrar_operador_qr(text, text, text) from public;
grant execute on function public.entrar_operador_qr(text, text, text) to anon, authenticated;
revoke all on function public.guardar_reporte_qr(text, text, text, jsonb) from public;
grant execute on function public.guardar_reporte_qr(text, text, text, jsonb) to anon, authenticated;
revoke all on function public.qr_txt(jsonb, text, int) from public;
revoke all on function public.qr_txt_largo(jsonb, text, int) from public;
revoke all on function public.qr_num(jsonb, text, numeric) from public;

-- que la API vea los cambios de inmediato
notify pgrst, 'reload schema';
