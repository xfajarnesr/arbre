// Preparar una foto al navegador abans de pujar-la (3.4): reduir-la a 1.600 px en JPEG, proposar el retall de la
// cara i fer-ne la miniatura de 96 px. Tot passa a l'aparell: al full i a Drive només hi arriba la versió reduïda.
import { FOTO_COSTAT, MINI_COSTAT } from '../edit/protocol';

export interface FotoPreparada {
  /** JPEG reduït. */
  blob: Blob;
  /** El mateix JPEG en base64 (sense «data:»), per enviar-lo. */
  base64: string;
  amplada: number;
  alcada: number;
  /** La imatge reduïda, per retallar-la i fer-ne la miniatura. */
  canvas: HTMLCanvasElement;
  /** Retall proposat (cara detectada o, si no, una proposta raonable). */
  retall: Retall;
  /** Si el retall ve d'una cara detectada pel navegador. */
  cara: boolean;
  nom: string;
}

/**
 * Requadre dins de la foto, en fraccions: x i y de l'amplada i l'alçada; c, la mida respecte del requadre més gran
 * que hi cap amb aquesta proporció (`a` = amplada/alçada; 1 = quadrat, com fins a la 3.4; 3/4 = foto de carnet).
 */
export interface Retall {
  x: number;
  y: number;
  c: number;
}

export const retallText = (r: Retall) => [r.x, r.y, r.c].map((v) => Math.round(v * 10000) / 10000).join(',');
export function retallDeText(s: string, w: number, h: number): Retall {
  const [x, y, c] = s.split(',').map(Number);
  return [x, y, c].every(Number.isFinite) && c > 0 ? { x, y, c } : retallPerDefecte(w, h);
}

/** Mida en píxels del requadre (amplada i alçada) amb proporció `a`. */
export function midaRetall(r: Retall, w: number, h: number, a = 1) {
  const fw = Math.min(w, h * a) * r.c;
  return { fw, fh: fw / a };
}

/** Si no hi ha cara: un requadre al terç de dalt, que és on acostumen a ser les cares dels retrats. */
export function retallPerDefecte(w: number, h: number, a = 1): Retall {
  // cos sencer (més alt que 3:4): gairebé tota la foto, centrat
  const cos = a < 0.7;
  const c = a === 1 ? 0.7 : cos ? 0.96 : 0.6;
  const { fw, fh } = midaRetall({ x: 0, y: 0, c }, w, h, a);
  return { x: (w - fw) / 2 / w, y: !cos && h > w ? 0.06 : (h - fh) / 2 / h, c };
}

/** Manté el requadre dins de la foto. */
export function ajustaRetall(r: Retall, w: number, h: number, a = 1): Retall {
  const c = Math.min(1, Math.max(0.08, r.c));
  const { fw, fh } = midaRetall({ ...r, c }, w, h, a);
  return { c, x: Math.min(1 - fw / w, Math.max(0, r.x)), y: Math.min(1 - fh / h, Math.max(0, r.y)) };
}

/** Passa un requadre quadrat (la cara detectada) a un de proporció `a`, amb la cara al terç de dalt. */
export function retallDeCara(cara: Retall, w: number, h: number, a: number): Retall {
  const m = Math.min(w, h);
  const costat = cara.c * m;
  const cx = cara.x * w + costat / 2, cy = cara.y * h + costat / 2;
  const fw = Math.min(Math.min(w, h * a), costat * (a < 0.7 ? 1.6 : 1.1));
  const fh = fw / a;
  return ajustaRetall({ x: (cx - fw / 2) / w, y: (cy - fh * (a < 0.7 ? 0.18 : 0.42)) / h, c: fw / Math.min(w, h * a) }, w, h, a);
}

/** Retalla la foto al requadre (com a molt `maxAlt` px d'alçada) i la torna en JPEG. */
export async function retallaFoto(img: HTMLCanvasElement | HTMLImageElement, r: Retall, a: number, maxAlt: number) {
  const w = 'naturalWidth' in img ? img.naturalWidth : img.width, h = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const q = ajustaRetall(r, w, h, a);
  const { fw, fh } = midaRetall(q, w, h, a);
  const alt = Math.max(1, Math.round(Math.min(maxAlt, fh))), ample = Math.max(1, Math.round(alt * a));
  const canvas = document.createElement('canvas');
  canvas.width = ample;
  canvas.height = alt;
  const cx = canvas.getContext('2d')!;
  cx.fillStyle = '#fff';
  cx.fillRect(0, 0, ample, alt);
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(img, q.x * w, q.y * h, fw, fh, 0, 0, ample, alt);
  const blob = await toBlob(canvas, 0.86);
  return { canvas, blob, base64: await llegeixBase64(blob), amplada: ample, alcada: alt };
}

const llegeixBase64 = (b: Blob) =>
  new Promise<string>((ok, ko) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).replace(/^data:[^,]*,/, ''));
    fr.onerror = () => ko(fr.error);
    fr.readAsDataURL(b);
  });

async function bitmap(f: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(f, { imageOrientation: 'from-image' });
  } catch {
    // Safari antics o formats que createImageBitmap no entén: una <img> (que també gira segons l'EXIF).
    const url = URL.createObjectURL(f);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

const toBlob = (c: HTMLCanvasElement, q: number) =>
  new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('No s’ha pogut fer el JPEG'))), 'image/jpeg', q));

/** Redueix la foto (el costat llarg, com a molt 1.600 px) i la passa a JPEG. */
export async function preparaFoto(f: File): Promise<FotoPreparada> {
  if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name)) throw new Error(`«${f.name}» no sembla una imatge.`);
  let b: ImageBitmap | HTMLImageElement;
  try {
    b = await bitmap(f);
  } catch {
    throw new Error(`No puc obrir «${f.name}»${/hei[cf]$/i.test(f.name) ? ' (les fotos HEIC de l’iPhone: tria «Més compatible» a Configuració → Càmera → Formats, o envia-la com a JPEG)' : ''}.`);
  }
  const w0 = 'naturalWidth' in b ? b.naturalWidth : b.width, h0 = 'naturalHeight' in b ? b.naturalHeight : b.height;
  const k = Math.min(1, FOTO_COSTAT / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const cx = canvas.getContext('2d')!;
  cx.fillStyle = '#fff'; // les PNG amb transparència no queden negres
  cx.fillRect(0, 0, w, h);
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(b, 0, 0, w, h);
  if ('close' in b) b.close();
  const blob = await toBlob(canvas, 0.85);
  const cara = await detectaCara(canvas);
  return { blob, base64: await llegeixBase64(blob), amplada: w, alcada: h, canvas, retall: cara ?? retallPerDefecte(w, h), cara: !!cara, nom: f.name.replace(/\.[^.]+$/, '') };
}

/** La miniatura (JPEG de 96 px d'amplada) del requadre triat; amb `a` = 3/4, de 96 × 128. */
export function miniatura(canvas: HTMLCanvasElement | HTMLImageElement, r: Retall, a = 1): string {
  const w = 'naturalWidth' in canvas ? canvas.naturalWidth : canvas.width, h = 'naturalHeight' in canvas ? canvas.naturalHeight : canvas.height;
  const q = ajustaRetall(r, w, h, a);
  const { fw, fh } = midaRetall(q, w, h, a);
  const c = document.createElement('canvas');
  c.width = MINI_COSTAT;
  c.height = Math.round(MINI_COSTAT / a);
  const cx = c.getContext('2d')!;
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(canvas, q.x * w, q.y * h, fw, fh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

/** Versió curta i aleatòria per a la memòria cau de la miniatura. */
export const novaVersio = () => Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, '') || 'v';

/**
 * Cara amb el detector del navegador (Shape Detection API: Chrome a Android, macOS i alguns Windows).
 * Si no n'hi ha, o no en troba cap, null: es proposa el retall per defecte i el quadrat es mou a mà.
 */
async function detectaCara(c: HTMLCanvasElement): Promise<Retall | null> {
  const FD = (globalThis as unknown as { FaceDetector?: new (o: object) => { detect(i: CanvasImageSource): Promise<{ boundingBox: DOMRectReadOnly }[]> } }).FaceDetector;
  if (!FD) return null;
  try {
    const cares = await new FD({ fastMode: true, maxDetectedFaces: 5 }).detect(c);
    if (!cares.length) return null;
    const b = cares.map((x) => x.boundingBox).sort((p, q) => q.width * q.height - p.width * p.height)[0];
    const w = c.width, h = c.height, m = Math.min(w, h);
    // la cara amb una mica d'aire (cabells i barbeta), centrada
    const costat = Math.min(m, Math.max(b.width, b.height) * 1.9);
    const x = b.x + b.width / 2 - costat / 2, y = b.y + b.height * 0.45 - costat / 2;
    return ajustaRetall({ x: x / w, y: y / h, c: costat / m }, w, h);
  } catch {
    return null;
  }
}

/** Base64 → Blob (per a la foto gran que arriba de l'Apps Script). */
export function blobDeBase64(b64: string, mime: string): Blob {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: mime });
}
