# Dibujo Técnico · Global 1.ª evaluación

## 1. Trazados fundamentales

```svg
<svg viewBox="0 0 300 200" class="claro">
  <line x1="40" y1="150" x2="260" y2="150" stroke="#111" stroke-width="2"/>
  <circle cx="40" cy="150" r="3" fill="#111"/><circle cx="260" cy="150" r="3" fill="#111"/>
  <g class="paso"><path d="M150 40 A130 130 0 0 1 150 260" stroke="#2563eb" fill="none" transform="translate(-20 0)"/><text x="10" y="20" font-size="12" fill="#2563eb">1 · Arco desde A</text></g>
  <g class="paso"><path d="M150 40 A130 130 0 0 0 150 260" stroke="#16a34a" fill="none" transform="translate(20 0)"/><text x="10" y="36" font-size="12" fill="#16a34a">2 · Arco desde B</text></g>
  <g class="paso"><line x1="150" y1="20" x2="150" y2="190" stroke="#dc2626" stroke-width="2"/><text x="10" y="52" font-size="12" fill="#dc2626">3 · Mediatriz</text></g>
</svg>
```

**Comprueba sin mirar:**
1.1. ¿Qué es la mediatriz de un segmento?
1.2. ¿Cuántos arcos hacen falta para trazarla?

## Soluciones

1.1. La recta **perpendicular** al segmento por su punto medio.
1.2. **Dos**, uno desde cada extremo, con el mismo radio.
