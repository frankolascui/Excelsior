import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { cleanSvg, imageName } from '../study/svg';
import { imageUrl } from '../study/api';
import { Icon } from './Icon';
import { ZoomLayer } from './Zoom';

/** La hoja que se está dibujando: sus imágenes se buscan en la carpeta de su dueño. */
export const PageImagesCtx = createContext<{ ownerId: string; pageId: string } | null>(null);
/** En «Esquema en frío» los nombres de los dibujos salen tapados. */
export const CoverLabelsCtx = createContext(false);

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Aplica al SVG ya pintado lo que toca: nombres tapados y pasos visibles.
 * Un nombre tapado se esconde y encima se pone una etiqueta lisa («?») del mismo tamaño: tocarla lo destapa.
 */
function paint(root: Element | null, hidden: boolean, revealed: Set<number>, step: number) {
  if (!root) return;
  root.querySelectorAll('g.paso').forEach((g, i) => {
    g.classList.toggle('paso-oculto', i >= step);
    g.classList.toggle('paso-actual', i === step - 1);
  });
  root.querySelectorAll('.tapa').forEach((t) => t.remove());
  root.querySelectorAll('.etiqueta').forEach((el, i) => {
    el.setAttribute('data-i', String(i));
    const covered = hidden && !revealed.has(i);
    el.classList.toggle('tapada', covered);
    if (!covered || !(el instanceof SVGGraphicsElement) || el.closest('.paso-oculto')) return;
    let box: DOMRect;
    try { box = el.getBBox(); } catch { return; }
    if (!box.width) return;
    const pad = Math.max(2, box.height * 0.18);
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'tapa');
    g.setAttribute('data-i', String(i));
    const t = el.getAttribute('transform');
    if (t) g.setAttribute('transform', t);
    const r = document.createElementNS(SVG_NS, 'rect');
    r.setAttribute('x', String(box.x - pad));
    r.setAttribute('y', String(box.y - pad / 2));
    r.setAttribute('width', String(box.width + pad * 2));
    r.setAttribute('height', String(box.height + pad));
    r.setAttribute('rx', String((box.height + pad) / 2));
    const q = document.createElementNS(SVG_NS, 'text');
    q.setAttribute('x', String(box.x + box.width / 2));
    q.setAttribute('y', String(box.y + box.height / 2));
    q.setAttribute('font-size', String(box.height * 0.8));
    q.textContent = '?';
    g.append(r, q);
    el.after(g);
  });
}

/**
 * Un bloque ```svg: el dibujo limpio (study/svg.ts), con «Tapar nombres» si tiene etiquetas,
 * «◀ Paso 2/5 ▶» si tiene pasos, y zoom al tocarlo. Si no es un SVG válido, se ve el texto.
 */
export function SvgFigure({ code }: { code: string }) {
  const clean = useMemo(() => cleanSvg(code), [code]);
  const cover = useContext(CoverLabelsCtx);
  const [hidden, setHidden] = useState(cover);
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const [step, setStep] = useState(1);
  const [zoom, setZoom] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const big = useRef<HTMLDivElement>(null);

  useEffect(() => { paint(box.current, hidden, revealed, clean?.steps ? step : Infinity); paint(big.current, hidden, revealed, clean?.steps ? step : Infinity); });

  if (!clean) {
    return (
      <figure className="diagram diagram-error">
        <pre className="esquema"><code>{code}</code></pre>
        <figcaption className="muted small">Dibujo con error: se muestra el texto tal cual.</figcaption>
      </figure>
    );
  }

  /** Tocar un nombre tapado lo destapa; tocar el resto del dibujo lo abre en grande. */
  const onTap = (e: React.MouseEvent) => {
    const label = (e.target as Element).closest('.tapa, .etiqueta.tapada');
    if (label) { const i = Number(label.getAttribute('data-i')); setRevealed((s) => new Set(s).add(i)); return; }
    if (!(e.currentTarget as HTMLElement).closest('.zoom-content')) setZoom(true);
  };
  const toggleCover = () => { setHidden((h) => !h); setRevealed(new Set()); };
  const svgBox = (ref: React.RefObject<HTMLDivElement | null>, extra = '') => (
    <div ref={ref} className={`svg-box${clean.light ? ' claro' : ''}${extra}`} onClick={onTap} dangerouslySetInnerHTML={{ __html: clean.svg }} />
  );

  return (
    <figure className="svg-figure">
      {(clean.labels > 0 || clean.steps > 0) && (
        <div className="figure-tools">
          {clean.labels > 0 && (
            <button type="button" className="ghost small" aria-pressed={hidden} onClick={toggleCover}>
              <Icon name="eye" size={14} /> {hidden ? 'Destapar nombres' : 'Tapar nombres'}
            </button>
          )}
          {clean.steps > 0 && (
            <span className="fig-steps">
              <button type="button" className="ghost small" aria-label="Paso anterior" disabled={step <= 1} onClick={() => setStep((s) => s - 1)}>◀</button>
              <span className="steps-n">Paso {step}/{clean.steps}</span>
              <button type="button" className="ghost small" aria-label="Paso siguiente" disabled={step >= clean.steps} onClick={() => setStep((s) => s + 1)}>▶</button>
            </span>
          )}
        </div>
      )}
      {svgBox(box)}
      {zoom && <ZoomLayer label="Dibujo ampliado" onClose={() => setZoom(false)}>{svgBox(big, ' zoomed')}</ZoomLayer>}
    </figure>
  );
}

/** La dirección de una imagen de la hoja (o de internet). `missing` si no está subida. */
export function useStudyImage(src: string | undefined): { url: string | null; missing: boolean; name: string | null } {
  const ctx = useContext(PageImagesCtx);
  const name = src ? imageName(src) : null;
  const [url, setUrl] = useState<string | null>(name ? null : src ?? null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!name) { setUrl(src ?? null); return; }
    if (!ctx) { setMissing(true); return; }
    let alive = true;
    setMissing(false);
    imageUrl(ctx.ownerId, ctx.pageId, name).then((u) => alive && setUrl(u)).catch(() => alive && setMissing(true));
    return () => { alive = false; };
  }, [src, name, ctx?.ownerId, ctx?.pageId]);
  return { url, missing, name };
}

/**
 * Una imagen del Markdown. Las de internet (https://…) se ven tal cual; las de la hoja
 * (![Estómago](estomago.png)) se piden firmadas a Supabase Storage. Tocar abre el zoom.
 * El texto alternativo sale debajo como pie de foto.
 */
export function StudyImage({ src, alt }: { src?: string; alt?: string }) {
  const ctx = useContext(PageImagesCtx);
  const name = src ? imageName(src) : null;
  const [url, setUrl] = useState<string | null>(name ? null : src ?? null);
  const [missing, setMissing] = useState(false);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    if (!name) { setUrl(src ?? null); return; }
    if (!ctx) { setMissing(true); return; }
    let alive = true;
    setMissing(false);
    imageUrl(ctx.ownerId, ctx.pageId, name).then((u) => alive && setUrl(u)).catch(() => alive && setMissing(true));
    return () => { alive = false; };
  }, [src, name, ctx?.ownerId, ctx?.pageId]);

  if (missing) return <span className="md-figure img-missing"><Icon name="alert" size={16} /> Falta la imagen «{name}». Súbela con Importar (junto al .md) o pégala en el editor.</span>;
  if (!url) return <span className="md-figure img-loading" aria-label={alt} />;
  return (
    <span className="md-figure">
      <img src={url} alt={alt ?? ''} loading="lazy" onClick={() => setZoom(true)} />
      {alt && <span className="md-caption">{alt}</span>}
      {zoom && <ZoomLayer label={alt || 'Imagen ampliada'} onClose={() => setZoom(false)}><img src={url} alt={alt ?? ''} className="zoom-img" /></ZoomLayer>}
    </span>
  );
}
