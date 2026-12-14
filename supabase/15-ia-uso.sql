-- Excelsior Academy · 15 · Límite diario de la IA (Gemini): 1 apunte y 1 mazo por día
-- Una fila por usuario, día y tipo. Solo la Edge Function «gemini-cards» la escribe (con la clave de servicio);
-- el navegador no puede leerla ni cambiarla. No toca nada de lo que ya existe. Se puede ejecutar dos veces.
--
-- Cómo: Supabase → SQL Editor → pega este archivo → Run.

create table if not exists public.study_ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('apunte', 'mazo')),
  created_at timestamptz not null default now(),
  primary key (user_id, day, kind)
);
alter table public.study_ai_usage enable row level security;
-- Sin políticas para usuarios: solo el servidor (service_role) entra.
