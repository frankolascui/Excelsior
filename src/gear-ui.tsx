// Equipo de la Arena: mascota, título y reliquia. Es lo que te da fuerza en el próximo duelo.
import { useState } from 'react';
import type { Game } from './screens';
import { ownedRelics, RELICS, STAT, type Relic } from './duel';
import { adoptPet, namePet, PETS, petInfo, petLock, STAGES, type PetId } from './pets';
import { equippedTitle, nextTitle, RARITY, titleRows, wearTitle, type Rarity, type TitleDef, type TitleRow } from './titles';
import { BOSS_TEMPLATES } from './bosses';
import { PixelBoss } from './boss-art';
import { PetArt } from './pet-art';
import { TitleTag } from './duel-ui';
import { Icon } from './icons';
import { Fold } from './fold';
import { InfoTip } from './infotip';
import { confetti } from './confetti';
import { sfx } from './sfx';

const statName = (k: TitleDef['stat']) => (k === 'todo' ? 'todo' : STAT[k].name);
export const bonusText = (t: Pick<TitleDef, 'bonus' | 'stat'>) => `+${t.bonus} % en ${statName(t.stat)}`;

function PetPanel({ game, now }: { game: Game; now: number }) {
  const { state, act } = game;
  const pets = state.pets ?? [];
  const cur = petInfo(state, state.loadout?.pet, now);
  const [naming, setNaming] = useState<string | null>(null);
  const adopt = (id: PetId) => { act((s) => adoptPet(s, id, Date.now())); sfx.achievement(); confetti({ count: 70 }); };
  if (!pets.length) return (
    <section className="panel gear-panel" aria-labelledby="pet-h" data-tour="pet">
      <header className="panel-head"><h3 id="pet-h">Elige tu primer huevo</h3></header>
      <p className="muted">Se abre con 2 días activos y crece contigo. Los otros dos los ganas luego.</p>
      <ul className="egg-pick">
        {PETS.slice(0, 3).map((p) => (
          <li key={p.id}>
            <PetArt id={p.id} stage={0} size={108} />
            <b>{p.name}</b><small className="muted">Fuerza en {statName(p.stat)}</small>
            <button type="button" className="secondary" onClick={() => adopt(p.id)} aria-label={`Elegir ${p.name}`}>Elegir</button>
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <section className="panel gear-panel" aria-labelledby="pet-h" data-tour="pet">
      <header className="panel-head"><h3 id="pet-h">Mascota</h3>
        <InfoTip label="Cómo crecen las mascotas"><p>Cada día en que haces algo, tu mascota crece: cría a los {STAGES[1].days} días, adulta a los {STAGES[2].days} y mítica a los {STAGES[3].days}.</p><p>Si pasas 2 días sin hacer nada, tiene hambre y no ayuda hasta que vuelvas. Nunca la pierdes y los descansos no cuentan.</p></InfoTip>
      </header>
      {cur && (
        <div className="pet-card">
          <PetArt id={cur.def.id} stage={cur.stage} hungry={cur.hungry} crack={cur.progress} size={150} title={`${cur.name}, ${STAGES[cur.stage].name}`} />
          <div className="pet-info">
            {naming !== null ? (
              <form onSubmit={(e) => { e.preventDefault(); act((s) => namePet(s, cur.def.id, naming)); setNaming(null); }}>
                <input value={naming} onChange={(e) => setNaming(e.target.value)} maxLength={20} aria-label="Nombre de tu mascota" autoFocus /> <button className="secondary small">Guardar</button>
              </form>
            ) : <h4>{cur.name} <button type="button" className="ghost small icon-only" onClick={() => setNaming(cur.name)} aria-label="Cambiar el nombre"><Icon name="pencil" /></button></h4>}
            <p className="muted small-text">{cur.def.name} · {STAGES[cur.stage].name}</p>
            <p className="pet-lore">«{cur.def.lore}»</p>
            <p className={cur.hungry ? 'pet-state hungry' : 'pet-state'}>{cur.hungry ? <><Icon name="alert" /> Tiene hambre. Haz algo hoy y vuelve a ayudarte.</> : cur.bonus ? <><Icon name="lightning-helix" /> +{cur.def.stat === 'todo' ? cur.bonus / 2 : cur.bonus} % en {statName(cur.def.stat)}</> : <>Aún es un huevo. Dale 2 días activos.</>}</p>
            {cur.next && <p className="pet-grow"><span className="path-req-bar" aria-hidden="true"><span style={{ width: `${cur.progress * 100}%` }} /></span><span className="small-text muted">{cur.next.name}: {cur.days}/{cur.next.days} días</span></p>}
          </div>
        </div>
      )}
      <ul className="pet-row">
        {PETS.map((p) => {
          const info = petInfo(state, p.id, now);
          const lock = info ? null : petLock(state, p.id);
          const on = state.loadout?.pet === p.id;
          return (
            <li key={p.id}>
              <button type="button" className={`pet-slot${on ? ' on' : ''}${lock ? ' locked' : ''}`} aria-pressed={on} disabled={!!lock} title={lock ?? p.name}
                onClick={() => (info ? act((s) => ({ ...s, loadout: { ...s.loadout, pet: p.id } })) : adopt(p.id))}>
                <PetArt id={p.id} stage={info ? info.stage : 0} size={52} silhouette={!!lock} hungry={info?.hungry} crack={info?.progress} />
                <small>{info ? info.name : lock ?? 'Adoptar'}</small>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const ORDER: Rarity[] = ['legendario', 'epico', 'raro', 'comun'];

function TitleCard({ r, on, onWear }: { r: TitleRow; on: boolean; onWear: () => void }) {
  const { def } = r;
  return (
    <li>
      <button type="button" className={`title-card r-${def.rarity}${r.owned ? '' : ' locked'}${on ? ' on' : ''}`} style={{ ['--rar' as string]: RARITY[def.rarity].color }} disabled={!r.owned} aria-pressed={on} onClick={onWear}>
        <Icon name={r.owned ? def.icon : 'lock'} />
        <span className="tc-body"><b>{def.name}</b><small>{RARITY[def.rarity].name} · {bonusText(def)}</small>
          {r.owned ? <small className="muted">{def.goal}</small> : <><span className="path-req-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (r.have / def.need) * 100)}%` }} /></span><small className="muted">{def.goal} · {r.have}/{def.need}</small></>}
        </span>
        {on && <Icon name="check" className="tc-on" />}
      </button>
    </li>
  );
}

function TitlePanel({ game }: { game: Game }) {
  const { state, act } = game;
  const rows = titleRows(state);
  const owned = rows.filter((r) => r.owned).sort((a, b) => ORDER.indexOf(a.def.rarity) - ORDER.indexOf(b.def.rarity) || b.def.bonus - a.def.bonus);
  const locked = rows.filter((r) => !r.owned).sort((a, b) => b.have / b.def.need - a.have / a.def.need);
  const cur = equippedTitle(state);
  const near = nextTitle(state);
  const wear = (name: string) => { act((s) => wearTitle(s, s.title === name ? null : name)); sfx.confirm(); };
  const card = (r: TitleRow) => <TitleCard key={r.def.name} r={r} on={cur?.name === r.def.name} onWear={() => wear(r.def.name)} />;
  return (
    <section className="panel gear-panel" aria-labelledby="tit-h" data-tour="titles">
      <header className="panel-head"><h3 id="tit-h">Título</h3>
        <InfoTip label="Cómo funcionan los títulos"><p>Cada título se gana con una hazaña. El que llevas puesto lo ven tus amigos y te da fuerza en los duelos.</p><p>Cuanto más raro, más fuerza. El rango del Camino del héroe es aparte.</p></InfoTip>
        <span className="count mono">{owned.length}/{rows.length}</span>
      </header>
      {cur ? <p className="title-worn"><TitleTag name={cur.name} className="big" /><span className="muted small-text">{bonusText(cur)}</span></p>
        : <p className="muted">{owned.length ? 'Elige cuál llevas.' : 'Aún no tienes ninguno. Este es el que tienes más cerca.'}</p>}
      <ul className="title-grid">{owned.map(card)}{near && card(near)}</ul>
      {locked.length > 1 && <Fold label="Por conseguir" icon="lock" count={locked.length - 1} className="titles-fold"><ul className="title-grid">{locked.filter((r) => r !== near && r.def.name !== near?.def.name).map(card)}</ul></Fold>}
    </section>
  );
}

function RelicPanel({ game, now, onBosses }: { game: Game; now: number; onBosses: () => void }) {
  const { state, act } = game;
  const own = new Set(ownedRelics(state, now).map((r) => r.boss));
  const cur = RELICS.find((r) => r.boss === state.loadout?.relic && own.has(r.boss));
  const item = (r: Relic) => {
    const has = own.has(r.boss);
    const on = cur?.boss === r.boss;
    return (
      <li key={r.boss}>
        <button type="button" className={`relic${on ? ' on' : ''}${has ? '' : ' locked'}`} disabled={!has} aria-pressed={on} title={r.text}
          onClick={() => { act((s) => ({ ...s, loadout: { ...s.loadout, relic: on ? undefined : r.boss } })); sfx.confirm(); }}>
          <span className="relic-art">{has ? <Icon name={r.icon} /> : <PixelBoss templateId={r.boss} icon="" scale={0.6} silhouette className="boss-art" />}</span>
          <span><b>{r.name}</b><small className="muted">{has ? r.text : `La suelta ${BOSS_TEMPLATES.find((t) => t.id === r.boss)?.short ?? 'un boss'}`}</small></span>
        </button>
      </li>
    );
  };
  return (
    <section className="panel gear-panel" aria-labelledby="rel-h">
      <header className="panel-head"><h3 id="rel-h">Reliquia</h3><InfoTip label="Cómo funcionan las reliquias"><p>Cada boss suelta la suya la primera vez que lo vences. Llevas una a la vez y cambia las reglas del duelo a tu favor.</p></InfoTip><span className="count mono">{own.size}/{RELICS.length}</span></header>
      {cur ? <p><b>{cur.name}.</b> <span className="muted">{cur.text}</span></p> : <p className="muted">{own.size ? 'Elige cuál llevas.' : <>Aún no tienes ninguna. <button type="button" className="link" onClick={onBosses}>Vence a tu primer boss</button></>}</p>}
      {own.size > 0 && <ul className="relic-grid">{RELICS.filter((r) => own.has(r.boss)).map(item)}</ul>}
      <Fold label="Por conseguir" icon="lock" count={RELICS.length - own.size} className="titles-fold"><ul className="relic-grid">{RELICS.filter((r) => !own.has(r.boss)).map(item)}</ul></Fold>
    </section>
  );
}

export function GearView({ game, now, onBosses }: { game: Game; now: number; onBosses: () => void }) {
  return (
    <div className="gear-view">
      <p className="muted small-text gear-note">Tu equipo cuenta desde el próximo duelo.</p>
      <div className="gear-top"><PetPanel game={game} now={now} /><TitlePanel game={game} /></div>
      <RelicPanel game={game} now={now} onBosses={onBosses} />
    </div>
  );
}
