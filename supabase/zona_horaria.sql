-- Hora de SU zona: los que trabajan en otro estado (ej. hora del centro, una hora menos que Cancún)
-- registran su entrada y salida con la hora de su zona, que la app toma del celular.
-- El servidor calcula la hora en esa zona (no se confía en el reloj del celular) y la manda en p_hora.
-- El día de la semana se sigue contando con la fecha de Cancún (igual que bot_operador).
-- Se puede correr varias veces. No borra nada.

-- operador de maquinaria (con horómetro)
create or replace function public.bot_marcar_zona(p_colaborador text, p_tipo text, p_horometro text, p_hora text,
                                                  p_zona text, p_sin_senal boolean default false, p_origen text default 'app')
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_zona text := case when exists (select 1 from pg_timezone_names where name = p_zona) then p_zona else 'America/Cancun' end;
  v_local timestamp := (now() at time zone v_zona);
  v_fecha date := (now() at time zone 'America/Cancun')::date;
  v_llego text := to_char(v_local, 'HH24:MI');
  v_eq_id text;
  v_eq record;
  v_col record;
  v_lunes date;
  v_clave text;
  v_dia text;
  v_datos jsonb;
  v_reg jsonb;
  v_equipo text;
  v_horo text := nullif(trim(coalesce(p_horometro, '')), '');
  v_marca jsonb;
begin
  if p_tipo not in ('entrada', 'salida') then
    return jsonb_build_object('ok', false, 'error', 'Tipo no válido');
  end if;
  if coalesce(p_hora, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return jsonb_build_object('ok', false, 'error', 'Hora no válida.');
  end if;

  select c.data->'asignacionQR'->>'equipoId' into v_eq_id from public.colaboradores c where c.id = p_colaborador;
  select id, data into v_eq from public.equipos_internos where id = v_eq_id;
  if v_eq.id is null then
    return jsonb_build_object('ok', false, 'error', 'sin_maquina');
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

  if coalesce(v_reg->>p_tipo, '') <> '' then
    return jsonb_build_object('ok', false, 'error', 'Ya estaba marcada tu ' || p_tipo || ' de hoy a las ' || (v_reg->>p_tipo) || '.');
  end if;
  if p_tipo = 'salida' and coalesce(v_reg->>'entrada', '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Primero marca tu entrada.');
  end if;
  if p_tipo = 'salida' and p_hora < (v_reg->>'entrada') then
    return jsonb_build_object('ok', false, 'error', 'La hora de salida (' || p_hora || ') es antes que la de entrada (' || (v_reg->>'entrada') || ').');
  end if;

  v_marca := jsonb_build_object('tipo', p_tipo, 'hora', p_hora, 'equipo', v_equipo, 'equipoId', v_eq.id,
                                'horometro', v_horo, 'origen', coalesce(nullif(p_origen, ''), 'app'), 'zona', v_zona);
  if p_sin_senal then v_marca := v_marca || jsonb_build_object('sinSenal', true, 'llego', v_llego); end if;
  v_reg := (v_reg - 'confirmado' - 'confirmadoEn') || jsonb_build_object(p_tipo, p_hora);
  v_reg := jsonb_set(v_reg, '{marcas}', coalesce(v_reg->'marcas', '[]'::jsonb) || jsonb_build_array(v_marca));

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

  return jsonb_build_object('ok', true, 'nombre', v_col.data->>'nombre', 'tipo', p_tipo, 'hora', p_hora, 'llego', v_llego,
                            'fecha', to_char(v_fecha, 'DD/MM/YYYY'), 'equipo', v_equipo, 'zona', v_zona);
end;
$$;
revoke all on function public.bot_marcar_zona(text, text, text, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.bot_marcar_zona(text, text, text, text, text, boolean, text) to service_role;

-- personal operativo (sin máquina, con la foto de donde está)
create or replace function public.bot_marcar_personal_zona(p_colaborador text, p_tipo text, p_hora text,
                                                           p_zona text, p_sin_senal boolean default false, p_origen text default 'telegram')
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_zona text := case when exists (select 1 from pg_timezone_names where name = p_zona) then p_zona else 'America/Cancun' end;
  v_local timestamp := (now() at time zone v_zona);
  v_fecha date := (now() at time zone 'America/Cancun')::date;
  v_llego text := to_char(v_local, 'HH24:MI');
  v_col record;
  v_lunes date;
  v_clave text;
  v_dia text;
  v_datos jsonb;
  v_reg jsonb;
  v_marca jsonb;
begin
  if p_tipo not in ('entrada', 'salida') then
    return jsonb_build_object('ok', false, 'error', 'Tipo no válido');
  end if;
  if coalesce(p_hora, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return jsonb_build_object('ok', false, 'error', 'Hora no válida.');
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

  v_marca := jsonb_build_object('tipo', p_tipo, 'hora', p_hora, 'equipo', 'Personal operativo (sin máquina)', 'equipoId', null,
                                'horometro', null, 'origen', coalesce(nullif(p_origen, ''), 'telegram'), 'zona', v_zona);
  if p_sin_senal then v_marca := v_marca || jsonb_build_object('sinSenal', true, 'llego', v_llego); end if;
  v_reg := (v_reg - 'confirmado' - 'confirmadoEn') || jsonb_build_object(p_tipo, p_hora);
  v_reg := jsonb_set(v_reg, '{marcas}', coalesce(v_reg->'marcas', '[]'::jsonb) || jsonb_build_array(v_marca));

  if v_datos ? p_colaborador then
    v_datos := jsonb_set(v_datos, array[p_colaborador, v_dia], v_reg);
  else
    v_datos := v_datos || jsonb_build_object(p_colaborador, jsonb_build_object(v_dia, v_reg));
  end if;
  update public.asistencias_qr set data = v_datos, updated_at = now() where id = v_clave;

  return jsonb_build_object('ok', true, 'nombre', v_col.data->>'nombre', 'tipo', p_tipo, 'hora', p_hora, 'llego', v_llego,
                            'fecha', to_char(v_fecha, 'DD/MM/YYYY'), 'zona', v_zona);
end;
$$;
revoke all on function public.bot_marcar_personal_zona(text, text, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.bot_marcar_personal_zona(text, text, text, text, boolean, text) to service_role;
