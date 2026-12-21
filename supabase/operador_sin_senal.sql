-- App "Soy operador" SIN internet: el operador marca sin señal, el celular lo guarda y lo manda solo
-- cuando vuelve la señal. Queda la HORA DEL CELULAR (la de cuando tocó "Marcar"), señalada como
-- "sin señal" (con la hora en que de verdad llegó) para que la oficina la revise.
-- Solo se acepta del mismo día y nunca una hora "del futuro". Se puede correr las veces que sea (no borra nada).

create or replace function public.bot_marcar_hora(p_colaborador text, p_tipo text, p_horometro text, p_hora text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_eq_id text;
  v_eq record;
  v_col record;
  v_ahora timestamp := (now() at time zone 'America/Cancun');
  v_fecha date := v_ahora::date;
  v_llego text := to_char(v_ahora, 'HH24:MI');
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
  if coalesce(p_hora, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return jsonb_build_object('ok', false, 'error', 'Hora no válida.');
  end if;
  if p_hora > to_char(v_ahora + interval '5 minutes', 'HH24:MI') then
    return jsonb_build_object('ok', false, 'error', 'La hora del celular está adelantada. Revisa la hora de tu teléfono.');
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
  if p_tipo = 'salida' and coalesce(v_reg->>'entrada', '') <> '' and p_hora < (v_reg->>'entrada') then
    return jsonb_build_object('ok', false, 'error', 'La hora de salida (' || p_hora || ') es antes que la de entrada (' || (v_reg->>'entrada') || ').');
  end if;

  v_reg := (v_reg - 'confirmado' - 'confirmadoEn') || jsonb_build_object(p_tipo, p_hora);
  v_reg := jsonb_set(v_reg, '{marcas}', coalesce(v_reg->'marcas', '[]'::jsonb) ||
    jsonb_build_array(jsonb_build_object('tipo', p_tipo, 'hora', p_hora, 'equipo', v_equipo, 'equipoId', v_eq.id,
                                         'horometro', v_horo, 'origen', 'app', 'sinSenal', true, 'llego', v_llego)));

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
                            'fecha', to_char(v_fecha, 'DD/MM/YYYY'), 'equipo', v_equipo);
end;
$$;

-- solo el servidor (llave secreta) la puede usar
revoke all on function public.bot_marcar_hora(text, text, text, text) from public, anon, authenticated;
grant execute on function public.bot_marcar_hora(text, text, text, text) to service_role;
