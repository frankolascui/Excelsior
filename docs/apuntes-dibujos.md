# Apuntes de Academy · Dibujos e imágenes

La hoja sigue siendo un `.md`. Hay dos formas de meter dibujos:

1. **Dibujos SVG escritos dentro del `.md`** (bloques ```` ```svg ````). Lo mejor para Mates, Anatomía y Dibujo Técnico: el dibujo va en el mismo archivo.
2. **Imágenes guardadas en la app** (`![pie](estomago.png)`). Para fotos, láminas o capturas.

Toca cualquier dibujo o imagen para verlo a pantalla completa con zoom.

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
