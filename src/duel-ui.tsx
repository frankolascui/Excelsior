// Duelo de la Arena: tú contra tu Reflejo (o el fantasma de un amigo), con asaltos de 2 días.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Game } from './screens';
import type { Duel, DuelStat, GameState } from './types';
import {
  activeDuel, army, bestMarks, duelPrize, duelStatus, FORCE_MAX, forceOf, gearBoost, GUARD, lossStreak, missing, ownedRelics, placeBet, power,
  recordRelics, reflection, reflectionTargets, relicOf, roundEnds, settleDuels, startReflection, STAT, statAmount, STATS, surrender, type Round,
} from './duel';
import { cups, league } from './cups';
import { equippedTitle, RARITY, titleDef } from './titles';
import { petInfo } from './pets';
import { avatarInfo } from './avatars';
import { restingOn, dayKey } from './game';
import { AVATARS } from './avatars';
import { PetArt } from './pet-art';
import { Warrior, type Pose } from './warrior-art';
import { BattleBackdrop } from './battle-backdrop';
import { initialOf } from './portrait';
import { Icon } from './icons';
import { InfoTip } from './infotip';
import { Fold } from './fold';
import { ConfirmButton } from './ui';
import { confetti } from './confetti';
import { sfx } from './sfx';
import { useBackClose } from './back';
import { activeBosses, currentMove, templateOf } from './bosses';
import { isUnlocked, unlockLevel } from './unlocks';
import { navState } from './nav-state';
import type { IconName } from './icon-data';
import './duel.css';

// ---------- Piezas ----------

/** Un título con el color de su rareza. */
export function TitleTag({ name, className = '' }: { name: string | null | undefined; className?: string }) {
  const t = titleDef(name);
  if (!t) return null;
  return <span className={`rtitle r-${t.rarity} ${className}`} style={{ ['--rar' as string]: RARITY[t.rarity].color }} title={`Título ${RARITY[t.rarity].name.toLowerCase()}`}>{t.name}</span>;
}

export function LeagueBadge({ n, compact = false }: { n: number; compact?: boolean }) {
  const l = league(n);
  return (
    <span className={compact ? 'league compact' : 'league'} style={{ ['--league' as string]: l.color }} title={l.next ? `Liga de ${l.name}. ${l.next.name} a las ${l.next.min} copas` : `Liga de ${l.name}`}>
      <Icon name="trophy" /> {!compact && <b>{l.name}</b>} <span className="mono">{n}</span>
    </span>
  );
}

function Hearts({ left, max, side }: { left: number; max: number; side: 'me' | 'rival' }) {
  return (
    <span className={`duel-hearts ${side}`} role="img" aria-label={`${left} de ${max} vidas`}>
      {Array.from({ length: max }, (_, i) => <Icon key={i} name="hp" className={i < left ? 'dh on' : 'dh'} />)}
    </span>
  );
}

interface Side { tier: number; name: string; photo?: string; label: string }
const meSide = (s: GameState, now: number): Side => ({ tier: avatarInfo(s, now).index, name: s.profile?.name ?? 'Tú', photo: s.profile?.photo, label: initialOf(s.profile?.name) });

function rivalSide(s: GameState, now: number, d: Duel | null): Side & { sub: string } {
  const me = meSide(s, now);
  if (d?.kind === 'fantasma') return { tier: d.friend!.tier, name: d.friend!.name, label: initialOf(d.friend!.name), sub: 'Fantasma' };
  const r = reflection(s, now);
  const a = d ? AVATARS.find((x) => x.id === d.avatarId) ?? r.avatar : r.avatar;
  return { ...me, tier: AVATARS.indexOf(a), name: `${me.name}, ${a.name}`, sub: d?.formName ?? r.name };
}

/** Segunda fase: al Reflejo le queda media vida o menos y pelea en serio. */
const raging = (d: Duel | null, rival: number, max: number) => !!d && d.kind === 'reflejo' && rival > 0 && rival * 2 <= max;

/** Lo que te dice tu Reflejo: siempre con tus propias marcas. */
function taunt(s: GameState, now: number, d: Duel | null): string {
  const t = d?.targets ?? reflectionTargets(s, now);
  const mark = `${statAmount('foco', Math.max(1, t.foco - 1))} de foco y ${statAmount('habitos', Math.max(1, t.habitos - 1))}`;
  if (!d) return lossStreak(s) > 0 ? 'Has vuelto. Eso es justo lo que yo haría.' : `Yo hice ${mark} en 2 días. ¿Y tú?`;
  const st = duelStatus(s, d, now);
  const cur = st.current;
  if (cur?.crit) return 'Ese golpe… no venía de mí.';
  if (cur?.won) return st.rival === 1 ? 'Uno más y el título es tuyo. Atrévete.' : 'Bien. Ahora hazlo otra vez.';
  if (st.mine === 1) return 'Un asalto más y este título se queda conmigo.';
  if (raging(d, st.rival, st.rivalMax)) return 'Se acabó medirte. Ahora voy en serio.';
  if (cur && missing(cur).length === 1) return 'Noto tu lanza cerca. ¿Vas a parar ahora?';
  return [`Yo hice ${mark}. Tú aún no.`, 'No me ganas con ganas. Me ganas con horas.', 'Conozco todas tus excusas. Las inventé yo.'][st.rounds.length % 3];
}

/** La escena: los dos guerreros cara a cara y tu mascota al lado. */
export function DuelScene({ state, now, duel, mine = 'idle', rival = 'idle', rage = false, children }: {
  state: GameState; now: number; duel: Duel | null; mine?: Pose; rival?: Pose; rage?: boolean; children?: ReactNode;
}) {
  const me = meSide(state, now);
  const other = rivalSide(state, now, duel);
  const pet = petInfo(state, state.loadout?.pet, now);
  return (
    <div className={`duel-scene${rage ? ' rage' : ''}`}>
      <BattleBackdrop />
      <span className="duel-light" aria-hidden="true" />
      <span className="duel-fighter me"><Warrior tier={me.tier} photo={me.photo} label={me.label} pose={mine} aura />
        {pet && <span className="duel-pet"><PetArt id={pet.def.id} stage={pet.stage} hungry={pet.hungry} size={84} crack={pet.progress} /></span>}
      </span>
      <span className="duel-fighter rival"><Warrior tier={other.tier} photo={other.photo} label={other.label} spectral rage={rage} flip pose={rival} aura /></span>
      {children}
    </div>
  );
}

const forceText = (n: number) => `+${String(Math.round(n * 10) / 10).replace('.', ',')} %`;

/** Las tres estadísticas de un asalto: cuánto llevas y cuánto hace él. */
function Clashes({ duel, round, canBet, onBet }: { duel: Duel; round: Round; canBet: boolean; onBet: (s: DuelStat) => void }) {
  return (
    <ul className="clashes">
      {round.clashes.map((c) => {
        const force = forceOf(duel, c.stat);
        return (
          <li key={c.stat} className={`clash${c.won ? ' won' : ''}${c.bet ? ' bet' : ''}`}>
            <span className="clash-name"><Icon name={STAT[c.stat].icon} /> <b>{STAT[c.stat].name}</b>
              {c.guard && <span className="clash-chip guard" title={`Se cubre aquí: te cuesta un ${GUARD * 100} % más`}><Icon name="shield" /> En guardia</span>}
              {c.bet && <span className="clash-chip star"><Icon name="lightning-helix" /> Golpe cargado</span>}
            </span>
            <span className="clash-num mono" title={force ? `Tu fuerza aquí: ${forceText(force)}` : undefined}><b>{c.stat === 'foco' ? statAmount('foco', Math.floor(c.have)) : Math.floor(c.have)}</b> / {statAmount(c.stat, c.need)}</span>
            <span className="path-req-bar clash-bar" role="progressbar" aria-label={STAT[c.stat].name} aria-valuenow={Math.min(100, Math.floor((c.have / c.need) * 100))}><span style={{ width: `${Math.min(100, (c.have / c.need) * 100)}%` }} /></span>
            <span className="clash-state">
              {c.won ? <><Icon name="check" /> Le superas</>
                : canBet ? <button type="button" className="link" onClick={() => onBet(c.stat)}>Cargar golpe</button>
                  : <>Faltan {statAmount(c.stat, Math.ceil(c.need - c.have))}</>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Rounds({ rounds }: { rounds: Round[] }) {
  if (!rounds.some((r) => r.closed || r.won)) return null;
  return (
    <ol className="duel-rounds" aria-label="Asaltos">
      {rounds.map((r) => (
        <li key={r.n} className={r.won ? (r.crit ? 'crit' : 'won') : r.closed ? (r.blocked ? 'block' : 'lost') : 'live'}
          title={`Asalto ${r.n + 1}: ${r.won ? (r.crit ? 'golpe crítico' : 'ganado') : r.closed ? (r.blocked ? 'perdido, sin daño' : 'perdido') : 'en juego'}`}>
          {r.won ? <Icon name={r.crit ? 'lightning-helix' : 'check'} /> : r.closed ? <Icon name={r.blocked ? 'shield' : 'x'} /> : r.n + 1}
        </li>
      ))}
    </ol>
  );
}

/** Formas del Reflejo antes del siguiente título. */
export function FormPips({ done, forms }: { done: number; forms: number }) {
  return <span className="form-pips" role="img" aria-label={`${done} de ${forms} formas vencidas`}>{Array.from({ length: forms }, (_, i) => <i key={i} className={i < done ? 'on' : ''}>◆</i>)}</span>;
}

function Help() {
  return (
    <InfoTip label="Cómo funciona el duelo">
      <p>Tu Reflejo eres tú en tu mejor marca de los últimos 30 días. Para llegar al siguiente título tienes que vencerle.</p>
      <p>Cada asalto dura 2 días. Lo ganas si le superas en 2 de las 3: Foco, Hábitos y Misiones. Si ganas, pierde una vida; si no, la pierdes tú.</p>
      <p>Una vez por asalto puedes <b>cargar el golpe</b> en una de ellas. Si la cumples y ganas, quita 2 vidas.</p>
      <p>Tu mascota, tu título, tu reliquia y tus Villas te dan fuerza: bajan lo que te pide (hasta un {FORCE_MAX} %). Los días de descanso no cuentan y perder no te quita XP.</p>
      <p className="muted small-text">Cuentan 4 h de foco al día como mucho.</p>
    </InfoTip>
  );
}

// ---------- Pantalla ----------

export function DuelPanel({ game, now, onGear }: { game: Game; now: number; onGear: () => void }) {
  const { state } = game;
  const duel = activeDuel(state);
  const mark = cups(state);
  const lg = league(mark);
  const pw = power(state, now);
  const history = (state.duels ?? []).filter((d) => d.result).slice(-8).reverse();
  return (
    <section className="panel duel-panel" aria-labelledby="duel-h" data-tour="duel">
      <header className="panel-head duel-head">
        <h3 id="duel-h">{duel?.kind === 'fantasma' ? `Contra ${duel.friend!.name}` : 'Tu Reflejo'}</h3> <Help />
        <span className="duel-meta">
          <span className="duel-power" title="Tu poder: lo que haces de media en los últimos 14 días"><Icon name="lightning-helix" /> <b className="mono">{pw.value}</b>
            {pw.trend !== 0 && <small className={pw.trend > 0 ? 'up' : 'down'}>{pw.trend > 0 ? '▲' : '▼'} {Math.abs(pw.trend)}</small>}</span>
          <LeagueBadge n={mark} />
        </span>
      </header>
      {duel ? <Fighting game={game} duel={duel} now={now} /> : <Ready game={game} now={now} onGear={onGear} />}
      {lg.next && <p className="league-next"><span className="path-req-bar" aria-hidden="true"><span style={{ width: `${lg.progress * 100}%` }} /></span><span className="muted small-text">{lg.next.min - mark} copas para la liga de {lg.next.name}</span></p>}
      {history.length > 0 && (
        <Fold label="Duelos anteriores" icon="crossed-swords" count={history.length} className="duel-history">
          <ul className="list plain combats">
            {history.map((d) => (
              <li key={d.id} className={d.result!.won ? 'combat win-row' : 'combat'}>
                <Icon name={d.kind === 'fantasma' ? 'users' : 'spartan-helmet'} />
                <span className="combat-name">{d.kind === 'fantasma' ? d.friend!.name : `${d.formName} · ${AVATARS.find((a) => a.id === d.avatarId)?.name}`}</span>
                <span className={d.result!.won ? 'mono win' : 'mono muted'}>{d.result!.won ? `+${d.result!.cups}` : d.result!.cups} <Icon name="trophy" />{d.result!.won && <> · +{d.result!.coins} <Icon name="coin" className="coin-ico" /></>}</span>
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </section>
  );
}

function Ready({ game, now, onGear }: { game: Game; now: number; onGear: () => void }) {
  const { state, act } = game;
  const r = reflection(state, now);
  const targets = reflectionTargets(state, now);
  const best = bestMarks(state, now);
  const relic = relicOf(state.loadout?.relic);
  const own = ownedRelics(state, now).some((x) => x.boss === relic?.boss) ? relic : undefined;
  const pet = petInfo(state, state.loadout?.pet, now);
  const title = equippedTitle(state);
  const gear = gearBoost(state, now);
  const preview = { army: army(state), boost: gear, relic: own?.boss };
  const prize = duelPrize({ id: '', kind: 'reflejo', createdAt: 0, startDay: '', targets, caps: targets, army: 0, avatarId: r.avatar.id, form: r.beyond ? 4 : r.done + 1 });
  const goal = (k: DuelStat) => { const n = Math.max(1, Math.ceil(targets[k] / (1 + forceOf(preview, k) / 100))); return k === 'habitos' ? n : statAmount(k, n); };
  const fresh = !best.foco && !best.habitos && !best.misiones;
  const streak = lossStreak(state);
  return (
    <>
      <DuelScene state={state} now={now} duel={null}><span className="duel-vs" aria-hidden="true">VS</span></DuelScene>
      <div className="duel-intro">
        <h4>{r.beyond ? 'Ya le has vencido. Vuelve a por más' : <>Te espera con el título de {r.avatar.name}</>} {!r.beyond && <FormPips done={r.done} forms={r.forms} />}</h4>
        <p className="duel-quote">«{fresh ? 'Aún no tienes marcas. Empecemos por saber quién eres.' : taunt(state, now, null)}»</p>
        <p className="muted small-text">{streak > 0 ? 'Se ha confiado tras ganarte: hoy te pide un poco menos.' : 'Supérale en 2 de las 3 en cada asalto de 2 días.'}</p>
      </div>
      <ul className="duel-goals">
        {STATS.map((k) => (
          <li key={k}><Icon name={STAT[k].icon} /><span>{STAT[k].name}</span><b className="mono">{goal(k)}</b></li>
        ))}
      </ul>
      <button type="button" className="gear-row" onClick={onGear} aria-label="Cambiar equipo">
        <span className={pet ? 'gear-slot' : 'gear-slot empty'}>{pet ? <PetArt id={pet.def.id} stage={pet.stage} hungry={pet.hungry} size={34} crack={pet.progress} /> : <Icon name="plus" />}<span>{pet ? pet.name : 'Mascota'}<small>{pet ? (pet.hungry ? 'Tiene hambre' : pet.bonus ? forceText(pet.bonus) : 'Aún es un huevo') : 'Elige un huevo'}</small></span></span>
        <span className={title ? 'gear-slot' : 'gear-slot empty'}><Icon name={title?.icon ?? 'plus'} /><span>{title ? <TitleTag name={title.name} /> : 'Título'}<small>{title ? forceText(title.bonus) : 'Sin equipar'}</small></span></span>
        <span className={own ? 'gear-slot' : 'gear-slot empty'}><Icon name={own?.icon ?? 'plus'} /><span>{own?.name ?? 'Reliquia'}<small>{own?.text ?? 'La sueltan los bosses'}</small></span></span>
      </button>
      <div className="duel-cta">
        <button type="button" className="primary big" onClick={() => act((s) => startReflection(s, Date.now()))}><Icon name="crossed-swords" /> Luchar</button>
        <span className="mono muted">+{prize.coins} <Icon name="coin" className="coin-ico" /> · +{prize.cups} <Icon name="trophy" /></span>
      </div>
    </>
  );
}

function Fighting({ game, duel, now }: { game: Game; duel: Duel; now: number }) {
  const { state, act } = game;
  const st = duelStatus(state, duel, now);
  const cur = st.current;
  const ghost = duel.kind === 'fantasma';
  const other = rivalSide(state, now, duel);
  const left = cur ? missing(cur) : [];
  const canBet = !ghost && !!cur && !cur.won && !cur.clashes.some((c) => c.bet);
  const resting = restingOn(state, dayKey(now));
  const rage = raging(duel, st.rival, st.rivalMax);
  return (
    <>
      <div className={rage ? 'duel-hud rage' : 'duel-hud'}>
        <span className="hud-side"><b>{state.profile?.name ?? 'Tú'}</b><Hearts left={st.mine} max={st.myMax} side="me" /></span>
        <span className="hud-mid"><b className="mono">{ghost ? 'Duelo único' : `Asalto ${(cur?.n ?? st.rounds.length) + 1}`}</b><small>{cur ? roundEnds(cur, now) : resting ? 'en descanso' : 'empieza hoy'}</small></span>
        <span className="hud-side right"><b>{ghost ? other.name : other.sub}</b><Hearts left={st.rival} max={st.rivalMax} side="rival" /></span>
      </div>
      <DuelScene state={state} now={now} duel={duel} rage={rage}>{rage && <span className="rage-tag">Segunda fase</span>}</DuelScene>
      {!ghost && <p className="duel-quote">«{taunt(state, now, duel)}»</p>}
      {resting && !cur ? <p className="duel-call">Hoy descansas. El duelo te espera.</p> : cur && (
        <>
          <p className={cur.won ? 'duel-call won' : 'duel-call'}>
            {cur.won ? <><Icon name="check" /> Asalto ganado{ghost ? '' : cur.crit ? ' con golpe crítico' : ''}. {ghost ? '' : 'El siguiente empieza al acabar este.'}</>
              : <>Te {left.length === 1 && left[0].left === 1 ? 'falta' : 'faltan'} <b>{left.map((m) => statAmount(m.stat, m.left)).join(' y ')}</b> para ganar el asalto.</>}
          </p>
          <Clashes duel={duel} round={cur} canBet={canBet} onBet={(k) => { act((s) => placeBet(s, duel.id, k, Date.now())); sfx.confirm(); game.toast(`{i:lightning-helix} Golpe cargado en ${STAT[k].name}: si cumples y ganas, quita 2 vidas`, 'info'); }} />
        </>
      )}
      <div className="duel-foot">
        <Rounds rounds={st.rounds} />
        <ConfirmButton label="Rendirse" confirmLabel="Sí, −10 copas" onConfirm={() => act((s) => surrender(s, duel.id, Date.now()))} />
      </div>
    </>
  );
}

// ---------- Resultado de los asaltos: se ve al volver a la Arena ----------

const SEEN = 'excelsior:duel-seen';
const readSeen = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]; } catch { return []; } };
const markSeen = (ids: string[]) => { try { localStorage.setItem(SEEN, JSON.stringify([...readSeen(), ...ids].slice(-80))); } catch { /* sin almacenamiento */ } };

interface Hit { key: string; duel: Duel; kind: 'intro' | 'won' | 'crit' | 'lost' | 'block' | 'victory' | 'defeat'; round?: Round }

/** Lo que ha pasado y aún no has visto: el último asalto resuelto, o el final del duelo. */
function pendingHit(s: GameState, now: number): Hit | null {
  const d = (s.duels ?? []).at(-1);
  if (!d) return null;
  const seen = readSeen();
  if (d.result) {
    const key = `${d.id}:end`;
    return seen.includes(key) ? null : { key, duel: d, kind: d.result.won ? 'victory' : 'defeat' };
  }
  // Entrada de cine: solo en este dispositivo y al momento de empezar.
  if (now - d.createdAt < 60_000 && !seen.includes(`${d.id}:intro`)) return { key: `${d.id}:intro`, duel: d, kind: 'intro' };
  const st = duelStatus(s, d, now);
  if (st.end) return null; // se está cerrando: enseguida sale el final
  const r = [...st.rounds].reverse().find((x) => x.won || x.closed);
  if (!r) return null;
  const kind = r.crit ? 'crit' : r.won ? 'won' : r.blocked ? 'block' : 'lost';
  const key = `${d.id}:${r.n}:${kind}`;
  return seen.includes(key) ? null : { key, duel: d, kind, round: r };
}

const HIT: Record<Exclude<Hit['kind'], 'intro'>, { title: string; text: string; mine: Pose; rival: Pose }> = {
  won: { title: '¡Asalto ganado!', text: 'Le quitas 1 vida.', mine: 'win', rival: 'idle' },
  crit: { title: '¡Golpe crítico!', text: 'Tu golpe cargado entra de lleno.', mine: 'win', rival: 'idle' },
  lost: { title: 'Asalto perdido', text: 'Pierdes 1 vida. El siguiente empieza ya.', mine: 'idle', rival: 'win' },
  block: { title: '¡Bloqueado!', text: 'El Yelmo de Hades para el golpe. No pierdes vida.', mine: 'idle', rival: 'idle' },
  victory: { title: '¡Victoria!', text: 'Su fuerza ahora es tuya.', mine: 'win', rival: 'fallen' },
  defeat: { title: 'Has caído', text: 'La próxima vez te pedirá un poco menos. No pierdes XP.', mine: 'fallen', rival: 'win' },
};

/** El instante del golpe: tajo de luz, onda y chispas. */
function Impact({ side, crit }: { side: 'me' | 'rival'; crit: boolean }) {
  return (
    <span className={`impact ${side}${crit ? ' crit' : ''}`} aria-hidden="true">
      <svg viewBox="-100 -100 200 200">
        <circle className="im-ring" r="46" />
        {Array.from({ length: 12 }, (_, i) => <path key={i} className="im-ray" d={`M0 -${i % 2 ? 26 : 34} L4 -${i % 2 ? 66 : 96} L-4 -${i % 2 ? 66 : 96}Z`} transform={`rotate(${i * 30 + 8})`} />)}
        <path className="im-slash" d="M-92 34 Q-6 -6 94 -40 Q6 14 -92 34Z" />
      </svg>
    </span>
  );
}

/** Entrada del duelo a pantalla completa: cada uno por su lado, choque y a pelear. Se salta tocando. */
function DuelIntro({ state, now, duel, onClose }: { state: GameState; now: number; duel: Duel; onClose: () => void }) {
  const me = meSide(state, now);
  const other = rivalSide(state, now, duel);
  const ghost = duel.kind === 'fantasma';
  const mine = avatarInfo(state, now).current.name;
  const done = useRef(onClose);
  done.current = onClose;
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // sin animación se queda hasta pulsar
    const t = setTimeout(() => done.current(), 6200);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="arena-overlay duel-intro-cine" role="dialog" aria-modal="true" aria-label={`Duelo contra ${ghost ? other.name : 'tu Reflejo'}`} onClick={onClose}>
      <span className="di-half me"><BattleBackdrop embers={8} /><span className="di-hero"><Warrior tier={me.tier} photo={me.photo} label={me.label} aura /></span></span>
      <span className="di-half rival"><BattleBackdrop embers={8} /><span className="di-hero"><Warrior tier={other.tier} photo={other.photo} label={other.label} spectral flip aura /></span></span>
      <span className="di-seam" aria-hidden="true" />
      <span className="di-name me"><b>{me.name}</b><small>{state.title ?? mine}</small></span>
      <span className="di-name rival"><b>{ghost ? other.name : `${me.name}`}</b><small>{ghost ? 'Su fantasma' : `${other.sub} · ${AVATARS[other.tier].name}`}</small></span>
      <span className="di-vs" aria-hidden="true">VS</span>
      <span className="di-flash" aria-hidden="true" />
      {!ghost && <p className="di-quote">«{taunt(state, now, duel)}»</p>}
      <p className="di-fight">¡A luchar!</p>
      <button type="button" className="di-skip ghost small" onClick={onClose}>Saltar</button>
    </div>
  );
}

export function DuelResultOverlay({ game, now }: { game: Game; now: number }) {
  const { state } = game;
  const [hit, setHit] = useState<Hit | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Se da por visto al cerrarlo: si otra ventana lo tapa antes, vuelve a salir.
  const close = () => { if (hit) markSeen([hit.key]); setHit(null); };
  useBackClose(!!hit, close);
  useEffect(() => {
    if (hit) return;
    const p = pendingHit(state, Date.now());
    if (!p) return;
    setHit(p);
    if (p.kind === 'intro') sfx.duel();
    else if (p.kind === 'victory') { confetti({ big: true, count: 200 }); setTimeout(() => sfx.victory(), 250); }
    else if (p.kind === 'crit') setTimeout(() => sfx.thunder(), 380);
    else if (p.kind === 'won' || p.kind === 'lost') setTimeout(() => sfx.strike(), 380);
    else sfx.undo();
  }, [state, now, hit]);
  useEffect(() => {
    if (!hit) return;
    box.current?.querySelector<HTMLButtonElement>('button.primary')?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { markSeen([hit.key]); setHit(null); } };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [hit]);
  if (!hit) return null;
  if (hit.kind === 'intro') return <DuelIntro state={state} now={now} duel={hit.duel} onClose={close} />;
  const h = HIT[hit.kind];
  const d = hit.duel;
  const r = d.kind === 'reflejo' ? reflection(state, now) : null;
  const after = d.result ? null : duelStatus(state, d, now);
  const ready = avatarInfo(state, now).ready;
  return (
    <div className={`arena-overlay duel-result k-${hit.kind}`} role="dialog" aria-modal="true" aria-label={h.title} onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="arena-overlay-card" ref={box}>
        <p className="eyebrow">{d.kind === 'fantasma' ? `Contra ${d.friend!.name}` : `Contra tu ${d.formName}`}{hit.round && d.kind === 'reflejo' ? ` · Asalto ${hit.round.n + 1}` : ''}</p>
        <DuelScene state={state} now={now} duel={d} mine={h.mine} rival={h.rival} rage={!!after && raging(d, after.rival, after.rivalMax)}>
          {hit.kind !== 'block' && hit.kind !== 'defeat' && hit.kind !== 'victory' && <Impact side={hit.kind === 'lost' ? 'me' : 'rival'} crit={hit.kind === 'crit'} />}
          {hit.kind === 'victory' && d.kind === 'reflejo' && <span className="soul" aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ ['--i' as string]: i, ['--y' as string]: `${(i * 37) % 100 - 50}px` }} />)}</span>}
          {(hit.kind === 'won' || hit.kind === 'crit') && <span className="duel-dmg mono">−{hit.round!.dealt}</span>}
          {hit.kind === 'lost' && <span className="duel-dmg me mono">−1</span>}
        </DuelScene>
        <h2 className="duel-title">{h.title}</h2>
        {hit.kind === 'crit' ? <p>Tu golpe cargado le quita {hit.round!.dealt} vidas.</p> : h.text && !(hit.kind === 'victory' && d.kind === 'fantasma') && <p>{h.text}</p>}
        {hit.kind === 'victory' && (
          <>
            <p className="victory-loot mono">+{d.result!.coins} <Icon name="coin" className="coin-ico" /> · +{d.result!.cups} <Icon name="trophy" /></p>
            {r && (ready ? <p><Icon name="candle" /> Ya puedes hacer el ritual de {r.avatar.name}.</p>
              : !r.beyond && r.forms > 1 ? <p>Vuelve como «{r.name}». <FormPips done={r.done} forms={r.forms} /></p>
                : <p>Le has superado del todo. Completa lo que falte en el Camino del héroe.</p>)}
          </>
        )}
        <button type="button" className="primary big" onClick={close}>{hit.kind === 'defeat' ? 'Volveré' : 'Seguir'}</button>
      </div>
    </div>
  );
}

// ---------- Vigilancia desde cualquier pantalla ----------

/** Cierra los duelos terminados, apunta reliquias y avisa cuando ganas un asalto, estés donde estés. */
export function useDuelWatch(game: Game, ready: boolean) {
  const { state, act, toast } = game;
  const last = useRef<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!ready) return;
    const now = Date.now();
    const relics = recordRelics(state, now);
    if (relics !== state) {
      // Las que ya tenías de antes entran sin avisar una a una.
      const got = relics.relicsSeen!.slice(state.relicsSeen?.length ?? 0);
      if (got.length === 1) toast(`{i:sparkles} Nueva reliquia: ${relicOf(got[0].id)!.name}. Equípala en la Arena`, 'level');
      act((s) => recordRelics(s, now));
      return;
    }
    const d = activeDuel(state);
    if (!d) { last.current = null; return; }
    const st = duelStatus(state, d, now);
    const key = `${d.id}:${st.current?.n ?? '-'}:${st.current?.won ? 1 : 0}:${st.current?.crit ? 1 : 0}`;
    if (st.end) {
      if (last.current !== null && location.hash !== '#arena') toast(st.end.won ? '{i:trophy} ¡Has ganado el duelo! Tu botín está en la Arena' : 'Tu duelo ha terminado. Míralo en la Arena', st.end.won ? 'level' : 'info', 5000);
      act((s) => settleDuels(s, now));
    } else if (last.current && last.current !== key && st.current?.won && location.hash !== '#arena') {
      toast(st.current.crit ? '{i:lightning-helix} ¡Golpe crítico en la Arena!' : '{i:crossed-swords} ¡Asalto ganado en la Arena!', 'level');
    }
    last.current = key;
  }, [state, ready, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}

const goArena = (view: typeof navState.arenaView) => { navState.arenaView = view; location.hash = '#arena'; };

/** Lo que la Arena te pide ahora: el asalto abierto y los ataques que puedes parar. */
function arenaOrders(s: GameState, now: number) {
  const out: { id: string; icon: IconName; text: ReactNode; when: string; urgent: boolean; view: 'duelo' | 'bosses' }[] = [];
  const d = activeDuel(s);
  const cur = d && duelStatus(s, d, now).current;
  if (d && cur && !cur.won) {
    const when = roundEnds(cur, now);
    out.push({
      id: d.id, icon: 'crossed-swords', when, urgent: when === 'termina hoy', view: 'duelo',
      text: <><b>{missing(cur).map((m) => statAmount(m.stat, m.left)).join(' y ')}</b> para vencer {d.kind === 'fantasma' ? `a ${d.friend!.name}` : 'a tu Reflejo'} en este asalto</>,
    });
  } else if (!d) out.push({ id: 'reto', icon: 'crossed-swords', when: '', urgent: false, view: 'duelo', text: <>Tu Reflejo te espera en la Arena</> });
  for (const b of activeBosses(s, now)) {
    const m = currentMove(s, b, now);
    if (!m || m.parriedAt !== null) continue;
    const h = Math.ceil((m.to - now) / 3_600_000);
    out.push({ id: b.id, icon: 'shield', when: h > 24 ? 'en 2 días' : `en ${h} h`, urgent: h <= 24, view: 'bosses', text: <><b>{m.text}</b> para parar a {templateOf(b)?.short ?? b.name}</> });
  }
  return out;
}

/** Órdenes de la Arena: en el Tablón, todas; en Hoy, solo la primera. */
export function ArenaOrders({ state, now, brief = false }: { state: GameState; now: number; brief?: boolean }) {
  if (!isUnlocked(state, 'arena') || restingOn(state, dayKey(now))) return null;
  const list = arenaOrders(state, now).sort((a, b) => Number(b.urgent) - Number(a.urgent)).slice(0, brief ? 1 : 4);
  if (!list.length) return null;
  const rows = list.map((o) => (
    <button key={o.id} type="button" className={`arena-order${o.urgent ? ' urgent' : ''}`} onClick={() => goArena(o.view)}>
      <Icon name={o.icon} /><span>{o.text}</span>{o.when && <small className="mono">{o.when}</small>}<Icon name="chevron-right" className="ao-go" />
    </button>
  ));
  if (brief) return <div className="arena-orders brief">{rows}</div>;
  return <section className="panel arena-orders" aria-labelledby="ao-h"><h3 id="ao-h"><Icon name="nav-arena" /> Órdenes de la Arena</h3>{rows}</section>;
}

/** En el Camino del héroe: el boss que guarda el siguiente título eres tú. */
export function ReflectionGate({ state, now }: { state: GameState; now: number }) {
  const r = reflection(state, now);
  const open = isUnlocked(state, 'arena');
  const fighting = activeDuel(state, 'reflejo');
  if (!r.forms) return null;
  const me = meSide(state, now);
  return (
    <div className={r.beyond ? 'reflex-gate done' : 'reflex-gate'}>
      <span className="rg-art"><Warrior tier={r.index} photo={me.photo} label={me.label} spectral aura={!r.beyond} flip size={110} pose={r.beyond ? 'fallen' : 'idle'} /></span>
      <span className="rg-text">
        <b>{r.beyond ? 'Has vencido a tu Reflejo' : `${r.avatar.name}: tu Reflejo guarda este título`}</b> <FormPips done={r.done} forms={r.forms} />
        <small className="muted">{r.beyond ? 'El paso está libre.' : 'Eres tú en tu mejor versión. Para pasar, supérate.'}</small>
      </span>
      {!r.beyond && (open ? <button type="button" className="primary" onClick={() => goArena('duelo')}><Icon name="crossed-swords" /> {fighting ? 'Volver al duelo' : 'Luchar'}</button>
        : <span className="muted small-text"><Icon name="lock" /> Arena en el nivel {unlockLevel('arena')}</span>)}
    </div>
  );
}
