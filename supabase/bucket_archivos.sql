-- Bucket "archivos": reportes firmados de mantenimiento, sección Archivos y guardado automático.
-- Privado: los archivos se ven con enlace firmado temporal; solo usuarios con sesión.
-- Se puede correr varias veces sin problema.
insert into storage.buckets (id, name, public, file_size_limit)
values ('archivos', 'archivos', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "archivos_select" on storage.objects;
create policy "archivos_select" on storage.objects for select using (bucket_id = 'archivos' and auth.uid() is not null);
drop policy if exists "archivos_insert" on storage.objects;
create policy "archivos_insert" on storage.objects for insert with check (bucket_id = 'archivos' and auth.uid() is not null);
drop policy if exists "archivos_update" on storage.objects;
create policy "archivos_update" on storage.objects for update using (bucket_id = 'archivos' and auth.uid() is not null);
drop policy if exists "archivos_delete" on storage.objects;
create policy "archivos_delete" on storage.objects for delete using (bucket_id = 'archivos' and auth.uid() is not null);
