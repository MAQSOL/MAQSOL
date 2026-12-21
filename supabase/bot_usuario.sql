-- Bot de Telegram: el operador entra con su USUARIO y su NIP (los mismos del QR del equipo),
-- en lugar de compartir su número de teléfono. Se puede correr las veces que sea (no borra nada).
--
-- Cómo funciona: cuando entra bien, el bot liga su chat de Telegram con "col:<id del colaborador>"
-- y desde ahí bot_operador lo busca por ese id. Quien ya entró compartiendo su teléfono sigue igual.

-- revisa usuario + NIP (con el mismo bloqueo de 5 intentos del QR) y dice quién es
create or replace function public.bot_entrar_usuario(p_usuario text, p_nip text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_colaborador text;
  v_err text;
begin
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
  return jsonb_build_object('ok', true, 'id', v_colaborador,
    'nombre', (select coalesce(data->>'nombre', '') from public.colaboradores where id = v_colaborador));
end;
$$;

-- quién es (por su teléfono o por "col:<id>"), qué tiene asignado y cómo va su día de hoy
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
  if coalesce(p_tel, '') like 'col:%' then
    -- entró con usuario y NIP
    select id, data into v_col from public.colaboradores
     where id = substr(p_tel, 5) and coalesce(data->>'baja', '') <> 'true' and data->>'esOperador' = 'true';
    if v_col.id is null then return jsonb_build_object('ok', false, 'error', 'sin_registro'); end if;
  else
    if length(v_tel) <> 10 then
      return jsonb_build_object('ok', false, 'error', 'sin_registro');
    end if;
    select count(*) into v_n from public.colaboradores
     where public.bot_tel10(data->>'telefonoWA') = v_tel and coalesce(data->>'baja', '') <> 'true';
    if v_n = 0 then return jsonb_build_object('ok', false, 'error', 'sin_registro'); end if;
    if v_n > 1 then return jsonb_build_object('ok', false, 'error', 'repetido'); end if;
    select id, data into v_col from public.colaboradores
     where public.bot_tel10(data->>'telefonoWA') = v_tel and coalesce(data->>'baja', '') <> 'true';
  end if;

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

-- solo el servidor del bot (llave secreta) las puede usar
revoke all on function public.bot_entrar_usuario(text, text) from public, anon, authenticated;
revoke all on function public.bot_operador(text) from public, anon, authenticated;
grant execute on function public.bot_entrar_usuario(text, text) to service_role;
grant execute on function public.bot_operador(text) to service_role;
