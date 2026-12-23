// Encargos que te ofrecen los NPC (hoy, Hiperión con los pasos de tus caminos de Project Zero).
// Los aceptados van al Tablón como cualquier encargo.
import { useState } from 'react';
import type { Game } from './screens';
import { acceptPath, areaOfPath, movePath, pathOffers, skipOffer, skippedToday, useActivePaths, usePathRealms, usePathSync } from './sss-paths';
import { AREAS, type AreaId } from './areas';
import { Select } from './pickers';
import { loadTutorial } from './tutorial';
import { Icon } from './icons';
import './paths.css';

/** Sin interfaz: mantiene los caminos al día en toda la app (va en App). */
export function PathSync({ game }: { game: Game }) {
  usePathSync(game);
  return null;
}

/**
 * Encargos que te ofrecen (por ahora, Hiperión con el paso de tus caminos de «Ahora», máx. 3).
 * Aceptar lo pone en el Tablón; «Ahora no» lo esconde hasta mañana.
 */
export function OfferStrip({ game, now }: { game: Game; now: number }) {
  const { state, act } = game;
  const paths = useActivePaths();
  const [, redraw] = useState(0);
  const skipped = skippedToday(now);
  const list = pathOffers(state, paths).filter((p) => !skipped[p.step.id]);
  if (!list.length) return null;
  const guide = loadTutorial().guide;
  return (
    <section className="panel offer-strip" aria-label="Encargos ofrecidos" data-testid="offer-strip">
      <p className="offer-head">
        <span className="path-guide" aria-hidden="true"><Icon name="scroll" /></span>
        <span><b>{guide}</b> te ofrece {list.length === 1 ? 'un encargo' : `${list.length} encargos`}</span>
      </p>
      <ul className="offer-list">
        {list.map((p) => (
          <li key={p.step.id} className="offer">
            <span className="offer-txt">
              <span className="item-path">Camino · {p.title}</span>
              <span className="offer-title">{p.step.title}</span>
            </span>
            <span className="offer-xp mono">+{p.step.xp} XP</span>
            <span className="offer-actions">
              <button type="button" className="ghost small" onClick={() => { skipOffer(p.step.id, Date.now()); redraw((n) => n + 1); }}>Ahora no</button>
              <button type="button" className="primary small" onClick={() => act((st) => acceptPath(st, p, Date.now()))}><Icon name="check" /> Aceptar</button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Caminos que construyen un subreino. Desde aquí se cambia un camino de área (lo construido va con él). */
export function AreaPaths({ game, area }: { game: Game; area: string }) {
  const { state, act } = game;
  const all = usePathRealms();
  // sin leer aún Project Zero no se sabe qué caminos hay
  if (!all.length) return null;
  const mine = all.filter((p) => areaOfPath(state, p) === area && (p.open || p.built.length));
  const options = AREAS.map((a) => ({ value: a.id, label: a.name, group: a.blockName }));
  return (
    <section className="panel" aria-labelledby="area-paths-h" data-testid="area-paths">
      <h3 id="area-paths-h">Caminos de este subreino</h3>
      {mine.length === 0 && <p className="muted small-text">Ningún camino construye aquí. Puedes traer uno: ábrelo en su subreino y cambia su área.</p>}
      <ul className="offer-list">
        {mine.map((p) => (
          <li key={p.goalId} className="offer area-path">
            <span className="offer-txt">
              <span className="offer-title">{p.title}</span>
              <span className="muted small-text">{p.built.length} de {p.built.length + (p.open ? p.undone.length : 0)} pasos</span>
            </span>
            <Select<AreaId> value={areaOfPath(state, p)} options={options} label={`Área de ${p.title}`} onChange={(a) => act((st) => movePath(st, p.goalId, a, all, Date.now()))} />
          </li>
        ))}
      </ul>
    </section>
  );
}
