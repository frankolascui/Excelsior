// Plegable con un botón (como «Logros»): para historiales y listas largas que no hace falta ver siempre.
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export function Fold({ label, icon, count, className, defaultOpen = false, children }: {
  label: string; icon?: IconName; count?: ReactNode; className?: string; defaultOpen?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`fold${open ? ' open' : ''}${className ? ` ${className}` : ''}`}>
      <button type="button" className="secondary fold-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {icon && <Icon name={icon} />} {label}
        {count !== undefined && <span className="mono fold-count">{count}</span>}
        <Icon name={open ? 'chevron-down' : 'chevron-right'} />
      </button>
      {open && <div className="fold-body">{children}</div>}
    </div>
  );
}

/**
 * Panel desplegable: `cls` va en el <section className="panel…"> y `button` dentro de su cabecera (primer hijo).
 * Plegado, el panel deja solo la cabecera. Se recuerda en este dispositivo.
 */
export function useFold(id: string, defaultOpen = true) {
  const key = `excelsior:fold:${id}`;
  const [open, setOpen] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? defaultOpen : v === '1';
    } catch {
      return defaultOpen;
    }
  });
  function toggle() {
    const next = !open;
    setOpen(next);
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* sin almacenamiento */ }
  }
  const button = (
    <button type="button" className="fold-toggle" aria-expanded={open} onClick={toggle} aria-label={open ? 'Plegar' : 'Desplegar'} title={open ? 'Plegar' : 'Desplegar'}>
      <Icon name="chevron-down" />
    </button>
  );
  return { open, toggle, button, cls: open ? ' foldable' : ' foldable folded' };
}
