-- ============================================================
-- MAQSISTEM · BOT DE WHATSAPP PARA LOS OPERADORES (asistencia y reporte de operación)
-- Ejecutar en Supabase → SQL Editor → pegar → Run. Se puede correr de nuevo. No borra datos.
-- (Va después de reportes_operador.sql.)
--
--  * El operador le escribe al número del bot: marca su entrada y su salida con la foto del
--    horómetro, contesta comida, incidencias y qué hizo, y el bot le regresa el PDF del reporte.
--  * Se reconoce por su número de WhatsApp (Asistencias → Reportes de operador → Obra y máquina
--    de cada operador). Usa la máquina y la obra que le asignó la oficina.
--  * Va a las mismas asistencias, reportes y folios que el QR. El QR sigue funcionando igual.
--  * Las funciones bot_* solo las puede llamar el servidor (service_role), nunca la página.
-- ============================================================

-- en qué paso de la plática va cada operador (id = su número de WhatsApp)
create table if not exists public.whatsapp_bot (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
alter table public.whatsapp_bot enable row level security;
revoke all on table public.whatsapp_bot from anon, authenticated;

-- ---------- lo de adentro de marcar y de guardar el reporte (lo usan el QR y el bot) ----------

create or replace function public.qr_marcar_core(p_eq_id text, p_colaborador text, p_tipo text, p_horometro text default null, p_origen text default 'qr')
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
  select id, data into v_eq from public.equipos_internos where id = p_eq_id;
  if v_eq.id is null then
    return jsonb_build_object('ok', false, 'error', 'Ese equipo ya no existe.');
  end if;
  select id, data into v_col from public.colaboradores where id = p_colaborador;

  v_lunes := v_fecha - (extract(isodow from v_fecha)::int - 1);
  v_clave := extract(year from v_lunes)::int || '-S' || extract(week from v_lunes)::int;
  v_dia := (extract(isodow from v_fecha)::int - 1)::text;
  v_equipo := trim(concat_ws(' ', v_eq.data->>'tipo', v_eq.data->>'marca', v_eq.data->>'modelo'))
              || case when coalesce(v_eq.data->>'serie', '') <> '' then ' · ' || (v_eq.data->>'serie') else '' end;

  insert into public.asistencias_qr (id, data, updated_at) values (v_clave, '{}'::jsonb, now()) on conflict (id) do nothing;
  select data into v_datos from public.asistencias_qr where id = v_clave for update;
  v_reg := coalesce(v_datos #> array[p_colaborador, v_dia], '{"entrada":"","salida":""}'::jsonb);

  -- la hora queda fija: cada una se marca una sola vez al día (si se equivoca, pide a soporte)
  if coalesce(v_reg->>p_tipo, '') <> '' then
    return jsonb_build_object('ok', false, 'error', 'Ya marcaste tu ' || p_tipo || ' hoy a las ' || (v_reg->>p_tipo) || '. Si te equivocaste, contacta a soporte.', 'nombre', v_col.data->>'nombre');
  end if;

  v_reg := (v_reg - 'confirmado' - 'confirmadoEn') || jsonb_build_object(p_tipo, v_hora);
  v_reg := jsonb_set(v_reg, '{marcas}', coalesce(v_reg->'marcas', '[]'::jsonb) ||
    jsonb_build_array(jsonb_build_object('tipo', p_tipo, 'hora', v_hora, 'equipo', v_equipo, 'equipoId', v_eq.id, 'horometro', v_horo, 'origen', coalesce(p_origen, 'qr'))));

  if v_datos ? p_colaborador then
    v_datos := jsonb_set(v_datos, array[p_colaborador, v_dia], v_reg);
  else
    v_datos := v_datos || jsonb_build_object(p_colaborador, jsonb_build_object(v_dia, v_reg));
  end if;
  update public.asistencias_qr set data = v_datos, updated_at = now() where id = v_clave;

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

create or replace function public.qr_guardar_reporte_core(p_eq_id text, p_colaborador text, p_reporte jsonb, p_origen text default 'qr')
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
  -- obra
  v_cliente text := public.qr_txt(p, 'cliente', 120);
  v_contacto text := public.qr_txt(p, 'contacto', 120);
  v_obra text := public.qr_txt(p, 'obra', 150);
  v_ubicacion text := public.qr_txt(p, 'ubicacion', 200);
  -- jornada
  v_inicio text := public.qr_txt(p, 'inicioTrabajos', 5);
  v_com_ini text := public.qr_txt(p, 'comidaInicio', 5);
  v_com_fin text := public.qr_txt(p, 'comidaFin', 5);
  v_final text := public.qr_txt(p, 'finJornada', 5);
  v_horas text := public.qr_num(p, 'horasTrabajadas', 24);
  v_extra text := public.qr_num(p, 'tiempoExtra', 24);
  v_fuera boolean := coalesce(p->>'fueraServicio', '') = 'true';
  v_horas_fuera text := public.qr_num(p, 'horasFuera', 24);
  v_causa text := public.qr_txt(p, 'causaFuera', 10);
  v_motivo text := public.qr_txt(p, 'motivoFuera', 300);
  -- horómetro
  v_horo_ini text := public.qr_num(p, 'horometroInicial', 9999999);
  v_horo_fin text := public.qr_num(p, 'horometroFinal', 9999999);
  -- combustible
  v_diesel boolean := coalesce(p->>'diesel', '') = 'true';
  v_litros text := public.qr_num(p, 'litros', 3000);
  v_fecha_d text := public.qr_txt(p, 'fechaDiesel', 10);
  v_hora_d text := public.qr_txt(p, 'horaDiesel', 5);
  v_horo_d text := public.qr_num(p, 'horometroDiesel', 9999999);
  v_cargo text := public.qr_txt(p, 'cargoDiesel', 120);
  -- servicio mecánico
  v_servicio boolean := coalesce(p->>'servicioMecanico', '') = 'true';
  v_falla text := public.qr_txt_largo(p, 'fallaReportada', 600);
  v_solucion text := public.qr_txt_largo(p, 'solucion', 600);
  v_realizo text := public.qr_txt(p, 'realizoServicio', 120);
  -- lo demás
  v_refacciones text := public.qr_txt_largo(p, 'refacciones', 1000);
  v_trabajos text := public.qr_txt_largo(p, 'trabajos', 1500);
  v_obs text := public.qr_txt_largo(p, 'observaciones', 1500);
  v_supervisor text := public.qr_txt(p, 'encargado', 120);
  v_nombre_cliente text := public.qr_txt(p, 'nombreCliente', 120);
  -- fotos y firmas: { tipo: "data:image/...;base64,..." (guardar) | "" (quitar) }; si no viene, no se toca
  v_arch jsonb := case when jsonb_typeof(p->'archivos') = 'object' then p->'archivos' else '{}'::jsonb end;
  v_tipo text;
  v_cont text;
  v_aid text;
  v_tipos text[];
  v_folio text;
  v_nuevo boolean;
  v_asig jsonb;
  v_reporte jsonb;
  v_did text;
  v_prev jsonb;
  v_precio numeric;
begin
  select id, data into v_eq from public.equipos_internos where id = p_eq_id;
  if v_eq.id is null then
    return jsonb_build_object('ok', false, 'error', 'Ese equipo ya no existe.');
  end if;

  -- lo que le asignó la oficina manda: su máquina y los datos de la obra
  select case when jsonb_typeof(data->'asignacionQR') = 'object' then data->'asignacionQR' else '{}'::jsonb end
    into v_asig from public.colaboradores where id = p_colaborador;
  v_asig := coalesce(v_asig, '{}'::jsonb);
  if coalesce(v_asig->>'equipoId', '') <> '' and exists (select 1 from public.equipos_internos where id = v_asig->>'equipoId') then
    select id, data into v_eq from public.equipos_internos where id = v_asig->>'equipoId';
  end if;
  if coalesce(v_asig->>'cliente', '') <> '' then v_cliente := public.qr_txt(v_asig, 'cliente', 120); end if;
  if coalesce(v_asig->>'contacto', '') <> '' then v_contacto := public.qr_txt(v_asig, 'contacto', 120); end if;
  if coalesce(v_asig->>'obra', '') <> '' then v_obra := public.qr_txt(v_asig, 'obra', 150); end if;
  if coalesce(v_asig->>'ubicacion', '') <> '' then v_ubicacion := public.qr_txt(v_asig, 'ubicacion', 200); end if;
  if coalesce(v_asig->>'supervisor', '') <> '' then v_supervisor := public.qr_txt(v_asig, 'supervisor', 120); end if;

  -- revisar lo que mandó
  if not (public.qr_hora_ok(v_inicio) and public.qr_hora_ok(v_com_ini) and public.qr_hora_ok(v_com_fin)
          and public.qr_hora_ok(v_final) and public.qr_hora_ok(v_hora_d)) then
    return jsonb_build_object('ok', false, 'error', 'Escribe las horas como 13:00.');
  end if;
  if (v_com_ini = '') <> (v_com_fin = '') then
    return jsonb_build_object('ok', false, 'error', 'Pon a qué hora empezó y a qué hora terminó tu comida.');
  end if;
  if v_com_ini <> '' and v_com_fin <= v_com_ini then
    return jsonb_build_object('ok', false, 'error', 'La comida tiene que terminar después de empezar.');
  end if;
  if v_inicio <> '' and v_final <> '' and v_final <= v_inicio then
    return jsonb_build_object('ok', false, 'error', 'La hora final tiene que ser después de la hora de inicio.');
  end if;
  if v_horas is null or v_horas_fuera is null or v_extra is null then
    return jsonb_build_object('ok', false, 'error', 'Las horas van de 0 a 24 (ej. 8 o 7.5).');
  end if;
  if v_horo_ini is null or v_horo_fin is null or v_horo_d is null then
    return jsonb_build_object('ok', false, 'error', 'Revisa el horómetro: solo números (ej. 5764.5).');
  end if;
  if v_horo_ini <> '' and v_horo_fin <> '' and v_horo_fin::numeric < v_horo_ini::numeric then
    return jsonb_build_object('ok', false, 'error', 'El horómetro final no puede ser menor que el inicial.');
  end if;
  if not v_fuera then v_horas_fuera := ''; v_causa := ''; v_motivo := ''; end if;
  if v_fuera and v_horas_fuera = '' then
    return jsonb_build_object('ok', false, 'error', 'Pon cuántas horas estuvo fuera de servicio.');
  end if;
  if v_causa not in ('', 'falla', 'internos', 'admon') then v_causa := ''; end if;
  if not v_servicio then v_falla := ''; v_solucion := ''; v_realizo := ''; end if;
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
    v_litros := ''; v_fecha_d := ''; v_hora_d := ''; v_horo_d := ''; v_cargo := '';
  end if;
  for v_tipo, v_cont in select key, value #>> '{}' from jsonb_each(v_arch) loop
    if v_tipo not in ('fotoHoroInicial', 'fotoHoroFinal', 'firmaOperador', 'firmaSupervisor', 'firmaCliente') then
      return jsonb_build_object('ok', false, 'error', 'Archivo no válido.');
    end if;
    if coalesce(v_cont, '') <> '' and (v_cont !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$'
        or length(v_cont) > case when v_tipo like 'foto%' then 400000 else 120000 end) then
      return jsonb_build_object('ok', false, 'error', 'La foto o la firma es muy pesada. Intenta de nuevo.');
    end if;
  end loop;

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

  -- fotos y firmas
  for v_tipo, v_cont in select key, value #>> '{}' from jsonb_each(v_arch) loop
    v_aid := v_clave || '|' || p_colaborador || '|' || v_dia || '|' || v_tipo;
    if coalesce(v_cont, '') = '' then
      delete from public.reporte_qr_archivos where id = v_aid;
    else
      insert into public.reporte_qr_archivos (id, data, updated_at)
      values (v_aid, jsonb_build_object('tipo', v_tipo, 'contenido', v_cont, 'colaborador', p_colaborador,
                                        'fecha', to_char(v_fecha, 'YYYY-MM-DD'), 'hora', v_hora), now())
      on conflict (id) do update set data = excluded.data, updated_at = now();
    end if;
  end loop;
  select coalesce(array_agg(data->>'tipo' order by data->>'tipo'), '{}') into v_tipos from public.reporte_qr_archivos
   where data->>'colaborador' = p_colaborador and data->>'fecha' = to_char(v_fecha, 'YYYY-MM-DD');

  v_nuevo := coalesce(v_reg->'reporte'->>'folio', '') = '';
  v_folio := coalesce(nullif(v_reg->'reporte'->>'folio', ''), public.qr_siguiente_folio());
  v_nombre := (select data->>'nombre' from public.colaboradores where id = p_colaborador);
  v_maquina := trim(concat_ws(' ', v_eq.data->>'tipo', v_eq.data->>'marca', v_eq.data->>'modelo'));
  v_reporte := jsonb_build_object(
    'folio', v_folio,
    'cliente', v_cliente, 'contacto', v_contacto, 'obra', v_obra, 'ubicacion', v_ubicacion,
    'inicioTrabajos', v_inicio, 'comidaInicio', v_com_ini, 'comidaFin', v_com_fin, 'finJornada', v_final,
    'horasTrabajadas', v_horas, 'tiempoExtra', v_extra,
    'fueraServicio', v_fuera, 'horasFuera', v_horas_fuera, 'causaFuera', v_causa, 'motivoFuera', v_motivo,
    'horometroInicial', v_horo_ini, 'horometroFinal', v_horo_fin,
    'diesel', v_diesel, 'litros', v_litros, 'fechaDiesel', v_fecha_d, 'horaDiesel', v_hora_d,
    'horometroDiesel', v_horo_d, 'cargoDiesel', v_cargo,
    'servicioMecanico', v_servicio, 'fallaReportada', v_falla, 'solucion', v_solucion, 'realizoServicio', v_realizo,
    'refacciones', v_refacciones, 'trabajos', v_trabajos, 'observaciones', v_obs,
    'encargado', v_supervisor, 'nombreCliente', v_nombre_cliente,
    'archivos', to_jsonb(v_tipos),
    'operador', coalesce(v_nombre, ''),
    'equipo', v_maquina || case when coalesce(v_eq.data->>'serie', '') <> '' then ' · ' || (v_eq.data->>'serie') else '' end,
    'equipoTipo', coalesce(v_eq.data->>'tipo', ''), 'marca', coalesce(v_eq.data->>'marca', ''),
    'modelo', coalesce(v_eq.data->>'modelo', ''), 'serie', coalesce(v_eq.data->>'serie', ''),
    'equipoId', v_eq.id, 'fecha', to_char(v_fecha, 'DD/MM/YYYY'), 'guardadoEn', v_hora, 'origen', coalesce(p_origen, 'qr'));
  v_datos := jsonb_set(v_datos, array[p_colaborador, v_dia], v_reg || jsonb_build_object('reporte', v_reporte));
  update public.asistencias_qr set data = v_datos, updated_at = now() where id = v_clave;

  -- la carga de diésel también va a Cargas de Diésel (una por operador, equipo y día)
  v_did := 'QRD-' || v_eq.id || '-' || p_colaborador || '-' || to_char(v_fecha, 'YYYYMMDD');
  if v_diesel then
    select data into v_prev from public.diesel_cargas where id = v_did;
    v_precio := case when coalesce(v_prev->>'precioLitro', '') ~ '^[0-9]+([.][0-9]+)?$' then (v_prev->>'precioLitro')::numeric else 0 end;
    insert into public.diesel_cargas (id, data, updated_at)
    values (v_did,
      jsonb_build_object('obra', v_obra, 'recibeTicket', '', 'precioLitro', '', 'importeConIva', '', 'notas', '')
      || coalesce(v_prev, '{}'::jsonb)
      -- la nota automática se actualiza; si la oficina escribió otra nota, se respeta
      || case when coalesce(v_prev->>'notas', '') = '' or v_prev->>'notas' like '% · lo reportó el operador desde el QR'
              then jsonb_build_object('notas', 'Cargó: ' || v_cargo
                     || case when v_hora_d <> '' then ' a las ' || v_hora_d else '' end
                     || case when v_horo_d <> '' then ' · horómetro ' || v_horo_d else '' end
                     || ' · lo reportó el operador desde el QR')
              else '{}'::jsonb end
      || case when coalesce(v_prev->>'obra', '') = '' then jsonb_build_object('obra', v_obra) else '{}'::jsonb end
      || jsonb_build_object('fecha', v_fecha_d, 'equipoId', v_eq.id, 'maquina', v_maquina,
                            'serie', coalesce(v_eq.data->>'serie', ''), 'operador', coalesce(v_nombre, ''),
                            'cargoPor', v_cargo, 'horaCarga', v_hora_d, 'horometro', v_horo_d,
                            'litros', v_litros, 'total', round(v_litros::numeric * v_precio, 2),
                            'origen', 'qr', 'folioReporte', v_folio),
      now())
    on conflict (id) do update set data = excluded.data, updated_at = now();
  else
    delete from public.diesel_cargas where id = v_did and coalesce(data->>'precioLitro', '') in ('', '0');
  end if;

  -- aviso a la oficina (si está activado); si falla, el reporte se guarda igual
  begin
    perform public.avisar_reporte_whatsapp(v_reporte, v_nuevo);
  exception when others then null;
  end;

  return jsonb_build_object('ok', true, 'hora', v_hora, 'reporte', v_reporte);
end;
$$;

-- el QR: revisa el código del equipo y el NIP, y usa lo de adentro (funciona igual que antes)
create or replace function public.marcar_asistencia_qr(p_token text, p_colaborador text, p_nip text, p_tipo text, p_horometro text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_eq_id text;
  v_err text;
begin
  if p_tipo not in ('entrada', 'salida') then
    return jsonb_build_object('ok', false, 'error', 'Tipo no válido');
  end if;
  select id into v_eq_id from public.equipos_internos
   where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token limit 1;
  if v_eq_id is null then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  v_err := public.revisar_nip_operador(p_colaborador, p_nip);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  return public.qr_marcar_core(v_eq_id, p_colaborador, p_tipo, p_horometro, 'qr');
end;
$$;

create or replace function public.guardar_reporte_qr(p_token text, p_colaborador text, p_nip text, p_reporte jsonb)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_eq_id text;
  v_err text;
begin
  select id into v_eq_id from public.equipos_internos
   where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token limit 1;
  if v_eq_id is null then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  v_err := public.revisar_nip_operador(p_colaborador, p_nip);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  return public.qr_guardar_reporte_core(v_eq_id, p_colaborador, p_reporte, 'qr');
end;
$$;

-- ---------- el bot ----------

-- últimos 10 dígitos del teléfono (WhatsApp manda 521998…, en el portal se escribe 998…)
create or replace function public.bot_tel10(p text)
returns text language sql immutable as $$
  select right(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), 10)
$$;

-- quién es por su número, qué tiene asignado y cómo va su día de hoy
create or replace function public.bot_operador(p_tel text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_tel text := public.bot_tel10(p_tel);
  v_n int;
  v_col record;
  v_fecha date := (now() at time zone 'America/Cancun')::date;
  v_lunes date;
  v_clave text;
  v_dia text;
  v_reg jsonb;
  v_asig jsonb;
  v_eq record;
begin
  if length(v_tel) <> 10 then
    return jsonb_build_object('ok', false, 'error', 'sin_registro');
  end if;
  select count(*) into v_n from public.colaboradores
   where public.bot_tel10(data->>'telefonoWA') = v_tel and coalesce(data->>'baja', '') <> 'true';
  if v_n = 0 then return jsonb_build_object('ok', false, 'error', 'sin_registro'); end if;
  if v_n > 1 then return jsonb_build_object('ok', false, 'error', 'repetido'); end if;
  select id, data into v_col from public.colaboradores
   where public.bot_tel10(data->>'telefonoWA') = v_tel and coalesce(data->>'baja', '') <> 'true';

  v_lunes := v_fecha - (extract(isodow from v_fecha)::int - 1);
  v_clave := extract(year from v_lunes)::int || '-S' || extract(week from v_lunes)::int;
  v_dia := (extract(isodow from v_fecha)::int - 1)::text;
  select data #> array[v_col.id, v_dia] into v_reg from public.asistencias_qr where id = v_clave;
  v_reg := coalesce(v_reg, '{}'::jsonb);

  v_asig := case when jsonb_typeof(v_col.data->'asignacionQR') = 'object' then v_col.data->'asignacionQR' else '{}'::jsonb end;
  select id, data into v_eq from public.equipos_internos where id = v_asig->>'equipoId';

  return jsonb_build_object('ok', true,
    'id', v_col.id,
    'nombre', coalesce(v_col.data->>'nombre', ''),
    'fecha', to_char(v_fecha, 'DD/MM/YYYY'),
    'fechaISO', to_char(v_fecha, 'YYYY-MM-DD'),
    'semana', v_clave,
    'dia', v_dia,
    'entrada', coalesce(v_reg->>'entrada', ''),
    'salida', coalesce(v_reg->>'salida', ''),
    'confirmado', coalesce((v_reg->>'confirmado')::boolean, false),
    'reporte', coalesce(v_reg->'reporte', 'null'::jsonb),
    'horoEntrada', coalesce((select m->>'horometro' from jsonb_array_elements(coalesce(v_reg->'marcas', '[]'::jsonb)) m
                             where m->>'tipo' = 'entrada' and coalesce(m->>'horometro', '') <> '' limit 1), ''),
    'horoSalida', coalesce((select m->>'horometro' from jsonb_array_elements(coalesce(v_reg->'marcas', '[]'::jsonb)) m
                            where m->>'tipo' = 'salida' and coalesce(m->>'horometro', '') <> '' limit 1), ''),
    'equipoId', v_eq.id,
    'equipo', case when v_eq.id is null then '' else
                trim(concat_ws(' ', v_eq.data->>'tipo', v_eq.data->>'marca', v_eq.data->>'modelo'))
                || case when coalesce(v_eq.data->>'serie', '') <> '' then ' · ' || (v_eq.data->>'serie') else '' end end,
    'obra', coalesce(nullif(v_asig->>'obra', ''), v_asig->>'cliente', ''),
    'supervisor', coalesce(v_asig->>'supervisor', ''));
end;
$$;

-- marca su entrada o salida con la máquina que tiene asignada
create or replace function public.bot_marcar(p_colaborador text, p_tipo text, p_horometro text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare v_eq_id text;
begin
  if p_tipo not in ('entrada', 'salida') then
    return jsonb_build_object('ok', false, 'error', 'Tipo no válido');
  end if;
  select c.data->'asignacionQR'->>'equipoId' into v_eq_id from public.colaboradores c where c.id = p_colaborador;
  if v_eq_id is null or not exists (select 1 from public.equipos_internos where id = v_eq_id) then
    return jsonb_build_object('ok', false, 'error', 'sin_maquina');
  end if;
  return public.qr_marcar_core(v_eq_id, p_colaborador, p_tipo, p_horometro, 'whatsapp');
end;
$$;

-- guarda la foto del horómetro de hoy (la que mandó por WhatsApp)
create or replace function public.bot_guardar_foto(p_colaborador text, p_tipo text, p_contenido text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_ahora timestamp := (now() at time zone 'America/Cancun');
  v_fecha date := v_ahora::date;
  v_lunes date := v_fecha - (extract(isodow from v_fecha)::int - 1);
  v_clave text := extract(year from v_lunes)::int || '-S' || extract(week from v_lunes)::int;
  v_dia text := (extract(isodow from v_fecha)::int - 1)::text;
begin
  if p_tipo not in ('fotoHoroInicial', 'fotoHoroFinal') then
    return jsonb_build_object('ok', false, 'error', 'Archivo no válido.');
  end if;
  if coalesce(p_contenido, '') !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' or length(p_contenido) > 1500000 then  -- ~1.1 MB (las de WhatsApp ya vienen comprimidas)
    return jsonb_build_object('ok', false, 'error', 'La foto es muy pesada.');
  end if;
  insert into public.reporte_qr_archivos (id, data, updated_at)
  values (v_clave || '|' || p_colaborador || '|' || v_dia || '|' || p_tipo,
          jsonb_build_object('tipo', p_tipo, 'contenido', p_contenido, 'colaborador', p_colaborador,
                             'fecha', to_char(v_fecha, 'YYYY-MM-DD'), 'hora', to_char(v_ahora, 'HH24:MI'), 'origen', 'whatsapp'), now())
  on conflict (id) do update set data = excluded.data, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

-- guarda (o vuelve a guardar) su reporte de hoy con la máquina que tiene asignada
create or replace function public.bot_guardar_reporte(p_colaborador text, p_reporte jsonb)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare v_eq_id text;
begin
  select c.data->'asignacionQR'->>'equipoId' into v_eq_id from public.colaboradores c where c.id = p_colaborador;
  if v_eq_id is null or not exists (select 1 from public.equipos_internos where id = v_eq_id) then
    return jsonb_build_object('ok', false, 'error', 'sin_maquina');
  end if;
  return public.qr_guardar_reporte_core(v_eq_id, p_colaborador, p_reporte, 'whatsapp');
end;
$$;

-- permisos: la página (anon / con sesión) sigue usando el QR; lo de adentro y el bot solo el servidor
revoke all on function public.qr_marcar_core(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.qr_guardar_reporte_core(text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.bot_operador(text) from public, anon, authenticated;
revoke all on function public.bot_marcar(text, text, text) from public, anon, authenticated;
revoke all on function public.bot_guardar_foto(text, text, text) from public, anon, authenticated;
revoke all on function public.bot_guardar_reporte(text, jsonb) from public, anon, authenticated;
grant execute on function public.bot_operador(text) to service_role;
grant execute on function public.bot_marcar(text, text, text) to service_role;
grant execute on function public.bot_guardar_foto(text, text, text) to service_role;
grant execute on function public.bot_guardar_reporte(text, jsonb) to service_role;
grant all on table public.whatsapp_bot to service_role;
grant select on table public.reporte_qr_archivos to service_role;
-- el folio solo lo sacan las funciones de adentro; la página no lo necesita
revoke all on function public.qr_siguiente_folio() from public, anon, authenticated;

revoke all on function public.marcar_asistencia_qr(text, text, text, text, text) from public;
grant execute on function public.marcar_asistencia_qr(text, text, text, text, text) to anon, authenticated;
revoke all on function public.guardar_reporte_qr(text, text, text, jsonb) from public;
grant execute on function public.guardar_reporte_qr(text, text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
