# Deep Work (con Academy)

[Volver al índice](README.md)

Deep Work tiene dos pestañas: **Foco** (el temporizador) y **Academy** (estudio: apuntes, tarjetas y exámenes). Academy era una web aparte y entró en la app con la V3.0; la web antigua de Academy está cerrada.

## Objetivo (Nicolas: «más o menos bien», ampliado)

Medir y proteger el tiempo de foco real, incluido el estudio, para que cada minuto de trabajo profundo cuente y se vea cuánto rinde de verdad.

- **Para qué existe:** las misiones se hacen aquí. Es donde el plan se convierte en horas reales de trabajo.
- **Cómo encaja:** una sesión puede ir unida a una misión (y por tanto a un reino) o ser libre. Academy es la parte de estudio: repasar, hacer simulacros y preparar exámenes también es Deep Work.
- **Señal de que cumple:** sabes cuántas horas de foco real haces y cuántas son productivas, no solo cuánto tiempo estuviste sentado.

## Hecho: Foco (publicado, hasta la V3.5)

**Sesiones**
- Cronómetro libre o Pomodoro 50/10 y 90/30, con descanso automático.
- Empezar desde una misión (desde Hoy o Misiones) o con «¿Qué vas a hacer en esta sesión?» (opcional).
- Cada minuto de foco da XP, sin tope diario. Sube Voluntad y, según lo que hagas, Sabiduría (teoría) o Maestría (práctica). Se deduce del texto o de la misión.
- Al terminar: pregunta si te distrajiste y cuánto; esos minutos se restan del foco.
- Valoración al terminar (ventana que salta): rendimiento, sentido y mentalidad. Calcula las horas productivas con la fórmula del curso. No da XP.
- «Sesiones de hoy» con el total y las horas productivas de los últimos 7 días.
- Corregir una sesión que se quedó encendida: solo se puede quitar tiempo, no añadir.

**Sonido de fondo**
- Grabaciones reales (lluvia, océano, hoguera, bosque, ruido blanco) o sonidos sintetizados sin internet (incluida «Calma»).
- Plegado en un botón redondo pequeño que no tapa la pantalla.

## Hecho: Academy (publicado, hasta la V3.5)

**Estantería y apuntes**
- Estantería de asignaturas con temas y hojas de apuntes en Markdown, con fórmulas.
- Importar mazos de Anki.

**Tarjetas y repaso**
- Repaso espaciado FSRS, ajustable a tu memoria con tu historial.
- Repaso por tandas de 8 tarjetas, con resumen al acabar cada una.
- Botones «Otra vez» (vuelve en 1 min) y «Difícil» (10 min) en tarjetas nuevas; «Cambiar la anterior» (tecla Z).
- Borrar tarjeta desde el repaso o al editarla.
- Bandeja de revisión: lo que pegas o importas entra como borrador hasta que lo apruebas. Avisa de duplicadas y respuestas largas.
- Minutos al día para Academy: estima cuánto te espera, frena las nuevas si no caben. Los repasos que tocan nunca se esconden.
- Pausa o vacaciones de las tarjetas: la racha no se rompe y las fechas de repaso se mueven.
- Repasar cuenta como foco de estudio (1 XP por minuto) y vaciar la cola del día da un bonus.

**Exámenes**
- Fechas de examen y simulacros. El repaso final empieza 7 días antes y se reparte día a día.
- El tiempo de un simulacro hecho en la app cuenta como Deep Work de estudio.
- Los exámenes salen en el calendario, en Hoy y en los avisos.

**Estadísticas**
- Retención real y retención estimada por FSRS.

## Publicado en la V3.7 (30 de noviembre de 2026)

- **Plan de examen nuevo**: reparte simulacros según los días que faltan (por ejemplo D-10, D-4 y D-1), días de fallos si la nota es baja y sin tarjetas nuevas los 2 últimos días. Bloque de tiempo en el calendario desde cada día del plan.
- **Grupos de estudio**: compartir una asignatura entera con amigos, con papeles de lector o editor y enlaces de invitación. El lector puede copiarla a su estantería. Máximo 30 personas.
- **Apuntes más visuales** (siempre en Markdown): «Compruébalo» interactivo con su solución, recuadros con tipo (Imagina, Examen, Modelo, Ojo, Corrección, Currículo), subrayado, ★ de examen, esquemas y diagramas Mermaid.
- Modos de lectura: Leer, Esquema en frío y Solo ★.
- Reimportar un .md con el mismo título actualiza la hoja y permite volver a la versión anterior.

## Hecho en la vista previa (sin publicar)

Nada por ahora.

## Retirado

- Tipos fijos de sesión (Estudio, Programación, Edición): ahora se deduce del texto.
- Pomodoro 25/5: no se usa, solo 50/10 y 90/30.
- Botón «Me distraje» durante la sesión: ahora se pregunta al terminar.

## Por aclarar

- **Grupos de estudio**: falta que Nicolas ejecute `docs/supabase-grupos-estudio.sql` en Supabase. Además, la revisión del 27 de noviembre vio un fallo de seguridad en ese SQL (la regla para cambiar papeles deja cambiar todas las columnas). No consta que se haya corregido.
- **Apuntes**: falta que Nicolas ejecute `supabase/08-hojas-version.sql` para «volver a la versión anterior». La PR #5 de los apuntes está abierta.
- La revisión del 27 de noviembre vio que «Sesión libre» no tiene un botón visible y que el panel de sonido sale dos veces. No se ha tocado.

## Lo que queda por hacer

Pendiente de rellenar en el siguiente paso.
