# Apuntes de Academy · Bloque 2: estudiar con la hoja, no solo leerla

Encima de cada hoja hay un selector con tres modos. La hoja (el `.md`) no cambia: cada modo solo enseña una parte.

| Modo | Qué se ve | Para qué |
|---|---|---|
| **Leer** | La hoja entera, como en el bloque 1 | Las dos lecturas del principio |
| **Esquema en frío** | Solo los títulos `##` (y debajo sus `###`); cada apartado tiene «Mostrar» | El esquema sin mirar de 2-3 minutos antes de cada sesión |
| **Solo ★** | Los apartados con ★ y los recuadros `> [!EXAMEN]` | El repaso del día antes del examen |

## La pieza de lógica: `sectionsOf` (en `study/format.ts`)

Parte la hoja por sus títulos `##`:

1. Recorre la hoja línea a línea.
2. Cada `## Título` abre una sección nueva. Lo que hay antes del primer `##` es la **sección 0**, sin título.
3. Los `###` **no** abren sección: se quedan dentro de su `##`.
4. Dentro de un bloque ``` nada cuenta como título (un `## …` dentro de un ejemplo de código no parte la hoja).
5. Cada sección dice si su título lleva ★ (`star`).

Con eso:

- **Esquema en frío** enseña el título de cada sección con `##` y los `###` de su cuerpo. «Mostrar» dibuja esa sección entera (con su «Compruébalo» interactivo). Cuando están todas abiertas, pregunta «¿Cuántos apartados recordabas?» (botones 0…N).
- **Solo ★** usa `starOnly`: un `##` con ★ entra entero; de los demás `##` entran sus `###` con ★ y sus recuadros `[!EXAMEN]`, bajo el título del `##`; de la sección 0 solo los recuadros `[!EXAMEN]`. Si no queda nada, el modo sale desactivado con «Esta hoja no marca nada con ★».

## Qué se guarda

- El modo elegido, por hoja, en este navegador (`localStorage`). Si el navegador no deja guardar, se abre en «Leer» y ya está.
- La respuesta a «¿Cuántos apartados recordabas?» también se queda **solo en este navegador**, para enseñar «La última vez recordabas X de N». No va a Supabase.

**Pendiente (no hecho):** guardar esas respuestas en una tabla `study_page_recalls` (fecha, hoja, recordados, total) con un SQL 11 (el 09 es el de las imágenes), para que Estadísticas lo muestre. Se dejó fuera porque sin la pantalla de Estadísticas no aporta nada y obliga a ejecutar otro SQL.
