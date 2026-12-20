// Encargos que te ofrecen los NPC (hoy, Hiperión con los pasos de tus caminos de Project Zero).
// Los aceptados van al Tablón como cualquier encargo.
import { useState } from 'react';
import type { Game } from './screens';
import { acceptPath, pathOffers, skipOffer, skippedToday, useActivePaths, usePathSync } from './sss-paths';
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
