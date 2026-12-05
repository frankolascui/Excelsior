# Tablas tipo Desmos / GeoGebra en Academy — MVP y objetivo

## MVP (hecho, V3.9)
Dentro de un bloque ```geometria:

```geometria
ejes
cuadricula
f = funcion("x^2")
T = tabla(f, -3, 3, 1)                       // filas = puntos de la curva (x desde, hasta, paso)
D = tabla("-2,-1,0,1,2", "1,3,2,4,3")        // datos: cada fila es un punto que se arrastra
```

- Tabla de función: los puntos siguen la curva y se recalculan al mover un deslizador.
- Tabla de datos: arrastra un punto y cambia su fila; escribe en una celda y el punto se mueve. «Restaurar» vuelve a los datos de la hoja.
- Máximo 30 filas (datos) o 40 filas (función). Opciones: color=…, oculto.

## Objetivo (lo que falta)
1. Columnas por fórmula: una columna calculada a partir de otra (y = 2x+1; z = x·y).
2. Añadir y quitar filas desde la tabla (+ fila).
3. Varias series en la misma tabla (x | f(x) | g(x)) con el color de cada función.
4. Ajuste a los datos: recta/parábola de regresión con su fórmula y R².
5. Pegar datos desde una hoja de cálculo o CSV.
6. Para Dibujo Técnico: tabla de coordenadas de los vértices de un polígono (arrastras el vértice y cambia la fila).
7. En tablas normales de Markdown: ordenar y tapar una columna (para autoevaluarse).
8. Exportar la tabla como tarjetas (pregunta = x, respuesta = y).
