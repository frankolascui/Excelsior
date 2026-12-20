import { describe, expect, it } from 'vitest';
import { daysLeft, sealFor, shiftBand } from './board';

const now = new Date(2026, 11, 17, 15).getTime();
describe('tablón', () => {
  it('cuenta días', () => {
    expect(daysLeft('2026-12-17', now)).toBe(0);
    expect(daysLeft('2026-12-19', now)).toBe(2);
    expect(daysLeft('2026-12-16', now)).toBe(-1);
  });
  it('sellos', () => {
    expect(sealFor('2026-12-19', now)?.tone).toBe('rose');
    expect(sealFor('2026-12-22', now)?.tone).toBe('amber');
    expect(sealFor('2026-12-30', now)).toBeNull();
    expect(sealFor(undefined, now)).toBeNull();
    expect(sealFor('2026-12-17', now)?.label).toBe('Hoy');
  });
  it('cambia de franja', () => {
    expect(shiftBand('alto', -1)).toBeNull();
    expect(shiftBand('alto', 1)).toBe('medio');
    expect(shiftBand('bajo', 1)).toBeNull();
  });
});

import { addQuest, createProfile, emptyState } from './game';
import { setQuestDescription } from './board';
describe('descripción', () => {
  it('guarda y borra', () => {
    let st = addQuest(createProfile(emptyState(), 'N', [], now), 'A', 'main', now);
    const id = st.quests[0].id;
    st = setQuestDescription(st, id, '  Detalles  ');
    expect(st.quests[0].description).toBe('Detalles');
    st = setQuestDescription(st, id, '   ');
    expect(st.quests[0].description).toBeUndefined();
  });
});

import { boardBands } from './board';
describe('orden por fecha', () => {
  it('cada franja va por la fecha más cercana, también la de sus submisiones', () => {
    let st = createProfile(emptyState(), 'N', [], now);
    st = addQuest(st, 'Sin fecha', 'main', now, { impact: 'alto' });
    st = addQuest(st, 'Lejos', 'main', now + 1, { impact: 'alto', deadline: '2027-01-30' });
    st = addQuest(st, 'Padre', 'main', now + 2, { impact: 'alto' });
    const padre = st.quests.find((q) => q.title === 'Padre')!;
    st = addQuest(st, 'Hija', 'main', now + 3, { parentId: padre.id, deadline: '2026-12-19' });
    const roots = st.quests.filter((q) => !q.parentId);
    const b = boardBands(st, roots, now);
    expect(b.alto.map((c) => c.quest.title)).toEqual(['Padre', 'Lejos', 'Sin fecha']);
    expect(b.alto[0].seal?.tone).toBe('rose');
  });
});
