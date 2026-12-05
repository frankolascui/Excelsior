// «Volver» que acompaña al bajar: la fila de migas (Academy) o de «Mapa del reino» se queda pegada arriba,
// y cuando ya está pegada (clase .stuck) solo se ve el botón: el resto de la fila se vuelve invisible y no tapa nada.
import { useEffect } from 'react';

const BARS = '.acad .crumbs, .kingdom-back';

export function useStuckBars() {
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      for (const el of document.querySelectorAll<HTMLElement>(BARS)) {
        const top = parseFloat(getComputedStyle(el).top) || 0;
        const stuck = scrollY > 4 && el.getBoundingClientRect().top <= top + 0.5;
        el.classList.toggle('stuck', stuck);
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    addEventListener('hashchange', onScroll);
    check();
    return () => { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); removeEventListener('hashchange', onScroll); cancelAnimationFrame(raf); };
  }, []);
}
