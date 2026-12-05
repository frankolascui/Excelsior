-- Excelsior Academy · 12 · Pizarras en la nube
-- Hasta ahora la pizarra de cada hoja (apuntes o ejercicios) se guardaba solo en el navegador.
-- Con esta tabla se guarda también en tu cuenta y la ves en todos tus dispositivos.
-- La app sube sola las pizarras que ya tienes en este dispositivo la primera vez: no se pierde nada.
-- Solo crea una tabla nueva: no borra ni cambia nada de lo que ya existe. Se puede ejecutar dos veces.
-- Las pizarras son solo tuyas: no se comparten con los grupos de estudio.
--
-- Va en el esquema public, junto al resto de tablas de Academy (study_*): así no hay que exponer
-- otro esquema en Settings → API.
--
-- Cómo: Supabase → SQL Editor → pega este archivo → Run.

create table if not exists public.study_boards (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Qué pizarra es: «hoja:<id de la hoja>» o «<id de la hoja de ejercicios>».
  key text not null check (char_length(key) between 1 and 120),
  -- { strokes: [...], texts: [...], shapes: [...] } · coordenadas del lienzo
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  -- Hace de versión: la app solo sobrescribe si nadie la cambió desde que la leyó.
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- Tope de tamaño: unos 4 MB por pizarra (el navegador guardaba 2 MB como mucho).
alter table public.study_boards drop constraint if exists study_boards_size;
alter table public.study_boards add constraint study_boards_size check (pg_column_size(data) <= 4000000);

alter table public.study_boards enable row level security;

drop policy if exists "pizarras propias" on public.study_boards;
create policy "pizarras propias" on public.study_boards for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.study_boards to authenticated;
