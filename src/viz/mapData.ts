// Model de vista del mapa (sessió 0.5): tot el que necessita el visor, ja calculat.
// El visor no recalcula la disposició: rep posicions, traçats, llinatges i bandes, i només pinta.
import { indexTree, parentsOf } from '../analysis/graph';
import type { LayoutResult } from '../layout/columnBlocks';
import { capDeColumna, treeForRouting } from '../layout/columnBlocks';
import type { Person, Point, TreeFile } from '../model/types';
import { routeLayout, type RouteOptions } from '../render/route';
import { mortesSegures } from './mortes';

export interface VPerson {
  id: string;
  /** Nom de pila ('' si és desconegut). */
  n: string;
  c1: string;
  c2: string;
  s: 'M' | 'F' | 'U';
  /** Anys: naixement, defunció ('' si no se sap); d = difunt sense data. */
  a?: number;
  b?: number;
  d?: 1;
  /** 4.1: claus AAAAMMDD de naixement i defunció (mes i dia a 0 si no se saben) i «alguna data és aproximada». */
  ka?: number;
  kb?: number;
  ap?: 1;
  /** Lloc (naixement o, si no n'hi ha, defunció). */
  l?: string;
  g: number;
  x: number;
  y: number;
  /** Índex del llinatge (vegeu MapData.llinatges). */
  ll: number;
  /** Bloc: id de la persona de la columna de la qual penja (ella mateixa si és de la columna). */
  bl: string;
  col?: 1;
  /** Unió d'origen i unions on és cònjuge. */
  o?: string;
  u?: string[];
  /** Fitxa fantasma (portal) d'una altra persona. */
  pr?: string;
}

export interface VUnion {
  id: string;
  p: string[];
  f: string[];
  x: number;
  y: number;
  /** Alçada de la barra de germans, si no és la de per defecte (salts). */
  sy?: number;
  /** 4.2: la parella es va divorciar. */
  dv?: 1;
}

export interface VLink {
  /** Unió, persona, tipus (c cònjuge, f fill, b barra) i polilínia aplanada [x0,y0,x1,y1…]. */
  u: string;
  p: string;
  t: 'c' | 'f' | 'b';
  pts: number[];
}

export interface VBand {
  g: number;
  y0: number;
  y1: number;
  /** Interval d'anys de naixement aproximat (percentils 15–85) i mediana. */
  de?: number;
  fins?: number;
  med?: number;
  /** Anys estimats (cap persona de la fila té any de naixement): extrapolats de les files veïnes. */
  est?: 1;
  n: number;
}

export interface VLineage {
  /** Clau (cognom del besavi o la besàvia de l'arrel) i quart (avi/àvia: 0…3). */
  nom: string;
  quart: number;
  /** Ordre dins del quart (0 = línia paterna del quart). */
  sub: number;
}

export interface VBlock {
  id: string;
  /** Persona de la columna de la qual penja. */
  de: string;
  nom: string;
  ll: number;
  membres: string[];
  /** Caixa per files: [g, x0, x1] */
  files: [number, number, number][];
}

export interface MapData {
  arbre: string;
  nom: string;
  arrel: string;
  /** De qui són els quatre avis dels colors, si no és l'arrel (l'altre progenitor no té família en aquest arbre). */
  cap?: string;
  card: { w: number; h: number };
  altFila: number;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  persones: VPerson[];
  unions: VUnion[];
  links: VLink[];
  bands: VBand[];
  llinatges: VLineage[];
  blocs: VBlock[];
  /** Separacions del motor (per recompactar al navegador en plegar blocs). */
  motor?: { sepParella: number; sepGermans: number; sepBlocs: number; sepBarres: number };
  /** Posicions precalculades amb un bloc plegat (clau: id del bloc) o tots ('*'); null = amagada. */
  plegats?: Record<string, { p: (number | null)[]; u: (number | null)[] }>;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** El que una fitxa del mapa ensenya d'una persona (el visor ho refà quan s'edita, sense recalcular el mapa). */
export type DadesFitxa = Pick<VPerson, 'n' | 'c1' | 'c2' | 's' | 'a' | 'b' | 'd' | 'l' | 'ka' | 'kb' | 'ap'>;
const APROX = /^\s*(ABT|EST|CAL|BEF|AFT|BET|FROM|TO|INT)\b/i;
/** `morta`: ha de ser morta encara que no consti (mortesSegures). */
export function dadesFitxa(p: Person, morta = false): DadesFitxa {
  const v: DadesFitxa = { n: p.noms, c1: p.cognom1, c2: p.cognom2, s: p.sexe };
  if (p.naixement.year) {
    v.a = p.naixement.year;
    if (p.naixement.sortKey && Math.floor(p.naixement.sortKey / 10000) === v.a) v.ka = p.naixement.sortKey;
  }
  if (p.defuncio.year) {
    v.b = p.defuncio.year;
    if (p.defuncio.sortKey && Math.floor(p.defuncio.sortKey / 10000) === v.b) v.kb = p.defuncio.sortKey;
  } else if (p.defuncio.isDead || morta) v.d = 1;
  if ((v.a && APROX.test(p.naixement.date ?? '')) || (v.b && APROX.test(p.defuncio.date ?? ''))) v.ap = 1;
  const l = p.naixement.place || p.defuncio.place;
  if (l) v.l = l;
  return v;
}

function quantile(xs: number[], q: number) {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return undefined;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return Math.round(s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo));
}

/**
 * Llinatge: la línia d'un dels besavis de l'arrel (generació −3), per cognom: un color per avi i un to per besavi.
 * Si un dels pares de l'arrel no té família a l'arbre, els avis i besavis són els de l'altre, i ell en pren el color.
 * - Columna per sobre de −3: la línia del besavi del qual descendeix.
 * - Columna de −2 cap avall: la línia del pare, pujant fins a −3 (la línia del cognom).
 * - Blocs col·laterals i cònjuges fulla: la de la persona de la columna de la qual pengen.
 */
export function buildMapData(t: TreeFile, r: LayoutResult, ro: Partial<RouteOptions> & { cardW: number; cardH: number }, altFila: number, motor?: MapData['motor']): MapData {
  const idx = indexTree(t);
  const gen = t.generacio;
  const col = new Set(r.columna);
  const mortes = mortesSegures(t);
  const { tree, layout } = treeForRouting(t, r);
  const routing = routeLayout(tree, layout, ro);

  // Fill de cada persona de la columna dins de la columna.
  const colChild = new Map<string, string>();
  for (const id of r.columna) for (const p of parentsOf(t, idx, id)) if (col.has(p)) colChild.set(p, id);
  const father = (id: string) => {
    const ps = parentsOf(t, idx, id).filter((p) => col.has(p));
    return ps.find((p) => t.persones[p].sexe === 'M') ?? ps[0];
  };
  const cap = capDeColumna(t, idx, r.arrel);
  const sobreCap = new Set([cap]);
  for (const id of sobreCap) for (const p of parentsOf(t, idx, id)) if (col.has(p)) sobreCap.add(p);
  const minG = Math.min(...r.columna.map((id) => gen[id]));
  const nivell = Math.max(minG, gen[cap] - 3);
  const line = new Map<string, string>(); // persona de la columna → besavi
  for (const id of r.columna) {
    let c = sobreCap.has(id) ? id : cap;
    if (gen[c] <= nivell) while (gen[c] < nivell && colChild.has(c)) c = colChild.get(c)!;
    else while (gen[c] > nivell && father(c)) c = father(c)!;
    line.set(id, c);
  }
  const quartDe = (b: string) => {
    // avi/àvia de l'arrel: fill del besavi a la columna
    return gen[b] === nivell ? (colChild.get(b) ?? b) : b;
  };
  // Ordre: els avis d'esquerra a dreta segons la x i, dins de cada avi, els seus besavis (els dos tons del color).
  const x = (id: string) => layout.persones[id].x;
  const besavis = [...new Set(line.values())].sort((a, b) => x(quartDe(a)) - x(quartDe(b)) || x(a) - x(b));
  const avis = [...new Set(besavis.map(quartDe))];
  const llinatges: VLineage[] = besavis.map((b) => {
    const avi = quartDe(b);
    const germans = besavis.filter((x) => quartDe(x) === avi);
    const p = t.persones[b];
    return { nom: p.cognom1 || p.noms || '?', quart: avis.indexOf(avi), sub: germans.indexOf(b) };
  });
  const llDe = (id: string) => besavis.indexOf(line.get(r.bloc[id] ?? id) ?? besavis[0]);

  const persones: VPerson[] = [];
  const addP = (id: string, real: string) => {
    const p = t.persones[real];
    const pos = layout.persones[id];
    const v: VPerson = { id, ...dadesFitxa(p, mortes.has(real)), g: gen[real], x: r1(pos.x), y: r1(pos.y), ll: llDe(real), bl: r.bloc[real] ?? real };
    if (col.has(real)) v.col = 1;
    if (id !== real) v.pr = real;
    else {
      const o = idx.origen.get(id);
      if (o) v.o = o;
      const u = idx.unionsDe.get(id);
      if (u?.length) v.u = u;
    }
    persones.push(v);
  };
  for (const id of t.ordre) if (layout.persones[id]) addP(id, id);
  for (const g of r.portals) addP(g.id, g.persona);

  const unions: VUnion[] = Object.values(tree.unions).map((u) => {
    const up = layout.unions[u.id] as (Point & { sy?: number }) | undefined;
    const v: VUnion = { id: u.id, p: u.parella, f: u.fills, x: r1(up?.x ?? 0), y: r1(up?.y ?? 0) };
    if (up?.sy !== undefined) v.sy = r1(up.sy);
    if (u.divorci) v.dv = 1;
    return v;
  });
  const links: VLink[] = routing.links.map((l) => ({ u: l.union, p: l.persona, t: l.tipus === 'conjuge' ? 'c' : l.tipus === 'fill' ? 'f' : 'b', pts: l.punts.flatMap((q) => [r1(q.x), r1(q.y)]) }));

  // Bandes de generació.
  const gens = [...new Set(persones.map((p) => p.g))].sort((a, b) => a - b);
  const bands: VBand[] = gens.map((g) => {
    const ps = persones.filter((p) => p.g === g && !p.pr);
    const ys = ps.map((p) => p.y);
    const yc = ys.reduce((s, v) => s + v, 0) / ys.length;
    const anys = ps.map((p) => p.a).filter((a): a is number => !!a);
    return { g, y0: r1(yc - altFila / 2), y1: r1(yc + altFila / 2), de: quantile(anys, 0.15), fins: quantile(anys, 0.85), med: quantile(anys, 0.5), n: ps.length };
  });

  // Files sense cap any: s'extrapola amb el pas mitjà entre medianes conegudes.
  const conegudes = bands.filter((b) => b.med !== undefined);
  if (conegudes.length >= 2) {
    const pas = (conegudes[conegudes.length - 1].med! - conegudes[0].med!) / (conegudes[conegudes.length - 1].g - conegudes[0].g);
    for (const b of bands) {
      if (b.med !== undefined) continue;
      const ref = conegudes.reduce((a, c) => (Math.abs(c.g - b.g) < Math.abs(a.g - b.g) ? c : a));
      b.med = Math.round(ref.med! + pas * (b.g - ref.g));
      b.de = Math.round(b.med - pas / 2);
      b.fins = Math.round(b.med + pas / 2);
      b.est = 1;
    }
  }

  // Blocs col·laterals (i un bloc per a cada llinatge de la columna).
  const grups = new Map<string, string[]>();
  for (const p of persones) {
    if (p.pr) continue;
    const k = p.col ? `col:${p.ll}` : `bl:${p.bl}`;
    grups.set(k, [...(grups.get(k) ?? []), p.id]);
  }
  const byId = new Map(persones.map((p) => [p.id, p]));
  const blocs: VBlock[] = [...grups.entries()].map(([k, ms]) => {
    const ps = ms.map((m) => byId.get(m)!);
    const files = new Map<number, [number, number]>();
    for (const p of ps) {
      const f = files.get(p.g) ?? [Infinity, -Infinity];
      files.set(p.g, [Math.min(f[0], p.x - ro.cardW / 2), Math.max(f[1], p.x + ro.cardW / 2)]);
    }
    // Nom: el cognom més freqüent entre els que no són cònjuges fulla (els que tenen origen al bloc).
    const comptes = new Map<string, number>();
    for (const p of ps) if (p.o || p.col) comptes.set(p.c1 || '?', (comptes.get(p.c1 || '?') ?? 0) + 1);
    const nom = [...comptes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ps[0].c1;
    const de = k.startsWith('bl:') ? k.slice(3) : '';
    return { id: k, de, nom, ll: ps[0].ll, membres: ms, files: [...files.entries()].sort((a, b) => a[0] - b[0]).map(([g, [x0, x1]]) => [g, r1(x0), r1(x1)] as [number, number, number]) };
  });

  const xs = persones.map((p) => p.x);
  const bounds = { x0: Math.min(...xs) - ro.cardW, x1: Math.max(...xs) + ro.cardW, y0: bands[0].y0, y1: bands[bands.length - 1].y1 };
  return { arbre: t.id, nom: t.nom, arrel: r.arrel, ...(cap !== r.arrel ? { cap } : {}), card: { w: ro.cardW, h: ro.cardH }, altFila, bounds, persones, unions, links, bands, llinatges, blocs, ...(motor ? { motor } : {}) };
}
