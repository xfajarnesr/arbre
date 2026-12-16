// Pòster (sessió 0.5): el mapa sencer a nivell de fitxa, amb bandes, títol i llegenda, en un SVG autònom.
// Funciona igual al navegador (botó del visor) i a Node (npm run poster, que també en fa el PDF).
import type { MapData } from './mapData';
import { bandColor, BAND_INK, cardNear, esc, ESTIL, FONT, INK, linkColor, PALETTE, roundPath, type Measure } from './theme';
import { anysEtiqueta, etiquetesGeneracions, peuEtiqueta } from './generacions';

export interface PosterOptions {
  /** Persones i unions amagades (blocs plegats al visor). */
  amagades?: Set<string>;
  unionsAmagades?: Set<string>;
  titol?: string;
  subtitol?: string;
  /** CSS amb @font-face per incrustar les fonts a l'SVG. */
  fontCss?: string;
  /** Miniatures (3.4): persona → data URL. Si hi és, cada fitxa porta la seva foto. */
  fotos?: Map<string, string>;
}

export interface Poster {
  svg: string;
  /** Mida en unitats del mapa (1 u = 1 px a escala 1). */
  width: number;
  height: number;
  /** Rectangle del mapa, amb la columna d'etiquetes de generació, dins del pòster (per trossejar-lo en fulls). */
  mapa: { x: number; y: number; w: number; h: number };
}

const MARGE = 140;
const ETIQ = 300;
const CAP = 330;

export function posterSvg(md: MapData, m: Measure, o: PosterOptions = {}): Poster {
  const amag = o.amagades ?? new Set<string>();
  const uAmag = o.unionsAmagades ?? new Set<string>();
  const byId = new Map(md.persones.map((p) => [p.id, p]));
  const B = md.bounds;
  const mapW = B.x1 - B.x0, mapH = B.y1 - B.y0;
  const W = MARGE + ETIQ + mapW + MARGE;
  const H = MARGE + CAP + mapH + MARGE;
  // Origen: el mapa comença a (MARGE + ETIQ, MARGE + CAP).
  const ox = MARGE + ETIQ - B.x0, oy = MARGE + CAP - B.y0;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  if (o.fontCss) out.push(`<style>${o.fontCss}</style>`);
  out.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  // Capçalera
  const titol = o.titol ?? md.nom;
  out.push(`<text x="${MARGE}" y="${MARGE + 110}" font-family="${FONT}" font-weight="700" font-size="120" fill="${INK}">${esc(titol)}</text>`);
  if (o.subtitol) out.push(`<text x="${MARGE}" y="${MARGE + 200}" font-family="${FONT}" font-weight="300" font-size="56" fill="${INK}">${esc(o.subtitol)}</text>`);
  // Llegenda: llinatges agrupats per avi o àvia.
  let lx = W - MARGE;
  const items = md.llinatges.map((l, i) => ({ ...l, i })).reverse();
  for (const l of items) {
    const w = m(l.nom, `700 44px ${FONT}`) + 90;
    lx -= w + (l.sub === 1 ? 50 : 14);
    out.push(`<rect x="${lx}" y="${MARGE + 70}" width="54" height="54" rx="${l.sub ? 27 : 0}" fill="${PALETTE[l.i]}"/>`);
    out.push(`<text x="${lx + 70}" y="${MARGE + 113}" font-family="${FONT}" font-weight="700" font-size="44" fill="${INK}">${esc(l.nom)}</text>`);
  }
  // En un arbre petit la nota no hi cap al costat del subtítol: va a sota (4.13).
  const nota = 'Color: llinatge de cada besavi o besàvia. Quadrat, home; arrodonit, dona.';
  const cap = m(o.subtitol ?? '', `300 56px ${FONT}`) + m(nota, `300 40px ${FONT}`) + 60 <= W - 2 * MARGE;
  out.push(`<text x="${cap ? W - MARGE : MARGE}" y="${MARGE + (cap ? 200 : 262)}"${cap ? ' text-anchor="end"' : ''} font-family="${FONT}" font-weight="300" font-size="40" fill="${INK}">${nota}</text>`);
  // Bandes i etiquetes
  out.push(`<g transform="translate(${ox},${oy})">`);
  const ets = new Map(etiquetesGeneracions(md).map((e) => [e.g, e]));
  for (const b of md.bands) {
    out.push(`<rect x="${B.x0 - ETIQ}" y="${b.y0}" width="${mapW + ETIQ}" height="${b.y1 - b.y0}" fill="${bandColor(md, b.g)}"/>`);
    const yc = (b.y0 + b.y1) / 2, e = ets.get(b.g)!, x = B.x0 - ETIQ + 24;
    // 4.8: número gros (1 = la fila de sota), anys del primer i l'últim naixement, i època o parentiu.
    out.push(`<text x="${x + 44}" y="${yc + 30}" text-anchor="middle" font-family="${FONT}" font-weight="300" font-size="88" fill="${BAND_INK}">${e.num}</text>`);
    out.push(`<text x="${x + 106}" y="${yc - 6}" font-family="${FONT}" font-weight="700" font-size="32" fill="${BAND_INK}">${esc(anysEtiqueta(e))}</text>`);
    out.push(`<text x="${x + 106}" y="${yc + 30}" font-family="${FONT}" font-style="italic" font-weight="400" font-size="24" fill="${BAND_INK}">${esc(peuEtiqueta(e, ESTIL.columna))} · ${e.n}</text>`);
  }
  // Línies
  out.push(`<g fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.2">`);
  for (const l of md.links) {
    if (amag.has(l.p) || uAmag.has(l.u)) continue;
    out.push(`<path d="${roundPath(l.pts, 8)}" stroke="${linkColor(md, l.t, byId.get(l.p))}"/>`);
  }
  out.push(`</g>`);
  // Fitxes
  for (const p of md.persones) {
    if (amag.has(p.id)) continue;
    out.push(`<g transform="translate(${p.x},${p.y})">${cardNear(p, md.card.w, md.card.h, m, o.fotos?.get(p.pr ?? p.id))}</g>`);
  }
  out.push(`</g></svg>`);
  return { svg: out.join(''), width: W, height: H, mapa: { x: MARGE, y: MARGE + CAP, w: ETIQ + mapW, h: mapH } };
}
