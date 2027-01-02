// Duelo de la Arena: tú contra tu Reflejo (o el fantasma de un amigo). Lo que haces son tus golpes y tú los lanzas.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Game } from './screens';
import type { Duel, DuelStat, GameState } from './types';
import {
  activeDuel, clock, DAYS, duelPrize, duelStatus, echoId, FORCE_MAX, lossStreak, MOVE, ownedRelics, playCard, power,
  recordRelics, reflection, reflectionScript, relicOf, settleDuels, startReflection, STATS, surrender, type Card, type DuelState,
} from './duel';
import { cups, league } from './cups';
import { equippedTitle, RARITY, titleDef } from './titles';
import { daimonInfo } from './daimon';
import { avatarInfo } from './avatars';
import { restingOn, dayKey } from './game';
import { AVATARS } from './avatars';
import { DaimonArt } from './daimon-art';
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

/** Barra de vida con el rastro del último golpe y el escudo que tiene en pie. */
function Life({ name, hp, max, shield, side }: { name: string; hp: number; max: number; shield: number; side: 'me' | 'rival' }) {
  return (
    <div className={`life ${side}`}>
      <span className="life-top"><b>{name}</b>{shield > 0 && <span className="life-shield mono" title="Escudo en pie"><Icon name="shield" /> {shield}</span>}</span>
      <span className="life-bar" role="meter" aria-label={`Vida de ${name}`} aria-valuemin={0} aria-valuemax={max} aria-valuenow={hp}>
        <i className="life-trail" style={{ width: `${(hp / max) * 100}%` }} /><i className="life-fill" style={{ width: `${(hp / max) * 100}%` }} />
        <span className="mono">{hp}<small>/{max}</small></span>
      </span>
    </div>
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
const raging = (d: Duel | null, foe: number, max: number) => !!d && d.kind === 'reflejo' && foe > 0 && foe * 2 <= max;

const dayText = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const dayShort = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');

/** Lo que te dice tu Reflejo: siempre con algo que tú hiciste. */
function taunt(s: GameState, now: number, d: Duel | null): string {
  if (!d) {
    const best = reflectionScript(s, now).mirror.at(-1);
    if (!best) return 'Aún no tienes marcas. Empecemos por saber quién eres.';
    return lossStreak(s) > 0 ? 'Has vuelto. Eso es justo lo que yo haría.' : `Soy tú el ${dayText(best)}. ¿Te acuerdas?`;
  }
  const st = duelStatus(s, d, now);
  const best = d.mirror?.[st.day];
  if (raging(d, st.foe, st.foeMax)) return 'Se acabó medirte. Ahora voy en serio.';
  if (st.mine * 3 <= st.myMax) return 'Un poco más y este título se queda conmigo.';
  return best ? `Hoy repito tu ${dayText(best)}. Hora a hora.` : 'Hoy voy suave. Aún te estoy conociendo.';
}

/** Un golpe en pantalla: quién lo da, con qué y cuánto quita. */
interface Fx { id: number; by: 'me' | 'foe' | 'night'; kind: DuelStat; n: number; combo?: boolean; echo?: boolean; text?: string }

/** La escena: los dos guerreros cara a cara y tu Daimon flotando a tu lado. */
export function DuelScene({ state, now, duel, mine = 'idle', rival = 'idle', rage = false, fx, children }: {
  state: GameState; now: number; duel: Duel | null; mine?: Pose; rival?: Pose; rage?: boolean; fx?: Fx | null; children?: ReactNode;
}) {
  const me = meSide(state, now);
  const other = rivalSide(state, now, duel);
  const dm = daimonInfo(state, now);
  return (
    <div className={`duel-scene${rage ? ' rage' : ''}${fx ? ` fx fx-${fx.by} fx-${fx.kind}${fx.combo ? ' fx-combo' : ''}${fx.echo ? ' fx-echo' : ''}` : ''}`}>
      <BattleBackdrop />
      <span className="duel-light" aria-hidden="true" />
      <span className="duel-daimon"><DaimonArt look={dm.look} faded={dm.faded} size={140} /></span>
      <span className="duel-fighter me"><Warrior tier={me.tier} photo={me.photo} label={me.label} pose={mine} aura /></span>
      <span className="duel-fighter rival"><Warrior tier={other.tier} photo={other.photo} label={other.label} spectral rage={rage} flip pose={rival} aura /></span>
      {fx && <Strike key={fx.id} fx={fx} />}
      {children}
    </div>
  );
}

/** El proyectil, el impacto y el número. */
function Strike({ fx }: { fx: Fx }) {
  const target = fx.by === 'me' ? 'rival' : 'me';
  const guard = fx.kind === 'habitos';
  return (
    <span className="strike" aria-hidden="true">
      {guard ? <span className={`ward ${fx.by === 'me' ? 'me' : 'rival'}`}><svg viewBox="-60 -70 120 140"><path d="M0 -62 L50 -44 C52 6 34 42 0 62 C-34 42 -52 6 -50 -44Z" /></svg></span>
        : fx.by !== 'night' && (
          <span className={`bolt ${fx.by === 'me' ? 'me' : 'rival'} b-${fx.kind}`}>
            <svg viewBox="0 0 160 60">{fx.kind === 'foco' ? <><path className="trail" d="M0 30 L120 22 L120 38Z" /><path d="M96 24 H122 L118 10 L160 30 L118 50 L122 36 H96Z" /></> : <path d="M40 2 C110 4 154 26 158 58 C130 34 92 22 40 2Z" />}</svg>
          </span>
        )}
      {!guard && (fx.by !== 'foe') && <Impact side={target} crit={!!fx.combo || fx.by === 'night'} />}
      <span className={`strike-n mono ${guard ? (fx.by === 'me' ? 'me guard' : 'rival guard') : fx.by === 'foe' ? 'air' : target}`}>{guard ? `+${fx.n}` : fx.by === 'foe' ? fx.n : `−${fx.n}`}</span>
      {(fx.combo || fx.text) && <b className="strike-word">{fx.text ?? '¡Tríada!'}</b>}
    </span>
  );
}

const forceText = (n: number) => `+${String(Math.round(n * 10) / 10).replace('.', ',')} %`;

/** El día, hora a hora: arriba lo que lanza él y abajo lo que lanzas tú. */
function DayLine({ duel, st, now }: { duel: Duel; st: DuelState; now: number }) {
  const at = (min: number) => `${Math.max(0, Math.min(100, ((min - 360) / 1080) * 100))}%`; // de 6:00 a 24:00
  const t = new Date(now);
  const min = t.getHours() * 60 + t.getMinutes();
  const foes = duel.script!.filter((x) => x.day === st.day);
  return (
    <div className="dayline" role="img" aria-label={`Hoy lanza ${foes.length} golpes; ${foes.filter((x) => x.min <= min).length} ya han salido`}>
      <span className="dl-track" />
      <span className="dl-past" style={{ width: at(min) }} />
      {foes.map((x) => <i key={x.id} className={`dl-foe k-${x.kind}${x.min <= min ? ' out' : ''}`} style={{ left: at(x.min) }} title={`${clock(x.min)} · ${MOVE[x.kind].name} ${x.value} · ${x.label}`}><Icon name={MOVE[x.kind].icon} /></i>)}
      {st.log.filter((l) => l.t === 'me' && l.day === st.day).map((l) => <i key={l.key} className={`dl-me k-${(l as { kind: DuelStat }).kind}`} style={{ left: at(l.min) }} />)}
      <span className="dl-now" style={{ left: at(min) }} />
      <span className="dl-hours mono" aria-hidden="true"><small>6:00</small><small>12:00</small><small>18:00</small><small>24:00</small></span>
    </div>
  );
}

/** Tu mano: un botón por tipo de golpe. Lanza siempre el más fuerte que tengas. */
function Hand({ st, busy, onPlay, onEcho, daimon }: { st: DuelState; busy: boolean; onPlay: (c: Card) => void; onEcho: () => void; daimon: ReactNode }) {
  return (
    <div className="hand">
      {STATS.map((k) => {
        const mine = st.hand.filter((c) => c.kind === k);
        const top = mine[0];
        const m = MOVE[k];
        const triad = top && st.chain.length === 2 && !st.chain.includes(k);
        return top ? (
          <button key={k} type="button" className={`move k-${k}${triad ? ' triad' : ''}`} disabled={busy} onClick={() => onPlay(top)} title={m.text} aria-label={`${m.name} de ${top.value}: ${top.label}. Tienes ${mine.length}`}>
            <Icon name={m.icon} /><b>{m.name} <span className="mono">{top.value}</span></b><small>{top.label}</small>
            {mine.length > 1 && <span className="move-n mono">×{mine.length}</span>}
            {triad && <span className="move-triad">Tríada</span>}
          </button>
        ) : (
          <button key={k} type="button" className={`move empty k-${k}`} onClick={() => { location.hash = `#${m.tab}`; }}>
            <Icon name={m.icon} /><b>{m.name}</b><small>{m.get} <Icon name="chevron-right" /></small>
          </button>
        );
      })}
      <button type="button" className="move echo" disabled={busy || !st.last || st.echoed} onClick={onEcho} title="Tu Daimon repite tu último golpe a la mitad. Una vez al día.">
        {daimon}<b>Eco</b><small>{st.echoed ? 'Vuelve mañana' : st.last ? `Repite tu ${MOVE[st.last.kind].name}` : 'Tras tu primer golpe'}</small>
      </button>
    </div>
  );
}

/** Formas del Reflejo antes del siguiente título. */
export function FormPips({ done, forms }: { done: number; forms: number }) {
  return <span className="form-pips" role="img" aria-label={`${done} de ${forms} formas vencidas`}>{Array.from({ length: forms }, (_, i) => <i key={i} className={i < done ? 'on' : ''}>◆</i>)}</span>;
}

function Help() {
  return (
    <InfoTip label="Cómo funciona el duelo">
      <p>Tu Reflejo eres tú. En 3 días repite tus 3 mejores días del último mes, a la misma hora en que los hiciste.</p>
      <p>Lo que haces hoy son tus golpes. <b>Foco</b> es una Lanza: pega fuerte, pero su escudo la para. <b>Misión</b> es un Tajo: atraviesa el escudo. <b>Hábito</b> es un Escudo: para lo que te lanza.</p>
      <p>Tres golpes distintos seguidos hacen <b>tríada</b>: el tercero vale un 50 % más. Tu Daimon repite uno a la mitad cada día.</p>
      <p>A medianoche te entra lo que no hayas parado. Lo que no lances sale solo, sin tríada. Si nadie cae, gana quien conserve más vida; el empate es tuyo.</p>
      <p className="muted small-text">Tu equipo da hasta un {FORCE_MAX} % de fuerza. Cuentan 4 h de foco al día. Los descansos no cuentan y perder no quita XP.</p>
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
  const { script, mirror } = reflectionScript(state, now);
  const relic = relicOf(state.loadout?.relic);
  const own = ownedRelics(state, now).some((x) => x.boss === relic?.boss) ? relic : undefined;
  const dm = daimonInfo(state, now);
  const title = equippedTitle(state);
  const prize = duelPrize({ id: '', kind: 'reflejo', createdAt: 0, startDay: '', army: 0, avatarId: r.avatar.id, form: r.beyond ? 4 : r.done + 1 });
  const streak = lossStreak(state);
  return (
    <>
      <DuelScene state={state} now={now} duel={null}><span className="duel-vs" aria-hidden="true">VS</span></DuelScene>
      <div className="duel-intro">
        <h4>{r.beyond ? 'Ya le has vencido. Vuelve a por más' : <>Te espera con el título de {r.avatar.name}</>} {!r.beyond && <FormPips done={r.done} forms={r.forms} />}</h4>
        <p className="duel-quote">«{taunt(state, now, null)}»</p>
        <p className="muted small-text">{streak > 0 ? 'Se ha confiado tras ganarte: esta vez pega menos.' : 'Tres días. Cada uno repite uno de tus mejores, a la misma hora.'}</p>
      </div>
      <ol className="mirror-days">
        {mirror.map((d, i) => {
          const day = script.filter((x) => x.day === i);
          return (
            <li key={i}><small>Día {i + 1}</small><b>{d ? dayShort(d) : 'Un día suave'}</b>
              <span className="md-moves">{STATS.map((k) => { const n = day.filter((x) => x.kind === k); return n.length > 0 && <span key={k} title={`${n.length} ${n.length === 1 ? MOVE[k].name : MOVE[k].plural}`}><Icon name={MOVE[k].icon} /> <span className="mono">{n.reduce((t, x) => t + x.value, 0)}</span></span>; })}</span>
            </li>
          );
        })}
      </ol>
      <button type="button" className="gear-row" onClick={onGear} aria-label="Cambiar equipo">
        <span className="gear-slot"><DaimonArt look={dm.look} faded={dm.faded} size={38} /><span>{dm.name}<small>{dm.faded ? 'Se ha apagado' : dm.bonus ? `${forceText(dm.bonus)} en ${MOVE[dm.look.nature].plural}` : 'Duerme'}</small></span></span>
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

const FX_MS = 1050;

function Fighting({ game, duel, now }: { game: Game; duel: Duel; now: number }) {
  const { state, act } = game;
  const st = duelStatus(state, duel, now);
  const ghost = duel.kind === 'fantasma';
  const other = rivalSide(state, now, duel);
  const rage = raging(duel, st.foe, st.foeMax);
  const resting = restingOn(state, dayKey(now));
  const [queue, setQueue] = useState<Fx[]>([]);
  const fx = queue[0] ?? null;
  const n = useRef(0);
  const dm = daimonInfo(state, now);

  // Lo que ha hecho él desde la última vez que miraste: se ve pasar, uno detrás de otro (como mucho tres).
  const foeKeys = st.log.filter((l) => l.t !== 'me' && !(l.t === 'night' && !l.value)).map((l) => `${duel.id}:${l.key}`).join('|');
  const shown = useRef('');
  useEffect(() => {
    if (shown.current === foeKeys || document.querySelector('.arena-overlay')) return;
    shown.current = foeKeys;
    const seen = new Set(readSeen());
    const fresh = st.log.filter((l) => l.t !== 'me' && !(l.t === 'night' && !l.value) && !seen.has(`${duel.id}:${l.key}`));
    if (!fresh.length) return;
    markSeen(fresh.map((l) => `${duel.id}:${l.key}`));
    setQueue((q) => [...q, ...fresh.slice(-3).map((l): Fx => (l.t === 'night'
      ? { id: ++n.current, by: 'night', kind: 'foco', n: l.value, text: `Noche ${l.day + 1}` }
      : { id: ++n.current, by: 'foe', kind: l.t === 'foe' ? l.kind : 'foco', n: l.value, text: `${clock(l.min)} · ${l.t === 'foe' ? MOVE[l.kind].name : ''}` }))]);
  }, [foeKeys, duel.id, now]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!fx) return;
    const loud = fx.kind === 'habitos' ? sfx.place : fx.combo || fx.by === 'night' ? sfx.thunder : sfx.strike;
    loud();
    const t = setTimeout(() => setQueue((q) => q.slice(1)), FX_MS);
    return () => clearTimeout(t);
  }, [fx]);

  function throwCard(id: string) {
    const at = Date.now();
    const next = playCard(state, duel.id, id, at);
    if (next === state) return;
    const hit = duelStatus(next, next.duels!.find((d) => d.id === duel.id)!, at).log.filter((l) => l.t === 'me').at(-1);
    act((s) => playCard(s, duel.id, id, at));
    if (hit?.t === 'me') {
      const stopped = hit.kind !== 'habitos' && hit.dealt === 0;
      setQueue((q) => [...q, { id: ++n.current, by: 'me', kind: hit.kind, n: hit.kind === 'habitos' ? hit.value : hit.dealt, combo: hit.combo, echo: hit.echo, ...(stopped ? { text: '¡Parada!' } : {}) }]);
    }
  }

  const left = (() => { const e = new Date(now); e.setHours(24, 0, 0, 0); const m = Math.ceil((e.getTime() - now) / 60_000); return m >= 60 ? `${Math.floor(m / 60)} h` : `${m} min`; })();
  return (
    <>
      <div className="duel-hud">
        <Life name={state.profile?.name ?? 'Tú'} hp={st.mine} max={st.myMax} shield={Math.max(0, st.myShield - st.incoming)} side="me" />
        <span className="hud-mid"><b className="mono">Día {st.day + 1}/{st.total}</b><small>{st.open ? `quedan ${left}` : resting ? 'en descanso' : 'empieza hoy'}</small></span>
        <Life name={ghost ? other.name : other.sub} hp={st.foe} max={st.foeMax} shield={st.foeShield} side="rival" />
      </div>
      <DuelScene state={state} now={now} duel={duel} rage={rage} fx={fx}>
        {rage && !fx && <span className="rage-tag">Segunda fase</span>}
        {st.open && !fx && st.threat > 0 && <span className="threat"><span className="threat-spears">{Array.from({ length: Math.min(5, Math.ceil(st.threat / 40)) }, (_, i) => <i key={i} style={{ '--i': i } as CSSProperties}><Icon name="spear" /></i>)}</span><b className="mono">−{st.threat}</b><small>a medianoche</small></span>}
      </DuelScene>
      {resting && !st.open ? <p className="duel-call">Hoy descansas. El duelo te espera.</p> : (
        <>
          <div className="chain" aria-label={`Tríada: ${st.chain.length} de 3`}>
            {[0, 1, 2].map((i) => <i key={i} className={st.chain[i] ? `on k-${st.chain[i]}` : ''}>{st.chain[i] ? <Icon name={MOVE[st.chain[i]].icon} /> : i === 2 ? '+50 %' : ''}</i>)}
            <small className="muted">{st.chain.length === 2 ? 'Remata con el que falta' : 'Tres golpes distintos seguidos'}</small>
          </div>
          <Hand st={st} busy={!!fx && fx.by === 'me'} onPlay={(c) => throwCard(c.id)} onEcho={() => throwCard(echoId(st.day))} daimon={<DaimonArt look={dm.look} faded={dm.faded} size={46} />} />
          <p className="duel-quote">{ghost ? `${other.name} va a su ritmo de siempre.` : `«${taunt(state, now, duel)}»`}</p>
          <DayLine duel={duel} st={st} now={now} />
          <p className="duel-call" aria-live="polite">
            {st.next ? <>A las <b>{clock(st.next.min)}</b> {st.next.kind === 'habitos' ? 'levanta un' : 'te lanza'} <b>{MOVE[st.next.kind].name} {st.next.value}</b>{!ghost && <span className="muted"> · {st.next.label}</span>}</>
              : st.threat > 0 ? <>Hoy ya no lanza más. Para <b>{st.threat}</b> con hábitos.</> : 'Hoy ya no lanza más. Lo tienes todo parado.'}
          </p>
        </>
      )}
      <div className="duel-foot">
        <ConfirmButton label="Rendirse" confirmLabel="Sí, −10 copas" onConfirm={() => act((s) => surrender(s, duel.id, Date.now()))} />
      </div>
    </>
  );
}

// ---------- La entrada y el final: se ven una vez en cada dispositivo ----------

const SEEN = 'excelsior:duel-seen';
const readSeen = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]; } catch { return []; } };
const markSeen = (ids: string[]) => { try { localStorage.setItem(SEEN, JSON.stringify([...readSeen(), ...ids].slice(-300))); } catch { /* sin almacenamiento */ } };

interface Hit { key: string; duel: Duel; kind: 'intro' | 'victory' | 'defeat' }

function pendingHit(s: GameState, now: number): Hit | null {
  const d = (s.duels ?? []).at(-1);
  if (!d) return null;
  const seen = readSeen();
  if (d.result) return seen.includes(`${d.id}:end`) ? null : { key: `${d.id}:end`, duel: d, kind: d.result.won ? 'victory' : 'defeat' };
  // Entrada de cine: solo en este dispositivo y al momento de empezar.
  return now - d.createdAt < 60_000 && !seen.includes(`${d.id}:intro`) ? { key: `${d.id}:intro`, duel: d, kind: 'intro' } : null;
}

const HIT: Record<Exclude<Hit['kind'], 'intro'>, { title: string; text: string; mine: Pose; rival: Pose }> = {
  victory: { title: '¡Victoria!', text: 'Su fuerza ahora es tuya.', mine: 'win', rival: 'fallen' },
  defeat: { title: 'Has caído', text: 'Tu Daimon se ha agrietado. Vuelve, gana y la grieta será de oro. No pierdes XP.', mine: 'fallen', rival: 'win' },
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
    const t = setTimeout(() => done.current(), 4600);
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
  const ready = avatarInfo(state, now).ready;
  return (
    <div className={`arena-overlay duel-result k-${hit.kind}`} role="dialog" aria-modal="true" aria-label={h.title} onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="arena-overlay-card" ref={box}>
        <p className="eyebrow">{d.kind === 'fantasma' ? `Contra ${d.friend!.name}` : `Contra tu ${d.formName}`}</p>
        <DuelScene state={state} now={now} duel={d} mine={h.mine} rival={h.rival}>
          {hit.kind === 'victory' && d.kind === 'reflejo' && <span className="soul" aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ ['--i' as string]: i, ['--y' as string]: `${(i * 37) % 100 - 50}px` }} />)}</span>}
        </DuelScene>
        <h2 className="duel-title">{h.title}</h2>
        {h.text && !(hit.kind === 'victory' && d.kind === 'fantasma') && <p>{h.text}</p>}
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

/** Cierra los duelos terminados, apunta reliquias y avisa cuando acaba uno, estés donde estés. */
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
    // Un duelo de las reglas antiguas a medias se retira sin ganar ni perder.
    if ((state.duels ?? []).some((x) => !x.result && !x.script)) { act((s) => settleDuels(s, now)); return; }
    const d = activeDuel(state);
    if (!d) { last.current = null; return; }
    const st = duelStatus(state, d, now);
    const key = `${d.id}:${st.day}:${st.hand.length}`;
    if (st.end) {
      if (last.current !== null && location.hash !== '#arena') toast(st.end.won ? '{i:trophy} ¡Has ganado el duelo! Tu botín está en la Arena' : 'Tu duelo ha terminado. Míralo en la Arena', st.end.won ? 'level' : 'info', 5000);
      act((s) => settleDuels(s, now));
    }
    last.current = key;
  }, [state, ready, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}

const goArena = (view: typeof navState.arenaView) => { navState.arenaView = view; location.hash = '#arena'; };

/** Lo más útil que puedes hacer ahora en tu duelo, en una frase. */
export function duelCall(s: GameState, d: Duel, now: number): { text: ReactNode; urgent: boolean } | null {
  const st = duelStatus(s, d, now);
  if (!st.open) return null;
  const who = d.kind === 'fantasma' ? d.friend!.name : 'tu Reflejo';
  const urgent = st.threat > 0 && new Date(now).getHours() >= 18;
  if (st.hand.length) return { urgent, text: <><b>{st.hand.length} {st.hand.length === 1 ? 'golpe listo' : 'golpes listos'}</b> contra {who}{st.threat > 0 && <>. Te entran {st.threat} a medianoche</>}</> };
  if (st.threat > 0) return { urgent, text: <><b>Te entran {st.threat}</b> de {who} a medianoche. Cumple hábitos para pararlo</> };
  return st.next ? { urgent: false, text: <>{who === 'tu Reflejo' ? 'Tu Reflejo' : who} ataca a las <b>{clock(st.next.min)}</b></> } : null;
}

/** Lo que la Arena te pide ahora: tu duelo y los ataques que puedes parar. */
function arenaOrders(s: GameState, now: number) {
  const out: { id: string; icon: IconName; text: ReactNode; when: string; urgent: boolean; view: 'duelo' | 'bosses' }[] = [];
  const d = activeDuel(s);
  const call = d && duelCall(s, d, now);
  if (d && call) {
    out.push({ id: d.id, icon: 'crossed-swords', when: `día ${duelStatus(s, d, now).day + 1}/${DAYS[d.kind]}`, urgent: call.urgent, view: 'duelo', text: call.text });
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
  // En Hoy solo sale lo que corre prisa; todo lo demás está en Misiones y en la Arena.
  const list = arenaOrders(state, now).filter((o) => !brief || o.urgent).sort((a, b) => Number(b.urgent) - Number(a.urgent)).slice(0, brief ? 1 : 4);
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
