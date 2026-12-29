import { createContext, memo, useContext, useEffect, useState } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeSlug from 'rehype-slug';
import 'katex/dist/katex.min.css';
import type { Element } from 'hast';
import { blockMath } from '../study/logic';
import { headingsOf } from '../study/format';
import { CALLOUTS, remarkCallouts, remarkHighlight, remarkStarHeadings, type CalloutKind } from '../study/callouts';
import { CHECKS_LANG, type CheckItem } from '../study/checks';
import { rehypeFigureColumns } from '../study/columns';
import { Checks } from './Checks';
import { Icon, type IconName } from './Icon';
import { Mermaid } from './Mermaid';
import { StudyImage, SvgFigure } from './Figures';
import { GeometryFigure } from './Geometry';
import { SketchFigure } from './Sketch';
import { LaminaFigure, PinQuestion } from './Lamina';

const CALLOUT_ICON: Record<CalloutKind, IconName> = {
  imagina: 'bulb', examen: 'star', modelo: 'pen', ojo: 'alert', correccion: 'edit', curriculo: 'book',
};

/** Lenguaje y texto de un bloque ``` (el <code> que va dentro del <pre>). */
function codeOf(pre: Element | undefined): { lang: string | null; text: string } {
  const code = pre?.children.find((c): c is Element => c.type === 'element' && c.tagName === 'code');
  const cls = (code?.properties?.className as string[] | undefined) ?? [];
  const lang = cls.find((c) => c.startsWith('language-'))?.slice(9) ?? null;
  const text = (code?.children ?? []).map((c) => (c.type === 'text' ? c.value : '')).join('').replace(/\n$/, '');
  return { lang, text };
}

// Las preguntas de «Compruébalo» de la hoja que se está dibujando (los huecos ```compruebalo N las buscan aquí).
const ChecksCtx = createContext<CheckItem[][] | undefined>(undefined);

/** Un hueco ```compruebalo N: sus preguntas interactivas. */
function CheckSlot({ index }: { index: number }) {
  const checks = useContext(ChecksCtx);
  const items = checks?.[index];
  return items ? <Checks items={items} render={(md) => <Markdown text={md} />} /> : null;
}

// Fijos (fuera del componente): si cambiaran en cada dibujo, React volvería a crear las preguntas
// y se cerrarían las soluciones abiertas.
const COMPONENTS: Components = {
  // Las tablas anchas se desplazan de lado dentro de su marco, sin romper la hoja en el móvil.
  table: ({ node: _node, ...props }) => <div className="table-wrap"><table {...props} /></div>,
  img: ({ src, alt }) => <StudyImage src={typeof src === 'string' ? src : undefined} alt={alt} />,
  blockquote: ({ node: _node, children, className, ...props }) => {
    const kind = (props as Record<string, unknown>)['data-callout'] as CalloutKind | undefined;
    const k: CalloutKind = kind && kind in CALLOUTS ? kind : 'imagina';
    return (
      <blockquote className={className ?? 'callout callout-plain'} {...props}>
        <span className="callout-icon" aria-hidden="true"><Icon name={CALLOUT_ICON[k]} size={18} /></span>
        {kind && <p className="callout-title">{CALLOUTS[k].title}</p>}
        {children}
      </blockquote>
    );
  },
  pre: ({ node, children, ...props }) => {
    const { lang, text: code } = codeOf(node);
    if (lang === CHECKS_LANG && /^\d+$/.test(code.trim())) return <CheckSlot index={Number(code.trim())} />;
    if (lang === 'mermaid') return <Mermaid code={code} />;
    if (lang === 'svg') return <SvgFigure code={code} />;
    if (lang === 'geometria' || lang === 'geometría') return <GeometryFigure code={code} />;
    if (lang === 'lamina' || lang === 'lámina') return <LaminaFigure code={code} />;
    if (lang === 'laminapin') return <PinQuestion code={code} />;
    if (lang === 'pizarra') return <SketchFigure code={code} />;
    if (lang === null || lang === 'esquema') return <pre className="esquema" {...props}>{children}</pre>;
    return <pre {...props}>{children}</pre>;
  },
};

/** Para textos de la IA: nada se carga de fuera ni lleva fuera, y sin dibujos ni bloques de la hoja. */
const SAFE: Components = {
  table: COMPONENTS.table,
  blockquote: COMPONENTS.blockquote,
  img: ({ alt }) => <>{alt}</>,
  a: ({ children }) => <>{children}</>,
};

const REMARK = [remarkGfm, remarkCallouts, remarkHighlight, remarkStarHeadings, remarkBreaks, remarkMath];
const REHYPE = [rehypeSlug, rehypeKatex, rehypeFigureColumns];

/**
 * Dibuja un resumen escrito en Markdown:
 * - remark-gfm: tablas, listas de tareas y tachado.
 * - remark-breaks: un salto de línea se respeta (los apuntes pegados no se juntan en un bloque).
 * - remark-math + KaTeX: fórmulas con $...$ o $$...$$.
 * - rehype-slug: cada título lleva un identificador para poder saltar a él desde el índice.
 * - Propio (study/columns.ts): los apartados con dibujos se parten en texto | dibujos, para verlos al lado.
 * - Propios (study/callouts.ts): recuadros con tipo `> [!EXAMEN]`, subrayado `==así==` y apartados con ★.
 * - Bloques ```: sin lenguaje o «esquema» → esquema; «mermaid» → diagrama; con lenguaje → código.
 * - `checks`: las preguntas de «Compruébalo» que la hoja dejó como huecos ```compruebalo N.
 */
export const Markdown = memo(function Markdown({ text, checks, safe }: { text: string; checks?: CheckItem[][]; safe?: boolean }) {
  const md = (
    <div className="md">
      <ReactMarkdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={safe ? SAFE : COMPONENTS}>
        {blockMath(text)}
      </ReactMarkdown>
    </div>
  );
  return checks ? <ChecksCtx.Provider value={checks}>{md}</ChecksCtx.Provider> : md;
});

/** Índice fijo al lado de la hoja (pantallas anchas): siempre visible, marca el apartado que estás leyendo. */
export function TocSide({ text }: { text: string }) {
  const hs = headingsOf(text);
  const [cur, setCur] = useState<string | null>(null);
  const key = hs.map((h) => h.slug).join('|');
  useEffect(() => {
    const els = hs.map((h) => document.getElementById(h.slug)).filter((e): e is HTMLElement => !!e);
    if (!els.length || typeof IntersectionObserver === 'undefined') return;
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver((es) => {
      for (const e of es) seen.set(e.target.id, e.isIntersecting);
      // El apartado actual es el último título que ya pasó por la parte alta de la pantalla.
      const above = els.filter((el) => el.getBoundingClientRect().top < window.innerHeight * 0.35);
      setCur((above[above.length - 1] ?? els[0]).id);
    }, { rootMargin: '0px 0px -60% 0px', threshold: [0, 1] });
    els.forEach((e) => io.observe(e));
    const onScroll = () => {
      const above = els.filter((el) => el.getBoundingClientRect().top < window.innerHeight * 0.35);
      setCur((above[above.length - 1] ?? els[0]).id);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => { io.disconnect(); window.removeEventListener('scroll', onScroll); };
  }, [key]);
  if (hs.length < 2) return null;
  return (
    <aside className="toc-side" aria-label="Índice de la hoja">
      <p className="toc-side-title">Índice</p>
      <ol>
        {hs.map((h) => (
          <li key={h.slug} className={h.level === 3 ? 'sub' : undefined}>
            <a href={`#${h.slug}`} aria-current={cur === h.slug ? 'location' : undefined}
              onClick={(e) => { e.preventDefault(); document.getElementById(h.slug)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
              {h.text}
            </a>
          </li>
        ))}
      </ol>
    </aside>
  );
}

/** Índice de la hoja: plegado por defecto para que no ocupe sitio. Solo aparece si hay al menos dos apartados. */
export function Toc({ text }: { text: string }) {
  const hs = headingsOf(text);
  if (hs.length < 2) return null;
  return (
    <details className="toc">
      <summary>Índice <span className="muted">· {hs.length} apartados</span></summary>
      <nav aria-label="Índice de la hoja">
      <ol>
        {hs.map((h) => (
          <li key={h.slug} className={h.level === 3 ? 'sub' : undefined}>
            <a
              href={`#${h.slug}`}
              onClick={(e) => {
                // El # de la dirección ya lo usa la navegación: aquí solo desplazamos la página.
                e.preventDefault();
                document.getElementById(h.slug)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ol>
      </nav>
    </details>
  );
}
