import { useCallback, useEffect, useRef, useState } from 'react';
import { SureHost } from './confirm';
import { onLayer, useBackClose } from './back';
import { HealthHandoff, hasHealthHandoff } from './health-handoff';
import { APP_VERSION, APP_VERSION_LABEL } from './version';
import { AchievementPopup } from './achievements-ui';
import { useHealthBridge } from './health-ui';
import { DeepWorkTabs } from './deepwork-tabs';
import { useGame } from './store';
import { PathSync } from './paths-ui';
import { addHabit, deleteHabit, hasSeenTour, levelInfo, markTour, totalXp, xpForLevel } from './game';
import { avatarInfo } from './avatars';
import { isMuted, setMuted, sfx } from './sfx';
import { Arena, CoinBadge } from './arena';
import { useDuelWatch } from './duel-ui';
import { AmbientDock } from './ambient-ui';
import { NewsGate, VersionButton } from './news-ui';
import { latestVersion, loadNewsSeen, markNewsSeen } from './news';
import { ConflictDialog, loadGuest, saveGuest, Welcome } from './account';
import { cloudEnabled, isTestEmail, useCloud } from './cloud';
import { coinBalance } from './economy';
import { DeepWork } from './focus-ui';
import { Character, Dashboard, Habits, Kingdoms, Onboarding, Quests, type Tab } from './screens';
import { useAgendaAlerts } from './agenda-ui';
import { useAcademyExamsSync } from './academy-exams-cloud';
import { SettingsScreen } from './settings';
import { Social } from './social-ui';
import { useSocialAlerts } from './social-alerts';
import { useStuckBars } from './sticky-back';
import type { Quest } from './types';
import { loadTutorial, saveTutorial, Tutorial, TOURS, type TutorialPrefs } from './tutorial';
import { isUnlocked, unlockedBetween, unlockLevel, UNLOCKS } from './unlocks';
import { ADMIN, setAdmin } from './admin';
import { onReviewRequest, onRitualRequest, openRitual, ReviewDialog, RitualDialog } from './ritual';
import { Glyph, Icon, rich, type IconName } from './icons';
import { DayCloseGate } from './dayclose-ui';

const TABS: { id: Tab; label: string; glyph: IconName }[] = [
  { id: 'hoy', label: 'Hoy', glyph: 'nav-hoy' },
  { id: 'misiones', label: 'Misiones', glyph: 'nav-misiones' },
  { id: 'habitos', label: 'Hábitos', glyph: 'nav-habitos' },
  { id: 'deepwork', label: 'Deep Work', glyph: 'nav-deepwork' },
  { id: 'reinos', label: 'Reinos', glyph: 'nav-reinos' },
  { id: 'arena', label: 'Arena', glyph: 'nav-arena' },
  { id: 'social', label: 'Social', glyph: 'nav-amigos' },
  { id: 'personaje', label: 'Personaje', glyph: 'nav-personaje' },
];

/** Móvil: abajo solo caben 5. Estas 4 van fijas; el resto se abre desde «Más». */
const MOBILE_MAIN: Tab[] = ['hoy', 'misiones', 'deepwork', 'social'];
/** Amigos y Gremios son ahora una sola sección, Social: sus direcciones antiguas siguen valiendo. */
const alias = (t: Tab): Tab => (t === 'amigos' || t === 'gremios' ? 'social' : t);
const NAV_KEY = 'excelsior:nav-folded';
function loadFolded(): boolean {
  try { return localStorage.getItem(NAV_KEY) === '1'; } catch { return false; }
}

function tabFromHash(): Tab {
  const h = location.hash.slice(1);
  if (h === 'ajustes') return 'ajustes';
  if (h.startsWith('academy')) return 'deepwork'; // Academy vive dentro de Deep Work
  if (h === 'amigos' || h === 'gremios') return 'social';
  return (TABS.find((t) => t.id === h)?.id ?? 'hoy') as Tab;
}

export default function App() {
  const game = useGame();
  useHealthBridge(game); // Reino de la Salud: noches de la nube → hábito y obras
  useAgendaAlerts(game.state, game.toast);
  useAcademyExamsSync(game); // exámenes de Academy → calendario
  useStuckBars(); // «Volver» pegado arriba al bajar, sin tapar
  const { state } = game;
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [handoff, setHandoff] = useState(hasHealthHandoff); // noches del Diario de Sueño por traer
  const [preselect, setPreselect] = useState<string | null>(null);
  const [presetIntent, setPresetIntent] = useState('');
  const [autoStart, setAutoStart] = useState(false);
  const [muted, setMutedState] = useState(isMuted);
  const [tutorial, setTutorial] = useState<TutorialPrefs>(loadTutorial);
  const [tour, setTour] = useState<{ id: string; step: number } | null>(null);
  const profileId = state.profile?.createdAt ?? null;
  const cloud = useCloud();
  const [guest, setGuest] = useState(loadGuest);
  const level = levelInfo(totalXp(state)).level;
  const introSeen = hasSeenTour(state, 'intro');
  const [ritual, setRitual] = useState(false);
  const [sheet, setSheet] = useState<'more' | null>(null);
  const [folded, setFolded] = useState(loadFolded);
  useBackClose(!!sheet, () => setSheet(null));
  // Cerrada, la barra asoma al llevar el cursor al borde izquierdo y se esconde poco después de quitarlo.
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<number>(0);
  const showPeek = () => { clearTimeout(peekTimer.current); setPeek(true); };
  const hidePeek = () => { clearTimeout(peekTimer.current); peekTimer.current = window.setTimeout(() => setPeek(false), 220); };
  function toggleNav() {
    clearTimeout(peekTimer.current);
    setPeek(false);
    setFolded((f) => {
      try { localStorage.setItem(NAV_KEY, f ? '0' : '1'); } catch { /* sin almacenamiento */ }
      return !f;
    });
  }
  // Ctrl+B (⌘B en Mac) abre y cierra la barra, salvo escribiendo en un campo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'b' || e.altKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      toggleNav();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [review, setReview] = useState(false);
  useEffect(() => onReviewRequest(() => setReview(true)), []);
  const avatar = avatarInfo(state, Date.now());
  const alerts = useSocialAlerts(game);
  useDuelWatch(game, !!state.profile && (!cloud.email || game.cloudChecked));
  useBackClose(!!game.levelUp, game.dismissLevelUp);

  const closeBlocked = !!tour || ritual || review || !!game.levelUp || !!game.conflict || handoff || !introSeen || !!(cloud.email && !game.cloudChecked) || !state.profile;

  // El ritual se abre desde la tarjeta de avatar, el camino del héroe o la subida de nivel.
  useEffect(() => onRitualRequest((force) => {
    const a = avatarInfo(game.state, Date.now());
    if (a.next && (a.ready || (force && ADMIN))) setRitual(true);
  }), [game.state]);

  // Tutorial de bienvenida: una vez por partida (se guarda en la partida, así no se repite en otro dispositivo).
  useEffect(() => {
    if (!state.profile || (cloud.email && !game.cloudChecked)) return;
    if (!introSeen && tutorial.doneFor === state.profile.createdAt) {
      game.act((s) => markTour(s, 'intro')); // ya lo vio con la versión anterior
      return;
    }
    if (!introSeen && !tour) setTour({ id: 'intro', step: 0 });
  }, [profileId, introSeen, game.cloudChecked]); // eslint-disable-line react-hooks/exhaustive-deps

  // Si llega una partida (de la nube) que ya vio este tutorial, se cierra.
  useEffect(() => {
    if (tour && hasSeenTour(state, tour.id)) setTour(null);
  }, [state.tours]); // eslint-disable-line react-hooks/exhaustive-deps

  // V3: quien ya jugaba ve una vez dónde están Academy y el Reino de la Salud.
  useEffect(() => {
    if (!state.profile || tour || !introSeen || hasSeenTour(state, 'v3')) return;
    setTour({ id: isUnlocked(state, 'reinos') ? 'v3' : 'v3-basico', step: 0 });
  }, [introSeen, profileId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al abrir por primera vez una sección desbloqueada, Hiperión la presenta.
  useEffect(() => {
    if (!state.profile || tour || !introSeen) return;
    const t = tab === 'social' ? 'gremios' : tab; // la presentación de los gremios sale al abrir Social
    if (TOURS[t] && unlockLevel(t) !== null && isUnlocked(state, t) && !hasSeenTour(state, t)) setTour({ id: t, step: 0 });
  }, [tab, introSeen, level]); // eslint-disable-line react-hooks/exhaustive-deps

  function updateTutorial(p: Partial<TutorialPrefs>) {
    const next = { ...tutorial, ...p };
    setTutorial(next);
    saveTutorial(next);
  }

  function closeTour() {
    if (tour) {
      const id = tour.id;
      // La bienvenida ya enseña lo de la V3; las dos variantes de la V3 cuentan como vista.
      game.act((s) => (id === 'intro' || id.startsWith('v3') ? markTour(markTour(s, id), 'v3') : markTour(s, id)));
    }
    setTour(null);
  }

  const endHandoff = useCallback(() => setHandoff(false), []);
  function toggleSound() {
    setMuted(!muted);
    setMutedState(!muted);
    if (muted) sfx.reward();
  }

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('popstate', onHash); };
  }, []);

  function go(to: Tab) {
    const t = alias(to);
    setTab(t);
    try {
      // Cada sección es una entrada del historial: «atrás» vuelve a la anterior. Desde una ventana, ocupa la suya.
      // Ya estás en esa sección con una ventana encima: al cerrarse, la ventana retira su entrada.
      if (!(onLayer() && location.hash === `#${t}`)) history[onLayer() || location.hash === `#${t}` ? 'replaceState' : 'pushState'](null, '', `#${t}`);
    } catch {
      /* sin historial disponible */
    }
    window.scrollTo({ top: 0 });
  }

  const tabRef = useRef(tab);
  tabRef.current = tab;
  // Ctrl + ↓ / ↑ pasa a la sección siguiente o anterior de la barra lateral (las bloqueadas se saltan).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      const el = e.target as HTMLElement | null;
      // en un campo de una línea no hace nada útil, así que también vale; en textos largos y listas, no
      if (el && (el.isContentEditable || /^(TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const open = TABS.filter((t) => isUnlocked(state, t.id)).map((t) => t.id);
      if (open.length < 2) return;
      e.preventDefault();
      const i = open.indexOf(alias(tabRef.current));
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const next = open[i < 0 ? 0 : (i + step + open.length) % open.length];
      tabRef.current = next;
      (document.activeElement as HTMLElement | null)?.blur?.();
      go(next);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  function focusQuest(q: Quest | null) {
    // La misión de un simulacro abre el simulacro en Academy.
    if (q?.academy?.task) { location.hash = q.academy.task.href; return; }
    if (q?.academy) { location.hash = `#academy/a/${q.academy.subjectId}/simulacros${q.academy.plan ? '' : `/${q.academy.simId}`}`; return; }
    setPreselect(q?.id ?? null);
    setPresetIntent('');
    setAutoStart(true);
    go('deepwork');
  }

  /** Deep Work desde un bloque del calendario: la sesión lleva su nombre. */
  function startFocus(label: string) {
    setPreselect(null);
    setPresetIntent(label);
    go('deepwork');
  }

  /** «Empezar 5 min» desde Hoy: arranca ya el Deep Work con el nombre del bloque. */
  function startBlock(label: string) {
    setPreselect(null);
    setPresetIntent(label);
    setAutoStart(true);
    go('deepwork');
  }

  if (!state.profile) {
    if (cloudEnabled && !ADMIN && !cloud.ready) return null;
    if (cloudEnabled && !ADMIN && !cloud.email && !guest) return <Welcome onGuest={() => { saveGuest(true); setGuest(true); }} />;
    return <Onboarding game={game} onBack={cloudEnabled && !ADMIN ? () => { saveGuest(false); setGuest(false); } : undefined} />;
  }

  /** Paso del tutorial «Hábitos»: activar o quitar uno de los hábitos sugeridos. */
  function toggleStarterHabit(name: string) {
    const existing = state.habits.find((h) => h.name === name);
    game.act((s) => (existing ? deleteHabit(s, existing.id) : addHabit(s, name, Date.now())));
  }

  const locked = !isUnlocked(state, tab);
  const newlyUnlocked = game.levelUp ? unlockedBetween(game.levelUpFrom, game.levelUp) : [];

  /** Botón de una sección (en la barra lateral, en la barra del móvil o en la hoja «Social» / «Más»). */
  function navButton(t: (typeof TABS)[number], extra: string) {
    const open = isUnlocked(state, t.id);
    return (
      <button
        key={t.id} className={`nav-item${extra}${tab === t.id ? ' on' : ''}${open ? '' : ' locked'}`} aria-current={tab === t.id ? 'page' : undefined}
        onClick={() => { if (t.id === tab) dispatchEvent(new CustomEvent('excelsior:tab-again', { detail: t.id })); go(t.id); setSheet(null); }} title={open ? `${t.label} · Ctrl + ↑ / ↓ para cambiar de sección` : `Se desbloquea en el nivel ${unlockLevel(t.id)}`}
      >
        <span className="nav-glyph" aria-hidden="true"><Icon name={open ? t.glyph : 'lock'} /></span>
        <span className="nav-label">{t.label}</span>
        {!open && <span className="nav-lock mono">Nv {unlockLevel(t.id)}</span>}
        {open && unlockLevel(t.id) !== null && !hasSeenTour(state, t.id) && introSeen && <span className="nav-new">nuevo</span>}
        {t.id === 'social' && isUnlocked(state, 'gremios') && !hasSeenTour(state, 'gremios') && introSeen && <span className="nav-new">nuevo</span>}
        {t.id === 'deepwork' && state.activeTimer && <span className="live-dot" aria-label="Sesión en curso" />}
        {t.id === 'personaje' && avatar.ready && <span className="nav-new">ritual</span>}
        {t.id === 'social' && alerts.amigos + alerts.gremios > 0 && <span className="nav-new" aria-label={`${alerts.amigos + alerts.gremios} pendientes`}>{alerts.amigos + alerts.gremios}</span>}
      </button>
    );
  }

  return (
    <div className={`app${ADMIN ? ' admin' : ''}${folded ? ' nav-folded' : ''}`}>
      {ADMIN && (
        <div className="admin-bar" role="status">
          <Icon name="wrench" /> Modo admin · partida de pruebas, todo desbloqueado · <span data-testid="admin-account">{!cloud.email ? 'sin cuenta' : isTestEmail(cloud.email) ? `cuenta de pruebas ${cloud.email}: amigos, gremios y Academy se guardan en ella` : 'tu cuenta real en solo lectura (para probar lo online, entra con un email con «+», p. ej. tucorreo+pruebas@gmail.com)'}</span> · <button className="link" onClick={() => setAdmin(false)}>Salir</button>
        </div>
      )}
      {folded && <div className="nav-peek" aria-hidden="true" onMouseEnter={showPeek} onMouseLeave={hidePeek} />}
      <nav className={`nav${folded && peek ? ' peeking' : ''}`} aria-label="Secciones" onMouseEnter={folded && peek ? showPeek : undefined} onMouseLeave={folded ? hidePeek : undefined}>
        <div className="nav-top">
          <span className="nav-brand">Excelsior</span>
          <button className="nav-fold" onClick={toggleNav} aria-label={folded ? 'Fijar la barra lateral' : 'Cerrar la barra lateral'} title={`${folded ? 'Fijar' : 'Cerrar'} la barra lateral (Ctrl+B)`} aria-expanded={!folded}>
            <Icon name="panel-left" />
          </button>
        </div>
        {TABS.map((t) => navButton(t, MOBILE_MAIN.includes(t.id) ? '' : ' mob-hide'))}
        <button className={`nav-item mob-only${!MOBILE_MAIN.includes(tab) ? ' on' : ''}`} onClick={() => setSheet('more')} aria-haspopup="dialog">
          <span className="nav-glyph" aria-hidden="true"><Icon name="list" /></span>
          <span className="nav-label">Más</span>
          {avatar.ready && <span className="nav-new" aria-label="Ritual disponible" />}
        </button>
        <div className="nav-foot">
          {/* como la cuenta en la barra de Claude: tu inicial, nombre y nivel; lleva a Personaje */}
          <button className={`nav-me${tab === 'personaje' ? ' on' : ''}`} onClick={() => go('personaje')} title={folded ? `${state.profile.name} · Nv ${level}` : 'Tu personaje'}>
            <span className="nav-me-ava" aria-hidden="true">{(state.profile.name.trim()[0] ?? '?').toUpperCase()}</span>
            <span className="nav-me-txt">
              <span className="nav-me-name">{state.profile.name}</span>
              <span className="nav-me-sub mono">Nv {level} · <CoinBadge amount={coinBalance(state, Date.now())} /></span>
            </span>
          </button>
          <VersionButton className="nav-version" label={APP_VERSION_LABEL} />
        </div>
      </nav>

      {sheet && (
        <div className="overlay mob-sheet-overlay" role="dialog" aria-modal="true" aria-label="Más secciones" onClick={() => setSheet(null)}>
          <div className="mob-sheet" onClick={(e) => e.stopPropagation()}>
            <p className="eyebrow">Más</p>
            <div className="mob-sheet-grid">
              {TABS.filter((t) => !MOBILE_MAIN.includes(t.id)).map((t) => navButton(t, ' in-sheet'))}
              {sheet === 'more' && (
                <button className={`nav-item in-sheet${tab === 'ajustes' ? ' on' : ''}`} onClick={() => { go('ajustes'); setSheet(null); }}>
                  <span className="nav-glyph" aria-hidden="true"><Icon name="settings" /></span>
                  <span className="nav-label">Ajustes</span>
                </button>
              )}
            </div>
            <p className="mob-sheet-foot mono">Nv {level} · <CoinBadge amount={coinBalance(state, Date.now())} /> · <VersionButton className="" label={APP_VERSION_LABEL} onClick={() => setSheet(null)} /></p>
          </div>
        </div>
      )}

      <div className="top-actions">
        <button className={tab === 'ajustes' ? 'icon-round on' : 'icon-round'} onClick={() => go('ajustes')} aria-label="Ajustes" title="Ajustes"><Icon name="settings" /></button>
        <button className="icon-round" onClick={toggleSound} aria-pressed={!muted} aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'} title={muted ? 'Activar sonido' : 'Silenciar sonido'}>
          <Icon name={muted ? 'mute' : 'volume'} />
        </button>
      </div>

      <main className="main">
        <PathSync game={game} />
        {locked ? <LockedScreen tab={tab} level={level} xp={totalXp(state)} /> : (
          <>
            {tab === 'hoy' && <Dashboard game={game} go={go} focusQuest={focusQuest} guide={tutorial.guide} startFocus={startBlock} />}
            {tab === 'misiones' && <Quests game={game} focusQuest={focusQuest} startFocus={startFocus} />}
            {tab === 'reinos' && <Kingdoms game={game} focusQuest={focusQuest} />}
            {tab === 'arena' && <Arena game={game} />}
            {tab === 'social' && <Social game={game} alerts={alerts} />}
            {tab === 'deepwork' && <DeepWorkTabs game={game} force={!!preselect || !!presetIntent || autoStart}><DeepWork key={preselect ?? `free:${presetIntent}`} game={game} preselect={preselect} presetIntent={presetIntent} autoStart={autoStart} clearPreselect={() => { setPreselect(null); setPresetIntent(''); setAutoStart(false); }} /></DeepWorkTabs>}
            {tab === 'habitos' && <Habits game={game} guide={tutorial.guide} />}
            {tab === 'personaje' && <Character game={game} />}
            {tab === 'ajustes' && (
              <SettingsScreen
                game={game} guide={tutorial.guide} setGuide={(guide) => updateTutorial({ guide })}
                startTour={(id) => setTour({ id, step: 0 })}
              />
            )}
          </>
        )}
      </main>

      {tour && (
        <Tutorial
          tour={tour.id} step={tour.step} name={state.profile.name} guide={tutorial.guide} go={go}
          onStep={(step) => setTour({ id: tour.id, step })} onClose={closeTour}
          habits={state.habits.map((h) => h.name)} onToggleHabit={toggleStarterHabit}
        />
      )}

      <AmbientDock />

      {!game.levelUp && <AchievementPopup queue={game.achieved} dismiss={game.dismissAchievement} />}

      <div className="toasts" aria-live="polite">
        {game.toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`}>{rich(t.text)}{t.action && <button type="button" onClick={t.action.run}>{t.action.label}</button>}</div>
        ))}
      </div>

      {ritual && !tour && <RitualDialog game={game} guide={tutorial.guide} onClose={() => setRitual(false)} />}
      {review && !tour && !ritual && <ReviewDialog game={game} guide={tutorial.guide} onClose={() => setReview(false)} />}

      <DayCloseGate game={game} blocked={closeBlocked} />

      <SureHost />
      <HealthHandoff toast={game.toast} onDone={endHandoff}
        ready={introSeen && (!cloud.email || game.cloudChecked)}
        blocked={!!tour || ritual || review || !!game.levelUp || !!game.conflict} />
      <NewsGate
        seen={latestVersion(state.newsSeen, state.newsLatest, loadNewsSeen())} createdAt={state.profile.createdAt}
        ready={introSeen && (!cloud.email || game.cloudChecked)}
        blocked={!!tour || ritual || review || !!game.levelUp || !!game.conflict || handoff}
        markSeen={() => { markNewsSeen(); game.act((s) => (latestVersion(s.newsLatest, APP_VERSION) === s.newsLatest ? s : { ...s, newsLatest: APP_VERSION })); }}
      />

      {alerts.invite && !game.conflict && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="invite-h" data-testid="invite-dialog">
          <div className="overlay-card">
            <h2 id="invite-h"><Icon name="user-plus" /> {alerts.invite.person.name} te ha invitado</h2>
            <p>{alerts.invite.incoming ? `${alerts.invite.person.name} (${alerts.invite.person.tag}) ya te mandó una solicitud. ¿La aceptas?` : `¿Quieres mandar una solicitud de amistad a ${alerts.invite.person.name} (${alerts.invite.person.tag})?`}</p>
            <div className="invite-actions">
              <button className="primary" autoFocus onClick={() => alerts.answerInvite(true)}>{alerts.invite.incoming ? 'Aceptar' : 'Mandar solicitud'}</button>
              <button className="ghost" onClick={() => alerts.answerInvite(false)}>Ahora no</button>
            </div>
          </div>
        </div>
      )}

      {game.conflict && <ConflictDialog local={state} remote={game.conflict} onChoose={game.resolveConflict} />}

      {game.levelUp && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="lvl-h" onClick={game.dismissLevelUp}>
          <div className="levelup" onClick={(e) => e.stopPropagation()}>
            <p className="eyebrow">Subes de nivel</p>
            <div className="emblem big" aria-hidden="true"><span className="mono">{game.levelUp}</span></div>
            <h2 id="lvl-h">Nivel {game.levelUp}</h2>
            <p className="muted">Nivel global · {avatar.current.name}</p>
            {avatar.ready && <p className="unlock-line"><Icon name="candle" /> Ritual disponible: <strong><Glyph icon={avatar.next!.icon} /> {avatar.next!.name}</strong></p>}
            {newlyUnlocked.map((u) => (
              <p key={u.tab} className="unlock-line"><Icon name="unlock" /> Desbloqueado: <strong><Glyph icon={u.icon} /> {u.name}</strong></p>
            ))}
            {newlyUnlocked.length > 0 ? (
              <button className="primary big" autoFocus onClick={() => { game.dismissLevelUp(); go(newlyUnlocked[0].tab); }}>
                Ir a {newlyUnlocked[0].name}
              </button>
            ) : avatar.ready ? (
              <button className="primary big" autoFocus onClick={() => { game.dismissLevelUp(); openRitual(); }}>Hacer el ritual</button>
            ) : (
              <button className="primary big" onClick={game.dismissLevelUp} autoFocus>Seguir</button>
            )}
            {(newlyUnlocked.length > 0 || avatar.ready) && <button className="ghost" onClick={game.dismissLevelUp}>Luego</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function LockedScreen({ tab, level, xp }: { tab: Tab; level: number; xp: number }) {
  const u = UNLOCKS.find((x) => x.tab === tab)!;
  const need = xpForLevel(u.level);
  return (
    <div className="screen">
      <section className="panel locked-screen">
        <div className="locked-icon" aria-hidden="true"><Icon name="lock" /></div>
        <h1 className="screen-title"><Glyph icon={u.icon} /> {u.name}</h1>
        <p>Se desbloquea en el <strong>nivel {u.level}</strong>. Estás en el nivel {level}: te faltan <strong className="mono">{Math.max(0, need - xp)} XP</strong>.</p>
        <p className="muted">Completa misiones, hábitos y Deep Work para llegar antes.</p>
      </section>
    </div>
  );
}
