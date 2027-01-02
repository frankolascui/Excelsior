// El encargo «en grande»: un pergamino con título, descripción, fecha, impacto y submisiones.
// Pensado para que más adelante un NPC firme el encargo. Las opciones raras (repetir, partir, borrar) van en «Más opciones».
import { useEffect, useState, type ReactNode } from 'react';
import type { useGame } from './store';
import type { Quest } from './types';
import { BANDS, sealFor, setQuestDescription } from './board';
import { addSubQuest, nextLeafOf } from './tree-actions';
import { childrenOf, effectiveDeadline, hasOpenChildren } from './tree';
import { completeQuest, impactOf, questXp, undoQuest, updateQuest, setQuestDeadline } from './game';
import { setQuestImpact } from './priorities';
import { kingdomName } from './kingdoms';
import { DatePicker, ImpactPicker } from './pickers';
import { Icon } from './icons';
import { toldDone } from './ui';

type Game = ReturnType<typeof useGame>;
const RANK = { alto: 'A', medio: 'B', bajo: 'C' } as const;
/** Icono del medallón según de dónde viene el encargo. */
const medal = (q: Quest): 'books' | 'sparkles' | 'anvil' | 'target' | 'flag' =>
  q.academy ? 'books' : q.sss ? 'sparkles' : q.kingdomId ? 'anvil' : impactOf(q) === 'alto' ? 'target' : 'flag';

export function QuestScroll({ game, quest, onClose, focusQuest, capNote, questOpts, more }: {
  game: Game; quest: Quest; onClose: () => void; focusQuest: (q: Quest) => void; capNote: string;
  questOpts: (q: Quest) => { party: boolean; sound: 'build' | 'reward' };
  more: ReactNode;
}) {
  const { state, act, toast } = game;
  const [desc, setDesc] = useState(quest.description ?? '');
  const [title, setTitle] = useState(quest.title);
  const [sub, setSub] = useState('');
  const [showMore, setShowMore] = useState(false);
  useEffect(() => { setDesc(quest.description ?? ''); setTitle(quest.title); }, [quest.id, quest.description, quest.title]);
  const band = BANDS[impactOf(quest)];
  const dl = effectiveDeadline(state, quest);
  const seal = sealFor(dl, Date.now());
  const kids = childrenOf(state, quest.id);
  const locked = !!quest.sss; // los encargos de camino los crea Project Zero: no se renombran
  const kingdom = kingdomName(state, quest.kingdomId);
  const rank = RANK[impactOf(quest)];
  const code = `ENC-${String([...quest.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 1000, 7)).padStart(3, '0')}`;

  return (
    <article className={`scroll band-${impactOf(quest)}`}>
      <button type="button" className="icon-btn sheet-x" onClick={onClose} aria-label="Cerrar" title="Cerrar"><Icon name="x" /></button>
      <header className="scroll-head">
        <span className={`scroll-rank rank-${impactOf(quest)}`} title={`${band.title}: rango ${rank}`} aria-label={`Rango ${rank}`}>{rank}</span>
        <div>
          <p className="scroll-code mono">{code}</p>
          <p className="scroll-eyebrow">{band.title}</p>
        </div>
        {seal && <span className={`seal scroll-seal ${seal.tone}`}>{seal.label}</span>}
      </header>
      <input
        className="scroll-title" value={title} disabled={locked} maxLength={120} aria-label="Título del encargo"
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => { if (!locked && title.trim() && title.trim() !== quest.title) act((st) => updateQuest(st, quest.id, { title })); }}
      />
      <div className="scroll-medal" aria-hidden="true"><Icon name={medal(quest)} /></div>
      <div className="scroll-meta">
        <ImpactPicker value={impactOf(quest)} label="Importancia" onChange={(v) => act((st) => setQuestImpact(st, quest.id, v))} />
        <DatePicker value={quest.deadline ?? null} label="Fecha límite" placeholder="Sin fecha" clearLabel="Quitar fecha"
          onChange={(d) => act((st) => setQuestDeadline(st, quest.id, d))} />
        <span className="scroll-reward mono">Recompensa · +{questXp(quest)} XP</span>
        {kingdom && <span className="scroll-tag">{kingdom}</span>}
      </div>
      <label className="scroll-label" htmlFor="scroll-desc">Descripción</label>
      <textarea
        id="scroll-desc" className="scroll-desc" rows={4} maxLength={600} value={desc}
        placeholder="Qué hay que hacer, cómo sabrás que está cumplido, notas…"
        onChange={(e) => setDesc(e.target.value)}
        onBlur={() => { if (desc.trim() !== (quest.description ?? '')) act((st) => setQuestDescription(st, quest.id, desc)); }}
      />
      <p className="scroll-label">Tareas del encargo {kids.length > 0 && <span className="mono">{kids.filter((k) => k.completedAt).length}/{kids.length}</span>}</p>
      <ul className="scroll-subs">
        {kids.map((k) => (
          <li key={k.id} className={k.completedAt ? 'done' : ''}>
            <button type="button" className="scroll-check" aria-label={k.completedAt ? `Deshacer ${k.title}` : `Cumplir ${k.title}`}
              onClick={() => act((st) => (k.completedAt ? { state: undoQuest(st, k.id), xp: 0 } : completeQuest(st, k.id, Date.now())), capNote, questOpts(k))}>
              {k.completedAt ? <Icon name="check" /> : null}
            </button>
            <span>{k.title}</span>
          </li>
        ))}
      </ul>
      <form className="scroll-add" onSubmit={(e) => { e.preventDefault(); const t = sub.trim(); if (!t) return; act((st) => addSubQuest(st, quest.id, t, Date.now())); setSub(''); }}>
        <input value={sub} onChange={(e) => setSub(e.target.value)} placeholder="+ Añadir una tarea" maxLength={120} aria-label="Nueva tarea del encargo" />
      </form>
      <div className="scroll-actions">
        <button type="button" className="primary" onClick={() => { onClose(); focusQuest(nextLeafOf(state, quest, Date.now())); }}><Icon name="play" /> Aceptar y empezar</button>
        <button type="button" onClick={() => {
          if (hasOpenChildren(state, quest.id)) { toast('Primero cierra sus submisiones.', 'info'); return; }
          act((st) => completeQuest(st, quest.id, Date.now()), capNote, questOpts(quest)); toldDone(game, quest); onClose();
        }}><Icon name="check" /> Cumplido</button>
        <button type="button" className="link" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>{showMore ? 'Menos opciones' : 'Más opciones'}</button>
      </div>
      {showMore && <ul className="list scroll-more">{more}</ul>}
    </article>
  );
}
