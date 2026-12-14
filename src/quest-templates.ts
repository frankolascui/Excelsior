// Misiones prehechas: un catálogo para añadir con un toque, sin pensar en XP,
// más las plantillas propias de cada jugador (GameState.questTemplates).
import type { GameState, QuestTemplate } from './types';
import { addQuest, CUSTOM_LIMITS, uid } from './game';

export interface TemplateGroup {
  id: string;
  name: string;
  items: QuestTemplate[];
}

const t = (id: string, title: string, type: QuestTemplate['type']): QuestTemplate => ({ id, title, type });

/** El XP es el de su tipo: Principal 50, Diaria 20, Secundaria 15. */
export const TEMPLATE_GROUPS: TemplateGroup[] = [
  {
    id: 'estudio', name: 'Estudio', items: [
      t('est-repaso', 'Repasar lo que se dio hoy en clase', 'daily'),
      t('est-ejercicios', 'Hacer 10 ejercicios de un tema', 'daily'),
      t('est-resumen', 'Hacer el resumen de un tema', 'side'),
      t('est-tema', 'Dominar un tema entero para el examen', 'main'),
      t('est-simulacro', 'Hacer un examen de prueba cronometrado', 'main'),
      t('est-leer', 'Leer 20 páginas de un libro', 'daily'),
    ],
  },
  {
    id: 'cuerpo', name: 'Cuerpo', items: [
      t('cue-entrenar', 'Entrenar 45 minutos', 'daily'),
      t('cue-caminar', 'Salir a caminar 30 minutos', 'side'),
      t('cue-dormir', 'Acostarse antes de las 23:30', 'daily'),
      t('cue-cocinar', 'Cocinar una comida sana', 'side'),
      t('cue-frio', 'Ducha fría', 'daily'),
      t('cue-marca', 'Batir una marca personal', 'main'),
    ],
  },
  {
    id: 'personas', name: 'Personas', items: [
      t('per-familia', 'Llamar a alguien de la familia', 'side'),
      t('per-amigo', 'Quedar con un amigo', 'side'),
      t('per-nuevo', 'Hablar con alguien nuevo', 'daily'),
      t('per-cena', 'Comer o cenar con la familia sin móvil', 'daily'),
      t('per-ayudar', 'Ayudar a alguien con algo concreto', 'side'),
      t('per-pendiente', 'Tener esa conversación que llevas aplazando', 'main'),
    ],
  },
  {
    id: 'proyectos', name: 'Proyectos', items: [
      t('pro-hora', 'Avanzar 1 hora en tu proyecto', 'daily'),
      t('pro-aprender', 'Aprender algo práctico con un tutorial', 'side'),
      t('pro-publicar', 'Publicar algo que hayas creado', 'main'),
      t('pro-feedback', 'Enseñar tu trabajo y pedir opinión', 'side'),
      t('pro-semana', 'Planificar la semana', 'side'),
    ],
  },
  {
    id: 'mente', name: 'Mente y orden', items: [
      t('men-evitar', 'Hacer esa tarea que llevas días evitando', 'main'),
      t('men-redes', 'Un día sin redes sociales', 'main'),
      t('men-meditar', 'Meditar 10 minutos', 'daily'),
      t('men-diario', 'Escribir el diario', 'daily'),
      t('men-ordenar', 'Ordenar la habitación', 'side'),
      t('men-bandeja', 'Dejar a cero emails y mensajes', 'side'),
    ],
  },
];

/** Añade una misión desde una plantilla (prehecha o propia). */
export function addFromTemplate(s: GameState, tpl: QuestTemplate, now: number): GameState {
  return addQuest(s, tpl.title, tpl.type, now, { xp: tpl.xp });
}

/** ¿Ya tienes pendiente una misión con ese nombre? (para no duplicarla sin querer) */
export function hasPending(s: GameState, title: string): boolean {
  const k = title.trim().toLowerCase();
  return s.quests.some((q) => !q.completedAt && q.title.trim().toLowerCase() === k);
}

export function saveTemplate(s: GameState, tpl: Omit<QuestTemplate, 'id'>): GameState {
  const title = tpl.title.trim();
  if (!title) return s;
  const own: QuestTemplate = { id: uid(), title, type: tpl.type };
  if (tpl.xp !== undefined) own.xp = Math.max(0, Math.min(CUSTOM_LIMITS.questXp, Math.round(tpl.xp)));
  return { ...s, questTemplates: [...(s.questTemplates ?? []), own] };
}

export function deleteTemplate(s: GameState, id: string): GameState {
  return { ...s, questTemplates: (s.questTemplates ?? []).filter((x) => x.id !== id) };
}
