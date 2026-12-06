// Bloques ```geometria: figuras de Mates y Dibujo Técnico escritas como una lista de órdenes,
// que la app dibuja con JSXGraph (líneas limpias y exactas). Aquí solo se LEEN las órdenes:
// lógica pura, sin ejecutar nada de la hoja. Se prueba en geometry.test.ts.
//
//   A = punto(0, 0)
//   B = punto(6, 0)
//   s = segmento(A, B)
//   ---                         ← cada «---» empieza un paso nuevo
//   c1 = circulo(A, B) discontinua color=azul
//   c2 = circulo(B, A) discontinua color=verde
//   ---
//   m = mediatriz(A, B) color=rojo nombre="Mediatriz"
import { stripComment } from './comments';

export type GeoArg = { kind: 'num'; value: number } | { kind: 'ref'; name: string } | { kind: 'str'; value: string };

export interface GeoCommand {
  /** Nombre que se le da (A, c1…). Las órdenes sin «X =» reciben uno automático. */
  id: string;
  fn: GeoFn;
  args: GeoArg[];
  color?: string;
  dashed?: boolean;
  width?: number;
  /** Texto que se ve junto al objeto. Para puntos, por defecto, su nombre si empieza por mayúscula. */
  label?: string;
  hidden?: boolean;
  /** Enseña su medida al lado, y se actualiza al mover los puntos: longitud, radio, ángulo o área. */
  measure?: boolean;
  /** Para puntos: enseña sus coordenadas (x, y). */
  coords?: boolean;
  /** Para puntos: no se puede arrastrar. */
  fixed?: boolean;
  /** Paso al que pertenece (desde 0). */
  step: number;
  line: number;
}

export interface Geometry { commands: GeoCommand[]; steps: number; light: boolean; axes: boolean; grid: boolean }

/** Un deslizador: a = deslizador(mín, máx, inicio?, paso?). Se mueve con una barra encima del dibujo. */
export interface GeoSlider { id: string; min: number; max: number; value: number; step: number; label: string }
export function sliderOf(k: GeoCommand): GeoSlider {
  const n = k.args.map((a) => (a.kind === 'num' ? a.value : NaN));
  const [min, max] = n[0] <= n[1] ? [n[0], n[1]] : [n[1], n[0]];
  const value = Number.isFinite(n[2]) ? Math.min(max, Math.max(min, n[2])) : min + (max - min) / 2;
  const step = Number.isFinite(n[3]) && n[3] > 0 ? n[3] : (max - min) / 100;
  return { id: k.id, min, max, value, step, label: k.label ?? k.id };
}

/** Órdenes que se entienden y cuántos datos llevan (mínimo, máximo). */
export const GEO_FNS = {
  punto: [2, 2], segmento: [2, 2], recta: [2, 2], semirrecta: [2, 2], vector: [2, 2],
  circulo: [2, 2], arco: [3, 3], semicircunferencia: [2, 2], poligono: [3, 20],
  medio: [2, 2], mediatriz: [2, 2], perpendicular: [2, 2], paralela: [2, 2], bisectriz: [3, 3],
  interseccion: [2, 3], angulo: [3, 3], tangente: [2, 2], circunscrita: [3, 3], inscrita: [3, 3],
  texto: [3, 3], funcion: [1, 3], deslizador: [2, 4], sobre: [2, 3], tabla: [2, 4],
} as const satisfies Record<string, readonly [number, number]>;
export type GeoFn = keyof typeof GEO_FNS;

export const GEO_COLORS: Record<string, string> = {
  rojo: '#ef4444', azul: '#3b82f6', verde: '#22c55e', naranja: '#f97316', morado: '#a855f7',
  rosa: '#ec4899', gris: '#9ca3af', negro: '#111111', blanco: '#ffffff', dorado: '#fbbf24', amarillo: '#facc15', cian: '#06b6d4',
};

/** Funciones matemáticas que puede llevar funcion("…"). Nada más pasa: así no se ejecuta código de la hoja. */
const MATH_FNS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, exp: Math.exp, log: Math.log, ln: Math.log, abs: Math.abs,
  sen: Math.sin, raiz: Math.sqrt, asin: Math.asin, acos: Math.acos, atan: Math.atan,
};
const MATH_CONST: Record<string, number> = { pi: Math.PI, PI: Math.PI, e: Math.E };
const MATH_WORDS = new Set(['x', ...Object.keys(MATH_FNS), ...Object.keys(MATH_CONST)]);

/**
 * Convierte «2x^2 - a*sen(x)» en una función f(x, valor) SIN ejecutar código de la hoja: es un analizador propio
 * que solo entiende números, x, + - * / ^, paréntesis, funciones matemáticas y nombres de deslizadores.
 * Admite multiplicar sin «*»: 2x, 3(x+1), (x-1)(x+2).
 */
export function compileFormula(src: string, vars: ReadonlySet<string> = new Set()): (x: number, v?: (name: string) => number) => number {
  type Tok = { t: 'n'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };
  const toks: Tok[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|(\*\*|[-+*/^()]))/y;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`no entiendo «${src.slice(i).trim()[0]}» en la fórmula`);
    i = re.lastIndex;
    const prev = toks[toks.length - 1];
    const tok: Tok = m[1] ? { t: 'n', v: Number(m[1]) } : m[2] ? { t: 'id', v: m[2] } : { t: 'op', v: m[3] === '**' ? '^' : m[3] };
    // Multiplicación implícita: 2x, 2(x), )(, )x, x(… pero no sin(…
    const startsValue = tok.t !== 'op' || tok.v === '(';
    const endsValue = prev && (prev.t === 'n' || (prev.t === 'id' && !(prev.v in MATH_FNS)) || (prev.t === 'op' && prev.v === ')'));
    if (startsValue && endsValue) toks.push({ t: 'op', v: '*' });
    if (tok.t === 'id' && !MATH_WORDS.has(tok.v) && !vars.has(tok.v)) throw new Error(`«${tok.v}» no es x, un número, una función (${Object.keys(MATH_FNS).join(', ')}) ni un deslizador`);
    toks.push(tok);
  }
  type F = (x: number, v: (n: string) => number) => number;
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === 'op' && peek().v === v;
  function expr(): F {
    let a = term();
    while (isOp('+') || isOp('-')) { const o = toks[p++].v; const l = a, r = term(); a = o === '+' ? (x, v) => l(x, v) + r(x, v) : (x, v) => l(x, v) - r(x, v); }
    return a;
  }
  function term(): F {
    let a = unary();
    while (isOp('*') || isOp('/')) { const o = toks[p++].v; const l = a, r = unary(); a = o === '*' ? (x, v) => l(x, v) * r(x, v) : (x, v) => l(x, v) / r(x, v); }
    return a;
  }
  function unary(): F {
    if (isOp('-')) { p++; const a = unary(); return (x, v) => -a(x, v); }
    if (isOp('+')) { p++; return unary(); }
    return power();
  }
  function power(): F {
    const b = atom();
    if (isOp('^')) { p++; const e = unary(); return (x, v) => Math.pow(b(x, v), e(x, v)); }
    return b;
  }
  function atom(): F {
    const k = toks[p++];
    if (!k) throw new Error('la fórmula está incompleta');
    if (k.t === 'n') { const n = k.v; return () => n; }
    if (k.t === 'op' && k.v === '(') { const a = expr(); if (!isOp(')')) throw new Error('falta cerrar un paréntesis'); p++; return a; }
    if (k.t === 'id') {
      if (k.v in MATH_FNS) {
        const fn = MATH_FNS[k.v];
        if (!isOp('(')) throw new Error(`${k.v} va con paréntesis: ${k.v}(x)`);
        const a = atom();
        return (x, v) => fn(a(x, v));
      }
      if (k.v === 'x') return (x) => x;
      if (k.v in MATH_CONST) { const c = MATH_CONST[k.v]; return () => c; }
      const name = k.v;
      return (_x, v) => v(name);
    }
    throw new Error(`sobra «${k.v}» en la fórmula`);
  }
  const f = expr();
  if (p < toks.length) throw new Error(`sobra «${toks[p].v}» en la fórmula`);
  return (x, v = () => NaN) => f(x, v);
}

export class GeoError extends Error {
  constructor(public line: number, msg: string) { super(`Línea ${line}: ${msg}`); }
}

const deaccent = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Parte «a, "b, c", 3» en trozos respetando las comillas. */
function splitArgs(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote = false;
  for (const ch of s) {
    if (ch === '"') quote = !quote;
    if (ch === ',' && !quote) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Un número (también «-2,5»… no: la coma separa datos; decimales con punto) o una cuenta sencilla como 3/2 o -1.5*2. */
function num(s: string): number | null {
  if (!/^[-+]?[\d.]+(\s*[*/]\s*[-+]?[\d.]+)?$/.test(s)) return null;
  const [a, op, b] = s.split(/\s*([*/])\s*/);
  const x = Number(a);
  if (!op) return Number.isFinite(x) ? x : null;
  const y = Number(b);
  const v = op === '*' ? x * y : x / y;
  return Number.isFinite(v) ? v : null;
}

export function parseGeometry(code: string): Geometry {
  const commands: GeoCommand[] = [];
  const names = new Set<string>();
  let step = 0;
  let light = false;
  let axes = false;
  let grid = false;
  let auto = 0;
  const sliders = new Set<string>();
  code.split('\n').forEach((raw, i) => {
    const line = i + 1;
    const text = stripComment(raw).trim(); // comentarios con // o #
    if (!text) return;
    if (/^-{3,}$/.test(text)) { if (commands.some((c) => c.step === step)) step++; return; }
    const flag = deaccent(text).toLowerCase();
    if (flag === 'claro') { light = true; return; }
    if (flag === 'ejes') { axes = true; return; }
    if (flag === 'cuadricula') { grid = true; return; }
    const head = text.match(/^(?:([A-Za-z][A-Za-z0-9_']{0,15})\s*=\s*)?([A-Za-zÁÉÍÓÚáéíóúñ]+)\s*\(/);
    // El paréntesis que cierra la orden (sin contar los que van entre comillas, como en "f(x)").
    let close = -1;
    if (head) {
      let depth = 0;
      let quote = false;
      for (let j = head[0].length - 1; j < text.length; j++) {
        const ch = text[j];
        if (ch === '"') quote = !quote;
        if (quote) continue;
        if (ch === '(') depth++;
        if (ch === ')' && --depth === 0) { close = j; break; }
      }
    }
    if (!head || close < 0) throw new GeoError(line, `no entiendo «${text}». Se escribe como  A = punto(0, 0)`);
    const m = [text, head[1], head[2], text.slice(head[0].length, close), text.slice(close + 1).trim()] as const;
    const fn = deaccent(m[2]).toLowerCase() as GeoFn;
    if (!(fn in GEO_FNS)) throw new GeoError(line, `«${m[2]}» no es una orden conocida (${Object.keys(GEO_FNS).join(', ')})`);
    const id = m[1] ?? `_${++auto}`;
    if (names.has(id)) throw new GeoError(line, `«${id}» ya existe`);
    const parts = splitArgs(m[3]);
    const [min, max] = GEO_FNS[fn];
    if (parts.length < min || parts.length > max) throw new GeoError(line, `${fn} lleva ${min === max ? min : `de ${min} a ${max}`} datos`);
    const args: GeoArg[] = parts.map((p) => {
      if (/^".*"$/.test(p)) return { kind: 'str', value: p.slice(1, -1) };
      const n = num(p);
      if (n !== null) return { kind: 'num', value: n };
      if (!names.has(p)) throw new GeoError(line, `«${p}» no está definido antes`);
      return { kind: 'ref', name: p };
    });
    if (fn === 'funcion') {
      const term = args[0];
      if (term.kind !== 'str') throw new GeoError(line, 'funcion lleva la fórmula entre comillas: funcion("x^2")');
      try { compileFormula(term.value, sliders); } catch (e) { throw new GeoError(line, (e as Error).message); }
      if (args.slice(1).some((a) => a.kind !== 'num')) throw new GeoError(line, 'el intervalo de funcion va con números: funcion("x^2", -3, 3)');
    }
    if (fn === 'deslizador') {
      if (args.some((a) => a.kind !== 'num')) throw new GeoError(line, 'deslizador lleva números: a = deslizador(mín, máx, inicio, paso)');
      if (!m[1]) throw new GeoError(line, 'el deslizador necesita nombre: a = deslizador(-5, 5)');
    }
    if (fn === 'sobre' && (args[0].kind !== 'ref' || args.slice(1).some((a) => a.kind !== 'num'))) {
      throw new GeoError(line, 'sobre va con un objeto y una x: P = sobre(f, 1)');
    }
    if (fn === 'tabla') {
      if (args[0].kind === 'str') {
        // Tabla de datos: T = tabla("-2,-1,0,1,2", "4,1,0,1,4"). Cada fila es un punto que se arrastra.
        if (args.length !== 2 || args[1].kind !== 'str') throw new GeoError(line, 'tabla de datos: T = tabla("1,2,3", "2,4,9")  (las x y luego las y)');
        const { xs, ys } = dataOf(args[0].value, args[1].value, line);
        if (xs.length > 30) throw new GeoError(line, 'la tabla admite hasta 30 filas');
        void ys;
      } else {
        // Tabla de una función: T = tabla(f, -3, 3, 1). Las filas son puntos de la curva.
        const f = commands.find((c) => c.id === (args[0] as { name: string }).name);
        if (args[0].kind !== 'ref' || f?.fn !== 'funcion') throw new GeoError(line, 'tabla de una función: T = tabla(f, -3, 3, 1), con f = funcion("x^2")');
        if (args.length < 3 || args.slice(1).some((a) => a.kind !== 'num')) throw new GeoError(line, 'tabla(f, desde, hasta, paso): lleva números');
        const [, a, b, st] = args.map((x) => (x.kind === 'num' ? x.value : NaN));
        const step = Number.isFinite(st) ? st : 1;
        if (!(step > 0) || (Math.abs(b - a) / step) > 40) throw new GeoError(line, 'el paso debe ser positivo y dar como mucho 40 filas');
      }
    }
    const cmd: GeoCommand = { id, fn, args, step, line };
    // Opciones detrás: color=rojo  discontinua  grosor=3  nombre="Mediatriz"  oculto
    const opts = m[4].match(/[a-zA-Záéíóú]+(?:=(?:"[^"]*"|\S+))?/g) ?? [];
    for (const o of opts) {
      const [k0, v0] = o.split(/=(.*)/s);
      const k = deaccent(k0).toLowerCase();
      const v = v0?.replace(/^"|"$/g, '');
      if (k === 'color' && v) {
        const c = GEO_COLORS[deaccent(v).toLowerCase()] ?? (/^#[0-9a-f]{3,8}$/i.test(v) ? v : null);
        if (!c) throw new GeoError(line, `color «${v}» no conocido (${Object.keys(GEO_COLORS).join(', ')} o #rrggbb)`);
        cmd.color = c;
      } else if (k === 'discontinua' || k === 'discontinuo') cmd.dashed = true;
      else if (k === 'grosor' && v && num(v) !== null) cmd.width = Math.min(10, Math.max(0.5, num(v)!));
      else if ((k === 'nombre' || k === 'etiqueta') && v !== undefined) cmd.label = v.slice(0, 60);
      else if (k === 'oculto' || k === 'oculta') cmd.hidden = true;
      else if (k === 'medida') cmd.measure = true;
      else if (k === 'coordenadas') cmd.coords = true;
      else if (k === 'fijo' || k === 'fija') cmd.fixed = true;
      else throw new GeoError(line, `opción «${o}» no conocida (color=…, discontinua, grosor=…, nombre="…", oculto, medida, coordenadas, fijo)`);
    }
    if (cmd.label === undefined && ['punto', 'medio', 'interseccion', 'sobre'].includes(fn)) {
      if (/^[A-Z]/.test(id)) cmd.label = id;
    }
    names.add(id);
    if (fn === 'deslizador') sliders.add(id);
    commands.push(cmd);
  });
  if (!commands.length) throw new GeoError(1, 'el dibujo está vacío');
  return { commands, steps: Math.max(...commands.map((c) => c.step)) + 1, light, axes, grid };
}

/** Lee las dos listas de una tabla de datos: «1, 2, 3» y «2, 4, 9». */
export function dataOf(xsText: string, ysText: string, line = 0): { xs: number[]; ys: number[] } {
  const list = (t: string) => t.split(/[,;]/).map((v) => v.trim()).filter((v) => v !== '').map((v) => Number(v.replace(',', '.')));
  const xs = list(xsText);
  const ys = list(ysText);
  if (!xs.length || xs.length !== ys.length) throw new GeoError(line, `la tabla necesita las mismas x que y (hay ${xs.length} x y ${ys.length} y)`);
  if ([...xs, ...ys].some((v) => !Number.isFinite(v))) throw new GeoError(line, 'la tabla solo lleva números');
  return { xs, ys };
}

/** Las x de una tabla de función: desde, hasta, paso. */
export function rowsOf(k: GeoCommand): number[] {
  const [, a, b, st] = k.args.map((x) => (x.kind === 'num' ? x.value : NaN));
  const step = Number.isFinite(st) ? st : 1;
  const n = Math.floor(Math.abs(b - a) / step + 1e-9);
  const dir = b >= a ? 1 : -1;
  return Array.from({ length: n + 1 }, (_, i) => Math.round((a + dir * i * step) * 1e9) / 1e9);
}

/** Puntos clave de una o varias funciones, como los que marca Desmos: cortes con los ejes, máximos, mínimos y cortes entre curvas. */
export type KeyKind = 'raiz' | 'corte-y' | 'max' | 'min' | 'interseccion';
export interface KeyPoint { x: number; y: number; kind: KeyKind }
export function keyPoints(fns: ((x: number) => number)[], x0: number, x1: number, n = 400): KeyPoint[] {
  const out: KeyPoint[] = [];
  const dx = (x1 - x0) / n;
  const tol = (x1 - x0) * 1e-9;
  /** Cero de h entre a y b (h(a) y h(b) de signo contrario), por bisección. */
  const root = (h: (x: number) => number, a: number, b: number) => {
    let ha = h(a);
    for (let i = 0; i < 60 && b - a > tol; i++) {
      const m = (a + b) / 2;
      const hm = h(m);
      if (Math.sign(hm) === Math.sign(ha)) { a = m; ha = hm; } else b = m;
    }
    return (a + b) / 2;
  };
  /** Recorre h buscando cambios de signo; descarta saltos (asíntotas) comprobando que f no se dispara. */
  const scan = (h: (x: number) => number, f: (x: number) => number, kind: (x: number) => KeyKind | null) => {
    let xa = x0;
    let ha = h(xa);
    for (let i = 1; i <= n; i++) {
      const xb = x0 + i * dx;
      const hb = h(xb);
      if (Number.isFinite(ha) && Number.isFinite(hb) && (ha === 0 || Math.sign(ha) !== Math.sign(hb))) {
        const x = ha === 0 ? xa : root(h, xa, xb);
        const y = f(x);
        const k = kind(x);
        // En un salto (asíntota) h cambia de signo sin pasar por 0: ahí h(x) no es casi 0 y se descarta.
        const real = Math.abs(h(x)) < 1e-3 * (1 + Math.abs(ha) + Math.abs(hb));
        if (k && real && Number.isFinite(y) && !out.some((p) => Math.abs(p.x - x) < dx && Math.abs(p.y - y) < dx)) {
          out.push({ x: clean(x), y: clean(y), kind: k });
        }
      }
      xa = xb; ha = hb;
    }
  };
  const d = (f: (x: number) => number) => (x: number) => { const h = Math.max(1e-6, Math.abs(dx) * 1e-3); return (f(x + h) - f(x - h)) / (2 * h); };
  for (const f of fns) {
    scan(f, f, () => 'raiz');
    const df = d(f);
    scan(df, f, (x) => { const s = d(df)(x); return s < 0 ? 'max' : s > 0 ? 'min' : null; });
    if (x0 <= 0 && x1 >= 0 && Number.isFinite(f(0))) {
      const y = clean(f(0));
      if (!out.some((p) => Math.abs(p.x) < dx && Math.abs(p.y - y) < dx)) out.push({ x: 0, y, kind: 'corte-y' });
    }
  }
  for (let i = 0; i < fns.length; i++) for (let j = i + 1; j < fns.length; j++) {
    const [f, g] = [fns[i], fns[j]];
    scan((x) => f(x) - g(x), f, () => 'interseccion');
  }
  return out;
}
/** Quita el ruido de la bisección: 1.9999999 → 2. */
function clean(v: number) {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
}

/** La fórmula escrita bonita, como en Desmos: x^2 → x², * → ·, sqrt → √. */
export function prettyFormula(src: string): string {
  const sup: Record<string, string> = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻' };
  return src
    .replace(/\*\*/g, '^')
    .replace(/\^\(?(-?\d+)\)?/g, (_m, n: string) => [...n].map((ch) => sup[ch] ?? ch).join(''))
    .replace(/\s*\*\s*/g, '·')
    .replace(/\b(sqrt|raiz)\b/g, '√')
    .replace(/\bpi\b|\bPI\b/g, 'π')
    .replace(/\s*([+\-])\s*/g, ' $1 ')
    .replace(/^ - /, '−')
    .replace(/ - /g, ' − ')
    .replace(/\(\s*-\s*/g, '(−')
    .trim();
}
