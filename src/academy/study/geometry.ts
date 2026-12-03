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

/** Órdenes que se entienden y cuántos datos llevan (mínimo, máximo). */
export const GEO_FNS = {
  punto: [2, 2], segmento: [2, 2], recta: [2, 2], semirrecta: [2, 2], vector: [2, 2],
  circulo: [2, 2], arco: [3, 3], semicircunferencia: [2, 2], poligono: [3, 20],
  medio: [2, 2], mediatriz: [2, 2], perpendicular: [2, 2], paralela: [2, 2], bisectriz: [3, 3],
  interseccion: [2, 3], angulo: [3, 3], tangente: [2, 2], circunscrita: [3, 3], inscrita: [3, 3],
  texto: [3, 3], funcion: [1, 3],
} as const satisfies Record<string, readonly [number, number]>;
export type GeoFn = keyof typeof GEO_FNS;

export const GEO_COLORS: Record<string, string> = {
  rojo: '#ef4444', azul: '#3b82f6', verde: '#22c55e', naranja: '#f97316', morado: '#a855f7',
  rosa: '#ec4899', gris: '#9ca3af', negro: '#111111', blanco: '#ffffff', dorado: '#fbbf24', amarillo: '#facc15', cian: '#06b6d4',
};

/** Funciones matemáticas que puede llevar funcion("…"). Nada más pasa: así no se ejecuta código de la hoja. */
const MATH_WORDS = new Set(['x', 'sin', 'cos', 'tan', 'sqrt', 'exp', 'log', 'abs', 'pi', 'e', 'PI']);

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
  code.split('\n').forEach((raw, i) => {
    const line = i + 1;
    const text = raw.replace(/\s*(\/\/|#).*$/, '').trim(); // comentarios con // o #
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
      const words = term.value.match(/[A-Za-z]+/g) ?? [];
      const bad = words.find((w) => !MATH_WORDS.has(w));
      if (bad || !/^[\dA-Za-z+\-*/^().\s]*$/.test(term.value)) throw new GeoError(line, `en la fórmula solo valen x, números, + - * / ^ y ${[...MATH_WORDS].filter((w) => w.length > 1).join(', ')}`);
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
    if (cmd.label === undefined && fn === 'punto' || (cmd.label === undefined && ['medio', 'interseccion'].includes(fn))) {
      if (/^[A-Z]/.test(id)) cmd.label = id;
    }
    names.add(id);
    commands.push(cmd);
  });
  if (!commands.length) throw new GeoError(1, 'el dibujo está vacío');
  return { commands, steps: Math.max(...commands.map((c) => c.step)) + 1, light, axes, grid };
}
