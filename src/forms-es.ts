// Avisos de los formularios en español: el navegador usa su propio idioma («Value must be less than…»).
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** Lo que falla en un campo, en una frase. */
export function fieldMessage(el: Pick<HTMLInputElement, 'validity' | 'type' | 'min' | 'max'>): string {
  const v = el.validity, { min, max } = el;
  if (v.valueMissing) return 'Rellena este campo.';
  if (v.rangeOverflow || v.rangeUnderflow) return min !== '' && max !== '' ? `Pon un valor entre ${min} y ${max}.` : max !== '' ? `Como mucho, ${max}.` : `Como mínimo, ${min}.`;
  if (v.badInput) return 'Escribe solo un número.';
  if (v.stepMismatch) return 'Ese número no vale: prueba con uno sin decimales.';
  if (v.typeMismatch && el.type === 'email') return 'Escribe un email válido, por ejemplo nombre@correo.com.';
  if (v.typeMismatch) return 'Escribe una dirección que empiece por https://.';
  return 'Revisa este campo.';
}

export function installSpanishForms(): void {
  const marked = new Set<Field>();
  const clear = () => { for (const el of marked) el.setCustomValidity(''); marked.clear(); };
  // Se limpia antes de cada intento: un aviso viejo nunca deja el formulario bloqueado.
  for (const ev of ['input', 'change', 'click', 'keydown']) document.addEventListener(ev, clear, true);
  document.addEventListener('invalid', (e) => {
    const el = e.target as Field;
    if (!el.validity || el.validity.customError) return;
    // Dentro de un desplegable cerrado el aviso no se vería y el botón parecería roto.
    for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
    el.setCustomValidity(fieldMessage(el as HTMLInputElement));
    marked.add(el);
  }, true);
}
