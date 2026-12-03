# Academy · Ejercicios y pizarra para escribir

Pestaña **Ejercicios** en cada tema, junto a Hojas y Tarjetas (solo en tus asignaturas; no se comparte con los grupos).

- Una hoja de ejercicios es un `.md`. Las preguntas son una lista numerada (`1. …`) o títulos `## Ejercicio 1` (también `Problema`, `Pregunta`, `Actividad`, `### 3. …`). Si al final hay `## Soluciones` con los mismos números, cada pregunta tiene «Ver solución» y la sección desaparece. Lógica en `study/exercises.ts` (`splitExercises`), con pruebas.
- Como un simulacro, pero **sin reloj ni panel de respuestas**: en cada pregunta marcas **Bien** o **Mal** (otra vez = quitar). Arriba sale el resumen y «Solo los fallados».
- **Otra vuelta** guarda la vuelta en el historial (máx. 30) y deja las marcas en blanco.
- Se guarda en Supabase, tabla `study_exercises` → hay que ejecutar **`supabase/10-ejercicios.sql`**.

## Pizarra para escribir (`ui/WriteBoard.tsx`)

Botón **Pizarra** dentro de una hoja de ejercicios: al lado en pantallas anchas, a pantalla completa en el móvil. Dedo, lápiz (con presión) o ratón; 5 colores, 3 grosores, goma (borra el trazo que toca; también el botón de borrar del lápiz), deshacer (Ctrl+Z), varias páginas, fondo oscuro o claro. Lo escrito se guarda **solo en ese dispositivo** (localStorage, por hoja de ejercicios), no en la nube.

## Pizarra libre (desde 2026-12-03 tarde)

La misma pizarra sale también en las hojas de apuntes (botón «Pizarra»). Es un lienzo sin bordes, como Figma: herramientas lápiz (P), goma (E), mano (H o espacio) y texto (T); rueda = mover, Ctrl + rueda o pellizco = ampliar; con lápiz, el dedo mueve el lienzo. Se abre en un panel a la derecha y la hoja le deja sitio; en el móvil, a pantalla completa. Se guarda en este dispositivo (`excelsior:pizarra:hoja:<id>` y `excelsior:pizarra:<id ejercicios>`).

# Material del tema (`ui/Material.tsx`, `ui/DocEditor.tsx`)

Pestaña **Material** (solo tus asignaturas): sube PDF, fotos, Word, PowerPoint o texto del profesor (bucket privado `study-material`, 25 MB por archivo) y escribe tus apuntes en un **documento tipo Docs** (TipTap 3.34.0; se guarda solo, HTML limpiado con DOMPurify). Los PDF se ven dentro de la app y las fotos con zoom. **Descargar todo (.zip)** junta los archivos y los documentos (en .md) para pasárselos a Claude. «Copiar a Hojas» convierte un documento en hoja. Hay que ejecutar **`supabase/11-material.sql`**.

# Geometría tipo GeoGebra

Los puntos libres se arrastran y todo lo que depende de ellos se recalcula. Opciones nuevas: `medida` (longitud de segmento, radio, ángulo en grados, área de polígono), `coordenadas` (en un punto) y `fijo` (punto que no se mueve). «Restaurar» vuelve a los datos de la hoja.

Diciembre: `a = deslizador(mín, máx, inicio, paso)` (barra encima del dibujo), `P = sobre(f, x)` (punto que corre por una curva, recta o círculo) y `tangente(f, P) medida` (tangente con su pendiente). Las fórmulas las calcula un analizador propio (`compileFormula` en study/geometry.ts), sin ejecutar código, y admiten `2x`, `3(x+1)` y los nombres de los deslizadores. La vista se mueve arrastrando el fondo; − + y Encuadrar. La cuadrícula es de cuadros iguales y suave.
