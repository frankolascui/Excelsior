// Duelos de amigos (Social): la liga entre los tuyos y un botón para retar al fantasma de cada uno.
// El fantasma juega a su ritmo de los últimos 14 días, así que nadie tiene que estar conectado.
import { useState } from 'react';
import type { Game } from './screens';
import type { PetId, Stage } from './pets';
import { useCloud } from './cloud';
import { useSocial, type PublicProfile } from './social';
import { Face, ProfileDialog } from './friends';
import { activeDuel, duelStatus, ghostPace, missing, powerOf, startGhost, statAmount } from './duel';
import { dayKey, shiftDay } from './game';
import { freshMe } from './ranking-ui';
import { isUnlocked } from './unlocks';
import { LeagueBadge, TitleTag } from './duel-ui';
import { PetArt } from './pet-art';
import { petDef } from './pets';
import { Icon } from './icons';
import { InfoTip } from './infotip';
import { navState } from './nav-state';
import { sfx } from './sfx';

const SHOWN = 5;

/** Quién ha vencido a tu fantasma esta semana y aún no le has devuelto el golpe. */
export function challengers(people: PublicProfile[], me: string, avenged: { id: string; day: string }[], now: number) {
  const since = dayKey(shiftDay(now, -7));
  return people.flatMap((p) => {
    const hit = p.stats?.arena?.last?.filter((l) => l.v === me && l.w && l.d >= since).at(-1);
    return hit && !avenged.some((a) => a.id === p.user_id && a.day >= hit.d) ? [{ p, day: hit.d }] : [];
  });
}

export function FriendDuels({ game }: { game: Game }) {
  const { state, act } = game;
  const me = useCloud().userId!;
  const social = useSocial();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<PublicProfile | null>(null);
  const now = Date.now();
  const friends = social.rows.filter((r) => r.status === 'accepted').map((r) => social.people[r.requester === me ? r.addressee : r.requester]).filter(Boolean);
  if (!isUnlocked(state, 'arena') || !friends.length) return null;
  const mine = freshMe(me, state, social.me, now);
  const rows = [mine, ...friends].sort((a, b) => (b.stats?.arena?.cups ?? 0) - (a.stats?.arena?.cups ?? 0) || b.xp - a.xp);
  const duel = activeDuel(state);
  const cur = duel?.kind === 'fantasma' ? duelStatus(state, duel, now).current : null;
  const avenged = (state.duels ?? []).filter((d) => d.kind === 'fantasma' && d.friend && d.result?.won).map((d) => ({ id: d.friend!.id, day: d.result!.day }));
  const rivals = challengers(friends, me, avenged, now);
  const myPower = mine.stats.arena?.power ?? 0;
  const at = rows.indexOf(mine);
  const shown = all ? rows : rows.filter((_, i) => i < SHOWN || i === at);
  const goArena = () => { navState.arenaView = 'duelo'; location.hash = '#arena'; };
  function challenge(p: PublicProfile) {
    const rhythm = ghostPace(p.stats, Date.now());
    if (!rhythm) return;
    act((s) => startGhost(s, { id: p.user_id, name: p.name, tier: p.avatar_index, cups: p.stats?.arena?.cups ?? 0 }, rhythm, Date.now()));
    sfx.summon();
    goArena();
  }
  const button = (p: PublicProfile, label = 'Retar') => (
    <button type="button" className="secondary small" disabled={!!duel || !ghostPace(p.stats, now)} onClick={() => challenge(p)}
      title={duel ? 'Termina antes tu duelo' : ghostPace(p.stats, now) ? `Retar al fantasma de ${p.name}` : `${p.name} aún no tiene actividad reciente`}><Icon name="crossed-swords" /> {label}</button>
  );
  return (
    <section className="panel friend-duels" aria-labelledby="fd-h">
      <header className="panel-head"><h3 id="fd-h"><Icon name="nav-arena" /> Duelos de amigos</h3>
        <InfoTip label="Cómo funcionan los duelos de amigos"><p>Retas al fantasma de un amigo: lo que hace de media en 2 días. Tienes 2 días para superarle en 2 de las 3: Foco, Hábitos y Misiones.</p><p>Ganar da copas; perder quita 10. Vencer a alguien con más copas da más. A tu amigo no le quita nada.</p></InfoTip>
      </header>
      {duel?.kind === 'fantasma' && (
        <button type="button" className="arena-order" onClick={goArena}><Icon name="crossed-swords" /><span>{cur && !cur.won ? <><b>{missing(cur).map((m) => statAmount(m.stat, m.left)).join(' y ')}</b> para vencer a {duel.friend!.name}</> : <>Tu duelo contra {duel.friend!.name}</>}</span><Icon name="chevron-right" className="ao-go" /></button>
      )}
      {rivals.map(({ p }) => <p key={p.user_id} className="revenge"><Icon name="alert" /> <span><b>{p.name}</b> ha vencido a tu fantasma.</span> {button(p, 'Revancha')}</p>)}
      <ol className="fd-list">
        {shown.map((p) => {
          const a = p.stats?.arena;
          const self = p === mine;
          const pace = ghostPace(p.stats, now);
          const pow = a?.power ?? (pace ? powerOf(pace) : 0);
          const pet = a?.pet && petDef(a.pet.id) ? a.pet : null;
          return (
            <li key={p.user_id} className={self ? 'me' : ''}>
              <span className="fd-pos mono">{rows.indexOf(p) + 1}</span>
              <button type="button" className="fd-who" onClick={() => !self && setOpen(p)} disabled={self}>
                <span className="fd-face"><Face p={p} size={44} />{pet && <PetArt id={pet.id as PetId} stage={Math.max(0, Math.min(3, pet.stage)) as Stage} size={26} />}</span>
                <span className="fd-name"><b>{p.name}{self && ' (tú)'}</b>{p.stats?.title ? <TitleTag name={p.stats.title} /> : <small className="muted">{p.avatar_name}</small>}</span>
              </button>
              <LeagueBadge n={a?.cups ?? 0} />
              <span className="fd-power mono" title="Poder: lo que hace de media cada 2 días"><Icon name="lightning-helix" /> {pow}{!self && pow > 0 && myPower > 0 && <small className={pow > myPower * 1.15 ? 'hard' : pow < myPower * 0.85 ? 'easy' : ''}>{pow > myPower * 1.15 ? 'más fuerte' : pow < myPower * 0.85 ? 'más débil' : 'igualado'}</small>}</span>
              {self ? <span className="fd-act" /> : <span className="fd-act">{button(p)}</span>}
            </li>
          );
        })}
      </ol>
      {rows.length > shown.length && <button type="button" className="link" onClick={() => setAll(true)}>Ver a los {rows.length}</button>}
      {open && <ProfileDialog game={game} p={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
