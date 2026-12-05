# Guía de formato para apuntes de Excelsior Academy (V3.8)

> Pega esta guía al pedir apuntes. Todo es **Markdown normal** (.md): se lee bien en cualquier editor y Academy lo dibuja mejor. No uses HTML suelto: no se muestra. No uses emojis: la app usa sus propios símbolos.

## 1. Estructura de la hoja

- `# Título`: si coincide con el nombre de la hoja, la app no lo repite. Si importas otra vez un .md con el mismo título, puedes **actualizar** la hoja y luego volver a la versión anterior.
- `## Apartado`: cada `##` es una sección. Los modos de estudio parten la hoja por aquí.
- `### Subapartado`: queda dentro de su `##`.
- **★ en un título** (`## Ósmosis ★` o `### Fórmula ★`): lo marca como **de examen**. Sale con la insignia «★ Examen» y entra en el modo «Solo ★».
- Ponlo todo bajo títulos `##` claros y cortos. El modo «Esquema en frío» enseña solo los títulos, para recordar el contenido antes de mirarlo.

## 2. Texto

| Escribe | Se ve |
|---|---|
| `**negrita**` | negrita |
| `==texto==` | subrayador dorado (lo clave) |
| `- lista` / `1. lista` | listas |
| `\| col \| col \|` | tablas |
| `$x^2$` | fórmula en línea (KaTeX) |
| `$$\int f(x)\,dx$$` | fórmula grande, en su línea |

## 3. Recuadros con tipo

```md
> [!EXAMEN]
> Esto cae seguro: la definición exacta de ósmosis.
```

| Marca | Título que sale | Para qué |
|---|---|---|
| `> [!IMAGINA]` | Imagínalo así | analogía o imagen mental |
| `> [!EXAMEN]` | Esto cae en el examen | lo importante (también entra en «Solo ★») |
| `> [!MODELO]` | Respuesta modelo | cómo responder una pregunta tipo |
| `> [!OJO]` | Ojo, error típico | fallos frecuentes |
| `> [!CORRECCION]` | Corrección de tus apuntes | algo que estaba mal en los apuntes originales |
| `> [!CURRICULO]` | Currículo (confírmalo con tu profe) | contenido que puede entrar |
| `> texto` (sin marca) | recuadro con bombilla | nota general |

## 4. «Compruébalo»: preguntas con su solución

Pon las preguntas al final de cada apartado y todas las soluciones al final de la hoja. La app pega a cada pregunta su solución, con un botón «Ver solución».

```md
## La célula

…contenido…

**Compruébalo**
1. ¿Qué orgánulo produce ATP?
2. ¿Qué diferencia hay entre célula animal y vegetal?

## Soluciones
1. La mitocondria.
2. La vegetal tiene pared celular, cloroplastos y una vacuola grande.
```

- La línea puede ser `**Compruébalo**`, `**Comprueba sin mirar:**` o un `### Compruébalo`.
- Los números pueden ser `1.` o `1.1.` (como en Dibujo Técnico). Si cada bloque vuelve a empezar en 1, las soluciones se reparten en orden.
- La sección `## Soluciones` desaparece de la vista solo si **todas** las preguntas tienen su solución. Si falta alguna, se queda tal cual.

## 5. Esquemas y diagramas

**Esquema de texto:** un bloque ``` sin lenguaje (o con `esquema`), en letra monoespaciada para que las flechas cuadren:

````md
```
Glucosa ──► Glucólisis ──► Piruvato ──► Krebs ──► ATP
```
````

**Diagrama Mermaid:** `flowchart`, `mindmap`, `timeline`, etc. Si tiene un error, se ve el texto.

````md
```mermaid
flowchart LR
  A[Estímulo] --> B[Receptor] --> C[Nervio] --> D[Respuesta]
```
````

## 6. Dibujos: cuál usar según la asignatura

| Asignatura | Usa |
|---|---|
| Mates y Dibujo Técnico | ```` ```geometria ```` (figura exacta) |
| Esquemas y procesos (Biología, Historia…) | ```` ```pizarra ```` (trazo a mano) |
| Anatomía | una lámina real como imagen |
| Casos raros | ```` ```svg ```` |

Cualquier dibujo o imagen se puede tocar para verlo en grande con zoom. Con `---` entre líneas, el dibujo se ve **paso a paso** (◀ Paso 1/3 ▶).

### 6.1 Geometría (exacta)

````md
```geometria
A = punto(0, 0)
B = punto(6, 0)
s = segmento(A, B)
---
c1 = circulo(A, B) discontinua color=azul
c2 = circulo(B, A) discontinua color=verde
---
P = interseccion(c1, c2, 0)
Q = interseccion(c1, c2, 1)
m = recta(P, Q) color=rojo nombre="Mediatriz"
```
````

- **Órdenes:** `punto, segmento, recta, semirrecta, vector, circulo, arco, semicircunferencia, poligono, medio, mediatriz, perpendicular, paralela, bisectriz, interseccion, angulo, tangente, circunscrita, inscrita, texto, funcion, deslizador, sobre`.
- **Opciones al final de la línea:** `color=rojo` (o `#rrggbb`), `discontinua`, `grosor=3`, `nombre="…"`, `oculto`, `medida` (longitud, radio, ángulo, área o pendiente de una tangente), `coordenadas` (en un punto), `fijo` (punto que no se arrastra).
- **Líneas sueltas:** `claro` (fondo blanco), `ejes`, `cuadricula`.
- `funcion("x^2/2 - 2", -4, 4)`: en la fórmula valen `x`, números, `+ - * / ^`, `sin/sen cos tan sqrt/raiz exp log/ln abs asin acos atan pi e` y los deslizadores. Se puede multiplicar sin `*`: `2x`, `3(x+1)`, `a x`.
- **Interactivo (tipo GeoGebra):** los puntos libres se arrastran y todo se recalcula. `a = deslizador(mín, máx, inicio, paso)` pone una barra encima del dibujo que cambia las fórmulas y puntos que usan `a`. `P = sobre(f, 1)` es un punto que corre por la curva `f` (o por una recta o círculo). `t = tangente(f, P) medida` traza la tangente en P y enseña su pendiente (la derivada). La vista se mueve arrastrando el fondo y se acerca con − +. **Tablas de valores (como Desmos):** `T = tabla(f, -3, 3, 1)` saca una tabla x | f(x) con esos puntos en la curva; `D = tabla("-2,-1,0,1,2", "1,3,2,4,3")` es una tabla de datos: arrastras un punto y cambia la fila, o escribes en la celda y se mueve el punto.

Ejemplo para derivadas:

````md
```geometria
ejes
cuadricula
a = deslizador(-2, 2, 1, 0.1)
f = funcion("a x^2 - 2", -4, 4) color=azul nombre="f(x)"
P = sobre(f, 1) coordenadas
t = tangente(f, P) color=rojo medida
```
````
- Comentarios con `//`.

### 6.2 Pizarra (esquemas a mano)

Las medidas van en cuadros: `x` crece hacia la derecha e `y` **hacia abajo**.

````md
```pizarra
boca = caja(0, 0, 4, 1.6, "Boca")
eso  = caja(0, 3, 4, 1.6, "Esófago")
flecha(boca, eso, "deglución")
---
est = elipse(-0.5, 6, 5, 2.4, "Estómago") color=rojo relleno
flecha(eso, est)
texto(8.5, 7.2, "ácido + pepsina")
```
````

- **Figuras:** `caja(x, y, ancho, alto, "texto")`, `elipse(…)` y `rombo(…)` con los mismos datos, `circulo(xc, yc, radio, "texto")`.
- **Uniones:** `flecha(a, b, "texto")`, `linea(a, b)` o con números `flecha(x1, y1, x2, y2)`.
- **Sueltos:** `texto(x, y, "texto")`, `trazo(x1, y1, x2, y2, …)`.
- **Opciones:** `color=…`, `relleno` (rayado), `relleno=solido`, `discontinua`, `grosor=…`. `\n` parte una línea de texto y `claro` pone papel blanco.

### 6.3 Imágenes (láminas, fotos)

```md
![Estómago (Servier Medical Art, CC BY 4.0)](estomago.png)
```

- Escribe **solo el nombre del archivo**. Al importar el .md, elige también las imágenes y cada una se sube a la hoja que la nombra. También se pueden pegar o arrastrar en el editor.
- Lo que va entre corchetes sale como pie de foto. Cita la fuente si la licencia lo pide.
- Para estudiar nombres, usa una lámina **sin rótulos** y pon los nombres en un «Compruébalo».
- Una dirección `https://…` también vale.

### 6.4 SVG (casos raros)

````md
```svg
<svg viewBox="0 0 300 200" class="claro">
  <line x1="40" y1="150" x2="260" y2="150" stroke="#111"/>
  <g class="paso"><line x1="150" y1="20" x2="150" y2="190" stroke="#dc2626"/></g>
  <text class="etiqueta" x="160" y="30">Mediatriz</text>
</svg>
```
````

- `class="claro"` pone fondo blanco, `<g class="paso">` hace los pasos y `class="etiqueta"` crea nombres que se pueden tapar y destapar.
- Sin scripts ni estilos: se quitan solos.

## 7. Modos de estudio (no cambian el .md)

- **Leer:** la hoja entera.
- **Esquema en frío:** solo los títulos. Cada apartado se abre con «Mostrar» y al final pregunta cuántos recordabas.
- **Solo ★:** solo los apartados con ★ y los recuadros `[!EXAMEN]`.

Para que estos modos sirvan, los apuntes necesitan buenos títulos `##`, ★ en lo de examen y `[!EXAMEN]` en lo que cae seguro.

## 8. Flashcards (archivo aparte)

Importar en un tema → **Importar**, con un `.csv` o `.txt` o pegando el texto. Va **una tarjeta por línea** y la pregunta se separa de la respuesta con `;` (o con un tabulador):

```
pregunta;respuesta
¿Qué orgánulo produce ATP?;La mitocondria
Derivada de $x^2$;$2x$
```

- El primer `;` separa la pregunta de la respuesta, así que **no pongas `;` dentro de la pregunta**.
- Las fórmulas con `$…$` funcionan.
- **Huecos (como en Anki):** `La mitocondria produce {{c1::ATP}} en la {{c2::respiración celular}}` crea una tarjeta por hueco. Con pista: `{{c1::ATP::molécula}}`. Los huecos se escriben en «Añadir» del tema.
- Lo importado pasa primero por una bandeja de revisión, salvo que actives «aprobar sin revisar». También se importan mazos de Anki `.apkg`.

## 9. Lista para una hoja ideal

1. `# Título` y `##` cortos, uno por idea grande.
2. ★ en los títulos de examen y `> [!EXAMEN]` en lo que cae seguro.
3. `==subrayado==` solo en lo esencial, sin abusar.
4. Al menos un `> [!IMAGINA]` y un `> [!OJO]` por tema.
5. Un dibujo del tipo que toca a la asignatura, con `---` si es un proceso.
6. Un **Compruébalo** al final de cada `##`, y `## Soluciones` al final de la hoja.
7. Aparte, un `.csv` de flashcards con `pregunta;respuesta`.


## Láminas con chinchetas (```lamina)
Para Anatomía, mapas o circuitos: una imagen de la hoja con puntos numerados. Se estudia viendo los nombres y se practica adivinándolos.

```lamina
imagen: corazon.png
titulo: El corazón
1 | 32, 41 | Aorta | Sale del ventrículo izquierdo
2 | 60, 20 | Vena cava superior
```
- `imagen:` es el nombre de la imagen subida con la hoja (igual que `![](corazon.png)`).
- Cada chincheta: `número | x, y | nombre | nota opcional`. x e y son % de la imagen (0–100; y cuenta desde arriba).
- Máximo 60 chinchetas. Modo Practicar: te pregunta una a una; perdona tildes, mayúsculas y una errata.
- **Tarjetas de imagen:** el botón «Crear tarjetas» de la lámina crea una tarjeta por chincheta en el tema de la hoja. La pregunta enseña la imagen con esa chincheta marcada (?) y la respuesta es su nombre. No duplica si lo pulsas otra vez.
