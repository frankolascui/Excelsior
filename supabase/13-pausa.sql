-- Excelsior Academy · 13 · Mover las fechas de repaso al terminar una pausa, una sola vez
-- Antes, la app movía las fechas tarjeta a tarjeta desde el navegador. Si se cortaba a mitad
-- (sin red, pestaña cerrada) o dos dispositivos lo hacían a la vez, algunas tarjetas se movían dos veces.
-- Ahora lo hace el servidor en una sola operación y apunta cada pausa ya aplicada: nunca se repite.
-- Solo crea una tabla y una función nuevas: no borra ni cambia nada de lo que ya existe. Se puede ejecutar dos veces.
--
-- Cómo: Supabase → SQL Editor → pega este archivo → Run.

-- Pausas ya aplicadas (una fila por pausa y usuario).
create table if not exists public.study_pause_shifts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  pause_id text not null check (char_length(pause_id) between 1 and 80),
  days int not null check (days between 1 and 366),
  cards int not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, pause_id)
);
alter table public.study_pause_shifts enable row level security;
drop policy if exists "pausas propias" on public.study_pause_shifts;
create policy "pausas propias" on public.study_pause_shifts for select to authenticated
  using (user_id = auth.uid());
grant select on public.study_pause_shifts to authenticated;

-- Mueve `p_days` días las fechas de repaso de tus tarjetas empezadas que no repasaste desde `p_since`.
-- Devuelve cuántas movió, o -1 si esa pausa ya se había aplicado (otro dispositivo u otra pestaña).
create or replace function public.study_shift_pause(p_pause_id text, p_since timestamptz, p_days int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then raise exception 'Sin sesión'; end if;
  if p_days < 1 or p_days > 366 then raise exception 'Días de pausa fuera de rango'; end if;
  insert into public.study_pause_shifts (user_id, pause_id, days) values (uid, p_pause_id, p_days)
    on conflict (user_id, pause_id) do nothing;
  if not found then return -1; end if;
  update public.study_cards
    set due = due + make_interval(days => p_days)
    where user_id = uid and state <> 0 and (last_review is null or last_review < p_since);
  get diagnostics n = row_count;
  update public.study_pause_shifts set cards = n where user_id = uid and pause_id = p_pause_id;
  return n;
end;
$$;
revoke all on function public.study_shift_pause(text, timestamptz, int) from public, anon;
grant execute on function public.study_shift_pause(text, timestamptz, int) to authenticated;
