// Tema «Senyalística» (sessió 0.5): plaques amb capçalera del color del llinatge, línies de filiació
// pintades pel llinatge del fill i bandes de generació en degradat lila (més fosc com més antiga).
// Tot genera cadenes SVG perquè el mateix codi serveixi al visor (navegador) i al pòster (Node).
import type { MapData, VBand, VPerson } from './mapData';

/** Mesura l'amplada d'un text (px) amb una font CSS curta: "700 12px Overpass". */
export type Measure = (text: string, font: string) => number;

export const FONT = 'Overpass';
export const INK = '#222222';
export const INK_SOFT = '#4a4a4a';
/** Un color per llinatge (vegeu MapData.llinatges): parelles de to per a cada avi o àvia. */
export const PALETTE = ['#E09B12', '#F0C443', '#D7263D', '#F07A8A', '#1B6AC9', '#5FA2EE', '#178F51', '#6FC48A'];
export const BAND_YOUNG = '#FBFAFE';
export const BAND_OLD = '#CEC5E2';
/**
 * Colors que es poden canviar a la configuració de cada aparell (4.1): els del llinatge es canvien dins de
 * PALETTE (el mateix vector) i els de les bandes, aquí. `edat` = edat a la franja del nom de les fitxes de prop.
 */
export const PALETTE_ORIGINAL = [...PALETTE];
export const ESTIL = { bandaJove: BAND_YOUNG, bandaVella: BAND_OLD, edat: true, columna: 'parentiu' as 'epoca' | 'parentiu' };
export const BAND_INK = '#2E2744';
/** Rampa del mode focus (distància 0, 1, 2, 3…). */
export const FOCUS = ['#111111', '#5B2BB5', '#8E6AD8', '#B9A6EA', '#D6CCF2'];

export const GEN_NOM: Record<number, string> = {
  2: 'Néts', 1: 'Fills', 0: "L'arrel i cosins", [-1]: 'Pares', [-2]: 'Avis', [-3]: 'Besavis', [-4]: 'Rebesavis',
};
/** Més enllà dels noms de parentiu, les generacions des de l'arrel («Cinquena generació» xocava amb el número de la columna, que va des de baix). */
export const genNom = (g: number) => GEN_NOM[g] ?? `${Math.abs(g)} generacions ${g < 0 ? 'amunt' : 'avall'}`;
export const anysBanda = (b?: VBand) => (b && b.de !== undefined ? `${b.est ? 'cap a ' : ''}${b.de}–${b.fins}` : '');

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function hex(c: string) {
  const n = parseInt(c.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
export function mix(a: string, b: string, t: number) {
  const A = hex(a), B = hex(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
export function textOn(c: string) {
  const [r, g, b] = hex(c);
  return 0.299 * r + 0.587 * g + 0.114 * b > 165 ? INK : '#ffffff';
}
export function bandColor(md: MapData, g: number) {
  const gs = md.bands.map((b) => b.g);
  const lo = Math.min(...gs), hi = Math.max(...gs);
  return mix(ESTIL.bandaJove, ESTIL.bandaVella, hi === lo ? 0 : (hi - g) / (hi - lo));
}

export const sur = (p: VPerson) => [p.c1, p.c2].filter(Boolean).join(' ') || '—';
export const nomComplet = (p: VPerson) => [p.n || '?', p.c1, p.c2].filter(Boolean).join(' ');
export function anysPersona(p: VPerson) {
  if (p.a) return p.b ? `${p.a}–${p.b}` : p.d ? `${p.a}–†` : `${p.a}`;
  return p.b ? `†${p.b}` : p.d ? '†' : '';
}
/** Per sobre d'aquesta edat, una persona sense data de defunció es dona per morta (4.1). */
export const EDAT_MAXIMA = 100;
const ANY_KEY = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
/** Anys complerts entre dues claus AAAAMMDD (si no se sap el mes d'una de les dues, només per l'any). */
function anysEntre(k1: number, k2: number) {
  let n = Math.floor(k2 / 10000) - Math.floor(k1 / 10000);
  const md1 = k1 % 10000, md2 = k2 % 10000;
  if (md1 >= 100 && md2 >= 100 && md2 < md1) n--;
  return n;
}
/**
 * Edat per a la franja del nom (4.1). Viva: l'edat d'avui. Morta: l'edat de la mort (`mort`). Si és morta i no
 * se'n sap l'edat, només la creu. Sense data de defunció i amb més de EDAT_MAXIMA anys, es dona per morta.
 * `aprox` = alguna de les dues dates és aproximada («cap a», «abans de»…).
 */
export function edat(p: VPerson, avui = new Date()): { mort: boolean; anys?: number; aprox?: boolean } | null {
  const k1 = p.ka ?? (p.a ? p.a * 10000 : undefined);
  const aprox = p.ap ? true : undefined;
  if (p.b || p.d) {
    if (!k1 || !p.b) return { mort: true };
    const n = anysEntre(k1, p.kb ?? p.b * 10000);
    return n >= 0 && n <= 120 ? { mort: true, anys: n, aprox } : { mort: true };
  }
  if (!k1) return null;
  const n = anysEntre(k1, ANY_KEY(avui));
  if (n > EDAT_MAXIMA) return { mort: true };
  return n >= 0 ? { mort: false, anys: n, aprox } : null;
}
export function textEdat(p: VPerson, avui = new Date()) {
  const e = edat(p, avui);
  if (!e) return '';
  const n = e.anys === undefined ? '' : `${e.aprox ? 'c.' : ''}${e.anys}`;
  return e.mort ? (n ? `† ${n}` : '†') : n;
}

export const meta = (p: VPerson) => [anysPersona(p), p.l].filter(Boolean).join(', ');

export function fit(m: Measure, s: string, font: string, max: number) {
  if (m(s, font) <= max) return s;
  while (s.length > 1 && m(s + '…', font) > max) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}
const txt = (x: number, y: number, size: number, weight: number, fill: string, s: string, anchor = 'start') =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}>${esc(s)}</text>`;

export function roundPath(pts: number[], r: number) {
  const P: [number, number][] = [];
  for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]);
  if (!r || P.length < 3) return 'M' + P.map((q) => q.join(',')).join('L');
  let d = `M${P[0][0]},${P[0][1]}`;
  for (let i = 1; i < P.length - 1; i++) {
    const [ax, ay] = P[i - 1], [bx, by] = P[i], [cx, cy] = P[i + 1];
    const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by);
    if (!l1 || !l2) continue;
    const k = Math.min(r, l1 / 2, l2 / 2);
    const r2 = (v: number) => Math.round(v * 10) / 10;
    d += `L${r2(bx - ((bx - ax) / l1) * k)},${r2(by - ((by - ay) / l1) * k)}Q${bx},${by} ${r2(bx + ((cx - bx) / l2) * k)},${r2(by + ((cy - by) / l2) * k)}`;
  }
  const L = P[P.length - 1];
  return d + `L${L[0]},${L[1]}`;
}

const topRounded = (x: number, y: number, w: number, h: number, r: number) =>
  r ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z` : `M${x},${y}H${x + w}V${y + h}H${x}Z`;

/** Fitxa completa (de prop): placa amb capçalera de color (nom), cognoms, anys i lloc. Centrada a (0,0). */
/** Costat de la miniatura dins de la fitxa (3.4), a sota de la franja del nom, a la dreta. */
export const FOTO_FITXA = 24;
/** 4.5c: la miniatura del mapa és en format de foto de carnet (3:4). */
export const FOTO_FITXA_ALT = 32;

/**
 * Fitxa de prop. Amb `foto` (adreça de la miniatura, 3.4), la foto va a la dreta de les dues línies de sota i el
 * cognom i els anys s'escurcen; el nom manté tota l'amplada.
 */
export function cardNear(p: VPerson, w: number, h: number, m: Measure, foto?: string) {
  const c = PALETTE[p.ll] ?? '#888';
  const rx = p.s === 'F' ? 10 : 0;
  const x = -w / 2, y = -h / 2, hh = 19;
  const fN = `700 12px ${FONT}`, fS = `400 11px ${FONT}`, fM = `300 10px ${FONT}`;
  const F = FOTO_FITXA, FA = FOTO_FITXA_ALT, fx = x + w - F - 4, fy = y + hh + 2;
  const ample = foto ? w - 14 - F - 4 : w - 14;
  // Edat a la dreta de la franja del nom (4.1): la creu és un traç (no depèn de cap font).
  const e = ESTIL.edat ? edat(p) : null;
  const tE = e?.anys !== undefined ? `${e.aprox ? 'c.' : ''}${e.anys}` : '';
  const fE = `400 11px ${FONT}`;
  const wNum = tE ? m(tE, fE) : 0;
  const wCreu = e?.mort ? 7 : 0;
  const wEdat = e ? wNum + wCreu + (tE && wCreu ? 2 : 0) : 0;
  const tc = textOn(c);
  const xe = x + w - 7;
  const edatSvg = !e
    ? ''
    : (tE ? txt(xe, y + 14, 11, 400, tc, tE, 'end') : '') +
      (e.mort
        ? `<path d="M${xe - wNum - (tE ? 2 : 0) - 3.5},${y + 4.5}v10M${xe - wNum - (tE ? 2 : 0) - 6.5},${y + 7.5}h6" stroke="${tc}" stroke-width="1.4" fill="none"/>`
        : '');
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="#fff"/>` +
    `<path d="${topRounded(x, y, w, hh, rx)}" fill="${c}"/>` +
    (foto
      ? `<image class="foto" href="${esc(foto)}" x="${fx}" y="${fy}" width="${F}" height="${FA}" preserveAspectRatio="xMidYMin slice"/>` +
        `<rect x="${fx}" y="${fy}" width="${F}" height="${FA}" rx="2" fill="none" stroke="${c}" stroke-opacity=".45" stroke-width="1"/>`
      : '') +
    `<rect class="ol" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="${c}" stroke-width="1.6"/>` +
    txt(x + 7, y + 14, 12, 700, tc, fit(m, p.n || '?', fN, w - 14 - (wEdat ? wEdat + 6 : 0))) +
    edatSvg +
    txt(x + 7, y + 33, 11, 400, INK, fit(m, sur(p), fS, ample)) +
    txt(x + 7, y + 48, 10, 300, INK_SOFT, fit(m, meta(p), fM, ample))
  );
}

/** Fitxa a mitja distància: només nom i primer cognom, grans, sobre el color del llinatge. */
export function cardMid(p: VPerson, w: number, m: Measure) {
  const c = PALETTE[p.ll] ?? '#888';
  const h = 44, rx = p.s === 'F' ? 22 : 0;
  const fN = `700 19px ${FONT}`, fS = `400 14px ${FONT}`;
  return (
    `<rect class="ol" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${rx}" fill="${c}"/>` +
    txt(0, -1, 19, 700, textOn(c), fit(m, p.n || p.c1 || '?', fN, w - 12), 'middle') +
    txt(0, 16, 14, 400, textOn(c), fit(m, p.n ? p.c1 : '', fS, w - 12), 'middle')
  );
}

/** Trams d'un bloc per fila (fitxes del mateix bloc a menys d'una fitxa de distància es fonen). */
export function runs(md: MapData, membres: string[]): [g: number, x0: number, x1: number][] {
  const byId = new Map(md.persones.map((p) => [p.id, p]));
  const perG = new Map<number, number[]>();
  for (const id of membres) {
    const p = byId.get(id);
    if (p) perG.set(p.g, [...(perG.get(p.g) ?? []), p.x]);
  }
  const out: [number, number, number][] = [];
  for (const [g, xs] of perG) {
    xs.sort((a, b) => a - b);
    let s0 = xs[0], s1 = xs[0];
    for (const x of xs.slice(1)) {
      if (x - s1 <= md.card.w + 30) s1 = x;
      else {
        out.push([g, s0, s1]);
        s0 = s1 = x;
      }
    }
    out.push([g, s0, s1]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** Stroke d'una línia: les de filiació, del color del llinatge del fill; la resta, tinta. */
export function linkColor(md: MapData, t: 'c' | 'f' | 'b', persona?: VPerson) {
  return t === 'f' && persona ? PALETTE[persona.ll] ?? INK : INK;
}

/** Fonts que fa servir el tema (per incrustar-les). */
export const THEME_FACES: [string, string, number, 'normal' | 'italic', string?, string?][] = [
  // La creu (†) no és al subconjunt llatí: ve del llatí ampliat només per a aquest caràcter.
  [FONT, 'overpass', 300, 'normal', 'latin-ext', 'U+2020'],
  [FONT, 'overpass', 300, 'normal'],
  [FONT, 'overpass', 400, 'normal'],
  [FONT, 'overpass', 700, 'normal'],
];
