-- Excelsior Academy · 11 · Material de cada tema: archivos del profesor y tus apuntes tipo Docs
-- · Tabla study_materials: una fila por archivo subido (kind = 'file') o por documento escrito en la app (kind = 'doc').
-- · Cajón privado study-material en Storage: los archivos van en  <tu id>/<id del tema>/<nombre>.
-- Es solo tuyo: no se comparte con los grupos de estudio. No toca nada de lo que ya existe. Se puede ejecutar dos veces.
--
-- Cómo: Supabase → SQL Editor → pega este archivo → Run.

create table if not exists public.study_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id uuid not null references public.study_topics (id) on delete cascade,
  kind text not null check (kind in ('file', 'doc')),
  title text not null check (char_length(title) between 1 and 200),
  -- doc: el texto con formato (HTML limpio). file: vacío.
  content text not null default '' check (char_length(content) <= 500000),
  -- file: ruta en el cajón, tipo y tamaño.
  path text,
  mime text,
  size bigint,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists study_materials_topic on public.study_materials (topic_id, position);

alter table public.study_materials enable row level security;
drop policy if exists "material propio" on public.study_materials;
create policy "material propio" on public.study_materials for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.study_topics t join public.study_subjects s on s.id = t.subject_id
      where t.id = topic_id and s.user_id = auth.uid()
    )
    and (path is null or path like auth.uid()::text || '/%')
  );
grant select, insert, update, delete on public.study_materials to authenticated;

-- Cajón privado de 25 MB por archivo: PDF, imágenes, Word, PowerPoint y texto.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-material', 'study-material', false, 26214400, array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint',
  'text/plain', 'text/markdown'
])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "study-material ver" on storage.objects;
drop policy if exists "study-material subir" on storage.objects;
drop policy if exists "study-material cambiar" on storage.objects;
drop policy if exists "study-material borrar" on storage.objects;
create policy "study-material ver" on storage.objects for select to authenticated
  using (bucket_id = 'study-material' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "study-material subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'study-material' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "study-material cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'study-material' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "study-material borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'study-material' and (storage.foldername(name))[1] = auth.uid()::text);
