// Inventario (V2): el cofre de premios canjeados y los trofeos sociales, con el título que enseñas a tus amigos.
import { useState } from 'react';
import { useFold } from './fold';
import type { Game } from './screens';
import { Chest } from './arena';
import { returnPurchase, shieldsLeft, SHIELD, UNDO_USE_MS, unusedPurchases, usedPurchases } from './economy';
import { TROPHY_KIND, trophies } from './trophies';
import { TitleTag } from './duel-ui';
import { navState } from './nav-state';
import { Glyph, Icon } from './icons';
import './guilds.css';

type Tab = 'cofre' | 'trofeos';
const day = (t: number) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

export function Inventory({ game }: { game: Game }) {
  const fold = useFold('inventory');
  const { state, act } = game;
  const unused = unusedPurchases(state).length;
  const shields = shieldsLeft(state);
  const used = usedPurchases(state).slice(0, 12);
  const now = Date.now();
  const list = [...trophies(state)].sort((a, b) => b.at - a.at);
  const [tab, setTab] = useState<Tab>(unused === 0 && list.length > 0 ? 'trofeos' : 'cofre');
  return (
    <section className={`panel inventory${fold.cls}`} aria-labelledby="inv-h">
      <header className="panel-head chart-head">
        <div>
          <h3 id="inv-h"><Icon name="chest" /> Inventario</h3>
          {state.title && <TitleTag name={state.title} />}
        </div>
        <div className="segmented inv-tabs" role="radiogroup" aria-label="Qué ver">
          <button type="button" role="radio" aria-checked={tab === 'cofre'} className={tab === 'cofre' ? 'seg on' : 'seg'} onClick={() => setTab('cofre')}>
            Cofre <span className="mono">{unused}</span>
          </button>
          <button type="button" role="radio" aria-checked={tab === 'trofeos'} className={tab === 'trofeos' ? 'seg on' : 'seg'} onClick={() => setTab('trofeos')}>
            Trofeos <span className="mono">{list.length}</span>
          </button>
        </div>
        {fold.button}
      </header>

      {tab === 'cofre' && (
        <>
          {unused === 0
            ? <p className="empty">Tu cofre está vacío. Lo que canjees en la tienda de la Arena se guarda aquí hasta que lo uses.</p>
            : <Chest game={game} />}
          {shields > 0 && (
            <p className="inv-shields small-text">
              <Icon name="snowflake" /> <strong>{shields === 1 ? '1 congelado guardado' : `${shields} congelados guardados`}</strong> <span className="muted">de {SHIELD.max}. Se usa desde Hábitos cuando ayer fallaste uno.</span>
            </p>
          )}
          {used.length > 0 && (
            <details className="inv-used">
              <summary className="small-text">Ya usados <span className="mono">{used.length}</span></summary>
              <ul>
                {used.map((p) => (
                  <li key={p.id}>
                    <span className="chest-icon" aria-hidden="true"><Glyph icon={p.icon} /></span>
                    <span className="inv-used-name">{p.name}</span>
                    <span className="muted small-text">{day(p.usedAt as number)}</span>
                    {now - (p.usedAt as number) < UNDO_USE_MS && (
                      <button type="button" className="ghost small" onClick={() => { act((s) => returnPurchase(s, p.id, Date.now())); game.toast(`${p.name} vuelve a tu cofre.`, 'info'); }}>
                        <Icon name="rotate-ccw" /> Devolver al cofre
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {tab === 'trofeos' && (
        <>
          <p className="muted small-text">Lo que ganas con otros: tus primeros aliados (1, 3 y 8 amigos), el estandarte de cada encargo de gremio, ser el MVP de un encargo y la corona de la semana entre amigos. Se quedan aunque cambies de gremio.</p>
          <p className="small-text"><button type="button" className="link" onClick={() => { navState.arenaView = 'equipo'; location.hash = '#arena'; }}>Cambiar tu título</button> <span className="muted">en Arena → Equipo.</span></p>
          {list.length === 0 ? (
            <p className="empty">Aún no tienes trofeos. Añade a tu primer amigo, gana un encargo con tu gremio o termina primero la semana entre tus amigos.</p>
          ) : (
            <ul className="trophy-grid">
              {list.map((t) => (
                <li key={t.id} className={`trophy k-${t.kind}`}>
                  <span className="trophy-icon" aria-hidden="true"><Glyph icon={t.icon} /></span>
                  <span className="trophy-body">
                    <span className="eyebrow">{TROPHY_KIND[t.kind]}</span>
                    <strong>{t.name}</strong>
                    <span className="muted small-text">{[t.detail, day(t.at)].filter(Boolean).join(' · ')}</span>
                    {(t.coins || t.title) && (
                      <span className="small-text">
                        {t.coins ? <>+{t.coins} <Icon name="coin" className="coin-ico" /></> : null}{t.coins && t.title ? ' · ' : ''}{t.title && <>título «{t.title}»</>}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
