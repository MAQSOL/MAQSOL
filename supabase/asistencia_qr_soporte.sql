-- ============================================================
-- MAQSISTEM · Asistencia por QR: la hora queda fija + "Contactar a soporte"
-- Ejecutar en Supabase → SQL Editor → pegar este archivo → Run. Se puede correr de nuevo.
-- (Va después de asistencia_qr.sql y asistencia_qr_correccion.sql; no borra datos.)
--
--  * El operador marca su entrada y su salida UNA sola vez al día, con la hora del servidor.
--    Ya no puede corregirla él mismo (se quita corregir_asistencia_qr).
--  * Si se equivocó, da "Contactar a soporte": queda la solicitud en su día
--    (solicitudCorreccion) y se abre WhatsApp. En Asistencias se ve el aviso y solo un
--    administrador ajusta la hora y la confirma.
--  * Al iniciar sesión también regresa su puesto (para mostrarlo en grande).
-- ============================================================

-- el operador ya no corrige su hora
drop function if exists public.corregir_asistencia_qr(text, text, text, text, text);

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
    'fecha', to_char(v_fecha, 'DD/MM/YYYY'),
    'entrada', coalesce(v_reg->>'entrada', ''),
    'salida', coalesce(v_reg->>'salida', ''));
end;
$$;

-- Marca entrada o salida (cada una una vez al día). p_tipo: 'entrada' | 'salida'. p_horometro es opcional.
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
    jsonb_build_array(jsonb_build_object('tipo', p_tipo, 'hora', v_hora, 'equipo', v_equipo, 'equipoId', v_eq.id, 'horometro', v_horo)));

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

-- "Me equivoqué": deja la solicitud de corrección en su día de HOY (la ve la oficina en Asistencias).
create or replace function public.pedir_correccion_qr(p_token text, p_colaborador text, p_nip text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_err text;
  v_ahora timestamp := (now() at time zone 'America/Cancun');
  v_fecha date := v_ahora::date;
  v_hora text := to_char(v_ahora, 'HH24:MI');
  v_lunes date;
  v_clave text;
  v_dia text;
  v_datos jsonb;
  v_reg jsonb;
  v_veces int;
begin
  if not exists (select 1 from public.equipos_internos
                 where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token) then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  v_err := public.revisar_nip_operador(p_colaborador, p_nip);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;

  v_lunes := v_fecha - (extract(isodow from v_fecha)::int - 1);
  v_clave := extract(year from v_lunes)::int || '-S' || extract(week from v_lunes)::int;
  v_dia := (extract(isodow from v_fecha)::int - 1)::text;

  insert into public.asistencias_qr (id, data, updated_at) values (v_clave, '{}'::jsonb, now()) on conflict (id) do nothing;
  select data into v_datos from public.asistencias_qr where id = v_clave for update;
  v_reg := coalesce(v_datos #> array[p_colaborador, v_dia], '{"entrada":"","salida":""}'::jsonb);

  select count(*) into v_veces from jsonb_array_elements(coalesce(v_reg->'marcas', '[]'::jsonb)) m where m->>'tipo' = 'solicitud';
  if v_veces < 10 then
    v_reg := jsonb_set(v_reg, '{marcas}', coalesce(v_reg->'marcas', '[]'::jsonb) ||
      jsonb_build_array(jsonb_build_object('tipo', 'solicitud', 'hora', v_hora)));
  end if;
  v_reg := (v_reg - 'confirmado' - 'confirmadoEn') || jsonb_build_object('solicitudCorreccion',
    jsonb_build_object('hora', v_hora, 'entrada', coalesce(v_reg->>'entrada', ''), 'salida', coalesce(v_reg->>'salida', '')));

  if v_datos ? p_colaborador then
    v_datos := jsonb_set(v_datos, array[p_colaborador, v_dia], v_reg);
  else
    v_datos := v_datos || jsonb_build_object(p_colaborador, jsonb_build_object(v_dia, v_reg));
  end if;
  update public.asistencias_qr set data = v_datos, updated_at = now() where id = v_clave;

  return jsonb_build_object('ok', true, 'hora', v_hora, 'fecha', to_char(v_fecha, 'DD/MM/YYYY'));
end;
$$;

revoke all on function public.entrar_operador_qr(text, text, text) from public;
grant execute on function public.entrar_operador_qr(text, text, text) to anon, authenticated;
revoke all on function public.marcar_asistencia_qr(text, text, text, text, text) from public;
grant execute on function public.marcar_asistencia_qr(text, text, text, text, text) to anon, authenticated;
revoke all on function public.pedir_correccion_qr(text, text, text) from public;
grant execute on function public.pedir_correccion_qr(text, text, text) to anon, authenticated;

-- que la API vea los cambios de inmediato
notify pgrst, 'reload schema';
