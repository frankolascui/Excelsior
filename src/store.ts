// Estado del juego + guardado en localStorage (persistencia local del MVP 1).
// Cuando haya backend, este es el único módulo que debe cambiar.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from './types';
import { tok } from './icons';
import { emptyState, levelInfo, migrate, totalXp } from './game';
import { avatarInfo, ensureAscended } from './avatars';
import { sfx } from './sfx';
import { confetti } from './confetti';
import { bossLoot, bossStatus } from './bosses';
import { COIN_RULES, kingdomBonus } from './economy';
import { kingdomProgress, stageFor } from './kingdoms';
import { schedulePublish } from './social';
import { scheduleGuildReport } from './guilds';
import { markLocalChange, resolveConflict as resolveCloudConflict, scheduleSave, startSync, useCloud, type RemoteSave } from './cloud';

import { ADMIN } from './admin';
import { applyInactivity } from './decay';
import { advanceLadder } from './ladder';
import { pendingAchievements, recordAchievements, type AchievementDef } from './achievements';

// En modo admin se juega sobre una partida de pruebas aparte.
const KEY = ADMIN ? 'excelsior:admin-sandbox' : 'excelsior:v1';

/** ¿Sabe esta versión de la app leer esa partida? (false = la guardó una versión más nueva) */
export const supportsSave = (s: { version?: unknown } | null | undefined) =>
  typeof s?.version === 'number' && s.version >= 1 && s.version <= emptyState().version;

function load(): GameState {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (supportsSave(parsed)) return ensureAscended(migrate(parsed), Date.now()); // se congela el avatar de las partidas anteriores a los rituales
    }
  } catch {
    /* almacenamiento no disponible o partida ilegible */
  }
  // Había algo guardado que no se pudo leer (dañado o de una versión más nueva): se aparta una copia
  // antes de que la partida vacía la pise, para poder recuperarla.
  if (raw) {
    try {
      localStorage.setItem(`${KEY}:rescate`, raw);
    } catch {
      /* ignorado */
    }
  }
  return emptyState();
}

/** Guarda ya (sin esperar a React). Se usa al importar una copia antes de recargar. */
export function save(s: GameState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignorado */
  }
}

function defeatedIds(s: GameState): Set<string> {
  const now = Date.now();
  return new Set(s.bosses.filter((b) => bossStatus(s, b, now).defeated).map((b) => b.id));
}

/** Construcciones levantadas por reino, para celebrar cuando uno sube de etapa (Villa, Ciudad, Glorioso). */
function kingdomBuilt(s: GameState): Map<string, number> {
  return new Map(s.kingdoms.map((k) => [k.id, kingdomProgress(s, k.id).built]));
}

/** Nombre del avatar cuyo ritual ya puedes hacer, o null. */
function readyFor(s: GameState): string | null {
  if (!s.profile) return null;
  const a = avatarInfo(s, Date.now());
  return a.ready ? a.next!.name : null;
}

export interface Toast {
  id: number;
  text: string;
  tone: 'xp' | 'info' | 'level';
  /** Botón del aviso («Deshacer»). Al pulsarlo, el aviso se cierra. */
  action?: { label: string; run: () => void };
}

export function useGame() {
  const [state, setState] = useState<GameState>(load);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [levelUp, setLevelUp] = useState<number | null>(null);
  const [levelUpFrom, setLevelUpFrom] = useState(1);
  const prevLevel = useRef(levelInfo(totalXp(state)).level);
  const prevReady = useRef(readyFor(state));
  const prevDefeated = useRef(defeatedIds(state));
  const prevKingdoms = useRef(kingdomBuilt(state));
  const [achieved, setAchieved] = useState<AchievementDef[]>([]);
  const dismissAchievement = useCallback(() => setAchieved([]), []);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'xp', ms = 2600, action?: Toast['action']) => {
    const id = Date.now() + Math.random();
    const close = () => setToasts((t) => t.filter((x) => x.id !== id));
    // Solo queda un «Deshacer» a la vista: el de lo último que hiciste.
    setToasts((t) => [...(action ? t.filter((x) => !x.action) : t), { id, text, tone, ...(action && { action: { label: action.label, run: () => { close(); action.run(); } } }) }]);
    setTimeout(close, ms);
  }, []);

  useEffect(() => save(state), [state]);

  // Nube: al entrar (o al abrir con sesión) se decide qué partida manda; después, cada cambio se sube
  // y se vuelve a mirar la nube al volver a la app o cuando otro dispositivo avisa de que guardó.
  const cloudUser = useCloud().userId;
  const userId = ADMIN ? null : cloudUser; // la partida de pruebas nunca se sube
  const [conflict, setConflict] = useState<RemoteSave | null>(null);
  const [cloudChecked, setCloudChecked] = useState(ADMIN);
  const reconciled = useRef<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    reconciled.current = userId;
    const sync = startSync({
      get: () => latest.current, adopt: (remote) => adopt(remote), conflict: setConflict, supports: supportsSave,
      normalize: (remote) => ensureAscended(migrate(remote as unknown as Parameters<typeof migrate>[0]), Date.now()),
      merged: () => toast('Partida unida con la de tu otro dispositivo', 'info'),
      outdated: () => toast('Tu partida de la nube es de una versión más nueva. Recarga la página para actualizar la app.', 'info', 9000),
    });
    sync.ready
      .catch(() => { sfx.error(); toast(navigator.onLine === false ? 'Sin internet: juegas con la copia de este dispositivo y se sube al volver la conexión' : 'No se pudo leer tu partida de la nube', 'info', 4500); })
      .finally(() => setCloudChecked(true));
    return () => {
      sync.stop();
      reconciled.current = null;
    };
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const fromOtherTab = useRef<GameState | null>(null); // esa pestaña ya se encarga de subirla
  useEffect(() => {
    if (fromOtherTab.current === state) return;
    if (userId && reconciled.current === userId && !conflict) {
      scheduleSave();
      schedulePublish(state);
      scheduleGuildReport(state);
    }
  }, [state, userId, conflict]);

  /** Sustituye la partida en pantalla por otra (de la nube o de otra pestaña) sin celebrar lo que ya pasó. */
  function adopt(remote: GameState, normalize = true): GameState {
    const next = normalize ? ensureAscended(migrate(remote as unknown as Parameters<typeof migrate>[0]), Date.now()) : remote;
    prevLevel.current = levelInfo(totalXp(next)).level;
    prevReady.current = readyFor(next);
    prevDefeated.current = defeatedIds(next);
    prevKingdoms.current = kingdomBuilt(next);
    latest.current = next; // si no, la siguiente acción partiría de la partida anterior
    setState(next);
    return next;
  }

  // Otra pestaña de este navegador guardó: se carga aquí para que ninguna pise a la otra.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue || e.newValue === JSON.stringify(latest.current)) return;
      try {
        const parsed = JSON.parse(e.newValue);
        if (supportsSave(parsed)) fromOtherTab.current = adopt(parsed, false);
      } catch {
        /* ignorado */
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Resuelve el conflicto entre la partida de aquí y la de la nube. */
  function resolveConflict(useRemote: boolean) {
    if (!conflict) return;
    resolveCloudConflict(conflict, useRemote);
    setConflict(null);
  }

  useEffect(() => {
    const lvl = levelInfo(totalXp(state)).level;
    if (lvl > prevLevel.current) {
      setLevelUpFrom(prevLevel.current);
      setLevelUp(lvl);
      sfx.levelUp();
      confetti({ big: true });
    }
    prevLevel.current = lvl;
  }, [state]);

  useEffect(() => {
    // Al cumplir los requisitos del siguiente avatar, Hiperión avisa del ritual (la ascensión la celebra el ritual).
    const ready = readyFor(state);
    if (ready && ready !== prevReady.current) {
      toast(`{i:candle} Ritual disponible: ${ready}. Hiperión te espera`, 'level');
      sfx.levelUp();
    }
    prevReady.current = ready;

    const defeated = defeatedIds(state);
    for (const b of state.bosses) {
      if (defeated.has(b.id) && !prevDefeated.current.has(b.id)) {
        toast(`${tok(b.icon)} ¡Has derrotado a ${b.name}! +${bossLoot(state, b, Date.now())} {i:coin}`, 'level');
        setTimeout(() => sfx.victory(), 300);
        confetti({ big: true, count: 200 });
      }
    }
    prevDefeated.current = defeated;

    const kingdoms = kingdomBuilt(state);
    for (const k of state.kingdoms) {
      const now = kingdoms.get(k.id) ?? 0;
      const before = prevKingdoms.current.get(k.id);
      if (before === undefined || now <= before) continue;
      const stage = stageFor(now);
      if (stage.name === stageFor(before).name || now < COIN_RULES.kingdomMinBuildings) continue;
      const gained = kingdomBonus(state, k.id) - (before >= COIN_RULES.kingdomMinBuildings ? before * COIN_RULES.kingdomBonusPerBuilding : 0);
      toast(`{i:${stage.icon}} ${k.name} ya es ${stage.name}${gained > 0 ? ` · tributo +${gained} {i:coin}` : ''}`, 'level');
      setTimeout(() => sfx.victory(), 300);
      confetti({ big: stage.name === 'Reino glorioso', count: stage.name === 'Reino glorioso' ? 200 : 90 });
    }
    prevKingdoms.current = kingdoms;
  }, [state]);

  // Logros: se guardan al cumplirse y se celebran. La primera vez (partidas de antes) se guardan en silencio.
  useEffect(() => {
    if (!state.profile) return;
    const list = pendingAchievements(state, Date.now());
    if (list.length === 0 && state.achievements) return;
    const next = recordAchievements(state, list, Date.now());
    latest.current = next;
    setState(next);
    if (!state.achievements || list.length === 0) return;
    setAchieved((q) => [...q, ...list]);
    setTimeout(() => sfx.achievement(), 200);
    confetti({ count: 120 });
  }, [state]);


  // Referencia al último estado para encadenar acciones rápidas (doble click) sin leer estado viejo.
  const latest = useRef(state);

  /** Aplica una acción pura y, si devuelve XP, lo anuncia (con sonido propio y, a veces, confeti). */
  const act = useCallback(
    (
      fn: (s: GameState) => GameState | { state: GameState; xp: number; capped?: boolean },
      capNote?: string,
      opts: { sound?: 'reward' | 'habit' | 'build'; party?: boolean } = {},
    ) => {
      const prev = latest.current;
      const r = fn(prev);
      const next = 'state' in r ? r.state : r;
      latest.current = next;
      setState(next);
      markLocalChange();
      if ('state' in r) {
        if (r.xp > 0) {
          toast(`+${r.xp} XP`);
          sfx[opts.sound ?? 'reward']();
          if (opts.party) confetti({ big: true });
          // Los hábitos no lanzan confeti a pantalla completa: su efecto va dentro de la fila (motion.ts).
          else if (opts.sound !== 'habit' && Math.random() < 0.12) confetti({ count: 70 });
          // Golpes a los bosses activos que no mueren con esta acción (la muerte la anuncia el efecto).
          const now = Date.now();
          for (const b of next.bosses) {
            const before = bossStatus(prev, b, now);
            const after = bossStatus(next, b, now);
            if (before.active && after.active && after.damage > before.damage) {
              const dmg = Math.round((after.damage - before.damage) * 10) / 10;
              setTimeout(() => {
                toast(`${tok(b.icon)} −${dmg} HP a ${b.name}`, 'info');
                sfx.hit();
              }, 350);
              break;
            }
          }
        }
        if (r.xp < 0) {
          toast(`${r.xp} XP`, 'info');
          sfx.undo();
        }
        if (r.capped && capNote) toast(capNote, 'info');
      }
    },
    [toast],
  );

  // Desgaste por inactividad: se apunta al abrir y cada media hora (por si cambia el día con la app abierta).
  useEffect(() => {
    const tick = () => {
      const prev = latest.current;
      const withDecay = applyInactivity(prev, Date.now());
      // Escalera de hábitos: cada lunes mira la regla del 80 % de la semana acabada (ladder.ts).
      const next = advanceLadder(withDecay, Date.now());
      if (next === prev) return;
      const stepIn = next.ladder && next.ladder.current !== prev.ladder?.current ? next.ladder.steps[next.ladder.current] : null;
      if (stepIn?.kind === 'new') toast(`{i:mountain-climb} Escalera: esta semana entra «${stepIn.name}».`, 'level');
      const lost = (next.decay ?? []).reduce((n, d) => n + d.amount, 0) - (prev.decay ?? []).reduce((n, d) => n + d.amount, 0);
      act(() => next);
      if (lost > 0) toast(`{i:alert} Días sin actividad: −${lost} XP. Hoy puedes pararlo.`, 'info');
    };
    tick();
    const id = setInterval(tick, 30 * 60_000);
    return () => clearInterval(id);
  }, [act, toast]);

  const reset = useCallback(() => {
    latest.current = emptyState();
    setState(latest.current);
  }, []);

  return {
    state, act, toast, toasts, levelUp, levelUpFrom, dismissLevelUp: () => setLevelUp(null), reset, conflict, resolveConflict, cloudChecked,
    achieved, dismissAchievement,
  };
}
