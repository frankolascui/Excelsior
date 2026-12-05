-- Excelsior Academy · 10 · Ejercicios por tema
-- Una hoja de ejercicios es un .md con preguntas numeradas. De cada pregunta solo se guarda
-- si la acertaste o la fallaste (marks) y el historial de vueltas (attempts). Sin reloj ni respuestas.
-- Solo crea una tabla nueva: no borra ni cambia nada de lo que ya existe. Se puede ejecutar dos veces.
-- Los ejercicios son solo tuyos: no se comparten con los grupos de estudio.
--
-- Cómo: Supabase → SQL Editor → pega este archivo → Run.

create table if not exists public.study_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id uuid not null references public.study_topics (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  content text not null default '' check (char_length(content) <= 200000),
  -- { "3": "ok", "4": "fail" } · clave = número de la pregunta
  marks jsonb not null default '{}'::jsonb check (jsonb_typeof(marks) = 'object'),
  -- [{ "at": "...", "ok": 7, "fail": 3, "total": 10 }] · últimas 30 vueltas
  attempts jsonb not null default '[]'::jsonb check (jsonb_typeof(attempts) = 'array'),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists study_exercises_topic on public.study_exercises (topic_id, position);

alter table public.study_exercises enable row level security;

drop policy if exists "ejercicios propios" on public.study_exercises;
create policy "ejercicios propios" on public.study_exercises for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    -- solo en temas de asignaturas tuyas
    and exists (
      select 1 from public.study_topics t join public.study_subjects s on s.id = t.subject_id
      where t.id = topic_id and s.user_id = auth.uid()
    )
  );

grant select, insert, update, delete on public.study_exercises to authenticated;
