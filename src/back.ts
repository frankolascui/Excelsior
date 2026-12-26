import { useEffect, useRef } from 'react';

/**
 * «Atrás» (el botón o el gesto del iPhone) cierra la ventana abierta en vez de sacarte de la app.
 * Cada ventana añade una entrada al historial con la misma dirección; al volver, se cierra la de arriba.
 * Si la cierras con su botón, la entrada se retira sola.
 */
type Layer = { id: number; url: string; close: () => void };
const layers: Layer[] = [];
let next = 0;
/** Entrada que se está retirando. `history.back()` tarda unos milisegundos: si en ese hueco se abre otra dirección, se guarda aquí. */
let retiring: { url: string; wanted: string | null; timer: ReturnType<typeof setTimeout> } | null = null;

/** La entrada actual del historial es de una ventana (no de una sección). */
export const onLayer = (): boolean => typeof history.state?.layer === 'number';

const isStale = () => onLayer() && !layers.some((l) => l.id === history.state.layer);

function retire(): void {
  if (retiring) clearTimeout(retiring.timer);
  // Si el navegador anula el paso atrás, no se queda esperando para siempre.
  retiring = { url: location.href, wanted: retiring?.wanted ?? null, timer: setTimeout(() => { retiring = null; }, 600) };
  history.back();
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (retiring) {
      // Se abrió otra dirección antes de terminar: se apunta y se abre al acabar, o el paso atrás la desharía.
      if (!onLayer() && location.href !== retiring.url) { retiring.wanted = location.href; return; }
      if (isStale()) { retire(); return; }
      const { wanted, timer } = retiring;
      clearTimeout(timer);
      retiring = null;
      if (wanted && wanted !== location.href) location.href = wanted;
      return;
    }
    // Ir a otra dirección (un enlace «#…») también avisa aquí: eso no es «atrás».
    const top = layers.at(-1);
    if (top && top.url !== location.href) return;
    layers.pop()?.close();
    // Entrada de una ventana que ya no existe (se cerraron dos a la vez): se salta.
    if (isStale()) retire();
  });
}

export function useBackClose(open: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const layer: Layer = { id: ++next, url: location.href, close: () => latest.current() };
    layers.push(layer);
    try {
      // Si la entrada actual es de una ventana que ya no existe, se aprovecha.
      history[isStale() ? 'replaceState' : 'pushState']({ layer: layer.id }, '');
    } catch { /* sin historial */ }
    return () => {
      const i = layers.indexOf(layer);
      if (i < 0) return; // ya la cerró «atrás»
      layers.splice(i, 1);
      // Se espera un momento: si se abre otra ventana en su lugar, reutiliza la entrada.
      setTimeout(() => {
        if (history.state?.layer !== layer.id) return;
        retire();
      }, 0);
    };
  }, [open]);
}

/** Pulsar en el menú la sección en la que ya estás: vuelve a su principio. */
export function useTabAgain(tab: string, home: () => void): void {
  const latest = useRef(home);
  latest.current = home;
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === tab) latest.current(); };
    window.addEventListener('excelsior:tab-again', on);
    return () => window.removeEventListener('excelsior:tab-again', on);
  }, [tab]);
}
