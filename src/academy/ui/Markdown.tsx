import { createContext, memo, useContext } from 'react';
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
    if (lang === 'pizarra') return <SketchFigure code={code} />;
    if (lang === null || lang === 'esquema') return <pre className="esquema" {...props}>{children}</pre>;
    return <pre {...props}>{children}</pre>;
  },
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
export const Markdown = memo(function Markdown({ text, checks }: { text: string; checks?: CheckItem[][] }) {
  const md = (
    <div className="md">
      <ReactMarkdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={COMPONENTS}>
        {blockMath(text)}
      </ReactMarkdown>
    </div>
  );
  return checks ? <ChecksCtx.Provider value={checks}>{md}</ChecksCtx.Provider> : md;
});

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
