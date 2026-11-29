// Exportador SVG estàtic: fitxes simples (nom i anys), vora segons el sexe, fons suau per generació,
// línies ortogonals i, en vermell, els encreuaments i la línia més llarga.
import type { Metrics } from '../metrics/metrics';
import type { Tree } from '../model/types';
import type { Routing } from './route';

export interface SvgOptions {
  titol?: string;
  /** Línies de text sota el títol (p. ex. les xifres principals). */
  subtitol?: string[];
  /** Persones a ressaltar amb un halo (casos marcats a la taula). */
  marcats?: string[];
  marge?: number;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = (v: number) => Math.round(v * 10) / 10;

const SEX_STROKE: Record<string, string> = { M: '#2f6db5', F: '#b8458f', U: '#8a8a8a' };

/** Color de fons suau per generació (es repeteix cada 11). */
export function genFill(g: number): string {
  const hues = [210, 160, 45, 280, 15, 120, 330, 190, 80, 250, 0];
  const h = hues[(((g % 11) + 11) % 11)];
  return `hsl(${h} 55% 93%)`;
}

function years(t: Tree, id: string): string {
  const p = t.persones[id];
  const b = p.naixement.year, d = p.defuncio.year;
  if (b && d) return `${b}–${d}`;
  if (b) return p.defuncio.isDead ? `${b}–†` : `${b}`;
  if (d) return `†${d}`;
  return p.defuncio.isDead ? '†' : '';
}

function textLine(x: number, y: number, s: string, size: number, maxW: number, weight = 400): string {
  // amplada aproximada d'un caràcter: 0,55 × cos; si no hi cap, es comprimeix
  const fit = s.length * size * (weight >= 600 ? 0.62 : 0.55) > maxW ? ` textLength="${maxW}" lengthAdjust="spacingAndGlyphs"` : '';
  return `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="middle"${fit}>${esc(s)}</text>`;
}

export function renderSvg(t: Tree, gen: Record<string, number>, r: Routing, m: Metrics, opts: SvgOptions = {}): string {
  const pad = opts.marge ?? 40;
  const header = opts.titol ? 30 + 14 * (opts.subtitol?.length ?? 0) : 0;
  const xs: number[] = [], ys: number[] = [];
  for (const c of Object.values(r.cards)) xs.push(c.x - c.w / 2, c.x + c.w / 2), ys.push(c.y - c.h / 2, c.y + c.h / 2);
  for (const s of r.segments) xs.push(s.x1, s.x2), ys.push(s.y1, s.y2);
  const minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad;
  const minY = Math.min(...ys) - pad - header, maxY = Math.max(...ys) + pad;
  const W = maxX - minX, H = maxY - minY;

  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r1(minX)} ${r1(minY)} ${r1(W)} ${r1(H)}" width="${Math.round(W)}" height="${Math.round(H)}" font-family="Segoe UI, Helvetica, Arial, sans-serif">`);
  out.push(`<rect x="${r1(minX)}" y="${r1(minY)}" width="${r1(W)}" height="${r1(H)}" fill="#ffffff"/>`);
  if (opts.titol) {
    out.push(`<text x="${r1(minX + pad)}" y="${r1(minY + pad)}" font-size="22" font-weight="700" fill="#222">${esc(opts.titol)}</text>`);
    (opts.subtitol ?? []).forEach((s, i) => out.push(`<text x="${r1(minX + pad)}" y="${r1(minY + pad + 20 + 14 * i)}" font-size="12" fill="#444">${esc(s)}</text>`));
  }

  // Línies
  out.push(`<g fill="none" stroke="#5b5b5b" stroke-width="1.2" stroke-linecap="square">`);
  for (const s of r.segments) out.push(`<line x1="${r1(s.x1)}" y1="${r1(s.y1)}" x2="${r1(s.x2)}" y2="${r1(s.y2)}"/>`);
  out.push(`</g>`);

  // Línia més llarga
  if (m.liniaMesLlarga) {
    const pts = m.liniaMesLlarga.punts.map((p) => `${r1(p.x)},${r1(p.y)}`).join(' ');
    out.push(`<polyline points="${pts}" fill="none" stroke="#d62728" stroke-width="3.5" stroke-opacity="0.85"><title>${esc(`Línia més llarga: ${m.liniaMesLlarga.nom} (${m.liniaMesLlarga.longitud})`)}</title></polyline>`);
  }

  // Fitxes
  const marcats = new Set(opts.marcats ?? []);
  out.push(`<g fill="#222">`);
  for (const c of Object.values(r.cards)) {
    const p = t.persones[c.id];
    const x0 = c.x - c.w / 2, y0 = c.y - c.h / 2;
    if (marcats.has(c.id)) out.push(`<rect x="${r1(x0 - 5)}" y="${r1(y0 - 5)}" width="${c.w + 10}" height="${c.h + 10}" rx="7" fill="none" stroke="#f0a020" stroke-width="3" stroke-dasharray="6 3"/>`);
    out.push(`<g><title>${esc(`${[p.noms || '?', p.cognom1, p.cognom2].filter(Boolean).join(' ')} ${years(t, c.id)} · gen. ${gen[c.id] ?? '?'} · ${c.id}`)}</title>`);
    out.push(`<rect x="${r1(x0)}" y="${r1(y0)}" width="${c.w}" height="${c.h}" rx="4" fill="${genFill(gen[c.id] ?? 0)}" stroke="${SEX_STROKE[p.sexe] ?? SEX_STROKE.U}" stroke-width="1.6"/>`);
    const inner = c.w - 6;
    out.push(textLine(c.x, y0 + 11, p.noms || '?', 8, inner, 600));
    out.push(textLine(c.x, y0 + 21, [p.cognom1, p.cognom2].filter(Boolean).join(' '), 7, inner));
    const yy = years(t, c.id);
    if (yy) out.push(textLine(c.x, y0 + 32, yy, 6.5, inner));
    out.push(`</g>`);
  }
  out.push(`</g>`);

  // Encreuaments
  out.push(`<g fill="#d62728" fill-opacity="0.25" stroke="#d62728" stroke-width="2">`);
  for (const p of m.puntsEncreuament) out.push(`<circle cx="${r1(p.x)}" cy="${r1(p.y)}" r="9"/>`);
  out.push(`</g>`);
  out.push(`</svg>`);
  return out.join('\n') + '\n';
}
