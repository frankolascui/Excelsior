-- Excelsior Academy · 14 · Seguridad de los grupos de estudio
-- Va después de docs/supabase-grupos-estudio.sql (necesita sus tablas). No borra datos. Se puede ejecutar dos veces.
--
-- 1. Si el propietario baja a un editor a lector, el enlace de editor cambia solo: esa persona ya no puede
--    volver a ser editora con el enlace antiguo. Si el propietario quita a alguien, cambian los dos enlaces:
--    no puede volver a entrar con el que tenía. (Quien sale por su cuenta no cambia nada.)
-- 2. «Cambiar papel» solo deja cambiar el papel: nadie puede cambiar a quién pertenece una fila ni moverla de grupo.
--
-- Cómo: Supabase → SQL Editor → pega este archivo → Run.

-- ---------- 1. Enlaces nuevos al bajar de papel o quitar a alguien ----------
create or replace function public.study_group_rotate_links() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if old.role = 'editor' and new.role = 'reader' then
      update study_group_links set token = replace(gen_random_uuid()::text, '-', ''), created_at = now()
        where group_id = old.group_id and role = 'editor';
    end if;
    return new;
  end if;
  -- DELETE: solo si lo quita otro (el propietario); salir por tu cuenta no cambia los enlaces.
  if auth.uid() is distinct from old.user_id then
    update study_group_links set token = replace(gen_random_uuid()::text, '-', ''), created_at = now()
      where group_id = old.group_id;
  end if;
  return old;
end $$;
revoke execute on function public.study_group_rotate_links() from public, anon, authenticated;

drop trigger if exists study_group_rotate_links_upd on public.study_group_members;
create trigger study_group_rotate_links_upd after update of role on public.study_group_members
  for each row execute function public.study_group_rotate_links();
drop trigger if exists study_group_rotate_links_del on public.study_group_members;
create trigger study_group_rotate_links_del after delete on public.study_group_members
  for each row execute function public.study_group_rotate_links();

-- ---------- 2. «Cambiar papel» solo toca el papel ----------
revoke update on public.study_group_members from authenticated, anon;
grant update (role) on public.study_group_members to authenticated;
