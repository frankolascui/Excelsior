import { useState } from 'react';
import type { CheckItem } from '../study/checks';
import { sfx } from '../sfx';
import { Icon } from './Icon';

type Verdict = 'yes' | 'no';

/**
 * Un bloque «Compruébalo»: cada pregunta con su «Ver solución» en el sitio.
 * «La sabía / No la sabía» solo pinta la pregunta en esta visita: no se guarda nada.
 */
export function Checks({ items, render }: { items: CheckItem[]; render: (md: string) => React.ReactNode }) {
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const [verdict, setVerdict] = useState<Record<number, Verdict>>({});
  const withAnswer = items.map((it, i) => (it.answer ? i : -1)).filter((i) => i >= 0);
  const allOpen = withAnswer.length > 0 && withAnswer.every((i) => open.has(i));

  const toggle = (i: number) => setOpen((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const judge = (i: number, v: Verdict) => {
    setVerdict((r) => { const n = { ...r }; if (n[i] === v) delete n[i]; else n[i] = v; return n; });
    sfx.tick();
  };
  const known = Object.values(verdict).filter((v) => v === 'yes').length;
  const judged = Object.keys(verdict).length;

  return (
    <section className="checks" aria-label="Compruébalo">
      <header className="checks-head">
        <span className="checks-title"><Icon name="check" size={16} /> Compruébalo</span>
        {judged > 0 && <span className="checks-score">{known}/{items.length} sabidas</span>}
        {withAnswer.length > 1 && (
          <button type="button" className="ghost small" onClick={() => setOpen(allOpen ? new Set() : new Set(withAnswer))}>
            <Icon name="eye" size={16} /> {allOpen ? 'Ocultar todas' : 'Ver todas'}
          </button>
        )}
      </header>
      <ol className="checks-list">
        {items.map((it, i) => (
          <li key={i} className={verdict[i] ? `check-item is-${verdict[i]}` : 'check-item'}>
            <span className="check-n">{it.n}</span>
            <div className="check-body">
              {render(it.question)}
              {it.answer ? (
                open.has(i) ? (
                  <>
                    <div className="check-answer">{render(it.answer)}</div>
                    <div className="check-actions">
                      <button type="button" className="ghost small" aria-pressed={verdict[i] === 'yes'} onClick={() => judge(i, 'yes')}><Icon name="check" size={14} /> La sabía</button>
                      <button type="button" className="ghost small" aria-pressed={verdict[i] === 'no'} onClick={() => judge(i, 'no')}><Icon name="close" size={14} /> No la sabía</button>
                      <button type="button" className="link small" onClick={() => toggle(i)}>Ocultar</button>
                    </div>
                  </>
                ) : (
                  <button type="button" className="secondary small check-show" onClick={() => toggle(i)}><Icon name="eye" size={14} /> Ver solución</button>
                )
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
