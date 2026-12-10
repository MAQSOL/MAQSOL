-- ============================================================
-- MAQSISTEM · Asistencia por QR: el operador corrige SU día de hoy y la oficina confirma
-- Ejecutar en Supabase → SQL Editor → pegar este archivo → Run.
-- No borra nada (se puede correr de nuevo sin problema). Requiere asistencia_qr.sql ya aplicado.
--
-- Cómo funciona:
--  * El operador, desde el QR del equipo, solo ve su día de hoy. Si se equivocó puede corregir
--    la hora de entrada y de salida de HOY (no puede ver ni tocar otros días).
--  * Cada corrección queda en el historial del día (marcas) con la hora original, para que la
--    oficina vea qué cambió.
--  * La oficina ve lo del QR en la pestaña Semanal y solo da "Confirmar" (pasa a la asistencia).
--    Si el operador marca o corrige después, el día vuelve a quedar pendiente de confirmar.
-- ============================================================

-- Marca entrada o salida (igual que antes, pero cualquier marca nueva deja el día pendiente de confirmar)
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

  if p_tipo = 'entrada' and coalesce(v_reg->>'entrada', '') <> '' then
    return jsonb_build_object('ok', false, 'error', 'Ya marcaste tu entrada hoy a las ' || (v_reg->>'entrada'), 'nombre', v_col.data->>'nombre');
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

-- El operador corrige la entrada y/o salida de HOY (solo hoy, y solo si ya marcó algo hoy).
-- p_entrada / p_salida: 'HH:MM' o '' (vacío = sin esa marca). Devuelve {ok, entrada, salida} o {ok:false, error}.
create or replace function public.corregir_asistencia_qr(p_token text, p_colaborador text, p_nip text, p_entrada text, p_salida text)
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
  v_ent text := trim(coalesce(p_entrada, ''));
  v_sal text := trim(coalesce(p_salida, ''));
  v_correcciones int;
begin
  if not exists (select 1 from public.equipos_internos
                 where p_token is not null and length(p_token) >= 16 and data->>'qrToken' = p_token) then
    return jsonb_build_object('ok', false, 'error', 'Código QR no válido');
  end if;
  v_err := public.revisar_nip_operador(p_colaborador, p_nip);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  if (v_ent <> '' and v_ent !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') or (v_sal <> '' and v_sal !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    return jsonb_build_object('ok', false, 'error', 'Escribe la hora como 07:30.');
  end if;
  if v_ent = '' and v_sal <> '' then
    return jsonb_build_object('ok', false, 'error', 'Pon también tu hora de entrada.');
  end if;
  if v_ent <> '' and v_sal <> '' and v_sal <= v_ent then
    return jsonb_build_object('ok', false, 'error', 'La salida tiene que ser después de la entrada.');
  end if;
  if v_ent > v_hora or v_sal > v_hora then
    return jsonb_build_object('ok', false, 'error', 'No puedes poner una hora que todavía no pasa (son las ' || v_hora || ').');
  end if;

  v_lunes := v_fecha - (extract(isodow from v_fecha)::int - 1);
  v_clave := extract(year from v_lunes)::int || '-S' || extract(week from v_lunes)::int;
  v_dia := (extract(isodow from v_fecha)::int - 1)::text;

  select data into v_datos from public.asistencias_qr where id = v_clave for update;
  v_reg := v_datos #> array[p_colaborador, v_dia];
  if v_reg is null then
    return jsonb_build_object('ok', false, 'error', 'Hoy todavía no marcas nada. Primero marca tu entrada.');
  end if;
  select count(*) into v_correcciones from jsonb_array_elements(coalesce(v_reg->'marcas', '[]'::jsonb)) m where m->>'tipo' = 'correccion';
  if v_correcciones >= 10 then
    return jsonb_build_object('ok', false, 'error', 'Ya corregiste muchas veces hoy. Avisa a la oficina de MAQSOL.');
  end if;

  v_reg := jsonb_set(v_reg, '{marcas}', coalesce(v_reg->'marcas', '[]'::jsonb) ||
    jsonb_build_array(jsonb_build_object('tipo', 'correccion', 'hora', v_hora,
      'entrada', v_ent, 'salida', v_sal,
      'antes', jsonb_build_object('entrada', coalesce(v_reg->>'entrada', ''), 'salida', coalesce(v_reg->>'salida', '')))));
  v_reg := (v_reg - 'confirmado' - 'confirmadoEn') || jsonb_build_object('entrada', v_ent, 'salida', v_sal, 'corregidoPorOperador', true);

  v_datos := jsonb_set(v_datos, array[p_colaborador, v_dia], v_reg);
  update public.asistencias_qr set data = v_datos, updated_at = now() where id = v_clave;

  return jsonb_build_object('ok', true, 'entrada', v_ent, 'salida', v_sal, 'fecha', to_char(v_fecha, 'DD/MM/YYYY'));
end;
$$;

revoke all on function public.marcar_asistencia_qr(text, text, text, text, text) from public;
grant execute on function public.marcar_asistencia_qr(text, text, text, text, text) to anon, authenticated;
revoke all on function public.corregir_asistencia_qr(text, text, text, text, text) from public;
grant execute on function public.corregir_asistencia_qr(text, text, text, text, text) to anon, authenticated;

-- que la API vea las funciones nuevas de inmediato
notify pgrst, 'reload schema';
