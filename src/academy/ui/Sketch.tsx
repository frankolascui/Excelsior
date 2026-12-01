import { useEffect, useMemo, useRef, useState } from 'react';
import { parseSketch, type Sketch, type SketchItem } from '../study/sketch';
import { Icon } from './Icon';
import { ZoomLayer } from './Zoom';

// rough.js se carga solo cuando una hoja tiene una pizarra.
type Rough = typeof import('roughjs').default;
let roughP: Promise<Rough> | null = null;
const loadRough = () => {
  if (!roughP) {
    // Letra a mano (Caveat), de Google Fonts como el resto de letras de la app. Si no carga, queda la cursiva del sistema.
    if (!document.querySelector('link[data-pizarra-font]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&display=swap';
      l.dataset.pizarraFont = '1';
      document.head.appendChild(l);
    }
    roughP = import('roughjs').then((m) => m.default);
  }
  return roughP;
};

/** Píxeles por cuadro. */
const U = 40;
const SVG_NS = 'http://www.w3.org/2000/svg';
const FONT = "Caveat, 'Segoe Print', 'Bradley Hand', 'Comic Neue', 'Comic Sans MS', 'Chalkboard SE', cursive";

function textEl(x: number, y: number, text: string, color: string, size = 22, halo = false): SVGTextElement {
  const t = document.createElementNS(SVG_NS, 'text');
  const lines = text.split('\n');
  t.setAttribute('x', String(x));
  t.setAttribute('y', String(y - ((lines.length - 1) * size * 1.2) / 2));
  t.setAttribute('text-anchor', 'middle');
  t.setAttribute('dominant-baseline', 'central');
  t.setAttribute('font-size', String(size));
  t.setAttribute('font-family', FONT);
  t.setAttribute('fill', color);
  if (halo) t.setAttribute('class', 'halo');
  lines.forEach((l, i) => {
    const s = document.createElementNS(SVG_NS, 'tspan');
    s.setAttribute('x', String(x));
    if (i) s.setAttribute('dy', String(size * 1.2));
    s.textContent = l;
    t.appendChild(s);
  });
  return t;
}

/** Dibuja en `svg` los elementos de los pasos que se ven. Con la misma semilla, el trazo no cambia al redibujar. */
function draw(rough: Rough, svg: SVGSVGElement, sk: Sketch, step: number) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const rc = rough.svg(svg);
  const px = (v: number) => v * U;
  sk.items.forEach((it: SketchItem, i) => {
    if (it.step >= step) return;
    const color = it.color ?? 'currentColor';
    const o = {
      seed: i + 1, roughness: 1.1, bowing: 1.2, stroke: color, strokeWidth: it.width ?? 1.6,
      strokeLineDash: it.dashed ? [8, 7] : undefined,
      fill: it.fill ? color : undefined, fillStyle: it.fill === 'solid' ? 'solid' : 'hachure', hachureGap: 9, fillWeight: 0.8,
    };
    const g = document.createElementNS(SVG_NS, 'g');
    if (it.fill === 'solid') g.setAttribute('class', 'solid');
    if (it.shape) {
      const s = it.shape;
      const [x, y, w, h] = [px(s.cx - s.hw), px(s.cy - s.hh), px(s.hw * 2), px(s.hh * 2)];
      if (s.kind === 'caja') g.appendChild(rc.rectangle(x, y, w, h, o));
      else if (s.kind === 'rombo') g.appendChild(rc.polygon([[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]], o));
      else g.appendChild(rc.ellipse(px(s.cx), px(s.cy), w, h, o));
      if (it.text) g.appendChild(textEl(px(s.cx), px(s.cy), it.text, it.fill === 'solid' ? '#fff' : it.fill ? 'currentColor' : color, 22, it.fill === 'hachure'));
    } else if (it.points) {
      const pts = it.points.map(([a, b]) => [px(a), px(b)] as [number, number]);
      g.appendChild(pts.length === 2 ? rc.line(pts[0][0], pts[0][1], pts[1][0], pts[1][1], o) : rc.linearPath(pts, o));
      if (it.fn === 'flecha') {
        const [[x1, y1], [x2, y2]] = pts;
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const L = 14;
        for (const d of [-0.45, 0.45]) {
          g.appendChild(rc.line(x2, y2, x2 - L * Math.cos(ang + d), y2 - L * Math.sin(ang + d), { ...o, strokeLineDash: undefined }));
        }
      }
      if (it.text && pts.length === 2) {
        const [[x1, y1], [x2, y2]] = pts;
        g.appendChild(textEl((x1 + x2) / 2, (y1 + y2) / 2, it.text, color, 19, true));
      }
    } else if (it.at && it.text) {
      g.appendChild(textEl(px(it.at[0]), px(it.at[1]), it.text, color, 22));
    }
    svg.appendChild(g);
  });
}

function Board({ sk, step, big }: { sk: Sketch; step: number; big?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadRough().then((r) => { if (alive && ref.current) draw(r, ref.current, sk, step); })
      .catch(() => alive && setFailed('no se pudo cargar la pizarra (¿sin conexión?)'));
    return () => { alive = false; };
  }, [sk, step]);
  if (failed) return <p className="muted small">Dibujo con error: {failed}</p>;
  const { x, y, w, h } = sk.box;
  return (
    <div className={`sketch-board${sk.light ? ' claro' : ''}${big ? ' big' : ''}`}>
      <svg ref={ref} viewBox={`${x * U} ${y * U} ${w * U} ${h * U}`} role="img" aria-label="Pizarra" style={{ maxWidth: big ? undefined : `${w * U}px` }} />
    </div>
  );
}

/**
 * Un bloque ```pizarra: esquema con trazo a mano alzada (study/sketch.ts). Con «---» hay pasos ◀ ▶.
 * Si una orden está mal, se ve el texto y qué línea falla.
 */
export function SketchFigure({ code }: { code: string }) {
  const parsed = useMemo(() => { try { return { sk: parseSketch(code) }; } catch (e) { return { error: (e as Error).message }; } }, [code]);
  const [step, setStep] = useState(1);
  const [zoom, setZoom] = useState(false);
  if (!('sk' in parsed) || !parsed.sk) {
    return (
      <figure className="diagram diagram-error">
        <pre className="esquema"><code>{code}</code></pre>
        <figcaption className="muted small">Dibujo con error. {parsed.error}</figcaption>
      </figure>
    );
  }
  const sk = parsed.sk;
  const shown = sk.steps > 1 ? step : sk.steps;
  return (
    <figure className="svg-figure sketch-figure">
      <div className="figure-tools">
        {sk.steps > 1 && (
          <span className="fig-steps">
            <button type="button" className="ghost small" aria-label="Paso anterior" disabled={step <= 1} onClick={() => setStep((s) => s - 1)}>◀</button>
            <span className="steps-n">Paso {step}/{sk.steps}</span>
            <button type="button" className="ghost small" aria-label="Paso siguiente" disabled={step >= sk.steps} onClick={() => setStep((s) => s + 1)}>▶</button>
          </span>
        )}
        <button type="button" className="ghost small" onClick={() => setZoom(true)}><Icon name="eye" size={14} /> Ampliar</button>
      </div>
      <Board sk={sk} step={shown} />
      {zoom && <ZoomLayer label="Pizarra ampliada" onClose={() => setZoom(false)}><Board sk={sk} step={shown} big /></ZoomLayer>}
    </figure>
  );
}
