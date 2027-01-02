// «Comprar pan mañana a las 18»: saca el día, la hora y la importancia de lo que escribes al apuntar una misión.
import type { Impact } from './types';
import { dayKey } from './game';

export type SmartPart = 'day' | 'time' | 'impact';
export interface SmartAdd { title: string; day?: string; time?: string; /** solo con un tramo: «de 18:00 a 20:00» */ end?: string; impact?: Impact }

const WEEK = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// Las expresiones buscan en el texto sin tildes ni mayúsculas, con la misma longitud que el original.
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const START = '(?<![\\p{L}\\d/:.,-])', END = '(?![\\p{L}\\d/:%]|[.,]\\d|-[\\p{L}\\d])';
/** «la tarea del viernes», «esta mañana» o «llamar a Domingo» hablan de otra cosa: no son la fecha de la misión. */
const NOT_OF = '(?<!\\b(?:a|y|o|con|de|del|la|las|los|una|cada|esta)\\s)';
/** «lunes y jueves»: con dos días no se elige uno. */
const ONE = `(?!\\s*(?:,|y|o|a)\\s+(?:${WEEK.join('|')}|manana|hoy))`;
/** Tras un número suelto: el final o algo que no sea lo que se cuenta («a las 2 abuelas», «el lunes 3 cuadernos»). */
const FREE = `(?=\\s*$|\\s*[,;.)]|\\s+(?:a|con|en|por|sin|para|hasta|el|este|hoy|manana|pasado|proximo|de la|${WEEK.join('|')})(?![\\p{L}]))`;
const rx = (body: string, lead = NOT_OF) => new RegExp(`${START}${lead}${body}${END}`, 'u');

const dayAt = (now: number, plus: number) => { const d = new Date(now); return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus, 12).getTime()); };
/** Ese día y mes: este año o, si ya pasó, el que viene. null si no existe (31 de febrero). */
function dateOf(d: number, m: number, now: number, year?: number): string | null {
  const make = (y: number) => { const x = new Date(y, m - 1, d, 12); return x.getMonth() === m - 1 && x.getDate() === d ? dayKey(x.getTime()) : null; };
  if (year) return make(year);
  const y = new Date(now).getFullYear(), key = make(y);
  return key && key >= dayKey(now) ? key : make(y + 1);
}

/** El próximo día N del mes. */
function nextMonthDay(d: number, now: number): string | null {
  const t = new Date(now), at = new Date(t.getFullYear(), t.getMonth() + (d < t.getDate() ? 1 : 0), d, 12);
  return d >= 1 && at.getDate() === d ? dayKey(at.getTime()) : null;
}

const DAYS: [RegExp, (m: RegExpExecArray, now: number) => string | null][] = [
  // «el martes 12 (de enero)»: manda el número.
  [rx(`(?:para )?(?:el )?(?:${WEEK.join('|')}),? (?:dia )?(\\d{1,2})(?: de (${MONTHS.join('|')})(?: del? (\\d{4}))?|${FREE})`), (m, now) => (m[2] ? dateOf(+m[1], MONTHS.indexOf(m[2]) + 1, now, m[3] ? +m[3] : undefined) : nextMonthDay(+m[1], now))],
  [rx('pasado manana'), (_m, now) => dayAt(now, 2)],
  [rx(`(?:para )?manana${ONE}`), (_m, now) => dayAt(now, 1)],
  [rx(`(?:para )?hoy${ONE}`), (_m, now) => dayAt(now, 0)],
  [rx(`(?:para )?(?:(?:el|este) )?(?:(proximo) )?(${WEEK.join('|')})(?: (que viene|proximo))?${ONE}`), (m, now) => {
    const diff = (WEEK.indexOf(m[2]) - new Date(now).getDay() + 7) % 7;
    return dayAt(now, diff || 7); // «el lunes», dicho un lunes, es el siguiente
  }],
  [rx(`(?:para )?(?:el )?(\\d{1,2}) de (${MONTHS.join('|')})(?: de(?:l)? (\\d{4}))?`), (m, now) => dateOf(+m[1], MONTHS.indexOf(m[2]) + 1, now, m[3] ? +m[3] : undefined)],
  [rx('(?:para )?el (?:dia )?(\\d{1,2})(?=\\s*$|\\s+a las? \\d)'), (m, now) => nextMonthDay(+m[1], now)],
  [rx('(?:para )?el (\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?'), (m, now) => (+m[2] >= 1 && +m[2] <= 12 ? dateOf(+m[1], +m[2], now, m[3] ? +m[3] : undefined) : null)],
];

const SIDE = '(?:\\s*(am|pm)(?![\\p{L}])|\\s+(?:de|por) la (manana|tarde|noche))?';
const PART = '(?: (y media|y cuarto|menos cuarto))?';
const RANGE = rx(`de (?:las? )?(\\d{1,2}):(\\d{2}) a (?:las? )?(\\d{1,2}):(\\d{2})(?:\\s?h)?`, '');
const TIMES = [
  rx(`a las? (\\d{1,2})[:.](\\d{2})(?:\\s?h)?()${SIDE}`, ''),
  rx(`a las? (\\d{1,2})()(?:\\s?h)?${PART}(?:\\s?h)?${SIDE}${FREE}`, ''),
  rx(`(\\d{1,2}):(\\d{2})(?:\\s?h)?()${SIDE}`, '(?<!\\b(?:de|hasta|a)\\s)'),
];
const LATER = rx('por la (manana|tarde|noche)', '');
const hhmm = (t: number) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
function timeOf(m: RegExpExecArray, later?: string): string | null {
  let h = +m[1];
  const min = m[2] ? +m[2] : 0, side = m[4] ?? m[5] ?? later;
  if (h > 23 || min > 59 || (h === 12 && side === 'noche')) return null; // medianoche: ¿de qué día? Se queda como texto
  // Sin más pistas, «a las 5» es por la tarde; de 7 a 12 se queda como está escrito.
  if (side === 'pm' || side === 'tarde' || side === 'noche' || (!side && h >= 1 && h <= 6 && m[1].length === 1)) { if (h < 12) h += 12; }
  else if (side === 'am' && h === 12) h = 0;
  const t = h * 60 + min + (m[3] === 'y media' ? 30 : m[3] === 'y cuarto' ? 15 : m[3] === 'menos cuarto' ? -15 : 0);
  return t >= 0 ? hhmm(t) : null;
}

/** Lo que se entiende de la línea. `off`: partes que has quitado con la «x»; se quedan como texto. */
export function smartAdd(text: string, now: number, off: readonly SmartPart[] = []): SmartAdd {
  let title = text.normalize('NFC').trim();
  const whole = title;
  const out: Omit<SmartAdd, 'title'> = {};
  const cut = (m: RegExpExecArray) => { title = `${title.slice(0, m.index)} ${title.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1').replace(/^[\s,.;]+|[\s,;]+$/g, ''); };
  if (!off.includes('impact')) {
    // «¡Ir al gym!» es una exclamación, no una marca de importante.
    const m = title.includes('¡') ? null : /(?:^|[\s,(]+)(?:importante|urgente|muy importante)\)?!*$|\s*!+$/u.exec(fold(title));
    if (m) { out.impact = 'alto'; cut(m); }
  }
  // La hora antes que el día: «de la mañana» no es «mañana».
  if (!off.includes('time')) {
    const r = RANGE.exec(fold(title));
    if (r) {
      const [from, to] = [[r[1], r[2]], [r[3], r[4]]].map(([h, m]) => (+h < 24 && +m < 60 ? hhmm(+h * 60 + +m) : ''));
      if (from && to > from) { out.time = from; out.end = to; cut(r); }
    } else for (const t of TIMES) {
      const m = t.exec(fold(title));
      if (!m) continue;
      const later = m[4] || m[5] ? null : LATER.exec(fold(title)), at = timeOf(m, later?.[1]);
      if (!at) break;
      out.time = at;
      cut(m);
      const rest = later && LATER.exec(fold(title)); // «a las 9 el viernes por la noche»
      if (rest) cut(rest);
      break;
    }
  }
  if (!off.includes('day')) for (const [r, get] of DAYS) {
    const m = r.exec(fold(title)), d = m && get(m, now);
    if (m && d) { out.day = d; cut(m); break; }
  }
  if (!title) return { title: whole };
  if (out.time && !out.day) {
    const t = new Date(now);
    out.day = dayAt(now, out.time > hhmm(t.getHours() * 60 + t.getMinutes()) ? 0 : 1);
  }
  return { title, ...out };
}

/** Hora de fin del bloque: media hora, sin pasar de medianoche. */
export function blockEndFor(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return hhmm(Math.min(h * 60 + m + 30, 24 * 60 - 1));
}
