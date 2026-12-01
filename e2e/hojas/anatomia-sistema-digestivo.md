# Anatomía · El sistema digestivo

*Hoja de prueba: dibujo con nombres que se tapan y una foto importada junto al .md.*

## 1. ★ Órganos del tubo digestivo

```svg
<svg viewBox="0 0 320 260" xmlns="http://www.w3.org/2000/svg" onload="alert('no')">
  <script>alert('tampoco')</script>
  <path d="M150 20 C150 60 150 70 150 90" stroke="#f472b6" stroke-width="10" fill="none" stroke-linecap="round"/>
  <ellipse cx="175" cy="120" rx="45" ry="28" fill="#fb7185"/>
  <path d="M120 170 q40 -25 80 0 q-40 25 -80 0 q40 25 80 0" stroke="#fbbf24" stroke-width="12" fill="none"/>
  <line x1="155" y1="45" x2="240" y2="40" stroke="#aaa"/>
  <text class="etiqueta" x="244" y="44" fill="currentColor" font-size="14">Esófago</text>
  <line x1="200" y1="118" x2="250" y2="110" stroke="#aaa"/>
  <text class="etiqueta" x="254" y="114" fill="currentColor" font-size="14">Estómago</text>
  <line x1="120" y1="172" x2="60" y2="200" stroke="#aaa"/>
  <text class="etiqueta" x="10" y="215" fill="currentColor" font-size="14">Intestino</text>
</svg>
```

![Lámina del estómago (foto de prueba)](estomago.png)

## 2. El recorrido del bolo

```pizarra
boca = caja(0, 0, 4, 1.6, "Boca")
eso = caja(0, 3, 4, 1.6, "Esófago")
flecha(boca, eso, "deglución")
---
est = elipse(-0.5, 6, 5, 2.4, "Estómago") color=rojo relleno
flecha(eso, est)
jugo = texto(8.5, 7.2, "ácido + pepsina")
flecha(7, 7.2, 4.6, 7.2) color=naranja discontinua
---
int = caja(0, 10, 4, 1.6, "Intestino\ndelgado") color=dorado
flecha(est, int, "quimo")
abs = rombo(7, 9.7, 4, 2.2, "¿Absorbe?") color=azul
flecha(int, abs)
```

**Compruébalo**
1. ¿Qué órgano une la boca con el estómago?

## Soluciones
1. El **esófago**.
