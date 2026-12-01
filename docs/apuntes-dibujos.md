# Apuntes de Academy · Dibujos e imágenes

La hoja sigue siendo un `.md`. Según la asignatura, el dibujo se mete de una forma u otra:

| Asignatura | Cómo | Por qué |
|---|---|---|
| **Mates y Dibujo Técnico** | Bloque ```` ```geometria ```` | La app dibuja la figura exacta (JSXGraph) a partir de pasos escritos. Nada de dibujar a mano. |
| **Esquemas y procesos** (Biología, Historia…) | Bloque ```` ```pizarra ```` | Cajas, círculos y flechas con trazo a mano alzada (rough.js), como una pizarra. |
| **Anatomía** | Lámina real como imagen: `![pie](lamina.png)` | Un dibujo hecho a mano nunca llega a una lámina de verdad. Se importa la lámina. |
| Casos raros | Bloque ```` ```svg ```` | Sigue funcionando, pero ya no es la forma recomendada. |

Toca «Ampliar» o cualquier imagen para verla a pantalla completa con zoom.

## 0. Bloques ```geometria (`study/geometry.ts` + `ui/Geometry.tsx`)

Cada línea es una orden. La app solo **lee** las órdenes (no ejecuta nada de la hoja) y se las pasa a JSXGraph, que calcula cortes, perpendiculares, etc. con exactitud.

```geometria
A = punto(0, 0)
B = punto(6, 0)
s = segmento(A, B)
---
c1 = circulo(A, B) discontinua color=azul     // centro A, pasa por B
c2 = circulo(B, A) discontinua color=verde
---
P = interseccion(c1, c2, 0)
Q = interseccion(c1, c2, 1)
m = recta(P, Q) color=rojo nombre="Mediatriz"
```

- `---` empieza un **paso nuevo**: la figura sale con ◀ Paso 1/3 ▶ para ver la construcción poco a poco.
- Órdenes: `punto, segmento, recta, semirrecta, vector, circulo, arco, semicircunferencia, poligono, medio, mediatriz, perpendicular, paralela, bisectriz, interseccion, angulo, tangente, circunscrita, inscrita, texto, funcion`.
- Opciones detrás: `color=rojo` (o `#rrggbb`), `discontinua`, `grosor=3`, `nombre="…"`, `oculto`.
- Líneas sueltas: `claro` (fondo blanco), `ejes`, `cuadricula`.
- `funcion("x^2/2 - 2", -4, 4)`: en la fórmula solo valen `x`, números, `+ - * / ^` y `sin cos tan sqrt exp log abs pi e`. Así no se puede colar código.
- Si una línea está mal, se ve el texto y debajo «Dibujo con error. Línea 5: …».

## 0 bis. Bloques ```pizarra (`study/sketch.ts` + `ui/Sketch.tsx`)

Para esquemas: cajas, círculos, rombos, flechas y textos con trazo a mano. Las medidas van en **cuadros**: `x` hacia la derecha, `y` hacia **abajo** (como se lee una hoja).

```pizarra
boca = caja(0, 0, 4, 1.6, "Boca")
eso  = caja(0, 3, 4, 1.6, "Esófago")
flecha(boca, eso, "deglución")
---
est = elipse(-0.5, 6, 5, 2.4, "Estómago") color=rojo relleno
flecha(eso, est)
texto(8.5, 7.2, "ácido + pepsina")
```

- Figuras: `caja(x, y, ancho, alto, "texto")`, `elipse(…)` y `rombo(…)` igual, `circulo(x centro, y centro, radio, "texto")`.
- Uniones: `flecha(a, b, "texto")` o `linea(a, b)` entre figuras (salen del borde, no del centro), o con números: `flecha(x1, y1, x2, y2)`.
- Sueltos: `texto(x, y, "texto")`, `trazo(x1, y1, x2, y2, x3, y3…)`.
- `\n` dentro del texto parte la línea. `---` = paso nuevo. `claro` = papel blanco en vez de pizarra oscura.
- Opciones: `color=…`, `relleno` (rayado), `relleno=solido`, `discontinua`, `grosor=…`.
- El trazo sale siempre igual (semilla fija): no «tiembla» al pasar de paso.
- La letra a mano es Caveat (Google Fonts, como el resto de letras de la app). Sin conexión se usa la cursiva del sistema.

## 0 ter. Láminas reales de Anatomía

Las láminas se importan como imagen junto al `.md` (ver punto 2). Fuentes libres:

- **Servier Medical Art** (smart.servier.com): licencia CC BY 4.0. Hay que citarla en el pie: `![Estómago (Servier Medical Art, CC BY 4.0)](estomago.png)`.
- **Wikimedia Commons**: cada archivo dice su licencia (muchas son de dominio público o CC BY-SA). Copiar el autor en el pie.

Para estudiar los nombres de una lámina, lo práctico es usar una lámina **sin rótulos** y escribir los nombres en un «Compruébalo».

## 1. Bloques ```svg (`study/svg.ts` → `cleanSvg`)

Un SVG es un dibujo escrito como texto. Como el texto viene de un archivo importado, antes de dibujarlo **se limpia** con DOMPurify:

- Se quitan `<script>`, `<foreignObject>`, `<style>`, cualquier atributo `on…=` (como `onload`) y los enlaces que salgan del dibujo. Solo se aceptan los que apuntan dentro (`#id`).
- Si el SVG no trae `viewBox` pero sí `width` y `height`, se le pone. Así escala sin perder nitidez y ocupa como mucho el ancho de la hoja.
- Si no hay un `<svg>` que se pueda dibujar, se enseña el texto con «Dibujo con error».

Tres marcas opcionales dentro del SVG:

| Marca | Qué hace | Para qué |
|---|---|---|
| `<svg class="claro">` | Fondo blanco con bordes redondeados | Dibujos pensados en papel (DT) |
| `class="etiqueta"` en un texto | Botón «Tapar nombres» encima del dibujo. Tocar un nombre tapado lo destapa. En «Esquema en frío» salen tapados | Anatomía: señalar partes sin mirar |
| `<g class="paso">` | Botones «◀ Paso 2/5 ▶»: se ven los pasos de uno en uno, acumulando | Construcciones de DT y demostraciones |

Ejemplo:

````md
```svg
<svg viewBox="0 0 300 200" class="claro">
  <line x1="40" y1="150" x2="260" y2="150" stroke="#111"/>
  <g class="paso"><path d="…" stroke="#2563eb" fill="none"/></g>
  <g class="paso"><line x1="150" y1="20" x2="150" y2="190" stroke="#dc2626"/></g>
  <text class="etiqueta" x="160" y="30">Mediatriz</text>
</svg>
```
````

## 2. Imágenes guardadas (`supabase/09-imagenes.sql`)

- Se guardan en el bucket **privado** `study-images` de Supabase Storage, en `<dueño de la hoja>/<id de la hoja>/<nombre>`.
- En el `.md` se escribe solo el nombre: `![Estómago](estomago.png)`. El texto entre corchetes sale debajo como pie de foto.
- Para enseñarla, la app pide a Supabase una **dirección firmada** que caduca a los 10 minutos, y la recuerda 9. Las `https://…` se ven tal cual.
- Reglas (en el SQL): subir, cambiar y borrar solo en tu carpeta y en hojas tuyas. Ver: tus imágenes y las de cualquier hoja que puedas leer (por ejemplo, la de un grupo de estudio).
- **Importar:** si junto a los `.md` eliges imágenes, cada una se sube a la hoja cuyo `.md` la nombra. Si ningún `.md` la nombra, avisa y no se sube.
- **Pegar o arrastrar en el editor:** la imagen se sube y se escribe `![](nombre)` en el cursor. Las del portapapeles se llaman `pegada-AAAAMMDD-HHMMSS.webp`.
- Antes de subirla se reduce a **1600 px de lado** como mucho y se pasa a **WebP** (o JPEG), salvo los SVG y los GIF.
- Al borrar una hoja (o su tema) se borran sus imágenes.
- Solo quien creó la asignatura puede subir imágenes. Quien edita una asignatura compartida las ve, pero no puede subir.

## 3. Zoom (`ui/Zoom.tsx`)

Sin librerías: el dibujo se mueve con `transform: translate(…) scale(…)`. La rueda del ratón y el pellizco acercan **manteniendo quieto el punto que tocas**, el doble toque alterna entre ×1 y ×2,5, y arrastrar lo mueve. Se cierra con Esc, con ✕ o tocando fuera.
