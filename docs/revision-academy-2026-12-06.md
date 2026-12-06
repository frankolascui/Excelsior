# Revisión de Academy, 6 dic 2026 (main ea79e26) — detalle técnico para el hilo de construcción
Resumen para Nicolas: https://claude.ai/artifact/9zgKJ4nT7BSyDUbQgALJRp
Comprobados a mano por Opus: A1, A3, B10, B11. El resto viene de revisores (leer código): verifica antes de arreglar.
No tocar intervalos FSRS (srs.ts learning steps). Un test por arreglo.

## A. Pérdida de datos
A1 DocEditor.tsx MAX_IMG=900_000 vs supabase/11-material.sql check char_length(content)<=500000. Base64 ≈ 1,33×. Bajar MAX_IMG (~300 KB) y validar tamaño del HTML antes de guardar con mensaje claro (no subir el check sin Opus).
A2 DocEditor.tsx flush: catch pisa pending con html viejo; flush no serializado; sin pagehide/visibilitychange; updateMaterial (api.ts ~443) sin control de versión. Cola de un guardado, flush en pagehide (keepalive), update condicional por updated_at (Opus). Material.tsx: esperar flush antes de open/toSheet; reload() con cancelación por topicId.
A3 CardsPanel.tsx approve: act() traga el error y keepDrafts borra igual. act debe devolver ok; guarda de doble clic.
A4 ExamView.tsx patch (~33-37, 76-81) optimista sin rollback; Doing autosave (~113-118) cleanup sin flush y compara con exam.answers (usar ref de último guardado).
A5 Review.tsx: early pone due=now en memoria; history guarda esa copia y undoReview escribe due=now. Guardar el due original.
A6 PageView.tsx addImages (~95-111): setContent con content capturado antes de await → usar forma funcional.
A7 format.ts tidyText/indent: saltar vallas ```/~~~ y no reducir sangría de sublistas.
A8 api.ts shiftDueForPause (~387-398) + academy-app.tsx (~112-120): doble desplazamiento si se corta; upsert pisa repasos. RPC servidor due=due+interval y marcar shifted en la misma transacción (Opus, SQL nuevo).

## B. Funciona mal
B9 ya enviado: finalReview goteo, nuevas plan vs cola, sims viejos, "~N tarjetas".
B10 Review.tsx rate: becomesLeech(next.lapses) se cumple en Relearning sin subir lapses → exigir next.lapses > card.lapses.
B11 geometry.ts:188 y sketch.ts:~92: regex de comentarios corta en '#' del color. Comentario '#' solo al inicio o tras espacio y fuera de comillas.
B12 mode.css ~53/64-65: .acad-zoom (portal en body) sin invert para svg-box/geo-board no claros. Mermaid.tsx: theme según useMode y re-render.
B13 Figures.tsx StudyImage / Lamina PinImage: URL firmada 10 min sin onError → onError limpia caché de imageUrl y reintenta 1 vez.
B14 academy-app.tsx 127-131 + Groups.tsx: forgetLink en los catch y en "Ir a mi estantería"; rememberLink a useEffect.
B15 Stats.tsx racha con listReviewsSince(30) y sin saltar pausas.
B16 academy-exams-cloud.ts pull vs create/push (contador de generación); ExamView no llama studyBridge.onSims tras entregar → efecto misión→sim reescribe finished_at y puede reintentar sin tope (Opus).
B17 ExamDates.tsx: useEffect sin `level` en deps; ejercicios: combinar marcas actuales + última vuelta y filtrar claves huérfanas.

## C. Seguridad (Opus, SQL)
C18 study_group_join: enlace antiguo re-asciende reader→editor y deja volver a expulsados. Rotar enlace al degradar/expulsar en servidor; no ascender por enlace.
C19 política "cambiar papel" sin restricción de columnas: revoke update + grant update(role) o trigger que impida cambiar user_id/group_id.

## D. Menores
stats.ts forecast y progress.ts trend: Math.floor con días de 23 h (DST marzo) → Math.round o Date.UTC.
exams.ts gradeFromCorrection sin \b antes de "nota"; timeLimitFromStatement solo primer match y no lee "1h30".
Review.tsx loadQueue: burySiblings después del cupo de nuevas; freshCount/estMin antes de enterrar.
Review.tsx caché excelsior:acad-today sin user id; Stats sin ensureParams().
images.ts: si no codifica WebP y el original es PNG, no pasar a JPEG.
Lamina.tsx ownerId: me → dueño de la hoja (getPage(pageId).user_id).
Binder.tsx importFiles: dos .md del mismo título pisan la misma hoja.
Geometry.tsx ValueTables Cell: onSet solo si cambió el texto.
callouts.ts remarkHighlight: exigir ==x== sin espacios dentro.
boardSync.ts: clave localStorage sin uid (cambio de cuenta borra pizarra).
groups.ts: update/delete sin .select() → denegado por RLS parece éxito.
Ojo con Opus: saveReview no atómico (api.ts ~267), carrera undo/rate, deletePageImages con carpeta del usuario actual.
