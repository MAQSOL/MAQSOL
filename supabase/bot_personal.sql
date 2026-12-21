-- Bot de Telegram: "Personal operativo" (técnicos, ayudantes… sin máquina) también marca su entrada y su salida.
-- Antes de marcar, el bot pregunta si es Operador de maquinaria (foto del horómetro + número, como siempre)
-- o Personal operativo (solo una foto de donde está trabajando, sin máquina ni horómetro ni reporte).
-- Se puede correr las veces que sea (no borra nada).

-- marca entrada o salida SIN máquina (misma tabla y mismas reglas que el QR: una vez al día cada una)
create or replace function public.bot_marcar_personal(p_colaborador text, p_tipo text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_col record;
  v_ahora timestamp := (now() at time zone 'America/Cancun');
  v_fecha date := v_ahora::date;
  v_hora text := to_char(v_ahora, 'HH24:MI');
  v_lunes date;
  v_clave text;
  v_dia text;
  v_datos jsonb;
  v_reg jsonb;
begin
  if p_tipo not in ('entrada', 'salida') then
    return jsonb_build_object('ok', false, 'error', 'Tipo no válido');
  end if;
  select id, data into v_col from public.colaboradores where id = p_colaborador and coalesce(data->>'baja', '') <> 'true';
  if v_col.id is null then
    return jsonb_build_object('ok', false, 'error', 'sin_registro');
  end if;

  v_lunes := v_fecha - (extract(isodow from v_fecha)::int - 1);
  v_clave := extract(year from v_lunes)::int || '-S' || extract(week from v_lunes)::int;
  v_dia := (extract(isodow from v_fecha)::int - 1)::text;

  insert into public.asistencias_qr (id, data, updated_at) values (v_clave, '{}'::jsonb, now()) on conflict (id) do nothing;
  select data into v_datos from public.asistencias_qr where id = v_clave for update;
  v_reg := coalesce(v_datos #> array[p_colaborador, v_dia], '{"entrada":"","salida":""}'::jsonb);

  if coalesce(v_reg->>p_tipo, '') <> '' then
    return jsonb_build_object('ok', false, 'error', 'Ya marcaste tu ' || p_tipo || ' hoy a las ' || (v_reg->>p_tipo) || '. Si te equivocaste, contacta a soporte.');
  end if;
  if p_tipo = 'salida' and coalesce(v_reg->>'entrada', '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Primero marca tu entrada.');
  end if;

  v_reg := (v_reg - 'confirmado' - 'confirmadoEn') || jsonb_build_object(p_tipo, v_hora);
  v_reg := jsonb_set(v_reg, '{marcas}', coalesce(v_reg->'marcas', '[]'::jsonb) ||
    jsonb_build_array(jsonb_build_object('tipo', p_tipo, 'hora', v_hora, 'equipo', 'Personal operativo (sin máquina)', 'equipoId', null, 'horometro', null, 'origen', 'telegram')));

  if v_datos ? p_colaborador then
    v_datos := jsonb_set(v_datos, array[p_colaborador, v_dia], v_reg);
  else
    v_datos := v_datos || jsonb_build_object(p_colaborador, jsonb_build_object(v_dia, v_reg));
  end if;
  update public.asistencias_qr set data = v_datos, updated_at = now() where id = v_clave;

  return jsonb_build_object('ok', true, 'nombre', v_col.data->>'nombre', 'tipo', p_tipo, 'hora', v_hora,
                            'fecha', to_char(v_fecha, 'DD/MM/YYYY'));
end;
$$;

-- la foto: ahora también acepta la del lugar de trabajo (personal operativo)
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
  if p_tipo not in ('fotoHoroInicial', 'fotoHoroFinal', 'fotoLugarInicial', 'fotoLugarFinal') then
    return jsonb_build_object('ok', false, 'error', 'Archivo no válido.');
  end if;
  if coalesce(p_contenido, '') !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' or length(p_contenido) > 1500000 then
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

-- solo el servidor del bot (llave secreta) las puede usar
revoke all on function public.bot_marcar_personal(text, text) from public, anon, authenticated;
revoke all on function public.bot_guardar_foto(text, text, text) from public, anon, authenticated;
grant execute on function public.bot_marcar_personal(text, text) to service_role;
grant execute on function public.bot_guardar_foto(text, text, text) to service_role;
