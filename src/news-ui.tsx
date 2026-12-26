// Panel de novedades: una vez por versión (al abrir la app) y el historial completo en Ajustes.
import { useEffect, useState } from 'react';
import { useFold } from './fold';
import { APP_VERSION } from './version';
import { cmpVersion, majorOf, NEWS, newsGroups, newsToAnnounce, type NewsEntry } from './news';
import { Icon } from './icons';
import { useBackClose } from './back';

const longDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

function NewsBody({ entry }: { entry: NewsEntry }) {
  return (
    <>
      {entry.groups.map((g) => (
        <div key={g.name} className="news-group">
          <h4>{g.name}</h4>
          <ul>{g.items.map((it) => <li key={it}>{it}</li>)}</ul>
        </div>
      ))}
    </>
  );
}

function NewsDialog({ entry, onClose, onIndex }: { entry: NewsEntry; onClose: () => void; onIndex?: () => void }) {
  useBackClose(true, onClose);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="news-h" onClick={onClose}>
      <div className="news-dialog" onClick={(e) => e.stopPropagation()}>
        <p className="eyebrow">Novedades · v{entry.version}</p>
        <h2 id="news-h">{entry.title}</h2>
        <div className="news-scroll"><NewsBody entry={entry} /></div>
        <button className="primary big" autoFocus onClick={onClose}>¡A por ello!</button>
        {onIndex && <button type="button" className="link news-all" onClick={onIndex}>Ver todas las versiones</button>}
      </div>
    </div>
  );
}

/** Índice de todas las versiones (de la más nueva a la primera): al pulsar una se ve todo lo que trajo. */
function NewsCenter({ initial, onClose }: { initial: string; onClose: () => void }) {
  useBackClose(true, onClose);
  const [sel, setSel] = useState(initial);
  const entry = NEWS.find((n) => n.version === sel) ?? NEWS[0];
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="news-center-h" onClick={onClose}>
      <div className="news-dialog news-center" onClick={(e) => e.stopPropagation()}>
        <div className="news-center-head">
          <h2 id="news-center-h">Novedades y actualizaciones</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="x" /></button>
        </div>
        <div className="news-center-body">
          <nav className="news-index" aria-label="Versiones">
            {newsGroups().map(({ major, updates }) => {
              const openGroup = majorOf(entry.version) === majorOf(major.version);
              const item = (n: NewsEntry, sub = false) => (
                <button key={n.version} type="button" aria-current={n.version === entry.version ? 'true' : undefined}
                  className={`news-index-item${sub ? ' sub' : ''}${n.version === entry.version ? ' on' : ''}`} onClick={() => setSel(n.version)}>
                  <b className="mono">v{n.version}</b>
                  <span className="news-index-title">{n.title}</span>
                  <span className="news-index-date">{cmpVersion(n.version, APP_VERSION) > 0 ? 'Próximamente' : shortLong(n.date)}</span>
                </button>
              );
              return (
                <div key={major.version} className="news-index-group">
                  {item(major)}
                  {updates.length > 0 && (
                    <div className="news-index-subs">
                      <button type="button" className="news-index-subhead" aria-expanded={openGroup}
                        onClick={() => setSel(openGroup ? major.version : updates[updates.length - 1].version)}>
                        <Icon name={openGroup ? 'chevron-down' : 'chevron-right'} />
                        Actualizaciones {major.version.replace('.0', '')}.x <span className="mono">({updates.length})</span>
                      </button>
                      {openGroup && updates.map((n) => item(n, true))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
          <article className="news-scroll news-center-detail" key={entry.version} aria-live="polite">
            <p className="eyebrow">v{entry.version} · {longDate(entry.date)}{entry.version === APP_VERSION ? ' · la tuya' : ''}{entry.note ? ` · ${entry.note}` : ''}</p>
            <h3 className="news-center-title">{entry.title}</h3>
            <NewsBody entry={entry} />
          </article>
        </div>
      </div>
    </div>
  );
}

const shortLong = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: '2-digit' });

const OPEN_EVENT = 'excelsior:news-open';

/** Abre el índice de novedades en la versión actual (al pulsar la versión de la app). */
export function openNews() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** La versión visible de la app: al pulsarla vuelve a salir el aviso de novedades. */
export function VersionButton({ label, className, onClick }: { label: string; className: string; onClick?: () => void }) {
  return (
    <button type="button" className={`${className} version-btn`} onClick={() => { onClick?.(); openNews(); }} title="Novedades y actualizaciones" aria-label={`${label}: ver novedades y actualizaciones`}>
      <Icon name="sparkles" className="ver-ico" />
      <span className="ver-name">Excelsior RPG</span>
      <span className="ver-tag">V{APP_VERSION}</span>
    </button>
  );
}

/**
 * Sale una vez por versión, nada más entrar. Lo visto se guarda en la partida (no se repite en otro dispositivo).
 * Una partida recién creada no lo ve (todo es nuevo para ella): se marca como vista en silencio.
 * `ready` espera a que la partida de la nube haya llegado, para no enseñarlo si ya se vio en otro dispositivo.
 */
export function NewsGate({ seen, createdAt, ready, blocked, markSeen }: {
  seen: string | null; createdAt: number | null; ready: boolean; blocked: boolean; markSeen: () => void;
}) {
  const [manual, setManual] = useState(false);
  useEffect(() => {
    const on = () => setManual(true);
    window.addEventListener(OPEN_EVENT, on);
    return () => window.removeEventListener(OPEN_EVENT, on);
  }, []);
  const auto = ready ? newsToAnnounce(seen) : null;
  const fresh = !!auto && createdAt !== null && Date.now() - createdAt < 30 * 60_000;
  useEffect(() => {
    if (fresh) markSeen();
  }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = NEWS.find((n) => n.version === APP_VERSION) ?? NEWS[0];
  if (manual && current) return <NewsCenter initial={current.version} onClose={() => { setManual(false); if (auto) markSeen(); }} />;
  if (!auto || fresh || blocked) return null;
  return <NewsDialog entry={auto} onClose={markSeen} onIndex={() => { markSeen(); setManual(true); }} />;
}

/** Historial en Ajustes. Lo que aún no ha salido se marca como «Llega el …». */
export function NewsHistory() {
  const fold = useFold('news-history', false);
  const [open, setOpen] = useState<string | null>(null);
  const [preview, setPreview] = useState<NewsEntry | null>(null);
  const [subs, setSubs] = useState<string | null>(`${majorOf(APP_VERSION)}.0`);
  const row = (n: NewsEntry) => {
    const upcoming = cmpVersion(n.version, APP_VERSION) > 0;
    return (
      <>
        <button type="button" className="news-row" aria-expanded={open === n.version} onClick={() => setOpen(open === n.version ? null : n.version)}>
          <b className="mono">v{n.version}</b> {n.title}
          <span className="muted small-text">{upcoming ? `Llega el ${longDate(n.date)}` : longDate(n.date)}{n.note ? ` · ${n.note}` : ''}</span>
          <Icon name={open === n.version ? 'chevron-down' : 'chevron-right'} />
        </button>
        {open === n.version && (
          <div className="news-detail">
            <NewsBody entry={n} />
            {n.announce !== false && <button type="button" className="link" onClick={() => setPreview(n)}>Ver el aviso tal como sale</button>}
          </div>
        )}
      </>
    );
  };
  return (
    <section className={`panel${fold.cls}`} aria-labelledby="news-hist-h">
      <header className="panel-head"><h3 id="news-hist-h">Novedades</h3><span className="count mono">v{APP_VERSION}</span>{fold.button}</header>
      <ul className="news-list">
        {newsGroups().map(({ major, updates }) => (
          <li key={major.version}>
            {row(major)}
            {updates.length > 0 && (
              <div className="news-subs">
                <button type="button" className="news-subhead" aria-expanded={subs === major.version} onClick={() => setSubs(subs === major.version ? null : major.version)}>
                  <Icon name={subs === major.version ? 'chevron-down' : 'chevron-right'} />
                  Actualizaciones {major.version.replace('.0', '')}.x <span className="mono">({updates.length})</span>
                </button>
                {subs === major.version && <ul className="news-list">{updates.map((n) => <li key={n.version}>{row(n)}</li>)}</ul>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {preview && <NewsDialog entry={preview} onClose={() => setPreview(null)} />}
    </section>
  );
}
