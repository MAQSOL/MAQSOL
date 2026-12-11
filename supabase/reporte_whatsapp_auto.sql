-- ============================================================
-- MAQSISTEM · Aviso AUTOMÁTICO por WhatsApp de cada Reporte de Operación
-- Correr DESPUÉS de asistencia_qr_reporte_operacion.sql. Se puede correr de nuevo.
--
-- Cuando un operador guarda su reporte desde el QR, el servidor manda solo un WhatsApp
-- con el resumen (folio, operador, equipo, horas, horómetro, diésel, fallas…) a los números
-- que pongas abajo. Usa CallMeBot (gratis, para avisos a tu propio WhatsApp).
--
-- ANTES DE CORRERLO (una sola vez, desde tu celular):
--   1) Guarda en tus contactos el número de CallMeBot que viene en https://www.callmebot.com/blog/free-api-whatsapp-messages/
--   2) Mándale por WhatsApp:  I allow callmebot to send me messages
--   3) Te contesta con tu "apikey" (un número). Ponlo abajo con tu número (con 52, sin +).
-- ============================================================

-- para que la base pueda hacer llamadas a internet
create extension if not exists pg_net;

-- a quién avisar (no se puede leer desde la página; solo la usa el servidor)
create table if not exists public.avisos_whatsapp (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
alter table public.avisos_whatsapp enable row level security;

-- >>> PON AQUÍ TU NÚMERO Y TU APIKEY (puedes repetir el insert para avisar a más personas) <<<
-- insert into public.avisos_whatsapp (id, data) values
--   ('principal', jsonb_build_object('telefono', '52XXXXXXXXXX', 'apikey', 'TU_APIKEY', 'activo', true))
-- on conflict (id) do update set data = excluded.data, updated_at = now();

create or replace function public.avisar_reporte_whatsapp(p_reporte jsonb, p_nuevo boolean)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare
  r jsonb := coalesce(p_reporte, '{}'::jsonb);
  v_txt text;
  v_dest record;
  v_causa text := case r->>'causaFuera' when 'falla' then 'Falla mecánica' when 'internos' then 'Problemas internos' when 'admon' then 'Problemas admón.' else '' end;
begin
  v_txt := concat_ws(E'\n',
    case when p_nuevo then '*REPORTE DE OPERACIÓN ' else '*REPORTE ACTUALIZADO ' end || coalesce(r->>'folio', '') || '*',
    coalesce(r->>'fecha', '') || ' · ' || coalesce(r->>'operador', ''),
    'Equipo: ' || coalesce(r->>'equipo', ''),
    case when coalesce(r->>'cliente', '') <> '' or coalesce(r->>'obra', '') <> ''
         then 'Cliente: ' || coalesce(nullif(r->>'cliente', ''), '—') || ' · Obra: ' || coalesce(nullif(r->>'obra', ''), '—') end,
    'Jornada: ' || coalesce(nullif(r->>'inicioTrabajos', ''), '—') || ' a ' || coalesce(nullif(r->>'finJornada', ''), '—')
      || case when coalesce(r->>'comidaInicio', '') <> '' then ' · comida ' || (r->>'comidaInicio') || '-' || (r->>'comidaFin') else ' · sin comida' end,
    'Horas trabajadas: ' || coalesce(nullif(r->>'horasTrabajadas', ''), '—')
      || case when coalesce(r->>'tiempoExtra', '') not in ('', '0') then ' · extra ' || (r->>'tiempoExtra') else '' end,
    'Horómetro: ' || coalesce(nullif(r->>'horometroInicial', ''), '—') || ' → ' || coalesce(nullif(r->>'horometroFinal', ''), '—'),
    case when (r->>'fueraServicio') = 'true' then '*Fuera de servicio:* ' || coalesce(r->>'horasFuera', '') || ' h'
         || case when v_causa <> '' then ' · ' || v_causa else '' end
         || case when coalesce(r->>'motivoFuera', '') <> '' then ' · ' || (r->>'motivoFuera') else '' end end,
    case when (r->>'diesel') = 'true' then '*Diésel:* ' || coalesce(r->>'litros', '') || ' L'
         || case when coalesce(r->>'horometroDiesel', '') <> '' then ' · horómetro ' || (r->>'horometroDiesel') else '' end
         || ' · cargó ' || coalesce(r->>'cargoDiesel', '') end,
    case when (r->>'servicioMecanico') = 'true' then '*Servicio mecánico:* ' || coalesce(r->>'fallaReportada', '') || ' → ' || coalesce(r->>'solucion', '')
         || case when coalesce(r->>'realizoServicio', '') <> '' then ' · lo hizo ' || (r->>'realizoServicio') else '' end end,
    case when coalesce(r->>'trabajos', '') <> '' then 'Trabajos: ' || left(r->>'trabajos', 300) end,
    case when coalesce(r->>'observaciones', '') <> '' then 'Observaciones: ' || left(r->>'observaciones', 300) end,
    'Fotos y firmas: ' || coalesce((select string_agg(case x when 'fotoHoroInicial' then 'foto horómetro inicial' when 'fotoHoroFinal' then 'foto horómetro final'
      when 'firmaOperador' then 'firma operador' when 'firmaSupervisor' then 'firma supervisor' when 'firmaCliente' then 'firma cliente' else x end, ', ')
      from jsonb_array_elements_text(coalesce(r->'archivos', '[]'::jsonb)) x), 'ninguna'),
    'Ver completo en MAQSISTEM → Asistencias');

  for v_dest in select data from public.avisos_whatsapp where coalesce(data->>'activo', 'true') = 'true' loop
    if coalesce(v_dest.data->>'telefono', '') ~ '^[0-9]{10,15}$' and coalesce(v_dest.data->>'apikey', '') <> '' then
      perform net.http_get(
        url := 'https://api.callmebot.com/whatsapp.php',
        params := jsonb_build_object('phone', v_dest.data->>'telefono', 'text', left(v_txt, 1500), 'apikey', v_dest.data->>'apikey'));
    end if;
  end loop;
end;
$$;
revoke all on function public.avisar_reporte_whatsapp(jsonb, boolean) from public;

notify pgrst, 'reload schema';
