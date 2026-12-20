// Bloque «Del camino» en Hoy: las prácticas que elegiste en SSS para hoy. Solo sale si hay alguna.
import type { Game } from './screens';
import { Icon } from './icons';
import { sfx } from './sfx';
import { reconcileSssXp, setSssDone, sssRows, useSssToday, type SssPractice } from './sss-today';

export function SssPanel({ game }: { game: Game }) {
  const apply = (list: SssPractice[]) => {
    const r = reconcileSssXp(game.state, list, Date.now());
    if (r.state !== game.state) game.act((st) => reconcileSssXp(st, list, Date.now()));
  };
  // Los pasos que ya son encargos de un camino salen en «¿Qué hago ahora?»: aquí no se repiten.
  const linked = new Set(game.state.quests.map((q) => q.sss?.stepId).filter(Boolean));
  const list = useSssToday(apply).filter((p) => !linked.has(p.stepId));
  if (!list.length) return null;
  const done = list.filter((p) => p.doneAt).length;
  const toggle = async (p: SssPractice) => {
    const ok = await setSssDone(p.id, !p.doneAt);
    if (!ok) { game.toast('No se pudo guardar. Revisa la conexión.', 'info'); return; }
    if (!p.doneAt) sfx.place();
    game.act((st) => reconcileSssXp(st, sssRows(), Date.now()), 'Tope diario de XP por misiones alcanzado: la práctica cuenta igual.');
  };
  return (
    <section className="panel academy-today sss-today" aria-label="Del camino (Project Zero)" data-testid="sss-today">
      <div className="academy-today-row">
        <p className="academy-today-txt">
          <Icon name="mountain-climb" />
          <b>Del camino</b>
          <span className="muted"> · {done}/{list.length} prácticas de Project Zero</span>
        </p>
      </div>
      <ol className="top3-list">
        {list.map((p) => (
          <li key={p.id} className={p.doneAt ? 'done' : ''}>
            <button className={`check${p.doneAt ? ' checked' : ''}`} aria-label={p.doneAt ? `Deshacer ${p.title}` : `Hecha: ${p.title}`}
              title={p.doneAt ? 'Deshacer' : 'Marcar hecha'} onClick={() => void toggle(p)}>✓</button>
            <span className="top3-title"><span className="item-path">{p.pathTitle}</span>{p.title}{p.drill && <span className="muted"> · {p.drill}</span>}</span>
            <span className="muted mono small">+{p.xp} XP</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
