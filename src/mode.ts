// Modo de la app: todo oscuro o todo claro (o el del sistema). Preferencia de este navegador.
// Se aplica con data-mode="dark|light" en <html>; mode.css cambia las variables y los paneles.
import { useSyncExternalStore } from 'react';
import { applyTheme, loadTheme } from './theme';

export type ModePref = 'dark' | 'light' | 'auto';
export const MODES: { id: ModePref; name: string }[] = [
  { id: 'dark', name: 'Oscuro' },
  { id: 'light', name: 'Claro' },
  { id: 'auto', name: 'Como el sistema' },
];

const KEY = 'excelsior:mode';
const listeners = new Set<() => void>();

export function loadModePref(): ModePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'auto' ? v : 'dark';
  } catch {
    return 'dark';
  }
}

/** Modo real: «auto» sigue al sistema. */
export function resolveMode(pref: ModePref = loadModePref()): 'dark' | 'light' {
  if (pref === 'auto') {
    try { return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; } catch { return 'dark'; }
  }
  return pref;
}

export function applyMode(pref: ModePref = loadModePref()) {
  const m = resolveMode(pref);
  const root = document.documentElement;
  root.dataset.mode = m;
  root.style.colorScheme = m;
  applyTheme(loadTheme()); // el color de acento depende del modo
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', m === 'light' ? '#f6f4fb' : '#000000');
  listeners.forEach((f) => f());
}

export function saveMode(pref: ModePref) {
  try { localStorage.setItem(KEY, pref); } catch { /* ignorado */ }
  applyMode(pref);
}

/** Aplica el modo al arrancar y vigila el cambio del sistema (solo cuenta con «auto»). */
export function initMode() {
  applyMode();
  try {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (loadModePref() === 'auto') applyMode(); });
  } catch { /* navegador viejo */ }
}

/** Modo actual en un componente (se actualiza al cambiarlo en Ajustes). */
export function useMode(): 'dark' | 'light' {
  return useSyncExternalStore(
    (f) => { listeners.add(f); return () => { listeners.delete(f); }; },
    () => (document.documentElement.dataset.mode === 'light' ? 'light' : 'dark'),
    () => 'dark',
  );
}
