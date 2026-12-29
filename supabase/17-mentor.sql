-- 17 · Mentor IA de Academy (función Pro).
-- Ejecutar una vez en Supabase → SQL Editor. Se puede repetir sin riesgo: no borra nada.
-- Las dos tablas solo las escribe la Edge Function `mentor` (service_role). El navegador nunca puede darse Pro a sí mismo.

-- Quién tiene Pro. Hoy se entra con contraseña (source = 'clave'); cuando haya pagos, el cobro escribirá aquí (source = 'pago').
create table if not exists public.pro_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  source text not null default 'clave' check (source in ('clave', 'pago', 'regalo')),
  granted_at timestamptz not null default now(),
  expires_at timestamptz -- null = no caduca
);
alter table public.pro_access enable row level security;
revoke all on public.pro_access from public, anon, authenticated;
grant all on public.pro_access to service_role;

-- Uso por día (día de Madrid): preguntas, correcciones e intentos de contraseña.
create table if not exists public.mentor_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('pregunta', 'correccion', 'clave')),
  n integer not null default 0 check (n >= 0),
  primary key (user_id, day, kind)
);
create index if not exists mentor_usage_day on public.mentor_usage (day, kind);
alter table public.mentor_usage enable row level security;
revoke all on public.mentor_usage from public, anon, authenticated;
grant all on public.mentor_usage to service_role;

-- Gasta un uso. Devuelve cuántos llevas hoy; -1 = llegaste a tu límite; -2 = se llegó al límite de toda la app.
create or replace function public.mentor_spend(p_user uuid, p_day date, p_kind text, p_max integer, p_max_all integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare mine integer; everyone integer;
begin
  perform pg_advisory_xact_lock(hashtext('mentor:' || p_day::text || ':' || p_kind)); -- dos a la vez no se saltan el límite
  select coalesce(max(u.n), 0) into mine from public.mentor_usage u where u.user_id = p_user and u.day = p_day and u.kind = p_kind;
  if mine >= p_max then return -1; end if;
  select coalesce(sum(u.n), 0) into everyone from public.mentor_usage u where u.day = p_day and u.kind = p_kind;
  if everyone >= p_max_all then return -2; end if;
  insert into public.mentor_usage as u (user_id, day, kind, n) values (p_user, p_day, p_kind, 1)
    on conflict (user_id, day, kind) do update set n = u.n + 1;
  return mine + 1;
end $$;

-- Devuelve un uso si la IA falló.
create or replace function public.mentor_refund(p_user uuid, p_day date, p_kind text)
returns void language sql security definer set search_path = '' as $$
  update public.mentor_usage set n = greatest(0, n - 1) where user_id = p_user and day = p_day and kind = p_kind;
$$;

revoke all on function public.mentor_spend(uuid, date, text, integer, integer) from public, anon, authenticated;
revoke all on function public.mentor_refund(uuid, date, text) from public, anon, authenticated;
grant execute on function public.mentor_spend(uuid, date, text, integer, integer) to service_role;
grant execute on function public.mentor_refund(uuid, date, text) to service_role;
