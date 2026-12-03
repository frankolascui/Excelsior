# Academy · Ejercicios y pizarra para escribir

Pestaña **Ejercicios** en cada tema, junto a Hojas y Tarjetas (solo en tus asignaturas; no se comparte con los grupos).

- Una hoja de ejercicios es un `.md`. Las preguntas son una lista numerada (`1. …`) o títulos `## Ejercicio 1` (también `Problema`, `Pregunta`, `Actividad`, `### 3. …`). Si al final hay `## Soluciones` con los mismos números, cada pregunta tiene «Ver solución» y la sección desaparece. Lógica en `study/exercises.ts` (`splitExercises`), con pruebas.
- Como un simulacro, pero **sin reloj ni panel de respuestas**: en cada pregunta marcas **Bien** o **Mal** (otra vez = quitar). Arriba sale el resumen y «Solo los fallados».
- **Otra vuelta** guarda la vuelta en el historial (máx. 30) y deja las marcas en blanco.
- Se guarda en Supabase, tabla `study_exercises` → hay que ejecutar **`supabase/10-ejercicios.sql`**.

## Pizarra para escribir (`ui/WriteBoard.tsx`)

Botón **Pizarra** dentro de una hoja de ejercicios: al lado en pantallas anchas, a pantalla completa en el móvil. Dedo, lápiz (con presión) o ratón; 5 colores, 3 grosores, goma (borra el trazo que toca; también el botón de borrar del lápiz), deshacer (Ctrl+Z), varias páginas, fondo oscuro o claro. Lo escrito se guarda **solo en ese dispositivo** (localStorage, por hoja de ejercicios), no en la nube.
