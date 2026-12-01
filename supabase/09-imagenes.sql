-- Excelsior Academy · 09 · Imágenes de las hojas (fotos, láminas, capturas)
-- Crea el «cajón» privado study-images en Supabase Storage y sus reglas.
-- Cada imagen se guarda en  <dueño de la hoja>/<id de la hoja>/<nombre>  (p. ej. …/estomago.png).
--   · Subir, cambiar y borrar: solo en tu propia carpeta.
--   · Ver: tus imágenes y las de las hojas que puedes leer (también las de un grupo de estudio:
--     la regla mira si la hoja de esa carpeta es visible para ti con las reglas de study_pages).
-- No toca nada de lo que ya existe. Se puede ejecutar dos veces.
--
-- Cómo: Supabase → SQL Editor → pega este archivo → Run.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-images', 'study-images', false, 5242880,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'image/avif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "study-images ver" on storage.objects;
drop policy if exists "study-images subir" on storage.objects;
drop policy if exists "study-images cambiar" on storage.objects;
drop policy if exists "study-images borrar" on storage.objects;

create policy "study-images ver" on storage.objects for select to authenticated
  using (
    bucket_id = 'study-images'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from public.study_pages p where p.id::text = (storage.foldername(name))[2])
    )
  );

create policy "study-images subir" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'study-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.study_pages p where p.id::text = (storage.foldername(name))[2] and p.user_id = auth.uid())
  );

create policy "study-images cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'study-images' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'study-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "study-images borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'study-images' and (storage.foldername(name))[1] = auth.uid()::text);
