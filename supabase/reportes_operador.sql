-- ============================================================
-- MAQSISTEM · REPORTES DE OPERADOR: folios 001, 002…, asignar obra y máquina, editar y borrar
-- Ejecutar en Supabase → SQL Editor → pegar → Run. Se puede correr de nuevo. No borra datos.
-- (Va después de asistencia_qr_reporte_operacion.sql.)
--
--  * Folios propios y consecutivos: 001, 002, 003… El siguiente es el más alto + 1,
--    así que si un administrador borra el último reporte, su número se vuelve a usar.
--  * Los reportes que ya existían con folio "QR-00001" se renumeran 001, 002… por fecha.
--  * editar_reporte_operacion: un administrador corrige el reporte desde el portal,
--    incluida la máquina (si el operador escaneó el QR de otro equipo).
--  * borrar_reporte_operacion: un administrador borra el reporte (con sus fotos y firmas).
--  * Asignación: la obra (cliente, contacto, obra, ubicación, supervisor) y la máquina que la
--    oficina le asigna a cada operador; su reporte sale con esos datos.
--  * "¿Quién lo hizo?" en el servicio mecánico.
-- ============================================================

-- folio consecutivo 001, 002…: el siguiente después del más alto que existe.
-- Si un administrador borra el último reporte, ese número se vuelve a usar.
create or replace function public.qr_siguiente_folio()
returns text language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('maqsol_reporte_operacion_folio')); -- dos a la vez no sacan el mismo
  select coalesce(max(nullif(regexp_replace(coalesce(d.value->'reporte'->>'folio', ''), '[^0-9]', '', 'g'), '')::int), 0) + 1 into n
    from public.asistencias_qr a
    cross join lateral jsonb_each(case when jsonb_typeof(a.data) = 'object' then a.data else '{}'::jsonb end) c
    cross join lateral jsonb_each(case when jsonb_typeof(c.value) = 'object' then c.value else '{}'::jsonb end) d
   where jsonb_typeof(d.value) = 'object';
  return case when n < 1000 then lpad(n::text, 3, '0') else n::text end;
end;
$$;
revoke all on function public.qr_siguiente_folio() from public;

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
  v_serie text;
begin
  if not exists (select 1 from public.equipos_internos
                 where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token) then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  select coalesce(data->>'serie', '') into v_serie from public.equipos_internos where data->>'qrToken' = p_token limit 1;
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
    -- horómetro que puso al marcar entrada / salida (para llenar el reporte)
    'horoEntrada', coalesce((select m->>'horometro' from jsonb_array_elements(coalesce(v_reg->'marcas', '[]'::jsonb)) m
                             where m->>'tipo' = 'entrada' and coalesce(m->>'horometro', '') <> '' limit 1), ''),
    'horoSalida', coalesce((select m->>'horometro' from jsonb_array_elements(coalesce(v_reg->'marcas', '[]'::jsonb)) m
                            where m->>'tipo' = 'salida' and coalesce(m->>'horometro', '') <> '' limit 1), ''),
    -- cliente y obra de la renta activa de este equipo (para llenar el reporte)
    'obraActual', (select jsonb_build_object('cliente', coalesce(a.data->>'cliente', ''), 'obra', coalesce(a.data->>'obra', ''),
                                             'ubicacion', coalesce(nullif(a.data->>'direccionObra', ''), a.data->>'obra', ''),
                                             'contacto', coalesce(nullif(a.data->>'contactoCliente', ''), a.data->>'contacto', ''),
                                             'supervisor', coalesce(a.data->>'encargadoObra', ''))
                     from public.alquileres a
                    where v_serie <> '' and upper(trim(a.data->>'serie')) = upper(trim(v_serie))
                      and coalesce(a.data->>'finalizado', 'false') <> 'true'
                    order by a.data->>'fechaInicio' desc nulls last limit 1),
    -- obra y máquina que le asignó la oficina (Asistencias → Reportes de operador)
    'asignacion', (select case when jsonb_typeof(c.data->'asignacionQR') = 'object' then
                     (c.data->'asignacionQR') || coalesce((select jsonb_build_object('equipoTipo', coalesce(e.data->>'tipo', ''), 'marca', coalesce(e.data->>'marca', ''),
                                                                    'modelo', coalesce(e.data->>'modelo', ''), 'serie', coalesce(e.data->>'serie', ''))
                                                             from public.equipos_internos e where e.id = c.data->'asignacionQR'->>'equipoId'), '{}'::jsonb)
                   end
                     from public.colaboradores c where c.id = v_colaborador),
    -- fotos y firmas que ya subió hoy
    'archivos', coalesce((select jsonb_object_agg(data->>'tipo', data->>'contenido') from public.reporte_qr_archivos
                          where data->>'colaborador' = v_colaborador and data->>'fecha' = to_char(v_fecha, 'YYYY-MM-DD')), '{}'::jsonb),
    'fecha', to_char(v_fecha, 'DD/MM/YYYY'),
    'entrada', coalesce(v_reg->>'entrada', ''),
    'salida', coalesce(v_reg->>'salida', ''));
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
  select id, data into v_eq from public.equipos_internos
   where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token limit 1;
  if v_eq.id is null then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  v_err := public.revisar_nip_operador(p_colaborador, p_nip);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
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
    'equipoId', v_eq.id, 'fecha', to_char(v_fecha, 'DD/MM/YYYY'), 'guardadoEn', v_hora);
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

-- renumerar los reportes que ya existían (folio QR-00001 → 001, en orden de fecha)
do $$
declare
  r record;
  n int := 0;
  v_f text;
begin
  if exists (select 1 from public.asistencias_qr a
               cross join lateral jsonb_each(case when jsonb_typeof(a.data) = 'object' then a.data else '{}'::jsonb end) c
               cross join lateral jsonb_each(case when jsonb_typeof(c.value) = 'object' then c.value else '{}'::jsonb end) d
              where jsonb_typeof(d.value) = 'object' and d.value->'reporte'->>'folio' like 'QR-%') then
    for r in
      select a.id as semana, c.key as colab, d.key as dia, d.value->'reporte'->>'folio' as folio
        from public.asistencias_qr a
        cross join lateral jsonb_each(case when jsonb_typeof(a.data) = 'object' then a.data else '{}'::jsonb end) c
        cross join lateral jsonb_each(case when jsonb_typeof(c.value) = 'object' then c.value else '{}'::jsonb end) d
       where jsonb_typeof(d.value) = 'object' and jsonb_typeof(d.value->'reporte') = 'object'
       order by to_date(d.value->'reporte'->>'fecha', 'DD/MM/YYYY'), d.value->'reporte'->>'guardadoEn', c.key
    loop
      n := n + 1;
      v_f := lpad(n::text, 3, '0');
      update public.asistencias_qr set data = jsonb_set(data, array[r.colab, r.dia, 'reporte', 'folio'], to_jsonb(v_f)) where id = r.semana;
      update public.diesel_cargas set data = data || jsonb_build_object('folioReporte', v_f) where data->>'folioReporte' = r.folio;
    end loop;
  end if;
end $$;

-- un administrador corrige el reporte, y puede cambiar la máquina (los litros del diésel se corrigen en Cargas de Diésel)
create or replace function public.editar_reporte_operacion(p_semana text, p_colaborador text, p_dia text, p_cambios jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_datos jsonb;
  v_rep jsonb;
  p jsonb := coalesce(p_cambios, '{}'::jsonb);
  v_horas text := public.qr_num(p, 'horasTrabajadas', 24);
  v_extra text := public.qr_num(p, 'tiempoExtra', 24);
  v_horas_fuera text := public.qr_num(p, 'horasFuera', 24);
  v_horo_ini text := public.qr_num(p, 'horometroInicial', 9999999);
  v_horo_fin text := public.qr_num(p, 'horometroFinal', 9999999);
  v_inicio text := public.qr_txt(p, 'inicioTrabajos', 5);
  v_com_ini text := public.qr_txt(p, 'comidaInicio', 5);
  v_com_fin text := public.qr_txt(p, 'comidaFin', 5);
  v_final text := public.qr_txt(p, 'finJornada', 5);
  v_fuera boolean := coalesce(p->>'fueraServicio', '') = 'true';
  v_servicio boolean := coalesce(p->>'servicioMecanico', '') = 'true';
  v_causa text := public.qr_txt(p, 'causaFuera', 10);
  v_eq_id text := nullif(trim(coalesce(p->>'equipoId', '')), '');
  v_eq record;
begin
  if not public.es_admin() then
    return jsonb_build_object('ok', false, 'error', 'Solo un administrador puede editar los reportes.');
  end if;
  if not (public.qr_hora_ok(v_inicio) and public.qr_hora_ok(v_com_ini) and public.qr_hora_ok(v_com_fin) and public.qr_hora_ok(v_final)) then
    return jsonb_build_object('ok', false, 'error', 'Escribe las horas como 13:00.');
  end if;
  if (v_com_ini = '') <> (v_com_fin = '') or (v_com_ini <> '' and v_com_fin <= v_com_ini) then
    return jsonb_build_object('ok', false, 'error', 'Revisa la hora de comida (de y a).');
  end if;
  if v_inicio <> '' and v_final <> '' and v_final <= v_inicio then
    return jsonb_build_object('ok', false, 'error', 'La hora final tiene que ser después de la hora de inicio.');
  end if;
  if v_horas is null or v_extra is null or v_horas_fuera is null then
    return jsonb_build_object('ok', false, 'error', 'Las horas van de 0 a 24 (ej. 8 o 7.5).');
  end if;
  if v_horo_ini is null or v_horo_fin is null then
    return jsonb_build_object('ok', false, 'error', 'Revisa el horómetro: solo números (ej. 5764.5).');
  end if;
  if v_horo_ini <> '' and v_horo_fin <> '' and v_horo_fin::numeric < v_horo_ini::numeric then
    return jsonb_build_object('ok', false, 'error', 'El horómetro final no puede ser menor que el inicial.');
  end if;
  if v_causa not in ('', 'falla', 'internos', 'admon') then v_causa := ''; end if;

  select data into v_datos from public.asistencias_qr where id = p_semana for update;
  v_rep := v_datos #> array[p_colaborador, p_dia, 'reporte'];
  if v_rep is null or jsonb_typeof(v_rep) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'Ese reporte ya no existe.');
  end if;
  -- cambiar la máquina del reporte
  if v_eq_id is not null and v_eq_id is distinct from v_rep->>'equipoId' then
    select id, data into v_eq from public.equipos_internos where id = v_eq_id;
    if v_eq.id is null then
      return jsonb_build_object('ok', false, 'error', 'Ese equipo ya no existe.');
    end if;
    v_rep := v_rep || jsonb_build_object(
      'equipoId', v_eq.id,
      'equipo', trim(concat_ws(' ', v_eq.data->>'tipo', v_eq.data->>'marca', v_eq.data->>'modelo'))
                || case when coalesce(v_eq.data->>'serie', '') <> '' then ' · ' || (v_eq.data->>'serie') else '' end,
      'equipoTipo', coalesce(v_eq.data->>'tipo', ''), 'marca', coalesce(v_eq.data->>'marca', ''),
      'modelo', coalesce(v_eq.data->>'modelo', ''), 'serie', coalesce(v_eq.data->>'serie', ''));
    -- su carga de diésel pasa a la máquina correcta
    update public.diesel_cargas
       set data = data || jsonb_build_object('equipoId', v_eq.id, 'serie', coalesce(v_eq.data->>'serie', ''),
                                             'maquina', trim(concat_ws(' ', v_eq.data->>'tipo', v_eq.data->>'marca', v_eq.data->>'modelo'))),
           updated_at = now()
     where data->>'folioReporte' = v_rep->>'folio';
  end if;
  v_rep := v_rep || jsonb_build_object(
    'cliente', public.qr_txt(p, 'cliente', 120), 'contacto', public.qr_txt(p, 'contacto', 120),
    'obra', public.qr_txt(p, 'obra', 150), 'ubicacion', public.qr_txt(p, 'ubicacion', 200),
    'inicioTrabajos', v_inicio, 'comidaInicio', v_com_ini, 'comidaFin', v_com_fin, 'finJornada', v_final,
    'horasTrabajadas', v_horas, 'tiempoExtra', v_extra,
    'fueraServicio', v_fuera,
    'horasFuera', case when v_fuera then v_horas_fuera else '' end,
    'causaFuera', case when v_fuera then v_causa else '' end,
    'motivoFuera', case when v_fuera then public.qr_txt(p, 'motivoFuera', 300) else '' end,
    'horometroInicial', v_horo_ini, 'horometroFinal', v_horo_fin,
    'servicioMecanico', v_servicio,
    'fallaReportada', case when v_servicio then public.qr_txt_largo(p, 'fallaReportada', 600) else '' end,
    'solucion', case when v_servicio then public.qr_txt_largo(p, 'solucion', 600) else '' end,
    'realizoServicio', case when v_servicio then public.qr_txt(p, 'realizoServicio', 120) else '' end,
    'refacciones', public.qr_txt_largo(p, 'refacciones', 1000),
    'trabajos', public.qr_txt_largo(p, 'trabajos', 1500),
    'observaciones', public.qr_txt_largo(p, 'observaciones', 1500),
    'encargado', public.qr_txt(p, 'encargado', 120),
    'nombreCliente', public.qr_txt(p, 'nombreCliente', 120),
    'editadoEn', to_char(now() at time zone 'America/Cancun', 'DD/MM/YYYY HH24:MI'),
    'editadoPor', coalesce((select coalesce(nullif(apodo, ''), nombre_completo, correo) from public.perfiles where id = auth.uid()), ''));
  update public.asistencias_qr set data = jsonb_set(data, array[p_colaborador, p_dia, 'reporte'], v_rep), updated_at = now()
   where id = p_semana;
  return jsonb_build_object('ok', true, 'reporte', v_rep);
end;
$$;

-- un administrador borra el reporte: se quitan sus fotos y firmas, y su folio queda libre
-- (si era el último, lo usa el siguiente reporte). La asistencia del día no se toca.
create or replace function public.borrar_reporte_operacion(p_semana text, p_colaborador text, p_dia text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_datos jsonb;
  v_rep jsonb;
  v_iso text;
begin
  if not public.es_admin() then
    return jsonb_build_object('ok', false, 'error', 'Solo un administrador puede borrar los reportes.');
  end if;
  select data into v_datos from public.asistencias_qr where id = p_semana for update;
  v_rep := v_datos #> array[p_colaborador, p_dia, 'reporte'];
  if v_rep is null or jsonb_typeof(v_rep) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'Ese reporte ya no existe.');
  end if;
  v_iso := to_char(to_date(v_rep->>'fecha', 'DD/MM/YYYY'), 'YYYY-MM-DD');
  update public.asistencias_qr set data = data #- array[p_colaborador, p_dia, 'reporte'], updated_at = now() where id = p_semana;
  delete from public.reporte_qr_archivos where data->>'colaborador' = p_colaborador and data->>'fecha' = v_iso;
  -- la carga de diésel se queda en Cargas de Diésel solo si la oficina ya le puso precio
  delete from public.diesel_cargas where data->>'folioReporte' = v_rep->>'folio' and coalesce(data->>'precioLitro', '') in ('', '0');
  return jsonb_build_object('ok', true, 'folio', v_rep->>'folio');
end;
$$;

revoke all on function public.entrar_operador_qr(text, text, text) from public;
grant execute on function public.entrar_operador_qr(text, text, text) to anon, authenticated;
revoke all on function public.guardar_reporte_qr(text, text, text, jsonb) from public;
grant execute on function public.guardar_reporte_qr(text, text, text, jsonb) to anon, authenticated;
revoke all on function public.editar_reporte_operacion(text, text, text, jsonb) from public;
grant execute on function public.editar_reporte_operacion(text, text, text, jsonb) to authenticated;
revoke all on function public.borrar_reporte_operacion(text, text, text) from public;
grant execute on function public.borrar_reporte_operacion(text, text, text) to authenticated;

notify pgrst, 'reload schema';
