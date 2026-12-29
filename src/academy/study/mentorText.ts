// Lo que el mentor lee de cada sitio, en texto. Solo datos que ya ves en pantalla.
import { listExercises, listPageTexts } from './api';
import { splitExercises } from './exercises';
import { forMentor } from './mentor';
import type { Overview, TopicState } from './overview';
import { stepsOf } from './path';

const pct = (n: number | null) => (n === null ? 'sin datos' : `${n} %`);

/** Una línea por tema: dominio, por qué y siguiente paso. */
export function topicLine(t: TopicState): string {
  return `- ${t.topic.title}: dominio ${pct(t.progress.score)}${t.daysLeft !== null ? `, entra en un examen en ${t.daysLeft} días` : ''}. Siguiente paso: ${t.next.text}.${t.progress.reasons.length ? ` ${t.progress.reasons.join('; ')}.` : ''}`;
}

/** Vista general: asignaturas, exámenes y temas. */
export function overviewText(ov: Overview | null, subjectId?: string): string {
  if (!ov) return 'El estudiante está en Academy, su app de estudio.';
  const subjects = ov.subjects.filter((s) => !subjectId || s.id === subjectId);
  const exams = ov.exams.filter((e) => !subjectId || e.exam.subject_id === subjectId);
  return [
    `Hoy es ${new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`,
    exams.length ? `Exámenes:\n${exams.map((e) => `- ${e.exam.title} (${e.subject?.name ?? ''}), en ${e.daysLeft} días: ${e.verdict.title.toLowerCase()}, dominio ${pct(e.verdict.score)} y le tocaría ${e.verdict.expected} %.`).join('\n')}` : 'Sin exámenes con fecha.',
    ...subjects.map((s) => `Asignatura ${s.name}:\n${[...ov.topics.values()].filter((t) => t.topic.subject_id === s.id).map(topicLine).join('\n') || '- sin temas'}`),
  ].join('\n\n');
}

/** Un tema: cómo va, los ejercicios fallados y sus apuntes. */
export async function topicText(title: string, topicId: string, subject: string, state: TopicState | undefined, own: boolean): Promise<string> {
  const [pages, sheets] = await Promise.all([listPageTexts(topicId).catch(() => []), own ? listExercises(topicId).catch(() => []) : Promise.resolve([])]);
  const failed = sheets.flatMap((s) => splitExercises(s.content).items.filter((i) => s.marks?.[i.key] === 'fail').map((i) => `- ${i.question.trim()}`)).slice(0, 12);
  return [
    `Asignatura: ${subject}. Tema: ${title}.`,
    state ? `${topicLine(state)}\n${stepsOf(state.facts).map((s) => `${s.label}: ${s.note}`).join(' · ')}` : '',
    failed.length ? `Ejercicios que ha fallado:\n${forMentor(failed.join('\n'), 4000)}` : '',
    pages.length ? `Sus apuntes:\n${forMentor(pages.map((p) => `# ${p.title}\n${p.content}`).join('\n\n'), 16_000)}` : 'Aún no tiene apuntes en este tema.',
  ].filter(Boolean).join('\n\n');
}
