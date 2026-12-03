# Dibujo Técnico · Global 1.ª evaluación

## 1. Trazados fundamentales

```geometria
claro
A = punto(0, 0)
B = punto(6, 0)
s = segmento(A, B) grosor=2.5 medida
---
c1 = circulo(A, B) discontinua color=azul grosor=1.5
---
c2 = circulo(B, A) discontinua color=verde grosor=1.5
---
P = interseccion(c1, c2, 0)
Q = interseccion(c1, c2, 1)
m = recta(P, Q) color=rojo grosor=2.5 nombre="Mediatriz"
M = medio(A, B)
```

## 2. Funciones

```geometria
ejes
cuadricula
f = funcion("x^2/2 - 2", -4, 4) color=azul nombre="f(x)"
g = funcion("sin(x)", -4, 4) color=naranja
V = punto(0, -2)
```

## 3. La derivada es la pendiente

```geometria
ejes
cuadricula
a = deslizador(-2, 2, 1, 0.1)
f = funcion("a x^2 - 2", -4, 4) color=azul nombre="f(x)"
P = sobre(f, 1) coordenadas
t = tangente(f, P) color=rojo medida
```

**Comprueba sin mirar:**
1.1. ¿Qué es la mediatriz de un segmento?
1.2. ¿Cuántos arcos hacen falta para trazarla?

## Soluciones

1.1. La recta **perpendicular** al segmento por su punto medio.
1.2. **Dos**, uno desde cada extremo, con el mismo radio.
