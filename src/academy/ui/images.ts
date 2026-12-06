// Preparar una imagen antes de subirla: como mucho 1600 px de lado y en WebP (o JPEG si el navegador no sabe),
// para no gastar espacio. Los SVG y las imágenes ya pequeñas se suben tal cual.
const MAX = 1600;

/** Sin WebP, un PNG no pasa a JPEG: perdería la transparencia (saldría con fondo negro). Se queda como está. */
export function fallbackFormat(webpOk: boolean, srcType: string): 'webp' | 'jpeg' | 'keep' {
  if (webpOk) return 'webp';
  return srcType === 'image/png' ? 'keep' : 'jpeg';
}

export async function shrinkImage(file: Blob): Promise<Blob> {
  if (file.type === 'image/svg+xml' || file.type === 'image/gif') return file;
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { return file; }
  const scale = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 400_000) { bmp.close(); return file; }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const as = (type: string) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.85));
  const webp = await as('image/webp');
  const how = fallbackFormat(webp?.type === 'image/webp', file.type);
  if (how === 'keep') return file;
  const out = how === 'webp' ? webp : await as('image/jpeg');
  return out && out.size < file.size ? out : file;
}

export const isImageFile = (f: File) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(f.name);

/** Nombre para una imagen pegada (las del portapapeles se llaman todas «image.png»). */
export function pastedName(type: string, now = new Date()): string {
  const ext = type === 'image/webp' ? 'webp' : type === 'image/jpeg' ? 'jpg' : type === 'image/svg+xml' ? 'svg' : type === 'image/gif' ? 'gif' : 'png';
  const p = (n: number) => String(n).padStart(2, '0');
  return `pegada-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.${ext}`;
}
