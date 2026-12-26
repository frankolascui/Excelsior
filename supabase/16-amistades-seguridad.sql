-- Excelsior · 16 · Seguridad de las amistades
-- Antes, quien recibía una solicitud podía cambiar también quién la había enviado. Con dos cuentas, alguien podía
-- fabricar una amistad «aceptada» con cualquier jugador y meterlo en un grupo de estudio sin su permiso.
-- Ahora, al aceptar una solicitud solo puede cambiar su estado. Enviar, aceptar, rechazar y borrar siguen igual.
-- No borra ni cambia ninguna amistad. No hace falta actualizar la app. Se puede ejecutar dos veces.
--
-- Va después de docs/supabase-amigos.sql.
-- Cómo: Supabase → SQL Editor → pega este archivo → Run. Al final debe salir «hecho».

revoke update on public.friendships from anon, authenticated;
grant update (status) on public.friendships to authenticated;

select case
  when has_column_privilege('authenticated', 'public.friendships', 'status', 'UPDATE')
   and not has_column_privilege('authenticated', 'public.friendships', 'requester', 'UPDATE')
   and not has_column_privilege('authenticated', 'public.friendships', 'addressee', 'UPDATE')
   and not has_any_column_privilege('anon', 'public.friendships', 'UPDATE')
  then 'hecho' else 'FALTA: avisa a Claude' end as amistades;
