// Piezas de interfaz compartidas entre pantallas.
import { sureThen } from './confirm';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { GameState, Habit, Impact, Quest, QuestType } from './types';
import { avatarInfo, formatNum } from './avatars';
import { measures } from './measures';
import type { IconName } from './icon-data';
import {
  addQuest, sameName, daysUntil, CUSTOM_LIMITS, dayKey, deepWorkMinutesOnDay, FOCUS_HABIT_RULES, habitAtRisk, habitPausedOn, impactOf, TYPE_IMPACT, habitDayCount, habitStreak, habitWeekCount, habitXp, isHabitDone, levelInfo, QUEST_LABEL, repeatLabel, questXp, shiftDay, totalXp, XP_RULES,
  undoQuest,
} from './game';
import { CustomizeToggle, InlineEdit, XpEditor, type CustomValue } from './customize';
import { DatePicker, dayWords, ImpactPicker, RepeatPicker } from './pickers';
import { IMPACTS } from './priorities';

const impactName = (v: Impact) => IMPACTS.find((x) => x.id === v)!.name;
import './core.css';
import { DayPips, FocusMinInput, HabitGoal, HabitHistory, habitShields, MinimumInput, PerDayInput, ProgressionInput, progressionDraft, type ProgressionDraft } from './habits-ui';
import { progressionText } from './progression';
import { shieldableDay, shieldsLeft } from './economy';
import { SubAdd } from './tree-ui';
import { BlockAdd, type BlockWhen } from './block-add';
import { openSystemHabit } from './nav-state';
import { Icon } from './icons';
import type { Game } from './screens';
import { addBlockFor } from './life';
import { blockEndFor, smartAdd, type SmartAdd, type SmartPart } from './smart-add';

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Al ganar XP la barra brilla un momento ('gain') y, si cambia el nivel, la insignia late ('lvl'). Ver motion.css. */
function useXpPulse(xp: number, level: number): string {
  const prev = useRef({ xp, level });
  const [pulse, setPulse] = useState('');
  useEffect(() => {
    const p = prev.current;
    prev.current = { xp, level };
    if (xp <= p.xp) return;
    setPulse(level > p.level ? ' gain lvl' : ' gain');
    const t = setTimeout(() => setPulse(''), 950);
    return () => clearTimeout(t);
  }, [xp, level]);
  return pulse;
}

export function LevelBar({ state, compact = false }: { state: GameState; compact?: boolean }) {
  const xp = totalXp(state);
  const info = levelInfo(xp);
  const pulse = useXpPulse(xp, info.level);
  return (
    <div className={`${compact ? 'levelbar compact' : 'levelbar'}${pulse}`}>
      <div className="level-badge" aria-label={`Nivel ${info.level}`}>
        <span className="level-badge-label">Nv</span>
        <span className="level-badge-num">{info.level}</span>
      </div>
      <div className="levelbar-body">
        <div className="levelbar-head">
          <span className="levelbar-name">{state.profile?.name}</span>
        </div>
        <div className="xpbar" role="progressbar" aria-valuemin={0} aria-valuemax={info.needed} aria-valuenow={info.current}>
          <div className="xpbar-fill" style={{ width: `${Math.min(100, info.progress * 100)}%` }} />
        </div>
        <div className="levelbar-foot mono">
          <span><b>{info.current} / {info.needed}</b> XP</span>
          <span>Faltan {info.needed - info.current} para el nivel {info.level + 1}</span>
        </div>
      </div>
    </div>
  );
}

/** Fecha corta: «12 oct». */
export function shortDate(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

/** «hoy», «mañana», «en 3 días», «vencida hace 2 días» o la fecha si queda lejos. */
export function deadlineLabel(day: string, now: number): { text: string; tone: 'late' | 'soon' | 'later' } {
  const d = daysUntil(day, now)!;
  if (d < 0) return { text: `vencida hace ${-d} ${d === -1 ? 'día' : 'días'}`, tone: 'late' };
  if (d === 0) return { text: 'vence hoy', tone: 'soon' };
  if (d === 1) return { text: 'vence mañana', tone: 'soon' };
  if (d <= 7) return { text: `vence en ${d} días`, tone: d <= 2 ? 'soon' : 'later' };
  return { text: `vence el ${shortDate(day)}`, tone: 'later' };
}

// Submisiones desplegadas: plegadas por defecto (la lista se ve más limpia); se recuerda en este navegador.
const FOLD_KEY = 'excelsior:unfolded';
function unfoldedSet(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]') as string[]); } catch { return new Set(); }
}
const isUnfolded = (id: string) => unfoldedSet().has(id);
function rememberFold(id: string, open: boolean) {
  const set = unfoldedSet();
  if (open) set.add(id); else set.delete(id);
  try { localStorage.setItem(FOLD_KEY, JSON.stringify([...set].slice(-200))); } catch { /* sin almacenamiento */ }
}

export function QuestItem({
  quest, kingdom, onComplete, onStart, onDelete, onUndo, onEdit, onDeadline, onRepeat, onImpact, priority,
  path, progress, inherited, onAddChild, onSplit, onBlock, children,
}: {
  quest: Quest;
  kingdom?: string;
  onComplete?: () => void;
  onStart?: () => void;
  onDelete?: () => void;
  onUndo?: () => void;
  onEdit?: (title: string, v: CustomValue) => void;
  onDeadline?: (day: string | null) => void;
  onRepeat?: (days: number[] | null) => void;
  /** Con él, el impacto (y con él el XP) se puede cambiar. */
  onImpact?: (v: Impact) => void;
  /** Es una de «Las 3 de hoy». */
  priority?: boolean;
  /** «Mates › Examen tema 4»: de dónde cuelga (en listas planas). */
  path?: string;
  /** Con él es una misión con submisiones: hojas hechas / total. Solo se cierra cuando todas están hechas. */
  progress?: { done: number; total: number };
  /** Fecha heredada de la misión de arriba (si no tiene una propia). */
  inherited?: string;
  /** Con ellos se puede partir en submisiones o repartir sesiones. */
  onAddChild?: (title: string) => void;
  onSplit?: (n: number) => void;
  /** Con él se le puede reservar un bloque de tiempo en el calendario. */
  onBlock?: (w: BlockWhen) => void;
  /** Las submisiones, debajo de la fila. */
  children?: ReactNode;
}) {
  const done = !!quest.completedAt;
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const container = !!progress && progress.total > 0;
  const [open, setOpenState] = useState(() => isUnfolded(quest.id));
  const setOpen = (v: boolean) => { setOpenState(v); rememberFold(quest.id, v); };
  const blocked = container && progress.done < progress.total; // con hojas pendientes no se cierra
  const due = quest.deadline && !done ? deadlineLabel(quest.deadline, Date.now()) : null;
  const inheritedDue = !quest.deadline && inherited && !done ? deadlineLabel(inherited, Date.now()) : null;
  const imp = impactOf(quest);
  const impLabel = <><Icon name="target" /> {impactName(imp)} · +{questXp(quest)} XP</>;
  const canSplit = !done && !!onAddChild;
  const hasTools = !done && !!(onDeadline || canSplit || onRepeat || onEdit || onDelete || onBlock);
  if (editing && onEdit) {
    const initial: CustomValue = { xp: quest.xp };
    return (
      <li className="item editing">
        <InlineEdit
          name={quest.title} label="Nombre de la misión" autoXp={XP_RULES.quest[quest.type]}
          initial={initial} maxXp={CUSTOM_LIMITS.questXp} idPrefix={`edit-${quest.id}`}
          onSave={(t, v) => { onEdit(t, v); setEditing(false); }} onCancel={() => setEditing(false)}
        />
      </li>
    );
  }
  return (
    <li className={`item${done ? ' done' : ''}${container ? ' has-sub' : ''}`}>
      {done ? (
        <span className="check checked" aria-hidden="true">✓</span>
      ) : blocked ? (
        <button className="check tree-count mono" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${open ? 'Plegar' : 'Desplegar'} ${quest.title}: ${progress.done} de ${progress.total} hechas`} title="Se cierra cuando todas sus submisiones estén hechas">
          {progress.done}/{progress.total}
        </button>
      ) : (
        <button className="check" onClick={onComplete} aria-label={`Completar ${quest.title}`} title={container ? 'Todas sus submisiones están hechas: ciérrala' : 'Completar misión'}>✓</button>
      )}
      <div className="item-body">
        {path && <span className="item-path">{path}</span>}
        <span className="item-title">{quest.title}</span>
        <span className="item-meta">
          {priority && !done && <span className="prio-tag" title="Una de las 3 de hoy"><Icon name="flag" /> Hoy</span>}
          {onImpact && !done
            ? <ImpactPicker value={imp} onChange={onImpact} label={`Impacto de ${quest.title}`} className={`impact-tag imp-${imp}`}>{impLabel}</ImpactPicker>
            : <span className={`impact-tag imp-${imp}`}>{impLabel}</span>}
          {due && (onDeadline
            ? <DatePicker value={quest.deadline ?? null} onChange={onDeadline} label={`Fecha límite de ${quest.title}`} clearLabel="Quitar fecha límite" className={`due due-${due.tone}`}><Icon name="calendar" /> {due.text}</DatePicker>
            : <span className={`due due-${due.tone}`}><Icon name="calendar" /> {due.text}</span>)}
          {inheritedDue && path && <span className={`due inherited due-${inheritedDue.tone}`} title="Fecha de la misión de la que cuelga"><Icon name="calendar" /> {inheritedDue.text}</span>}
          {container && (
            <button type="button" className={`sub-toggle${open ? ' open' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open}
              aria-label={`${open ? 'Plegar' : 'Desplegar'} las submisiones de ${quest.title}`}>
              <Icon name="chevron-right" /> {progress.total} {progress.total === 1 ? 'submisión' : 'submisiones'}
            </button>
          )}
          {container && !blocked && !done && <span className="steps-tag full"><Icon name="check" /> todo hecho: ciérrala o añade más</span>}
          {quest.repeat && !done && (onRepeat
            ? <RepeatPicker value={quest.repeat} onChange={onRepeat} label={`Repetición de ${quest.title}`} describe={repeatLabel} className="repeat-tag"><Icon name="repeat" /> {repeatLabel(quest.repeat)}</RepeatPicker>
            : <span className="repeat-tag"><Icon name="repeat" /> {repeatLabel(quest.repeat)}</span>)}
          {quest.startsOn && !done && quest.startsOn > dayKey(Date.now()) && <span className="starts">sale {dayWords(quest.startsOn).toLowerCase()}</span>}
          {kingdom && <span className="kingdom-tag"><Icon name="castle" /> {kingdom}</span>}
        </span>
        {blocking && onBlock && !done && <BlockAdd name={quest.title} onAdd={(w) => { onBlock(w); setBlocking(false); }} onClose={() => setBlocking(false)} />}
        {adding && canSplit && !container && <SubAdd quest={quest} inherited={quest.deadline ?? inherited} onAdd={onAddChild} onSplit={onSplit} onClose={() => setAdding(false)} />}
      </div>
      <div className="item-actions">
        {onStart && !done && !container && (quest.academy
          ? <button className="ghost small" onClick={onStart} title="Abrir en Academy"><Icon name="arrow-right" /> Ir</button>
          : <button className="ghost small" onClick={onStart} title="Hacer Deep Work en esta misión"><Icon name="play" /> Foco</button>)}
        {onUndo && done && <button className="ghost small" onClick={onUndo}><Icon name="rotate-ccw" /> Deshacer</button>}
        {hasTools && (
          <span className="item-quick" role="group" aria-label={`Acciones de ${quest.title}`}>
            {onBlock && !container && (
              <button className={blocking ? 'icon-btn quick on' : 'icon-btn quick'} onClick={() => setBlocking(!blocking)} aria-expanded={blocking} aria-label={`Bloque de tiempo para ${quest.title}`} title="Bloque de tiempo en el calendario"><Icon name="ev-bloque" /></button>
            )}
            {onDeadline && !quest.deadline && (
              <DatePicker value={null} onChange={onDeadline} label={`Poner fecha límite a ${quest.title}`} className="icon-btn quick due-add"><Icon name="calendar-plus" /></DatePicker>
            )}
            {canSplit && (
              <button className="icon-btn quick split-btn" onClick={() => { setAdding(true); setOpen(true); }} aria-label={`Partir ${quest.title} en submisiones`} title={container ? 'Añadir submisión' : 'Partir en submisiones'}><Icon name="list" /></button>
            )}
            {onRepeat && !quest.repeat && !container && (
              <RepeatPicker value={null} onChange={onRepeat} label={`Repetir ${quest.title}`} describe={repeatLabel} className="icon-btn quick repeat-add"><Icon name="repeat" /></RepeatPicker>
            )}
            {onEdit && (
              <button className="icon-btn quick edit-btn" onClick={() => setEditing(true)} aria-label={`Editar ${quest.title}`} title="Editar"><Icon name="pencil" /></button>
            )}
            {onDelete && (
              <button className="icon-btn quick danger" onClick={() => sureThen({ title: `¿Borrar la misión «${quest.title}»?`, confirmLabel: 'Borrar misión' }, onDelete)} aria-label={`Borrar ${quest.title}`} title="Borrar"><Icon name="trash" /></button>
            )}
          </span>
        )}
      </div>
      {container && open && (
        <div className="sub">
          {children}
          {canSplit && (adding
            ? <SubAdd quest={quest} inherited={quest.deadline ?? inherited} onAdd={onAddChild} onSplit={onSplit} onClose={() => setAdding(false)} />
            : <button type="button" className="link small sub-more" onClick={() => setAdding(true)} aria-label={`Añadir submisión a ${quest.title}`}><Icon name="plus" /> Submisión</button>)}
        </div>
      )}
    </li>
  );
}

const TYPES: QuestType[] = ['main', 'daily', 'side'];

/** Crea la misión y, si ya tenías otra pendiente con el mismo nombre, lo dice (sin impedirlo). */
type At = Pick<SmartAdd, 'time' | 'end'>;
type ToldGame = Pick<Game, 'state' | 'act' | 'toast'>;

/** Aviso «Hecha · Deshacer» después de completar una misión. */
export function toldDone(game: ToldGame, q: Quest) {
  game.toast(`Hecha: ${q.title}`, 'info', 6000, { label: 'Deshacer', run: () => game.act((s) => ({ state: undoQuest(s, q.id), xp: 0 })) });
}

/** Lo que se ha entendido de la línea, antes de guardar. La «x» lo deja como texto normal. */
export function SmartChips({ smart, onOff }: { smart: SmartAdd; onOff: (p: SmartPart) => void }) {
  const chip = (part: SmartPart, icon: IconName, text: string) => (
    <span className="smart-chip"><Icon name={icon} /> {text}<button type="button" aria-label={`Quitar «${text}»`} title="Dejarlo como texto" onClick={() => onOff(part)}><Icon name="x" /></button></span>
  );
  if (!smart.day && !smart.time && !smart.impact) return null;
  return (
    <p className="smart-chips" aria-live="polite">
      <b>{smart.title}</b>
      {smart.day && chip('day', 'nav-habitos', dayWords(smart.day))}
      {smart.time && chip('time', 'clock', smart.end ? `${smart.time}–${smart.end}` : smart.time)}
      {smart.impact && chip('impact', 'flag', 'Impacto alto')}
    </p>
  );
}

/** Texto de una misión nueva con lo que se entiende de él. */
function useSmartTitle(fixedDay = false) {
  const [title, set] = useState('');
  const [off, setOff] = useState<SmartPart[]>([]);
  const smart: SmartAdd = title.trim() ? smartAdd(title, Date.now(), fixedDay ? [...off, 'day'] : off) : { title: '' };
  return { title, smart, off: (p: SmartPart) => setOff((o) => [...o, p, ...(p === 'day' ? ['time' as const] : [])]), setTitle: (t: string) => { set(t); if (!t.trim()) setOff([]); } };
}

/** Apuntar una misión en una línea (sin opciones): entiende el día, la hora y «importante». */
export function QuickCapture({ game }: { game: ToldGame }) {
  const { title, smart, off, setTitle } = useSmartTitle();
  return (
    <form className="capture" onSubmit={(e) => {
      e.preventDefault();
      if (!title.trim()) return;
      addQuestTold(game, smart.title, 'daily', { deadline: smart.day, impact: smart.impact }, smart);
      setTitle('');
    }}>
      <input id="capture" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="+ Apuntar una misión: pan mañana a las 18" aria-label="Apuntar una misión" />
      {title.trim() && <button type="submit" className="primary small"><Icon name="plus" /> Añadir</button>}
      <SmartChips smart={smart} onOff={off} />
    </form>
  );
}

export function addQuestTold(
  game: ToldGame,
  title: string, type: QuestType, opts?: Parameters<typeof addQuest>[4],
  /** Con hora, además se pone un bloque en el calendario (de media hora si no dices el final). */
  at?: At,
) {
  const time = at?.time;
  const twin = game.state.quests.find((q) => !q.completedAt && sameName(q.title, title));
  const day = opts?.deadline;
  game.act((s) => {
    const next = addQuest(s, title, type, Date.now(), opts), q = next.quests[next.quests.length - 1];
    return time && day && next !== s ? addBlockFor(next, { kind: 'quest', id: q.id }, q.title, { day, time, end: at?.end ?? blockEndFor(time) }, Date.now()) : next;
  });
  if (time && day) game.toast(`${dayWords(day)} a las ${time}: también está en tu calendario.`, 'info', 4000);
  if (twin) game.toast(`Ya tenías «${twin.title}» pendiente: ahora hay dos.`, 'info', 4500);
}

export function QuickAddQuest({
  onAdd, autoFocus = false, fixedDeadline, compact = false,
}: { onAdd: (title: string, type: QuestType, custom: CustomValue & { deadline?: string; repeat?: number[]; impact?: Impact }, at?: At) => void; autoFocus?: boolean; fixedDeadline?: string; compact?: boolean }) {
  const { title, smart, off, setTitle } = useSmartTitle(!!fixedDeadline);
  const [deadline, setDeadline] = useState('');
  const [repeat, setRepeat] = useState<number[] | null>(null);
  // El impacto que pulsas manda sobre el que se entiende del texto.
  const [picked, setType] = useState<QuestType | null>(null);
  const type: QuestType = picked ?? (smart.impact ? 'main' : 'daily');
  const [custom, setCustom] = useState<CustomValue>({});
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(false);
  const isCustom = custom.xp !== undefined;
  const extras = !!deadline || !!repeat || isCustom;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const day = fixedDeadline ?? (deadline || smart.day);
    onAdd(smart.title, type, { xp: custom.xp, deadline: day, repeat: repeat ?? undefined, impact: TYPE_IMPACT[type] }, smart);
    setTitle('');
    setType(null);
    setDeadline('');
    setRepeat(null);
    setCustom({});
    setOpen(false);
    setMore(false);
  }
  return (
    <form className={compact ? 'quick-add line' : 'quick-add'} onSubmit={submit}>
      <div className={compact ? 'quick-add-main' : 'quick-add-bare'}>
      <input
        id="new-quest"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="+ Nueva misión (ej. Terminar el tema 3 el viernes)"
        maxLength={100}
        autoFocus={autoFocus}
        aria-label="Nombre de la nueva misión"
      />
      {compact && <button type="submit" className="primary" disabled={!title.trim()}><Icon name="plus" /> Crear</button>}
      </div>
      <SmartChips smart={{ ...smart, day: fixedDeadline ? undefined : deadline || smart.day, impact: picked ? undefined : smart.impact }} onOff={(p) => { if (p === 'day') setDeadline(''); off(p); }} />
      {(!compact || title.trim()) && <div className="quick-add-row">
        <div className="segmented" role="radiogroup" aria-label="Impacto de la misión" title="¿Cuánto te acerca a lo que de verdad quieres?">
          {TYPES.map((t) => (
            <button type="button" key={t} role="radio" aria-checked={type === t} className={type === t ? 'seg on' : 'seg'} onClick={() => setType(t)}>
              {QUEST_LABEL[t]} <span className="mono">{XP_RULES.quest[t]}</span>
            </button>
          ))}
        </div>
        <button type="button" className={`ghost small more-opts${extras ? ' set' : ''}`} aria-expanded={more} onClick={() => setMore(!more)}>
          <Icon name="sliders" /> {extras ? 'Opciones puestas' : 'Más opciones'}
        </button>
        {!compact && <button type="submit" className="primary" disabled={!title.trim()}><Icon name="plus" /> Crear</button>}
      </div>}
      {more && (
        <div className="quick-add-row quick-add-more">
          {!fixedDeadline && (
            <DatePicker id="new-quest-deadline" value={deadline || null} onChange={(d) => setDeadline(d ?? '')} label="Fecha límite (opcional)" clearLabel="Sin fecha límite" placeholder="Fecha límite" />
          )}
          <RepeatPicker id="new-quest-repeat" value={repeat} onChange={setRepeat} label="Repetir" describe={repeatLabel} />
          <CustomizeToggle open={open} onToggle={() => setOpen(!open)} custom={isCustom} />
        </div>
      )}
      {more && open && (
        <XpEditor autoXp={XP_RULES.quest[type]} value={custom} onChange={setCustom} maxXp={CUSTOM_LIMITS.questXp} idPrefix="new-quest" />
      )}
    </form>
  );
}

/**
 * Lista de hábitos que se reordena sola (los hechos bajan al final): cada fila que cambia de puesto se desliza
 * hasta el nuevo en vez de saltar. Solo se animan las filas que cambian de orden, no las que se mueven porque
 * otra se abre.
 */
export function useHabitFlip<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const prev = useRef<{ order: string[]; tops: Map<string, number> }>({ order: [], tops: new Map() });
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const rows = [...list.querySelectorAll<HTMLElement>(':scope > [data-habit]')];
    const order = rows.map((r) => r.dataset.habit!);
    // posición en la página (no en la ventana): si la página se desplaza a la vez, no cuenta como movimiento
    const tops = new Map(rows.map((r) => [r.dataset.habit!, r.getBoundingClientRect().top + window.scrollY]));
    const before = prev.current;
    const moved = before.order.length === order.length && before.order.some((id, i) => order[i] !== id);
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dropped = list.dataset.dropped === '1';
    delete list.dataset.dropped;
    // Con una ventana encima (subida de nivel, ritual…) no se anima: no se vería y el navegador va cargado.
    const covered = !!document.querySelector('.overlay');
    // Si la ventana aparece justo después (subes de nivel al marcar), se para el deslizamiento: las filas, ya en su sitio.
    if (covered) rows.forEach((r) => r.getAnimations().forEach((x) => { if (!(x instanceof CSSAnimation)) x.cancel(); }));
    if (moved && !still && !dropped && !covered) {
      rows.forEach((r, i) => {
        const id = order[i];
        const was = before.tops.get(id);
        if (was == null || before.order.indexOf(id) === i) return;
        const dy = was - tops.get(id)!;
        if (Math.abs(dy) < 2 || Math.abs(dy) > 900 || typeof r.animate !== 'function') return;
        r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      });
      // Mientras se recoloca, la fila que sube no se puede marcar sin querer con un segundo toque.
      // (Reloj del navegador, no setTimeout: así no depende de temporizadores.)
      const t = Number(document.timeline?.currentTime ?? 0);
      if (t) list.dataset.settleUntil = String(t + 340);
      // El cursor se queda encima de la fila que sube: sin vista previa del check hasta que se mueva el ratón.
      list.dataset.nohover = '1';
    }
    prev.current = { order, tops };
  });
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const guard = (e: MouseEvent) => {
      const until = Number(list.dataset.settleUntil ?? 0);
      if (until && e.timeStamp < until && (e.target as Element | null)?.closest?.('button.check')) { e.preventDefault(); e.stopPropagation(); }
    };
    const moved = (e: PointerEvent) => { if (e.movementX || e.movementY) delete list.dataset.nohover; };
    list.addEventListener('click', guard, true);
    list.addEventListener('pointermove', moved);
    return () => { list.removeEventListener('click', guard, true); list.removeEventListener('pointermove', moved); };
  }, []);
  return ref;
}

export function HabitItem({
  state, habit, now, onToggle, onSetCount, onDelete, onEdit, onToggleDay, onShield, onFocusMin, onRetire, onBlock, handle, compact = false,
}: {
  state: GameState;
  habit: Habit;
  now: number;
  onToggle: () => void;
  /** Hábitos de varias veces al día: deja hoy en n marcas (las bolitas). */
  onSetCount?: (n: number) => void;
  /** Con él, los puntos de la semana se pueden pulsar y el nombre abre el historial. */
  onToggleDay?: (day: string) => void;
  onDelete?: () => void;
  onEdit?: (name: string, v: CustomValue, minimum: string, progression: ProgressionDraft, perDay: number) => void;
  /** Usa un escudo de racha del cofre en ese día fallado. */
  onShield?: (day: string) => void;
  /** Solo el hábito de Deep Work: cambiar sus minutos al día. */
  onFocusMin?: (min: number) => void;
  /** Retirarlo a mano porque ya está consolidado (va a «Hábitos automatizados» con su historial). */
  onRetire?: () => void;
  /** Reservar un bloque de tiempo para este hábito en el calendario. */
  onBlock?: (w: BlockWhen) => void;
  /** Asa para ordenar arrastrando (la pone la lista). */
  handle?: ReactNode;
  /** En Hoy: sin XP (está en Hábitos). */
  compact?: boolean;
}) {
  // Hábitos del sistema (apuntar la noche, repasar): no se marcan ni se editan; pulsarlos te lleva a hacerlos.
  if (habit.system) {
    const kind = habit.system;
    onToggle = () => openSystemHabit(kind);
    if (onToggleDay) onToggleDay = () => openSystemHabit(kind);
    onEdit = onRetire = undefined;
    if (kind !== 'deepwork') onDelete = undefined; // el de Deep Work lo creas tú: también lo puedes borrar
  }
  const focusMin = habit.system === 'deepwork' ? habit.focusMin ?? FOCUS_HABIT_RULES.default : 0;
  const [focusDraft, setFocusDraft] = useState(focusMin);
  const [editing, setEditing] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [open, setOpen] = useState(false);
  const [minimum, setMinimum] = useState(habit.minimum ?? '');
  const [prog, setProg] = useState(() => progressionDraft(habit));
  const [perDayDraft, setPerDayDraft] = useState(habit.perDay ?? 1);
  if (editing && onEdit) {
    return (
      <li className="item editing">
        <InlineEdit
          name={habit.name} label="Nombre del hábito" autoXp={XP_RULES.habit}
          initial={{ xp: habit.xp }}
          maxXp={CUSTOM_LIMITS.habitXp} idPrefix={`edit-${habit.id}`}
          extra={<>
            <PerDayInput id={`edit-${habit.id}-perday`} value={perDayDraft} onChange={setPerDayDraft} />
            <ProgressionInput id={`edit-${habit.id}-prog`} value={prog} onChange={setProg} perWeek={habit.frequency === 'weekly' ? habit.perWeek ?? 1 : 7} perDay={perDayDraft} />
            <MinimumInput id={`edit-${habit.id}-min`} value={minimum} onChange={setMinimum} />
            {onRetire && <button type="button" className="link retire-now" onClick={() => { setEditing(false); onRetire(); }}><Icon name="trophy" /> Ya lo tengo consolidado: retirarlo del seguimiento</button>}
          </>}
          onSave={(n, v) => { onEdit(n, v, minimum, prog, perDayDraft); setEditing(false); }} onCancel={() => { setMinimum(habit.minimum ?? ''); setProg(progressionDraft(habit)); setPerDayDraft(habit.perDay ?? 1); setEditing(false); }}
        />
      </li>
    );
  }
  const today = dayKey(now);
  const done = isHabitDone(state, habit.id, today);
  const perDay = habit.perDay ?? 1;
  const todayCount = perDay > 1 ? habitDayCount(state, habit.id, today) : 0;
  const streak = habitStreak(state, habit.id, now);
  const weekly = habit.frequency === 'weekly';
  const weekCount = weekly ? habitWeekCount(state, habit.id, now) : 0;
  const weekDone = weekly && weekCount >= (habit.perWeek ?? 1);
  const week = Array.from({ length: 7 }, (_, i) => dayKey(shiftDay(now, i - 6)));
  const shields = habitShields(state, habit, now);
  const risk = habitAtRisk(state, habit, now);
  const savable = onShield ? shieldableDay(state, habit.id, now) : null;
  const stock = shieldsLeft(state);
  // Hielo: el día de ayer congelado con un escudo, y el destello justo al usarlo
  const iced = !weekly && streak > 0 && shields.includes(dayKey(shiftDay(now, -1)));
  const freeze = state.purchases.find((p) => p.shield?.habitId === habit.id && p.usedAt != null && Date.now() - p.usedAt < 2500);
  // Varias veces al día: el botón es el de siempre (una marca cumple el día); las veces extra son estrellas.
  const toggle = perDay > 1 && onSetCount ? () => onSetCount(todayCount > 0 ? 0 : 1) : onToggle;
  const titleEl = onToggleDay
    ? <button type="button" className="habit-open" aria-expanded={open} onClick={() => setOpen(!open)} title="Ver historial"><span className="item-title">{habit.name}</span><Icon name="chevron-down" /></button>
    : <span className="item-title">{habit.name}</span>;
  const pipsEl = perDay > 1 && <DayPips name={habit.name} count={todayCount} max={perDay} onSet={onSetCount} />;
  const pausedEl = !done && habitPausedOn(state, habit.id, today) && <span className="freq-tag paused-tag" title="Hoy está en pausa: no cuenta como fallado"><Icon name="pause" /> En pausa</span>;
  const freqEl = weekly && <span className={weekDone ? 'freq-tag done' : 'freq-tag'}>{weekCount}/{habit.perWeek} esta semana</span>;
  const weekEl = (
    <span className="week" aria-label="Últimos 7 días">
      {week.map((d) => {
        const on = isHabitDone(state, habit.id, d);
        const rest = !on && habitPausedOn(state, habit.id, d);
        const cls = on ? 'dot on' : shields.includes(d) ? 'dot shield' : rest ? 'dot paused' : 'dot';
        const tip = `${dayWords(d)}${on ? ': hecho' : shields.includes(d) ? ': congelado con un escudo' : rest ? ': en pausa (vacaciones)' : ''}`;
        return onToggleDay && d !== today
          ? <button type="button" key={d} className={cls} title={tip} aria-label={`${on ? 'Desmarcar' : 'Marcar'} ${habit.name} (${dayWords(d).toLowerCase()})`} aria-pressed={on} onClick={() => onToggleDay(d)} />
          : <span key={d} className={cls} title={tip} />;
      })}
    </span>
  );
  const streakEl = (
    <span className={`streak streak-chip${streak === 0 ? ' none' : streak >= 7 ? ' hot' : ''}${done || weekDone ? ' lit' : ''}`}
      title={streak > 0 ? `Racha: ${streak} ${weekly ? (streak === 1 ? 'semana seguida' : 'semanas seguidas') : (streak === 1 ? 'día seguido' : 'días seguidos')}` : 'Sin racha todavía'}>
      <Icon name={iced ? 'snowflake' : 'flame'} />
      {streak > 0 ? <><b className="mono">{streak}</b> {weekly ? 'sem' : streak === 1 ? 'día' : 'días'}</> : 'sin racha'}
    </span>
  );
  const goalEl = habit.progression && <span className="goal-tag" title="Meta actual (sobrecarga progresiva)">meta {progressionText(habit)}</span>;
  const focusEl = focusMin > 0 && <span className="goal-tag" title="Minutos de Deep Work de hoy / los que lo marcan">{Math.min(deepWorkMinutesOnDay(state, today), focusMin)}/{focusMin} min</span>;
  const hasSub = !!(pipsEl || pausedEl || freqEl || goalEl || focusEl);
  return (
    <li className={[done ? 'item done' : risk ? 'item at-risk' : 'item', iced && 'iced', freeze && 'freezing'].filter(Boolean).join(' ')} data-habit={habit.id}>
      {freeze && <IceBurst key={freeze.usedAt} />}
      <button
        className={done ? 'check checked' : 'check'}
        onClick={toggle}
        aria-pressed={done}
        aria-label={done ? `Desmarcar ${habit.name}` : `Completar ${habit.name}`}
        title={done ? 'Desmarcar' : 'Completado'}
      >
        ✓
      </button>
      <div className="item-body">
        {compact ? (
          <div className="hb-row">
            <div className="hb-main">
              {titleEl}
              {hasSub && <span className="hb-sub">{pipsEl}{pausedEl}{freqEl}{goalEl}{focusEl}</span>}
            </div>
            {weekEl}
            {streakEl}
          </div>
        ) : (
          <>
            {titleEl}
            <span className="item-meta">{pipsEl}{pausedEl}{freqEl}{weekEl}{streakEl}{goalEl}{focusEl}</span>
          </>
        )}
        {(risk || (savable && stock > 0)) && (
          <p className="habit-risk small-text">
            {risk && <span>Ayer fallaste. {habit.minimum ? <>Hoy vale con el mínimo: <b>{habit.minimum}</b>.</> : 'Hoy cuenta aunque sea poco.'}</span>}
            {savable && stock > 0 && <button type="button" className="link ice-link" onClick={() => onShield!(savable)}><Icon name="snowflake" /> Congelar ayer (tienes {stock})</button>}
          </p>
        )}
        {open && onToggleDay && (
          <div className="habit-detail">
            {!compact && <HabitGoal state={state} habit={habit} now={now} />}
            {!compact && focusMin > 0 && onFocusMin && (
              <div className="focus-edit">
                <FocusMinInput id={`focus-${habit.id}`} value={focusDraft} onChange={setFocusDraft} />
                {focusDraft !== focusMin && <button className="primary small" disabled={focusDraft < FOCUS_HABIT_RULES.min || focusDraft > FOCUS_HABIT_RULES.max} onClick={() => onFocusMin(focusDraft)}>Guardar</button>}
              </div>
            )}
            <HabitHistory state={state} habit={habit} now={now} onToggleDay={onToggleDay} />
            {!compact && (
              <div className="habit-detail-foot">
                <span className="mono xp-tag">+{habitXp(habit)} XP</span>
                <span className="habit-detail-actions">
                  {onDelete && <button className="ghost small danger" onClick={() => sureThen({ title: `¿Borrar el hábito «${habit.name}»?`, message: 'Se borra también su historial y su racha.', confirmLabel: 'Borrar hábito' }, onDelete)} aria-label={`Borrar ${habit.name}`} title="Borrar"><Icon name="trash" /> Borrar</button>}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
      {!compact && blocking && onBlock && <div className="habit-block"><BlockAdd name={habit.name} onAdd={(w) => { onBlock(w); setBlocking(false); }} onClose={() => setBlocking(false)} /></div>}
      {(handle || (!compact && (onBlock || onEdit))) && (
        <div className="item-actions">
          {!compact && (onBlock || onEdit) && (
            <span className="item-quick" role="group" aria-label={`Acciones de ${habit.name}`}>
              {onBlock && <button className={blocking ? 'icon-btn quick on' : 'icon-btn quick'} onClick={() => setBlocking(!blocking)} aria-expanded={blocking} aria-label={`Bloque de tiempo para ${habit.name}`} title="Bloque de tiempo en el calendario"><Icon name="ev-bloque" /></button>}
              {onEdit && <button className="icon-btn quick edit-btn" onClick={() => setEditing(true)} aria-label={`Editar ${habit.name}`} title="Veces, meta, mínimo y XP"><Icon name="pencil" /></button>}
            </span>
          )}
          {handle}
        </div>
      )}
    </li>
  );
}

/** Confirmación en la propia página (los diálogos nativos no siempre están disponibles). */
export function ConfirmButton({ label, confirmLabel, onConfirm }: { label: string; confirmLabel: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="ghost danger" onClick={() => setAsking(true)}><Icon name="trash" /> {label}</button>;
  return (
    <span className="confirm">
      <button className="danger-solid" onClick={onConfirm}>{confirmLabel}</button>
      <button className="ghost" onClick={() => setAsking(false)}>Cancelar</button>
    </span>
  );
}

/** Las cuatro medidas de progreso: Títulos, Social, Deep Work y Salud (ver measures.ts). */
export function MeasureList({ state }: { state: GameState }) {
  const m = measures(state, Date.now());
  const av = avatarInfo(state, Date.now());
  const rows: { id: string; icon: IconName; name: string; level: string; progress: number; text: string; idle: boolean; tip: string }[] = [
    { id: 'titulo', icon: m.title.icon, name: 'Título', level: m.title.name, progress: av.progress, idle: false,
      text: av.next ? `${av.met}/${av.requirements.length} requisitos` : 'El más alto', tip: 'Tu título actual. Sube con el nivel y las hazañas de tu camino.' },
    { id: 'social', icon: 'attr-conexion', name: 'Social', level: `Nv ${m.social.level}`, progress: m.social.progress, idle: m.social.value === 0,
      text: m.social.value ? `${formatNum(m.social.value)} XP de gremio` : 'Sube con los gremios', tip: 'Solo sube con los encargos de gremio. No bloquea ningún título.' },
    { id: 'deepwork', icon: 'hourglass', name: 'Deep Work', level: `Nv ${m.deepWork.level}`, progress: m.deepWork.progress, idle: m.deepWork.value === 0,
      text: `${formatNum(Math.floor(m.deepWork.value * 10) / 10)} h de foco`, tip: 'Horas de foco acumuladas.' },
    { id: 'salud', icon: 'caduceus', name: 'Salud', level: `Nv ${m.health.level}`, progress: m.health.progress, idle: m.health.value === 0,
      text: `${m.health.value} ${m.health.value === 1 ? 'semana constante' : 'semanas constantes'}`, tip: 'Semanas constantes del Reino de la Salud.' },
  ];
  return (
    <ul className="attrs detailed">
      {rows.map((r) => (
        <li key={r.id} className={r.idle ? 'attr idle' : 'attr'} title={r.tip}>
          <span className="attr-icon" aria-hidden="true"><Icon name={r.icon} /></span>
          <span className="attr-name">{r.name}</span>
          <span className="attr-level mono">{r.level}</span>
          <div className="attr-bar" role="progressbar" aria-label={`${r.name}: ${r.text}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.progress * 100)}>
            <div style={{ width: `${Math.min(100, r.progress * 100)}%` }} />
          </div>
          <span className="attr-xp mono">{r.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Destello de hielo al usar un escudo de racha: la escarcha cubre el hábito y se deshace. Solo decorativo. */
function IceBurst() {
  return (
    <span className="ice-burst" aria-hidden="true">
      {[12, 30, 50, 70, 88].map((x, i) => <span key={x} className="ice-flake" style={{ left: `${x}%`, animationDelay: `${i * 70}ms` }}><Icon name="snowflake" /></span>)}
    </span>
  );
}
