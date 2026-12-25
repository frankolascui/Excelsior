// Equipo de la Arena: Daimon, título y reliquia. Es lo que te da fuerza en el próximo duelo.
import { useState } from 'react';
import type { Game } from './screens';
import { MOVE, ownedRelics, RELICS, type Relic } from './duel';
import { daimonInfo, EYE_DAYS, HOUR, nameDaimon, NATURE, whisper } from './daimon';
import { equippedTitle, nextTitle, RARITY, titleRows, wearTitle, type Rarity, type TitleDef, type TitleRow } from './titles';
import { BOSS_TEMPLATES } from './bosses';
import { PixelBoss } from './boss-art';
import { DaimonArt, daimonTitle } from './daimon-art';
import { TitleTag } from './duel-ui';
import { Icon } from './icons';
import { Fold } from './fold';
import { InfoTip } from './infotip';
import { sfx } from './sfx';

const statName = (k: TitleDef['stat']) => (k === 'todo' ? 'todo' : MOVE[k].plural);
export const bonusText = (t: Pick<TitleDef, 'bonus' | 'stat'>) => `+${t.bonus} % en ${statName(t.stat)}`;

function DaimonPanel({ game, now }: { game: Game; now: number }) {
  const { state, act } = game;
  const d = daimonInfo(state, now);
  const l = d.look;
  const [naming, setNaming] = useState<string | null>(null);
  const open = l.cracks - l.gold;
  return (
    <section className="panel gear-panel daimon-panel" aria-labelledby="dm-h" data-tour="pet">
      <header className="panel-head"><h3 id="dm-h">Daimon</h3>
        <InfoTip label="Qué es tu Daimon"><p>Para los griegos, el espíritu que acompaña a una sola persona. El tuyo no se elige: toma forma con lo que haces. No hay dos iguales.</p><p>En el duelo repite uno de tus golpes cada día. Cada ojo abierto te da un 1 % de fuerza. Si pasas 2 días sin hacer nada, se apaga hasta que vuelvas.</p></InfoTip>
      </header>
      <div className="dm-card">
        <DaimonArt look={l} faded={d.faded} size={190} title={daimonTitle(d.name, l)} />
        <div className="dm-info">
          {naming !== null ? (
            <form onSubmit={(e) => { e.preventDefault(); act((s) => nameDaimon(s, naming, Date.now())); setNaming(null); }}>
              <input value={naming} onChange={(e) => setNaming(e.target.value)} maxLength={20} aria-label="Nombre de tu Daimon" autoFocus /> <button className="secondary small">Guardar</button>
            </form>
          ) : <h4>{d.name} <button type="button" className="ghost small icon-only" onClick={() => setNaming(d.name === 'Tu Daimon' ? '' : d.name)} aria-label="Cambiar el nombre"><Icon name="pencil" /></button></h4>}
          <p className="muted small-text">{d.kind}</p>
          <p className="dm-whisper">«{d.faded ? 'Llevas 2 días sin mí. Haz una sola cosa y vuelvo.' : whisper(state, now)}»</p>
        </div>
      </div>
      <dl className="dm-traits">
        <div><dt>Cuerpo</dt><dd>{NATURE[l.nature].text}</dd></div>
        <div><dt>Luz</dt><dd>{HOUR[l.hour].text}</dd></div>
        <div><dt>Ojos</dt><dd><span className="dm-eyes" aria-hidden="true">{l.eyes.map((o, i) => <i key={i} className={o ? 'on' : ''} />)}</span> {d.open} de tus últimas 7 semanas, con {EYE_DAYS} días activos o más.</dd></div>
        <div><dt>Grietas</dt><dd>{l.cracks === 0 ? 'Ninguna. Cada derrota le hará una.' : open > 0 ? `${open} sin cerrar. Gana un duelo y se llena${open > 1 ? 'n' : ''} de oro.` : `${l.gold} de oro: caíste y volviste.`}</dd></div>
        <div><dt>Rasgos</dt><dd>{l.marks.length ? `${l.marks.length} de los bosses que has vencido.` : 'Cada boss que venzas le deja uno.'}</dd></div>
      </dl>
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
      <div className="gear-top"><DaimonPanel game={game} now={now} /><TitlePanel game={game} /></div>
      <RelicPanel game={game} now={now} onBosses={onBosses} />
    </div>
  );
}
