import { useEffect, useRef, useState } from 'react';
import { useMode } from '../../mode';

// Mermaid pesa mucho: se descarga solo la primera vez que una hoja tiene un bloque ```mermaid.
let loading: Promise<typeof import('mermaid').default> | null = null;
const load = () => (loading ??= import('mermaid').then((m) => m.default));
let seq = 0;

/** Colores de la app (variables CSS) para que el diagrama no parezca de otra web. */
export function palette(el: HTMLElement, mode: 'dark' | 'light' = 'dark') {
  const light = mode === 'light';
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => {
    const x = css.getPropertyValue(name).trim();
    return /^#[0-9a-f]{3,8}$/i.test(x) ? x : fallback;
  };
  const spine = v('--spine', v('--c2', '#a54dff'));
  // Ramas del mapa mental y épocas de la línea del tiempo: colores oscuros con letra blanca (legibles en la hoja).
  const scale = [spine, '#2563eb', '#0f766e', '#b45309', '#be185d', '#4d7c0f', '#7c3aed', '#0e7490', '#c2410c', '#9d174d', '#15803d', '#4338ca'];
  const cScale = Object.fromEntries(scale.flatMap((c, i) => [[`cScale${i}`, c], [`cScaleLabel${i}`, '#ffffff'], [`cScaleInv${i}`, c]]));
  return {
    ...cScale,
    darkMode: !light,
    background: light ? '#ffffff' : '#0b0b11',
    fontFamily: 'inherit',
    fontSize: '15px',
    primaryColor: '#1b1b27',
    primaryTextColor: '#f2f2f7',
    primaryBorderColor: spine,
    secondaryColor: '#16161f',
    tertiaryColor: '#101018',
    lineColor: light ? '#5f5a73' : '#9a9ab0',
    textColor: light ? '#17141f' : '#e6e6ef',
    mainBkg: '#1b1b27',
    clusterBkg: '#101018',
    clusterBorder: '#24242f',
    edgeLabelBackground: light ? '#ffffff' : '#0b0b11',
    git0: spine,
  };
}

/**
 * Un diagrama Mermaid (flowchart, mindmap, timeline…). Si el texto tiene un error,
 * se muestra tal cual, como esquema, con una línea que lo avisa.
 */
export function Mermaid({ code }: { code: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const mode = useMode();

  useEffect(() => {
    const light = mode === 'light';
    let alive = true;
    const id = `mmd-${++seq}`;
    setState('loading');
    load().then(async (mermaid) => {
      const el = box.current;
      if (!el) return;
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: light ? 'default' : 'dark', themeVariables: palette(el, mode) });
      await mermaid.parse(code); // lanza un error si el diagrama está mal escrito
      const { svg } = await mermaid.render(id, code);
      if (!alive || !box.current) return;
      box.current.innerHTML = svg;
      // A su tamaño natural: si no cabe (móvil), el marco se desplaza de lado en vez de encoger las letras.
      const el2 = box.current.querySelector('svg');
      const w = el2?.viewBox.baseVal?.width;
      if (el2 && w) { el2.style.maxWidth = 'none'; el2.style.width = `${Math.ceil(w)}px`; el2.removeAttribute('height'); }
      setState('ok');
    }).catch(() => {
      document.getElementById(id)?.remove();
      document.getElementById(`d${id}`)?.remove(); // Mermaid a veces deja su aviso de error suelto en la página
      if (alive) setState('error');
    });
    return () => { alive = false; };
  }, [code, mode]);

  return (
    <figure className={`diagram diagram-${state}`}>
      <div className="diagram-svg" ref={box} hidden={state !== 'ok'} />
      {state === 'loading' && <p className="muted small">Dibujando diagrama…</p>}
      {state === 'error' && <pre className="esquema"><code>{code}</code></pre>}
      {state === 'error' && <figcaption className="muted small">Diagrama con error: se muestra el texto tal cual.</figcaption>}
    </figure>
  );
}
