// La pizarra en la nube (supabase/12-pizarras.sql), con copia en el navegador.
// · Sin cuenta, sin conexión o sin la tabla: sigue todo en este dispositivo, como antes.
// · Con cuenta: la copia del navegador se sube; updated_at hace de versión (solo se sobrescribe
//   si nadie la cambió desde que se leyó). Si las dos copias cambiaron, se unen sin perder nada.
// · Las pizarras de antes (sin cuenta dueña) se suben solas la primera vez.
import { sb } from './cloud';
import { adminReadOnly, getUserId } from '../cloud';
import { drawing, emptyBoard, isEmpty, mergeBoards, normalize, rebase, sameDrawing, type BoardData, type LocalBoard, type View } from './study/board';

export const BOARD_PREFIX = 'excelsior:pizarra:';
const MAX_LOCAL = 2_000_000; // caracteres en el navegador
export type BoardStatus = 'local' | 'saving' | 'saved' | 'offline' | 'missing' | 'big';

const remoteKey = (storageKey: string) => storageKey.slice(BOARD_PREFIX.length) || storageKey;

export function readLocal(storageKey: string): LocalBoard {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) return normalize(JSON.parse(raw));
  } catch { /* sin almacenamiento o dato roto */ }
  return emptyBoard();
}

function writeLocal(storageKey: string, b: LocalBoard): boolean {
  try {
    const raw = JSON.stringify(b);
    if (raw.length > MAX_LOCAL) return false;
    localStorage.setItem(storageKey, raw);
    return true;
  } catch {
    return false;
  }
}

/**
 * Guarda lo que hay en pantalla en el navegador. Si el dibujo cambió, queda pendiente de subir.
 * Devuelve false si no cabe.
 */
export function saveLocal(storageKey: string, data: BoardData, view: View): boolean {
  const prev = readLocal(storageKey);
  const me = getUserId();
  // La copia era de otra cuenta de este navegador: lo que ves ahora es de esta cuenta y se guarda como suyo.
  if (me && prev.uid && prev.uid !== me) return writeLocal(storageKey, { ...drawing(data), view, uid: me, dirty: !isEmpty(data) });
  const changed = !sameDrawing(prev, data);
  return writeLocal(storageKey, { ...drawing(data), view, uid: prev.uid, ver: prev.ver, dirty: prev.dirty || changed });
}

type Row = { data: unknown; updated_at: string };
const missingTable = (msg: string) => /study_boards|schema cache|does not exist|relation/i.test(msg);

/** Una sola sincronía a la vez por pizarra. */
const queues = new Map<string, Promise<unknown>>();
function serial<T>(key: string, job: () => Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(job);
  queues.set(key, next);
  void next.finally(() => { if (queues.get(key) === next) queues.delete(key); }).catch(() => {});
  return next;
}

/**
 * Tras escribir `sent` en la nube con versión `ver`: guarda en el navegador sin pisar lo dibujado mientras tanto.
 * `base` es la copia local de la que se partió: lo añadido o quitado desde entonces se respeta.
 */
function settle(storageKey: string, uid: string, ver: string, sent: BoardData, base: BoardData): LocalBoard {
  const now = readLocal(storageKey);
  const mine = !now.uid || now.uid === uid;
  const board = mine ? rebase(base, drawing(now), sent) : sent;
  const out: LocalBoard = { ...board, view: now.view, uid, ver, dirty: !sameDrawing(board, sent) };
  writeLocal(storageKey, out);
  return out;
}

export interface SyncResult { board: LocalBoard; status: BoardStatus }

/**
 * Pone de acuerdo la copia del navegador y la de la nube. Devuelve la pizarra que debe verse.
 * Nunca borra trazos: si hay dudas, une las dos copias.
 */
export function syncBoard(storageKey: string): Promise<SyncResult> {
  return serial(storageKey, async () => {
    const uid = getUserId();
    if (!uid || adminReadOnly()) return { board: readLocal(storageKey), status: 'local' as BoardStatus };
    const key = remoteKey(storageKey);
    for (let attempt = 0; attempt < 4; attempt++) {
      let local = readLocal(storageKey);
      // Copia de otra cuenta en este navegador: no se sube a esta.
      if (local.uid && local.uid !== uid) local = { ...emptyBoard(), view: local.view };
      const pending = local.dirty || !local.uid; // sin dueño = pizarra de antes de la nube
      const res = await sb().from('study_boards').select('data, updated_at').eq('user_id', uid).eq('key', key).maybeSingle();
      if (res.error) return { board: readLocal(storageKey), status: (missingTable(res.error.message) ? 'missing' : 'offline') as BoardStatus };
      const remote = res.data as Row | null;
      const stamp = new Date().toISOString();

      if (!remote) {
        if (isEmpty(local)) {
          if (readLocal(storageKey).dirty && attempt < 3) continue; // se dibujó mientras tanto
          if (!local.uid) writeLocal(storageKey, { ...local, uid });
          return { board: local, status: 'saved' as BoardStatus };
        }
        const sent = drawing(local);
        const ins = await sb().from('study_boards').insert({ key, data: sent, updated_at: stamp }).select('updated_at').single();
        if (ins.error) {
          if ((ins.error as { code?: string }).code === '23505') continue; // otra pestaña la creó a la vez
          return { board: readLocal(storageKey), status: (/size|check/i.test(ins.error.message) ? 'big' : 'offline') as BoardStatus };
        }
        return { board: settle(storageKey, uid, (ins.data as Row).updated_at, sent, drawing(local)), status: 'saved' as BoardStatus };
      }

      const cloud = normalize(remote.data);
      let next: BoardData;
      if (!pending) {
        // Nada nuevo aquí: manda la nube (salvo que se haya dibujado mientras tanto).
        if (readLocal(storageKey).dirty) continue;
        const out: LocalBoard = { ...drawing(cloud), view: local.view, uid, ver: remote.updated_at };
        writeLocal(storageKey, out);
        return { board: out, status: 'saved' as BoardStatus };
      }
      if (local.ver === remote.updated_at) next = drawing(local); // solo cambió esta copia
      else next = mergeBoards(cloud, local); // cambiaron las dos, o es la primera subida: se unen
      if (sameDrawing(next, cloud)) return { board: settle(storageKey, uid, remote.updated_at, next, drawing(local)), status: 'saved' as BoardStatus };
      const upd = await sb().from('study_boards').update({ data: next, updated_at: stamp })
        .eq('user_id', uid).eq('key', key).eq('updated_at', remote.updated_at).select('updated_at');
      if (upd.error) return { board: readLocal(storageKey), status: (/size|check/i.test(upd.error.message) ? 'big' : 'offline') as BoardStatus };
      const rows = (upd.data ?? []) as Row[];
      if (!rows.length) continue; // alguien la cambió entre medias: se vuelve a leer y se une
      return { board: settle(storageKey, uid, rows[0].updated_at, next, drawing(local)), status: 'saved' as BoardStatus };
    }
    return { board: readLocal(storageKey), status: 'offline' as BoardStatus };
  });
}

/** Sube las pizarras de este navegador que aún no están en la nube (las de antes, o cambios sin conexión). */
let migrating = false;
export async function syncPendingBoards(): Promise<void> {
  if (migrating || !getUserId() || adminReadOnly()) return;
  migrating = true;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(BOARD_PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      const b = readLocal(k);
      if (b.uid && b.uid !== getUserId()) continue;
      if (!b.dirty && b.uid) continue;
      const r = await syncBoard(k);
      if (r.status === 'missing') break; // falta el SQL: se intentará otro día
    }
  } catch { /* sin almacenamiento: nada que subir */ } finally {
    migrating = false;
  }
}
