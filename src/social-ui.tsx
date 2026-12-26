// Social: el gremio en el centro y los amigos en una barra a la derecha (antes eran dos pestañas).
// En pantallas estrechas no caben las dos columnas: un selector «Gremio · Amigos» cambia de una a otra.
import { useState } from 'react';
import type { Game } from './screens';
import { RequireAccount } from './account';
import { useCloud } from './cloud';
import { FriendsSide } from './friends';
import { FriendDuels } from './friend-duels';
import { GuildBody } from './guilds-ui';
import { isUnlocked, unlockLevel } from './unlocks';
import { levelInfo, totalXp, xpForLevel } from './game';
import { Icon } from './icons';

type Pane = 'gremio' | 'amigos';

export function Social({ game, alerts }: { game: Game; alerts: { amigos: number; gremios: number } }) {
  const userId = useCloud().userId;
  const guildOpen = isUnlocked(game.state, 'gremios');
  const [pane, setPane] = useState<Pane>(() => (location.hash === '#amigos' || !guildOpen ? 'amigos' : 'gremio'));
  const pick = (p: Pane) => {
    setPane(p);
    try { history.replaceState(null, '', p === 'amigos' ? '#amigos' : '#gremios'); } catch { /* sin historial */ }
  };
  const badge = (n: number) => (n > 0 ? <span className="nav-new" aria-label={`${n} pendientes`}>{n}</span> : null);
  return (
    <div className="screen social-screen">
      <div className="title-row social-top">
        <h1 className="screen-title">Social</h1>
        <div className="segmented social-switch" role="tablist" aria-label="Gremio o amigos">
          <button role="tab" aria-selected={pane === 'gremio'} className={pane === 'gremio' ? 'seg on' : 'seg'} onClick={() => pick('gremio')}>
            <Icon name="nav-gremios" /> Gremio {badge(alerts.gremios)}
          </button>
          <button role="tab" aria-selected={pane === 'amigos'} className={pane === 'amigos' ? 'seg on' : 'seg'} onClick={() => pick('amigos')}>
            <Icon name="nav-amigos" /> Amigos {badge(alerts.amigos)}
          </button>
        </div>
      </div>
      <RequireAccount feature="tener amigos y gremio">
        {userId && <FriendDuels game={game} />}
        {userId && (
          <div className={`social-layout pane-${pane}`}>
            <div className="social-main">{guildOpen ? <GuildBody game={game} /> : <GuildLocked game={game} />}</div>
            <aside className="social-side" aria-label="Amigos"><FriendsSide game={game} /></aside>
          </div>
        )}
      </RequireAccount>
    </div>
  );
}

/** Antes del nivel 5: el gremio aún no está, pero los amigos sí. */
function GuildLocked({ game }: { game: Game }) {
  const lvl = unlockLevel('gremios') ?? 5;
  const xp = totalXp(game.state);
  return (
    <section className="panel locked-screen guild-locked">
      <div className="locked-icon" aria-hidden="true"><Icon name="lock" /></div>
      <h3><Icon name="nav-gremios" /> Gremios</h3>
      <p>Se desbloquean en el <strong>nivel {lvl}</strong>. Estás en el nivel {levelInfo(xp).level}: te faltan <strong className="mono">{Math.max(0, xpForLevel(lvl) - xp)} XP</strong>.</p>
      <p className="muted small-text">Mientras tanto, añade amigos: serán tu gremio.</p>
    </section>
  );
}
