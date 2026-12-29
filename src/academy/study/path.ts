// El camino de un tema: Entender → Recordar → Practicar → Comprobar, y cuál es el siguiente paso.
// Lógica pura, se prueba en path.test.ts. Solo recomienda: no cambia tarjetas ni fechas.
import type { ExamStatus } from './exams';
import { LOW_GRADE } from './plan';

export type StepId = 'entender' | 'recordar' | 'practicar' | 'comprobar';
export const STEPS: readonly { id: StepId; label: string }[] = [
  { id: 'entender', label: 'Entender' },
  { id: 'recordar', label: 'Recordar' },
  { id: 'practicar', label: 'Practicar' },
  { id: 'comprobar', label: 'Comprobar' },
];

export interface PathSim { id: string; title: string; status: ExamStatus; grade: number | null; at: string }
/** Lo que se sabe de un tema (tarjetas sin contar las apartadas). */
export interface PathFacts {
  pages: number;
  /** Archivos y documentos de Material. */
  material?: number;
  cards: number;
  started: number;
  /** Hoy ya no entran más nuevas (límite del día, o tema dominado que espera). */
  noNew?: boolean;
  due: number;
  sheets: number;
  ok: number;
  fail: number;
  sims: readonly PathSim[];
}

export interface Step { id: StepId; label: string; state: 'vacio' | 'en-marcha' | 'hecho'; note: string }
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const grade = (g: number) => String(Math.round(g * 100) / 100).replace('.', ',');
const lastGraded = (f: PathFacts) => f.sims.filter((s) => s.grade !== null).sort((a, b) => a.at.localeCompare(b.at)).pop();

export function stepsOf(f: PathFacts): Step[] {
  const last = lastGraded(f);
  const marked = f.ok + f.fail;
  const of: Record<StepId, Omit<Step, 'id' | 'label'>> = {
    entender: f.pages ? { state: 'hecho', note: count(f.pages, 'hoja', 'hojas') } : f.material ? { state: 'hecho', note: count(f.material, 'archivo', 'archivos') } : { state: 'vacio', note: 'sin apuntes' },
    recordar: !f.cards ? { state: 'vacio', note: 'sin tarjetas' }
      : { state: f.due === 0 && f.started === f.cards ? 'hecho' : 'en-marcha', note: f.due ? `${f.due} para hoy` : f.started < f.cards ? `${f.cards - f.started} sin empezar` : 'al día' },
    practicar: !f.sheets ? { state: 'vacio', note: 'sin ejercicios' }
      : { state: marked > 0 && f.fail === 0 ? 'hecho' : 'en-marcha', note: f.fail ? count(f.fail, 'fallado', 'fallados') : marked ? `${f.ok} bien` : 'sin hacer' },
    comprobar: !f.sims.length ? { state: 'vacio', note: 'sin simulacros' }
      : f.sims.some((s) => s.status === 'sin-corregir') ? { state: 'en-marcha', note: 'por corregir' }
        : last ? { state: (last.grade as number) >= LOW_GRADE ? 'hecho' : 'en-marcha', note: `nota ${grade(last.grade as number)}` } : { state: 'en-marcha', note: 'sin hacer' },
  };
  return STEPS.map((s) => ({ ...s, ...of[s.id] }));
}

export interface NextStep {
  step: StepId;
  /** Qué hacer, en imperativo. */
  text: string;
  why: string;
  /** Repasar abre las tarjetas del tema; un simulacro se abre directo; lo demás abre su pestaña. */
  go: 'tarjetas' | 'pestaña' | { sim: string };
  /** No queda nada pendiente. */
  done?: boolean;
}

/**
 * El siguiente paso de un tema. Manda lo que se pierde si esperas (corregir, repasar) y luego el orden del camino:
 * apuntes, tarjetas, ejercicios y simulacro.
 */
export function nextStep(f: PathFacts): NextStep {
  if (!f.pages && !f.material && !f.cards) return { step: 'entender', text: 'Añade tus apuntes', why: 'Sin apuntes no hay nada que estudiar.', go: 'pestaña' };
  const pending = f.sims.find((s) => s.status === 'sin-corregir');
  if (pending) return { step: 'comprobar', text: `Corrige «${pending.title}»`, why: 'Aprendes de los fallos si los ves pronto.', go: { sim: pending.id } };
  const open = f.sims.find((s) => s.status === 'en-curso');
  if (open) return { step: 'comprobar', text: `Termina «${open.title}»`, why: 'Lo dejaste a medias.', go: { sim: open.id } };
  if (f.due) return { step: 'recordar', text: `Repasa ${count(f.due, 'tarjeta', 'tarjetas')}`, why: 'Tocan hoy: si esperas, se olvidan.', go: 'tarjetas' };
  if (!f.cards) return { step: 'recordar', text: 'Crea tarjetas de tus apuntes', why: 'Leer no basta: recordar es lo que fija.', go: 'pestaña' };
  if (f.started < f.cards / 2 && !f.noNew) return { step: 'recordar', text: 'Empieza las tarjetas nuevas', why: `Te quedan ${f.cards - f.started} sin ver.`, go: 'tarjetas' };
  if (f.fail) return { step: 'practicar', text: `Rehaz ${count(f.fail, 'ejercicio fallado', 'ejercicios fallados')}`, why: 'Ahí está lo que aún no sabes hacer.', go: 'pestaña' };
  if (!f.sheets) return { step: 'practicar', text: 'Añade ejercicios', why: 'Ya recuerdas la teoría: falta aplicarla.', go: 'pestaña' };
  if (!f.ok) return { step: 'practicar', text: 'Haz los ejercicios', why: 'Ya recuerdas la teoría: falta aplicarla.', go: 'pestaña' };
  const ready = f.sims.find((s) => s.status === 'pendiente');
  if (ready) return { step: 'comprobar', text: `Haz «${ready.title}»`, why: 'Sin apuntes y con tiempo, como en el examen.', go: { sim: ready.id } };
  const last = lastGraded(f);
  if (!last) return { step: 'comprobar', text: 'Añade un simulacro', why: 'Es la única forma de saber si llegas.', go: 'pestaña' };
  if ((last.grade as number) < LOW_GRADE) return { step: 'comprobar', text: 'Repite con otro simulacro', why: `Tu última nota fue ${grade(last.grade as number)}.`, go: 'pestaña' };
  return { step: 'recordar', text: 'Tema al día', why: f.started < f.cards ? 'Por hoy está: mañana hay tarjetas nuevas.' : 'Las tarjetas volverán cuando toquen.', go: 'pestaña', done: true };
}

/** Qué tan urgente es un tema: primero el examen más cercano y, dentro, el que peor va. Más bajo = antes. */
export function topicOrder(t: { score: number | null; daysLeft: number | null; done?: boolean }): number {
  return (t.done ? 10_000 : 0) + Math.min(t.daysLeft ?? 60, 60) * 3 + (t.score ?? 0);
}
