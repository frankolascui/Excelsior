# Registro de Excelsior RPG

Registro del proyecto dividido por áreas. Para cada área: su objetivo, lo que ya está hecho y, más adelante, lo que queda por hacer.

Actualizado: 30 de noviembre de 2026.

## Cómo leerlo

- **Publicado**: está en la web (excelsiorapp.netlify.app). La última versión publicada es la **V3.5 «Reinos y desafío»** (23 de noviembre de 2026).
- **En la vista previa**: está hecho y se puede probar en GitHub Pages (frankolascui.github.io/Excelsior), pero aún no está publicado en la web.
- **Objetivo**: para qué existe el área, cómo encaja con las demás y cómo se nota que cumple. Reinos y Misiones los definió Nicolas el 30 de noviembre; el resto los dio por buenos y están ampliados.
- **Por aclarar**: cosas que no he podido confirmar en el código o que dependen de una decisión pendiente.
- **Lo que queda por hacer**: se rellena en el siguiente paso del registro.

## Principio de toda la app

Excelsior RPG organiza lo que hay que hacer. Debe usarse lo mínimo posible para conseguir la máxima productividad. Desde el 21 de noviembre de 2026 no se añaden funciones nuevas salvo que Nicolas las pida: solo se pule, con la regla «cuanto más simple, mejor para la vista».

## Áreas

Cómo se unen: **Reinos** (proyectos grandes) → **Misiones** (acciones pequeñas) → **Hoy** (qué hago ahora) → **Deep Work** (hacerlo). **Hábitos** sostienen la base diaria, **Arena** da retos cortos, **Amigos** y **Gremios** dan rendición de cuentas y **Personaje** muestra el progreso a largo plazo.

| Área | Objetivo | Archivo |
|---|---|---|
| Hoy | Saber en segundos qué hacer ahora, y revisar el día y la semana. | [hoy.md](hoy.md) |
| Reinos | Los proyectos grandes de la vida, la salud el primero; engloban las misiones (confirmado). | [reinos.md](reinos.md) |
| Misiones | Las acciones pequeñas que cumplen los proyectos y construyen los reinos (confirmado). | [misiones.md](misiones.md) |
| Hábitos | Sostener pocos hábitos hasta automatizarlos y pasar al siguiente. | [habitos.md](habitos.md) |
| Deep Work | Medir y proteger el tiempo de foco real, también el de estudio. | [deep-work.md](deep-work.md) |
| Arena | Retos con plazo que mantienen el ritmo, y premios reales. | [arena.md](arena.md) |
| Amigos | Rendir cuentas y compararse sano con gente cercana. | [amigos.md](amigos.md) |
| Gremios | Cumplir por el grupo en retos de equipo con amigos. | [gremios.md](gremios.md) |
| Personaje | Ver el progreso a largo plazo y las metas que lo guían. | [personaje.md](personaje.md) |

Academy (apuntes, tarjetas, exámenes) vive dentro de **Deep Work**. El Reino de la Salud (diario de sueño y entrenos) vive dentro de **Reinos**, y toca también Hoy y Hábitos.

## Lo que no es de ninguna de las nueve áreas

Esto existe y afecta a toda la app. No tiene archivo propio por ahora.

- **Cuenta y nube**: entrar con email y código, o como invitado (sin funciones online). La partida se guarda en la nube y se une sola entre dispositivos; solo pregunta si el mismo dato cambió distinto en los dos. Copia de rescate si la partida local se estropea. Borrar la cuenta desde Ajustes.
- **Ajustes**: temas de color (6 y uno propio), preferencias, exportar e importar la partida, novedades por versión, modo admin con partida de pruebas aparte.
- **Desbloqueo por nivel**: Reinos en el nivel 3, Arena y Gremios en el 5 (fundar un gremio, en el 10). Cada sección trae su tutorial al abrirse.
- **Hiperión**: el guía de la app (tutorial, crónica semanal, rituales, consejos de hábitos).
- **Economía**: XP con topes diarios (misiones 150 y hábitos 80, suben con el nivel; Deep Work sin tope), una moneda cada 7 XP, desgaste del 5 % del progreso del nivel por día desde el segundo día seguido sin actividad (nunca bajas de nivel).
- **Interfaz**: símbolos propios en vez de emojis, sonidos, animaciones, menú del móvil de 5 botones, controles propios (desplegables, fechas, horas), confirmación antes de borrar.
- **En la vista previa**: informe semanal para la IA en Ajustes, Historial (copiar o descargar cualquier semana en Markdown).

## Fuentes

Este registro sale del código de la rama de la vista previa (`claude/project-thread-nnbyg8`, que lleva todo lo de `main` más lo pendiente), de las novedades de cada versión (`src/news.ts`) y de la memoria del proyecto. Las cifras (XP, monedas, niveles) están comprobadas en el código.
