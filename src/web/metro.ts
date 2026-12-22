// 4.11: el dibuix del «plànol de metro» (HTML i SVG en text): capçalera de generacions i noms dels pobles fixos, i el
// plànol que es desplaça. Els esdeveniments i el panell són a mapa.ts.
import type { Tree } from '../model/types';
import { esc, GEN_NOM } from '../viz/theme';
import { CARRIL, camiTram, type Estacio, type Metro } from './metroDades';

export interface OpcionsDibuix {
  tree: Tree;
  persona: string;
  /** Número de generació de la persona (1 = la fila més jove). */
  num: number;
  /** Amplada disponible per al plànol, sense la columna de noms. */
  ample: number;
  color(ll: number): string;
  /** Estacions i trams ressaltats; null = tot igual. */
  viu: { estacions: Set<string>; trams: Set<unknown> } | null;
  triada?: string;
}

const CAP = 40;
const persones = (n: number) => `${n} ${n === 1 ? 'persona' : 'persones'}`;

/** Nom d'una columna: la persona, Pares, Avis… i, més amunt, només el número de generació de l'arbre. */
export function nomColumna(o: { tree: Tree; persona: string; num: number }, c: number): [string, string] {
  const gen = `gen. ${o.num + c}`;
  if (!c) return [(o.tree.persones[o.persona].noms || '?').split(' ')[0], gen];
  return c <= 4 ? [GEN_NOM[-c], gen] : [`Gen. ${o.num + c}`, ''];
}

/** El text de sobre una estació: l'any, els dos anys, o quanta gent hi ha. */
export function textEstacio(t: Tree, e: Estacio, ample = 100): string {
  const anys = e.ids.map((id) => t.persones[id].naixement.year);
  if (e.ids.length === 1) return anys[0] ? String(anys[0]) : 's. d.';
  if (e.ids.length === 2 && anys[0] && anys[1] && ample >= 80) return [...new Set(anys)].sort().join(' · ');
  return `${e.ids.length} pers.`;
}

export function dibuixaMetro(m: Metro, o: OpcionsDibuix): string {
  const cw = Math.max(66, Math.min(130, Math.floor((o.ample - 16) / m.columnes)));
  const w = Math.max(o.ample, cw * m.columnes + 16);
  const x = (c: number) => w - 8 - cw / 2 - c * cw;
  const cols = Array.from({ length: m.columnes }, (_, c) => c);
  const cap = cols
    .map((c) => {
      const [a, b] = nomColumna(o, c);
      return `<text x="${x(c)}" y="${b ? 17 : 24}" class="cn">${esc(a)}</text>${b ? `<text x="${x(c)}" y="32" class="cg">${b}</text>` : ''}`;
    })
    .join('');
  const noms = m.files
    .map(
      (f) =>
        (f.primera ? `<div class="zo" style="top:${f.y - 17}px">${esc(f.zona)}</div>` : '') +
        `<div class="po" style="top:${f.c - 16}px" title="${esc(f.lloc)}"><span>${esc(f.nom)}</span></div>`,
    )
    .join('');
  const fons =
    cols.map((c) => `<path d="M${x(c)} 0V${m.alt}" class="gr"/>`).join('') +
    m.files.map((f) => `<rect x="0" y="${f.c - (f.linies.length * CARRIL) / 2 - 3}" width="${w}" height="${f.linies.length * CARRIL + 6}" class="fr"/>`).join('');
  // Els apagats, a sota
  const op = (viu: boolean) => (viu ? 1 : 0.16);
  const trams = [...m.trams].sort((a, b) => Number(o.viu?.trams.has(a) ?? 0) - Number(o.viu?.trams.has(b) ?? 0));
  const dib = trams
    .map((t) => `<path d="${camiTram(x(t.col), t.ya, x(t.col - 1), t.yb)}" stroke="${o.color(t.ll)}" class="li${t.dubte ? ' dub' : ''}" opacity="${op(!o.viu || o.viu.trams.has(t))}"/>`)
    .join('');
  const tocs = m.linies
    .map((l) => {
      const d = m.trams.filter((t) => t.ll === l.ll).map((t) => camiTram(x(t.col), t.ya, x(t.col - 1), t.yb)).join('');
      return `<path class="tocl" d="${d}" data-linia="${l.ll}" role="button" tabindex="0" aria-label="Línia ${esc(l.nom)}"><title>Línia ${esc(l.nom)}</title></path>`;
    })
    .join('');
  const ests = m.estacions
    .map((e) => {
      const X = x(e.col), viu = !o.viu || o.viu.estacions.has(e.clau), h = e.y1 - e.y0, tr = o.triada === e.clau;
      const nom = e.lloc ? (m.files.find((f) => f.lloc === e.lloc)?.nom ?? e.lloc) : 'Lloc desconegut';
      const [g] = nomColumna(o, e.col);
      const quin = e.ids.length === 1 ? `${o.tree.persones[e.ids[0]].noms || '?'} ${o.tree.persones[e.ids[0]].cognom1}`.trim() : persones(e.ids.length);
      const t = textEstacio(o.tree, e, cw);
      const text = e.lloc || t !== 's. d.' ? `<text x="${X}" y="${e.y0 - 9}" class="an${/^\d{4}/.test(t) ? '' : ' su'}">${t}</text>` : '';
      return (
        `<g class="es${e.lloc ? '' : ' buida'}${tr ? ' triada' : ''}" data-estacio="${esc(e.clau)}" role="button" tabindex="0" aria-label="${esc(`${nom}, ${g}: ${quin}${e.ids.length === 1 ? `, ${t === 's. d.' ? 'sense data' : t}` : ''}`)}" opacity="${op(viu)}">` +
        `<rect class="area" x="${X - Math.min(22, cw / 2 - 2)}" y="${e.y0 - 18}" width="${Math.min(44, cw - 4)}" height="${h + 34}"/>` +
        `<rect class="ca" x="${X - 5.5}" y="${e.y0 - 5.5}" width="11" height="${h + 11}" rx="5.5"/>${text}</g>`
      );
    })
    .join('');
  return (
    `<div class="taulam"><div class="cantonada"></div><svg class="capm" width="${w}" height="${CAP}" aria-hidden="true">${cap}</svg>` +
    `<div class="noms" style="height:${m.alt}px">${noms}</div>` +
    `<svg class="planol" width="${w}" height="${m.alt}" role="group" aria-label="Plànol de metro dels orígens">${fons}${dib}${tocs}${ests}</svg></div>`
  );
}
