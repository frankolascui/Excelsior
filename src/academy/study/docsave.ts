// Guardado del texto de un documento de Material (A2 de la revisión del 6 dic).
// - Un solo guardado a la vez y siempre con el texto más nuevo: lo escrito mientras se guarda no se pierde.
// - Versión: solo se sobrescribe si nadie lo cambió desde que se leyó (updated_at). Si otro dispositivo lo cambió,
//   no se pisa: se avisa y se elige qué versión queda.
// - Los guardados pendientes se pueden esperar desde fuera (flushDoc) antes de reabrir, copiar o descargar.
// Lógica sin React: se prueba en docsave.test.ts.

/** Resultado de guardar: la versión nueva, o `null` si otro la cambió antes (conflicto). */
export type SaveFn = (html: string, base: string) => Promise<string | null>;
export type SaveState = 'guardado' | 'cambios' | 'guardando' | 'error' | 'conflicto';

export class DocSaver {
  private pending: string | null = null;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  state: SaveState = 'guardado';
  error: string | null = null;

  constructor(
    private base: string,
    private save: SaveFn,
    private onChange: (s: DocSaver) => void = () => {},
    private delay = 900,
  ) {}

  get version() { return this.base; }

  /** Hay texto escrito que aún no está en la nube. */
  get dirty() { return this.pending !== null || this.state === 'guardando' || this.state === 'error' || this.state === 'conflicto'; }

  /** Texto nuevo del editor: se guarda un momento después de dejar de escribir. */
  set(html: string) {
    this.pending = html;
    if (this.state !== 'conflicto') this.emit('cambios');
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush(); }, this.delay);
  }

  /** Guarda ya lo pendiente y espera a que termine (también lo que se escriba mientras tanto). */
  async flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    while (this.running) await this.running;
    if (this.pending === null || this.state === 'conflicto') return;
    const html = this.pending;
    this.pending = null;
    this.emit('guardando');
    this.running = (async () => {
      try {
        const v = await this.save(html, this.base);
        if (v === null) {
          // Otro dispositivo lo cambió: no se pisa. El texto se queda aquí hasta que se elija.
          if (this.pending === null) this.pending = html;
          this.error = 'Este documento cambió en otro dispositivo.';
          this.emit('conflicto');
          return;
        }
        this.base = v;
        this.error = null;
        this.emit(this.pending === null ? 'guardado' : 'cambios');
      } catch (e) {
        if (this.pending === null) this.pending = html; // lo nuevo, si lo hay, gana
        this.error = (e as Error).message;
        this.emit('error');
      }
    })();
    try { await this.running; } finally { this.running = null; }
    // Lo escrito mientras se guardaba sale en el siguiente guardado.
    if (this.pending !== null && this.state === 'cambios') await this.flush();
  }

  /** «Guardar la mía»: toma la versión de la nube como base y guarda el texto de aquí encima. */
  async keepMine(serverVersion: string) {
    this.base = serverVersion;
    this.emit('cambios');
    await this.flush();
  }

  /** «Usar la otra»: descarta lo de aquí y sigue desde la versión de la nube. */
  takeTheirs(serverVersion: string) {
    this.base = serverVersion;
    this.pending = null;
    this.error = null;
    this.emit('guardado');
  }

  /** Reintentar tras un error de red. */
  retry() {
    if (this.state === 'error') { this.emit('cambios'); return this.flush(); }
    return Promise.resolve();
  }

  private emit(s: SaveState) { this.state = s; this.onChange(this); }
}

// Guardados abiertos, por id de documento: para esperarlos antes de reabrir, copiar o descargar.
const open = new Map<string, DocSaver>();
export function registerDoc(id: string, s: DocSaver) { open.set(id, s); return () => { if (open.get(id) === s) open.delete(id); }; }
/** Espera a que se guarde lo pendiente de ese documento (si está abierto o cerrándose). */
export async function flushDoc(id: string) { await open.get(id)?.flush(); }
/** Espera a todos (al ocultar la pestaña). */
export async function flushAllDocs() { await Promise.all([...open.values()].map((s) => s.flush())); }
