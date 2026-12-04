-- ============================================================
-- MAQSISTEM · Tabla de Cargas de Magna (camioneta)
-- Ejecutar en Supabase → SQL Editor → pegar este archivo → Run.
-- No borra nada (se puede correr de nuevo sin problema).
-- Igual que diesel_cargas: solo usuarios con sesión la ven y la editan.
-- ============================================================

create table if not exists public.magna_cargas (id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
alter table public.magna_cargas enable row level security;
drop policy if exists "magna_cargas_all_auth" on public.magna_cargas;
create policy "magna_cargas_all_auth" on public.magna_cargas for all using (auth.uid() is not null) with check (auth.uid() is not null);
