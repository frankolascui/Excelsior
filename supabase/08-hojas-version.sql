-- Excelsior Academy · 08 · Volver a la versión anterior de una hoja
-- Al volver a importar un .md con el mismo título, la app actualiza la hoja que ya tenías
-- y guarda aquí lo que había antes, para poder deshacerlo desde el menú ⋯ de la hoja.
-- Solo añade una columna: no borra ni cambia nada de lo que ya existe. Se puede ejecutar dos veces.
--
-- Cómo: Supabase → SQL Editor → pega este archivo → Run.
-- Si no lo ejecutas, la app actualiza igual al reimportar, pero sin la opción de deshacer.

alter table public.study_pages add column if not exists prev_content text;
