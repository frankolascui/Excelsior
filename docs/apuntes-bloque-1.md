# Apuntes de Academy · Bloque 1: que la hoja se lea mejor

Todo sigue siendo **Markdown normal**: el archivo `.md` se lee igual en cualquier editor. La app solo lo dibuja mejor. No se activa HTML crudo (`rehype-raw`), así que una hoja no puede meter scripts.

## 1. «Compruébalo» con su solución en el sitio (`study/checks.ts` → `splitChecks`)

La idea en una frase: **leer la hoja dos veces**. Primero se buscan las soluciones; después las preguntas, y a cada pregunta se le pega la solución con su mismo número.

1. **Buscar la sección de soluciones.** Es un título `##` o `###` que empieza por «Soluciones». Llega hasta el siguiente título del mismo nivel (o mayor) o hasta el final. Dentro, cada `17. texto` es la solución de la pregunta 17. Si la solución ocupa varias líneas (con sangría o tras una línea en blanco), también entran.
2. **Buscar los bloques de preguntas.** Un bloque empieza en una línea «Compruébalo» o «Comprueba» (en `**negrita**` o como `###`, con o sin «sin mirar» y «:», da igual mayúsculas o tilde) y sigue con una lista numerada. Los números pueden ser `17.` o `1.1.` (como en Dibujo Técnico): el número se guarda como texto, «17» o «1.1». Termina en la primera línea que ya no es de la lista.
3. **Unir.** Cada pregunta busca la solución con su número. Si un número sale dos veces (cada bloque empieza en 1), se reparten **en orden**: la primera pregunta 1 se lleva la primera solución 1.
4. **¿Se quita la sección del final?** Solo si **todas** las preguntas encontraron su solución. Si falta alguna, la sección se deja tal cual, para no perder nada. Cuando se quita, también se va la raya `---` que suele ir justo antes.
5. Lo que está dentro de bloques ``` no se mira nunca (podría ser un ejemplo de código).

El resultado son «trozos»: Markdown normal y bloques de preguntas. Para dibujar la hoja de una vez (y que el índice siga saltando bien a cada apartado), `withCheckSlots` deja en el sitio de cada bloque un hueco ```` ```compruebalo 0 ```` que la pantalla cambia por las preguntas interactivas.

En pantalla: «Ver solución» abre la respuesta en un recuadro verde; «Ver todas» abre las del bloque. «La sabía» / «No la sabía» pintan el número de verde o rojo **solo en esa visita**: no se guarda nada.

## 2. Recuadros con tipo (`study/callouts.ts` → `remarkCallouts`)

Un «plugin» de remark recibe la hoja ya leída como un árbol (párrafos, listas, recuadros…). Mira cada recuadro `>`: si su primer párrafo empieza por `[!TIPO]`, quita esa marca y le pone la clase `callout callout-tipo`. El CSS da el color; la pantalla añade el icono y el título.

| Marca | Título | Color |
|---|---|---|
| `> [!IMAGINA]` | Imagínalo así | morado (el de la asignatura) |
| `> [!EXAMEN]` | Esto cae en el examen | dorado |
| `> [!MODELO]` | Respuesta modelo | azul |
| `> [!OJO]` | Ojo, error típico | naranja |
| `> [!CORRECCION]` | Corrección de tus apuntes | rojo |
| `> [!CURRICULO]` | Currículo (puede entrar, confírmalo con tu profe) | gris |

Un `>` sin marca sigue como siempre (con bombilla). Los iconos son símbolos dibujados, no emojis (como en el resto de la app). En el editor, el botón «Recuadro ▾» mete la marca en el cursor (o mete en el recuadro las líneas que tengas elegidas).

## 3. Esquemas y diagramas

- Un bloque ``` **sin lenguaje** (o con `esquema`) se ve como esquema: fondo de la hoja, borde del color de la asignatura y letra monoespaciada (para que las flechas cuadren). Si es ancho, se desplaza de lado. Los bloques con lenguaje (`ts`, `py`…) siguen como código.
- Un bloque ```` ```mermaid ```` se dibuja como diagrama (`flowchart`, `mindmap`, `timeline`…). Mermaid pesa mucho, así que **solo se descarga cuando una hoja tiene un bloque mermaid**. Va en modo `strict` (no ejecuta nada de la hoja). Si el diagrama tiene un error, se ve el texto tal cual y una línea «Diagrama con error».

## 4. Subrayado y apartados de examen

- `==texto==` → subrayador dorado. El plugin busca la pareja de `==` dentro de un mismo párrafo, así funciona aunque dentro haya **negrita**. En el código no se toca.
- Un `##` o `###` con ★ quita la estrella y lleva a la derecha una insignia «★ Examen». El texto de la insignia lo pone el CSS, para que el enlace del índice no cambie.

## 5. Título repetido (`format.ts` → `stripLeadingTitle`)

Si la primera línea con contenido es `# X` y X es el título de la hoja (comparando sin mayúsculas, tildes ni signos), al leer no se muestra: la cabecera ya lo enseña. En el editor sí se ve.

## 6. Volver a importar = actualizar

Al importar un `.md`, su título (`titleFromMarkdown`) se compara con las hojas del mismo tema. Si coincide, se pregunta una vez: **Actualizar** o **Crear otra** (con varios archivos, una sola pregunta con la lista). Al actualizar, lo que había se guarda en la columna `prev_content`, y en la hoja aparece ⋯ › «Volver a la versión anterior» (que intercambia las dos versiones, así también se puede rehacer).

`prev_content` la crea **`supabase/08-hojas-version.sql`**. Si no se ha ejecutado, la app actualiza igual, pero avisa de que no se podrá deshacer.
