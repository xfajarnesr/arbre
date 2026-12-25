// Motor de distribució «columna + blocs» (disposició D).
//
//   layout(tree, opcions, fixades) → posicions de persones i unions (les línies les traça src/render/route.ts).
//
// 1. Files: generació = fila (y = generació × alçada de fila).
// 2. Columna: el pedigrí de l'arrel. A cada parella de la columna, un cònjuge a l'esquerra i l'altre a la
//    dreta (per defecte el pare a l'esquerra), recursivament.
// 3. Blocs: els germans de cada persona de la columna i els seus descendents. Van cap a fora (costat
//    exterior de la persona dins de la seva parella de columna); els germans sense fills poden quedar al
//    costat que els toca per naixement. Dins d'un bloc, germans per ordre de naixement i cònjuge fulla
//    al costat exterior.
// 4. X compacta: cada bloc és un arbre ordenat (Reingold–Tilford/Walker amb contorns) i les peces es
//    compacten per files (contorn de fitxes i de barres) amb separació mínima. Pares centrats sobre els
//    fills; punt d'unió entre els cònjuges; posicions fixades respectades.
// 5. Casos especials: diverses unions → a banda i banda; pont fora de la columna → «portal» (fitxa fantasma).
// 6. Optimització: es busquen les orientacions de les parelles de la columna i els costats dels germans
//    que minimitzen els encreuaments inevitables (vegeu `costCups`), després les inversions d'ordre.
import { ancestors, fullName, indexTree, type Index } from '../analysis/graph';
import { crossings } from '../metrics/metrics';
import { routeLayout, type UnionPoint } from '../render/route';
import type { Layout, Tree } from '../model/types';
import { compactLayout } from './compact';

export interface LayoutOptions {
  /** Persona arrel de la columna (per defecte, l'arrel del fitxer). */
  arrel?: string;
  /** Distància vertical entre files. */
  altFila: number;
  fitxaW: number;
  fitxaH: number;
  /** Espai entre fitxes (vora a vora): cònjuges, germans i peces diferents (blocs, columna). */
  sepParella: number;
  sepGermans: number;
  sepBlocs: number;
  /** Espai mínim entre barres horitzontals de famílies diferents a la mateixa franja. */
  sepBarres: number;
  /** A cada parella de la columna, l'home a l'esquerra (si no s'optimitza el contrari). */
  paternEsquerra: boolean;
  /** Cerca local d'orientacions i costats. Si és false, es fa servir la regla fixa. */
  optimitzar: boolean;
  /** Decisions forçades (p. ex. per a proves o per conservar les d'una disposició anterior). */
  decisions?: Partial<Decisions>;
  /**
   * Disposició anterior (mode incremental): el resultat es trasllada amb el desplaçament més freqüent
   * respecte d'aquesta, perquè tot el que no canvia quedi on era.
   */
  anterior?: Layout;
  /** Reinicis aleatoris (llavor fixa) de la cerca local. */
  reinicis?: number;
  /**
   * Compactació final conservant la topologia (src/layout/compact.ts). Per defecte, sí. En mode
   * incremental fa d'«optimització local»: queda ancorada a la disposició anterior.
   */
  compactar?: boolean;
  /** En mode incremental (anterior + decisions), redecidir els costats dels blocs afectats. Per defecte, sí. */
  reoptimitzar?: boolean;
  /**
   * Pes de tenir junta la família propera de l'arrel: quantes fitxes d'altra gent entremig valen el mateix que
   * un encreuament (0 = només compten els encreuaments).
   */
  forastersPerEncreuament?: number;
}

export const DEFAULT_LAYOUT: LayoutOptions = {
  altFila: 130,
  fitxaW: 60,
  fitxaH: 40,
  sepParella: 16,
  sepGermans: 20,
  sepBlocs: 36,
  sepBarres: 14,
  paternEsquerra: true,
  optimitzar: true,
};

/** Posicions fixades per l'usuari (x obligatòria; y opcional, per defecte la de la fila). */
export type Fixades = Record<string, { x: number; y?: number }>;

export interface Decisions {
  /** Unions de la columna amb els cònjuges girats respecte de la regla per defecte. */
  girades: string[];
  /**
   * Costat de cada germà d'una persona de la columna: −1 esquerra, +1 dreta, 2 «salt» (el bloc passa per
   * fora de tota la branca de l'altre cònjuge: creua les línies d'ascendència d'aquella fila en lloc de
   * quedar atrapat dins de la barra de la parella), 3 «salt curt» (el bloc passa només per sobre de la
   * família d'origen de l'altre cònjuge: va just a l'exterior del seu grup de germans, abans dels blocs
   * dels cosins i dels avantpassats d'aquell costat).
   */
  costats: Record<string, Side>;
  /**
   * Orientacions triades a mà: unió de la columna → si va girada o no. L'optimitzador no les toca, i es
   * desen amb la resta de decisions perquè es conservin quan l'arbre creix.
   */
  fixes?: Record<string, boolean>;
}

export type Side = -1 | 1 | 2 | 3;

export interface Portal {
  /** Id de la fitxa fantasma (no és a l'arbre). */
  id: string;
  persona: string;
  union: string;
  x: number;
  y: number;
}

export interface LayoutCost {
  /** Estimació dels encreuaments inevitables amb aquestes decisions (atrapats + salts). */
  encreuamentsForcats: number;
  /** Famílies amb fills dins d'una parella de la columna (cada una creua la barra de la parella). */
  detall: { persona: string; nom: string; parella: string; fila: number }[];
  /** Blocs que salten: línies d'ascendència que travessa la barra de germans. */
  salts: { bloc: string; nom: string; creua: number }[];
  inversions: number;
  girades: number;
  amplada: number;
  /**
   * Fitxes d'altra gent que queden entremig de la família propera (avis, pares, germans, oncles, cosins i els
   * seus descendents), sumant totes les files. Com menys, més junta pot quedar al mapa.
   */
  forasters: number;
  /** Encreuaments reals del traçat (només per als candidats finals de l'optimitzador). */
  encreuamentsReals?: number;
}

export interface LayoutResult {
  layout: Layout;
  arrel: string;
  columna: string[];
  /** Unions de la columna (cada persona de la columna amb els seus pares). */
  unionsColumna: string[];
  /** Persona → persona de la columna de la qual penja el seu bloc (la mateixa per a la columna). */
  bloc: Record<string, string>;
  decisions: Decisions;
  cost: LayoutCost;
  portals: Portal[];
  avisos: string[];
  /** Avaluacions fetes per l'optimitzador. */
  avaluacions: number;
}

// ---------------------------------------------------------------------------------------------
// Forma: peça posicionada amb coordenades relatives i contorn per nivells
// (nivell 2·fila = fitxes; 2·fila+1 = franja de barres sota la fila).

class Shape {
  px = new Map<string, number>();
  ux = new Map<string, number>();
  lo = new Map<number, number>();
  hi = new Map<number, number>();
  /** Coordenades absolutes (conté una posició fixada). */
  pin = false;
  ghosts = new Map<string, { persona: string; union: string; x: number }>();

  extend(level: number, a: number, b: number) {
    this.lo.set(level, Math.min(this.lo.get(level) ?? Infinity, a));
    this.hi.set(level, Math.max(this.hi.get(level) ?? -Infinity, b));
  }
  shift(d: number) {
    if (!d) return this;
    for (const m of [this.px, this.ux]) for (const [k, v] of m) m.set(k, v + d);
    for (const m of [this.lo, this.hi]) for (const [k, v] of m) m.set(k, v + d);
    for (const g of this.ghosts.values()) g.x += d;
    return this;
  }
  absorb(o: Shape) {
    for (const [k, v] of o.px) this.px.set(k, v);
    for (const [k, v] of o.ux) this.ux.set(k, v);
    for (const [k, v] of o.ghosts) this.ghosts.set(k, v);
    for (const [l, v] of o.lo) this.extend(l, v, o.hi.get(l)!);
    this.pin ||= o.pin;
    return this;
  }
  get width() {
    const ls = [...this.lo.values()], hs = [...this.hi.values()];
    return ls.length ? Math.max(...hs) - Math.min(...ls) : 0;
  }
}

/** Desplaçament mínim de B perquè quedi a la dreta d'A (−∞ si no comparteixen cap nivell). */
function sep(a: Shape, b: Shape, rowGap: number, barGap: number): number {
  let d = -Infinity;
  for (const [l, h] of a.hi) {
    const bl = b.lo.get(l);
    if (bl === undefined) continue;
    d = Math.max(d, h - bl + (l % 2 === 0 ? rowGap : barGap));
  }
  return d;
}

/**
 * Col·loca les peces d'esquerra a dreta amb la separació mínima.
 * Si una peça té coordenades fixades (pin), la primera fixa el conjunt; les altres fixes es respecten
 * i es comprova que no se solapin.
 */
function row(parts: Shape[], rowGap: number, barGap: number, avisos: string[], ctx: string): Shape {
  const out = new Shape();
  if (!parts.length) return out;
  const offs: number[] = [0];
  const acc = new Shape().absorb(parts[0]);
  for (let i = 1; i < parts.length; i++) {
    const d = sep(acc, parts[i], rowGap, barGap);
    const o = d === -Infinity ? accRight(acc) - Math.min(...parts[i].lo.values(), 0) + rowGap : d;
    offs.push(o);
    acc.absorb(cloneShift(parts[i], o));
  }
  return pinFix(parts, offs, rowGap, barGap, avisos, ctx);
}

const accRight = (s: Shape) => Math.max(...s.hi.values());

function cloneShift(s: Shape, d: number): Shape {
  const c = new Shape().absorb(s);
  c.pin = s.pin;
  return c.shift(d);
}

/** Aplica els desplaçaments; si hi ha peces fixades, mou el conjunt perquè la primera quedi al seu lloc. */
function pinFix(parts: Shape[], offs: number[], rowGap: number, barGap: number, avisos: string[], ctx: string): Shape {
  const pinned = parts.map((p, i) => (p.pin ? i : -1)).filter((i) => i >= 0);
  const out = new Shape();
  if (!pinned.length) {
    parts.forEach((p, i) => out.absorb(p.shift(offs[i])));
    return out;
  }
  const base = offs[pinned[0]];
  parts.forEach((p, i) => {
    if (p.pin) return;
    // les peces lliures es col·loquen respecte de la peça fixa més propera de l'esquerra (o de la dreta)
    const ref = [...pinned].reverse().find((j) => j < i) ?? pinned[0];
    p.shift(offs[i] - offs[ref] + (ref === pinned[0] ? 0 : offs[ref] - base) - base);
  });
  // comprova solapaments entre peces consecutives
  for (let i = 1; i < parts.length; i++) {
    const d = sep(parts[i - 1], parts[i], rowGap, barGap);
    if (d > 1e-6) avisos.push(`${ctx}: les posicions fixades obliguen a solapar peces (${Math.round(d)} u)`);
  }
  parts.forEach((p) => out.absorb(p));
  return out;
}

// ---------------------------------------------------------------------------------------------

interface Ctx {
  t: Tree;
  idx: Index;
  gen: Record<string, number>;
  o: LayoutOptions;
  fix: Fixades;
  dec: Decisions;
  columna: Set<string>;
  colUnion: Map<string, string>; // persona de la columna → unió amb el seu fill de la columna
  expanded: Set<string>;
  placed: Set<string>;
  bloc: Record<string, string>;
  avisos: string[];
  /** Unions que s'han de traçar amb portal: union → [persona real, id de la fantasma]. */
  portals: Map<string, { persona: string; ghost: string }>;
  /** Blocs que salten: persona de la columna → arrels dels blocs. */
  jumps: { z: string; ids: string[] }[];
  arrel: string;
  propers?: Set<string>;
}

const cardLevel = (c: Ctx, id: string) => 2 * c.gen[id];

function addCard(c: Ctx, s: Shape, id: string, x: number) {
  s.px.set(id, x);
  s.extend(cardLevel(c, id), x - c.o.fitxaW / 2, x + c.o.fitxaW / 2);
}

/** Fixa la peça si la persona que l'encapçala té posició fixada. */
function applyFix(c: Ctx, s: Shape, id: string) {
  const f = c.fix[id];
  if (!f) return s;
  const d = f.x - s.px.get(id)!;
  if (!s.pin) {
    s.shift(d);
    s.pin = true;
    return s;
  }
  // la peça ja conté posicions fixades (més avall): només es mou la persona, amb els cònjuges fulla i els punts d'unió
  s.px.set(id, f.x);
  s.extend(cardLevel(c, id), f.x - c.o.fitxaW / 2, f.x + c.o.fitxaW / 2);
  for (const u of c.idx.unionsDe.get(id) ?? []) {
    const sp = c.t.unions[u].parella.find((q) => q !== id);
    if (sp && s.px.has(sp) && c.bloc[sp] !== undefined && !c.idx.origen.has(sp) && !c.fix[sp]) s.px.set(sp, s.px.get(sp)! + d);
    if (s.ux.has(u)) s.ux.set(u, s.ux.get(u)! + d);
  }
  return s;
}


/**
 * Arbre de descendents de P (bloc). `dir` és el costat exterior (on van els cònjuges fulla).
 * `only` limita les unions de P (per a una persona de la columna: només les que no són de la columna).
 */
function descTree(c: Ctx, p: string, dir: -1 | 1, blocOf: string, exclude = new Set<string>(), forceSide = false): Shape {
  c.placed.add(p);
  c.bloc[p] = blocOf;
  const o = c.o;
  const d = o.fitxaW + o.sepParella;
  const r = c.gen[p];
  const us = (c.idx.unionsDe.get(p) ?? []).filter((u) => !exclude.has(u) && !c.expanded.has(u));
  us.forEach((u) => c.expanded.add(u));
  // costats: una unió → exterior; dues o més → a banda i banda (la primera a l'esquerra)
  const sides: (-1 | 1)[] = us.map((_, i) => (us.length === 1 || forceSide ? dir : i < Math.ceil(us.length / 2) ? -1 : 1));
  const left = us.filter((_, i) => sides[i] < 0).reverse(); // de dins cap a fora
  const right = us.filter((_, i) => sides[i] > 0);

  interface U {
    id: string;
    spouse?: string;
    ghost?: string;
    kids?: Shape;
    kc?: number;
    kx?: [number, number];
  }
  const mk = (u: string): U => {
    const un = c.t.unions[u];
    let spouse = un.parella.find((x) => x !== p);
    let ghost: string | undefined;
    if (spouse && (c.idx.origen.has(spouse) || c.placed.has(spouse) || c.columna.has(spouse))) {
      // pont fora de la columna: el cònjuge té família d'origen pròpia → portal
      ghost = `${spouse}@${u}`;
      c.portals.set(u, { persona: spouse, ghost });
      c.avisos.push(`pont fora de la columna: ${fullName(c.t, p)} × ${fullName(c.t, spouse)} → portal`);
    } else if (spouse) {
      c.placed.add(spouse);
      c.bloc[spouse] = blocOf;
      // altres unions del cònjuge fulla (sense fills): només la fitxa de l'altre cònjuge, més enfora
      for (const v of c.idx.unionsDe.get(spouse) ?? []) if (v !== u && !c.expanded.has(v)) c.expanded.add(v);
    }
    const kidIds = un.fills.filter((k) => !c.placed.has(k));
    const U: U = { id: u, spouse: ghost ? undefined : spouse, ghost };
    if (kidIds.length) {
      U.kids = row(kidIds.map((k) => descTree(c, k, dir, blocOf)), o.sepGermans, o.sepBarres, c.avisos, `fills de ${u}`);
      const xs = kidIds.map((k) => U.kids!.px.get(k)!);
      U.kx = [Math.min(...xs), Math.max(...xs)];
      U.kc = (U.kx[0] + U.kx[1]) / 2;
    }
    return U;
  };
  const L = left.map(mk), R = right.map(mk);
  // grups de fills d'esquerra a dreta: unions esquerres (de fora cap a dins) i dretes (de dins cap a fora)
  const ordered = [...[...L].reverse(), ...R];
  const groups = ordered.filter((u) => u.kids);
  const s = new Shape();
  if (groups.length) {
    const offs: number[] = [];
    const acc = new Shape();
    for (const g of groups) {
      const dd = acc.lo.size ? sep(acc, g.kids!, o.sepGermans, o.sepBarres) : 0;
      const off = dd === -Infinity ? 0 : dd;
      offs.push(off);
      acc.absorb(cloneShift(g.kids!, off));
    }
    groups.forEach((g, i) => {
      if (!g.kids!.pin) g.kids!.shift(offs[i]);
      g.kc! += g.kids!.pin ? 0 : offs[i];
      g.kx = [g.kx![0] + (g.kids!.pin ? 0 : offs[i]), g.kx![1] + (g.kids!.pin ? 0 : offs[i])];
      s.absorb(g.kids!);
    });
  }
  // posició de P
  const innerL = L.find((u) => u.kids), innerR = R.find((u) => u.kids);
  let px = 0;
  if (innerL && innerR) px = (innerL.kc! + innerR.kc!) / 2;
  else if (innerL) px = innerL.kc! + (innerL.spouse || innerL.ghost ? d / 2 : 0);
  else if (innerR) px = innerR.kc! - (innerR.spouse || innerR.ghost ? d / 2 : 0);
  addCard(c, s, p, px);
  const placeSide = (list: U[], sgn: -1 | 1) => {
    let prev = px;
    for (const u of list) {
      const sp = u.spouse ?? u.ghost;
      if (!sp) {
        s.ux.set(u.id, px);
        if (u.kids) s.extend(2 * r + 1, Math.min(px, u.kx![0]), Math.max(px, u.kx![1]));
        continue;
      }
      let x = prev + sgn * d;
      if (u.kc !== undefined) {
        const ideal = 2 * u.kc - px;
        if ((ideal - x) * sgn > 0) x = ideal;
      }
      if (u.ghost) {
        s.ghosts.set(u.ghost, { persona: u.ghost.split('@')[0], union: u.id, x });
        s.extend(2 * r, x - o.fitxaW / 2, x + o.fitxaW / 2);
      } else addCard(c, s, sp, x);
      const ux = (px + x) / 2;
      s.ux.set(u.id, ux);
      s.extend(2 * r + 1, Math.min(px, x), Math.max(px, x));
      if (u.kids) s.extend(2 * r + 1, Math.min(ux, u.kx![0]), Math.max(ux, u.kx![1]));
      prev = x;
      // altres cònjuges del cònjuge fulla, més enfora
      if (u.spouse)
        for (const v of c.idx.unionsDe.get(u.spouse) ?? []) {
          if (v === u.id) continue;
          const other = c.t.unions[v].parella.find((q) => q !== u.spouse);
          if (!other || c.placed.has(other)) continue;
          c.placed.add(other);
          c.bloc[other] = blocOf;
          const xo = prev + sgn * d;
          addCard(c, s, other, xo);
          s.ux.set(v, (prev + xo) / 2);
          s.extend(2 * r + 1, Math.min(prev, xo), Math.max(prev, xo));
          if (c.t.unions[v].fills.length) c.avisos.push(`${fullName(c.t, u.spouse)}: els fills de la unió ${v} no es col·loquen (cas no previst)`);
          prev = xo;
        }
    }
  };
  placeSide(L, -1);
  placeSide(R, 1);
  return applyFix(c, s, p);
}

// ---------------------------------------------------------------------------------------------
// Columna

interface SibResult {
  s: Shape;
  /** Fills de la unió d'origen (per centrar-hi els pares). */
  kids: string[];
  /** Blocs de germans que salten per fora de la branca de l'altre cònjuge. */
  jumpers: Shape[];
  jumperIds: string[];
}

/** Grup de germans d'una persona de la columna: germans esquerres, la persona (amb les unions que no són de la columna) i germans drets. */
function sibGroup(c: Ctx, z: string, outer: -1 | 1, isRoot: boolean, extra: { of: string; ids: string[] } = { of: '', ids: [] }): SibResult {
  const o = c.o;
  const ou = c.idx.origen.get(z);
  const sibs = ou ? c.t.unions[ou].fills.filter((x) => x !== z && !c.placed.has(x)) : [];
  if (ou) c.expanded.add(ou);
  const zi = ou ? c.t.unions[ou].fills.indexOf(z) : 0;
  const all = ou ? c.t.unions[ou].fills : [z];
  const leftS: string[] = [], rightS: string[] = [], jumpS: string[] = [];
  for (const sb of sibs) {
    const side = c.dec.costats[sb] ?? (all.indexOf(sb) < zi ? -1 : 1);
    if (side === 3 && !isRoot) continue; // salt curt: el col·loca el grup de germans del cònjuge
    if (side === 2 && !isRoot) jumpS.push(sb);
    else (side < 0 ? leftS : rightS).push(sb);
  }
  jumpS.sort((a, b) => all.indexOf(a) - all.indexOf(b));
  const order = (xs: string[]) => xs.sort((a, b) => all.indexOf(a) - all.indexOf(b));
  order(leftS);
  order(rightS);
  c.placed.add(z);
  c.bloc[z] = z;
  let unit: Shape;
  if (isRoot) {
    const cz = c.dec.costats[z];
    const dir: -1 | 1 = cz === -1 || cz === 1 ? cz : leftS.length >= rightS.length ? 1 : -1;
    unit = descTree(c, z, dir, z);
  } else {
    const ex = new Set([c.colUnion.get(z)!]);
    unit = descTree(c, z, outer, z, ex, true);
  }
  const parts = [...leftS.map((x) => descTree(c, x, -1, z)), unit, ...rightS.map((x) => descTree(c, x, 1, z))];
  const s0 = row(parts, o.sepGermans, o.sepBarres, c.avisos, `germans de ${fullName(c.t, z)}`);
  const kids = [...leftS, z, ...rightS];
  if (ou) {
    const xs = kids.map((k) => s0.px.get(k)!);
    s0.extend(2 * c.gen[z] - 1, Math.min(...xs), Math.max(...xs));
  }
  let s = s0;
  if (extra.ids.length) {
    // germans del cònjuge que fan un salt curt: a l'exterior d'aquest grup, amb la barra per sobre
    const ex = extra.ids.map((x) => descTree(c, x, outer, extra.of));
    s = row(outer > 0 ? [s0, ...ex] : [...ex, s0], o.sepBlocs, o.sepBarres, c.avisos, `salt curt cap a ${fullName(c.t, z)}`);
    const xs = [s.px.get(z)!, ...extra.ids.map((k) => s.px.get(k)!)];
    s.extend(2 * c.gen[z] - 1, Math.min(...xs), Math.max(...xs));
    c.jumps.push({ z: extra.of, ids: extra.ids });
  }
  // el salt va cap a l'interior de la parella (i per fora de l'altre cònjuge)
  const jd = (-outer) as -1 | 1;
  const jumpers = jumpS.map((x) => descTree(c, x, jd, z));
  if (jumpS.length) c.jumps.push({ z, ids: jumpS });
  return { s, kids, jumpers, jumperIds: jumpS };
}

/** Parents de la columna en l'ordre esquerra → dreta segons la regla i les decisions. */
function orderedParents(c: Ctx, u: string): string[] {
  const ps = [...c.t.unions[u].parella];
  if (ps.length === 2) {
    const sexOrder = (id: string) => (c.t.persones[id].sexe === 'M' ? 0 : c.t.persones[id].sexe === 'F' ? 1 : 0.5);
    ps.sort((a, b) => sexOrder(a) - sexOrder(b));
    if (!c.o.paternEsquerra) ps.reverse();
    if (c.dec.girades.includes(u)) ps.reverse();
  }
  return ps;
}

interface ColResult {
  s: Shape;
  /** Blocs de germans de Z que salten (es col·loquen al nivell del fill de Z). */
  jumpers: Shape[];
  jumperIds: string[];
}

/** Forma de la columna per sobre de Z (inclòs): avantpassats, blocs i germans de Z. */
function columnShape(c: Ctx, z: string, outer: -1 | 1, isRoot: boolean, extra?: { of: string; ids: string[] }): ColResult {
  const inner = columnShapeInner(c, z, outer, isRoot, extra);
  return inner;
}

function columnShapeInner(c: Ctx, z: string, outer: -1 | 1, isRoot: boolean, extra?: { of: string; ids: string[] }): ColResult {
  const o = c.o;
  const ou = c.idx.origen.get(z);
  const parents = ou ? orderedParents(c, ou).filter((p) => c.t.persones[p]) : [];
  if (!parents.length) {
    const S0 = sibGroup(c, z, outer, isRoot, extra);
    return { s: S0.s, jumpers: S0.jumpers, jumperIds: S0.jumperIds };
  }
  // pares primer (de dalt a baix es construeix la columna; l'ordre de col·locació no canvia res)
  const shortJ = (p: string) => {
    const pu = c.idx.origen.get(p);
    const ids = pu ? c.t.unions[pu].fills.filter((x) => x !== p && c.dec.costats[x] === 3 && !c.placed.has(x)) : [];
    return { of: p, ids };
  };
  const two = parents.length === 2;
  const jP = two ? shortJ(parents[0]) : undefined, jQ = two ? shortJ(parents[1]) : undefined;
  const Pr = columnShape(c, parents[0], two ? -1 : outer, false, jQ);
  const Qr = two ? columnShape(c, parents[1], 1, false, jP) : undefined;
  const P = Pr.s, Q = Qr?.s;
  const S = sibGroup(c, z, outer, isRoot, extra);
  const withJumps = (core: Shape): ColResult => {
    // els germans que salten del progenitor esquerre van a la dreta de tot, i a l'inrevés
    const L = Qr?.jumpers ?? [], R = Pr.jumpers;
    let res = core;
    if (L.length || R.length) {
      res = row([...L, core, ...R], o.sepBlocs, o.sepBarres, c.avisos, `salts sobre ${fullName(c.t, z)}`);
      const ext = (pid: string, ids: string[]) => {
        if (!ids.length) return;
        const xs = [res.px.get(pid)!, ...ids.map((k) => res.px.get(k)!)];
        res.extend(2 * c.gen[pid] - 1, Math.min(...xs), Math.max(...xs));
      };
      ext(parents[0], Pr.jumperIds);
      if (Qr) ext(parents[1], Qr.jumperIds);
    }
    return { s: res, jumpers: S.jumpers, jumperIds: S.jumperIds };
  };
  const kxs = S.kids.map((k) => S.s.px.get(k)!);
  const kc = (Math.min(...kxs) + Math.max(...kxs)) / 2;
  const gapR = o.sepBlocs, gapB = o.sepBarres;
  const out = new Shape();
  if (!Q) {
    // un sol progenitor: el grup de germans sota seu
    const xF = P.px.get(parents[0])!;
    const dmin = sep(P, S.s, gapR, gapB);
    let dS = xF - kc;
    if (dS < dmin) dS = dmin;
    if (S.s.pin && !P.pin) P.shift(-dS);
    else if (!S.s.pin) S.s.shift(dS);
    out.absorb(P).absorb(S.s);
    out.ux.set(ou!, out.px.get(parents[0])!);
    return withJumps(out);
  }
  const xF = P.px.get(parents[0])!;
  const dSmin = sep(P, S.s, gapR, gapB);
  const sPQ = sep(P, Q, gapR, gapB);
  const sSQ = sep(S.s, Q, gapR, gapB); // relatiu a S sense desplaçar
  const dS0 = dSmin === -Infinity ? xF - kc : dSmin;
  let dQ = Math.max(sPQ, sSQ === -Infinity ? -Infinity : dS0 + sSQ);
  const xM0 = Q.px.get(parents[1])!;
  // centrar els fills sota el punt d'unió: dS amb kc + dS = (xF + xM0 + dQ + e)/2
  const lo = dSmin;
  const hiS = (e: number) => (sSQ === -Infinity ? Infinity : dQ + e - sSQ);
  let e = 0;
  let dS = (xF + xM0 + dQ) / 2 - kc;
  if (dS < lo) {
    e = 2 * (kc + lo - (xF + xM0 + dQ) / 2);
    dS = lo;
  } else if (dS > hiS(0)) {
    e = Math.max(0, xF + xM0 - dQ - 2 * kc + 2 * sSQ);
    dS = (xF + xM0 + dQ + e) / 2 - kc;
    if (dS > hiS(e) + 1e-6) dS = hiS(e);
  }
  dQ += e;
  // posicions fixades
  if (P.pin || Q.pin || S.s.pin) {
    if (!S.s.pin) S.s.shift(P.pin || !Q.pin ? dS : dS - dQ);
    if (!Q.pin) Q.shift(P.pin || S.s.pin ? dQ + (S.s.pin && !P.pin ? -dS : 0) : dQ);
    if (!P.pin && (Q.pin || S.s.pin)) P.shift(Q.pin ? -dQ : -dS);
    for (const [a, b] of [[P, S.s], [S.s, Q], [P, Q]] as const) {
      const dd = sep(a, b, gapR, gapB);
      if (dd > 1e-6) c.avisos.push(`columna (${fullName(c.t, z)}): les posicions fixades obliguen a solapar peces (${Math.round(dd)} u)`);
    }
  } else {
    S.s.shift(dS);
    Q.shift(dQ);
  }
  out.absorb(P).absorb(S.s).absorb(Q);
  const ux = (out.px.get(parents[0])! + out.px.get(parents[1])!) / 2;
  out.ux.set(ou!, ux);
  const r = c.gen[parents[0]];
  const xs = S.kids.map((k) => out.px.get(k)!);
  out.extend(2 * r + 1, Math.min(ux, ...xs), Math.max(ux, ...xs));
  return withJumps(out);
}

// ---------------------------------------------------------------------------------------------

function columnOf(t: Tree, idx: Index, root: string) {
  const columna = new Set<string>();
  const colUnion = new Map<string, string>();
  const unions: string[] = [];
  const stack = [root];
  while (stack.length) {
    const z = stack.pop()!;
    if (columna.has(z)) continue;
    columna.add(z);
    const ou = idx.origen.get(z);
    if (!ou) continue;
    unions.push(ou);
    for (const p of t.unions[ou].parella) {
      colUnion.set(p, ou);
      stack.push(p);
    }
  }
  return { columna, colUnion, unions };
}

/**
 * Persona des d'on es construeix la columna. Si un dels pares de l'arrel no té família a l'arbre (cap pare ni mare ni
 * cap altra unió), és una parella com qualsevol altra: la columna surt de l'altre progenitor i la família de l'arrel
 * es col·loca com la dels seus germans. Així la parella queda junta, i no una a cada banda de tots els cosins.
 */
function capDeColumna(t: Tree, idx: Index, root: string): string {
  let z = root;
  for (;;) {
    const ps = (t.unions[idx.origen.get(z) ?? '']?.parella ?? []).filter((p) => t.persones[p]);
    if (ps.length !== 2) return z;
    const sols = ps.filter((p) => !idx.origen.has(p) && idx.unionsDe.get(p)!.length === 1);
    if (sols.length !== 1) return z;
    z = ps.find((p) => p !== sols[0])!;
    if (!idx.origen.has(z)) return root;
  }
}

interface Built {
  shape: Shape;
  ctx: Ctx;
}

function build(t: Tree, gen: Record<string, number>, o: LayoutOptions, fix: Fixades, dec: Decisions, root: string, arrel = root): Built {
  const idx = indexTree(t);
  const col = columnOf(t, idx, root);
  const c: Ctx = { t, idx, gen, o, fix, dec, columna: col.columna, colUnion: col.colUnion, expanded: new Set(), placed: new Set(), bloc: {}, avisos: [], portals: new Map(), jumps: [], arrel };
  let shape = columnShape(c, root, 1, true).s;
  // persones no connectades: arbres de descendents a la dreta
  const rest = t.ordre.filter((id) => !c.placed.has(id) && gen[id] !== undefined);
  if (rest.length) {
    const tops = rest.filter((id) => {
      const ou = idx.origen.get(id);
      return !ou || t.unions[ou].parella.every((p) => c.placed.has(p) || !t.persones[p]);
    });
    const parts: Shape[] = [shape];
    for (const id of tops) if (!c.placed.has(id)) parts.push(descTree(c, id, 1, id));
    const left = rest.filter((id) => !c.placed.has(id));
    for (const id of left) parts.push(descTree(c, id, 1, id));
    c.avisos.push(`${rest.length} persones fora de la columna i dels seus blocs (col·locades a la dreta)`);
    shape = row(parts, o.sepBlocs, o.sepBarres, c.avisos, 'resta');
  }
  return { shape, ctx: c };
}

/** Famílies amb fills dins d'una parella de la columna a la mateixa fila (encreuaments inevitables amb aquesta disposició). */
function costCups(b: Built): LayoutCost['detall'] {
  const { shape, ctx: c } = b;
  const out: LayoutCost['detall'] = [];
  const cups: { r: number; a: number; z: number; u: string }[] = [];
  for (const [p, u] of c.colUnion) {
    const ps = c.t.unions[u].parella;
    if (ps.length !== 2 || ps[0] !== p) continue;
    const [x1, x2] = ps.map((q) => shape.px.get(q)!).sort((a, b) => a - b);
    cups.push({ r: c.gen[p], a: x1, z: x2, u });
  }
  for (const [id, x] of shape.px) {
    if (c.columna.has(id)) continue;
    const withKids = (c.idx.unionsDe.get(id) ?? []).filter((u) => c.t.unions[u].fills.length && !c.colUnion.has(id)).length;
    if (!withKids) continue;
    // una unió amb fills es compta un cop (per qualsevol dels dos cònjuges, el de sang)
    if (!c.idx.origen.has(id) && (c.idx.unionsDe.get(id) ?? []).every((u) => c.t.unions[u].parella.some((q) => q !== id && c.idx.origen.has(q)))) continue;
    for (const k of cups)
      if (k.r === c.gen[id] && x > k.a && x < k.z) for (let i = 0; i < withKids; i++) out.push({ persona: id, nom: fullName(c.t, id), parella: c.t.unions[k.u].parella.map((q) => fullName(c.t, q)).join(' × '), fila: k.r });
  }
  return out;
}

/** Línies d'ascendència que travessa cada salt: orígens diferents de les persones de la fila que queden entre Z i el bloc. */
function costJumps(b: Built): LayoutCost['salts'] {
  const { shape, ctx: c } = b;
  const out: LayoutCost['salts'] = [];
  for (const j of c.jumps) {
    const r = c.gen[j.z];
    const xz = shape.px.get(j.z)!;
    const xs = j.ids.map((k) => shape.px.get(k)!);
    const far = xs.reduce((a, v) => (Math.abs(v - xz) < Math.abs(a - xz) ? v : a), xs[0]);
    const [a, z] = [Math.min(xz, far), Math.max(xz, far)];
    const own = c.idx.origen.get(j.z);
    const origins = new Set<string>();
    for (const [id, x] of shape.px) if (c.gen[id] === r && x > a && x < z) {
      const ou = c.idx.origen.get(id);
      if (ou && ou !== own) origins.add(ou);
    }
    out.push({ bloc: j.ids.join(','), nom: j.ids.map((k) => fullName(c.t, k)).join(', '), creua: origins.size });
  }
  return out;
}

function inversions(t: Tree, px: Map<string, number>): number {
  let inv = 0;
  for (const u of Object.values(t.unions)) {
    const fx = u.fills.filter((k) => px.has(k)).map((k) => px.get(k)!);
    for (let i = 0; i < fx.length; i++) for (let j = i + 1; j < fx.length; j++) if (fx[i] > fx[j]) inv++;
  }
  return inv;
}

/** Família propera de l'arrel: els avis i tots els seus descendents, amb les parelles. */
function propers(t: Tree, idx: Index, root: string): Set<string> {
  const out = new Set<string>();
  const pares = (id: string) => t.unions[idx.origen.get(id) ?? '']?.parella ?? [];
  const baixa = (id: string) => {
    if (out.has(id)) return;
    out.add(id);
    for (const u of idx.unionsDe.get(id) ?? []) {
      for (const q of t.unions[u].parella) out.add(q);
      for (const k of t.unions[u].fills) baixa(k);
    }
  };
  baixa(root);
  for (const p of pares(root)) {
    baixa(p);
    for (const a of pares(p)) baixa(a);
  }
  return out;
}

function comptaForasters(b: Built): number {
  const { shape, ctx: c } = b;
  const fam = (c.propers ??= propers(c.t, c.idx, c.arrel));
  const files = new Map<number, [number, number]>();
  for (const id of fam) {
    const x = shape.px.get(id);
    if (x === undefined) continue;
    const f = files.get(c.gen[id]);
    files.set(c.gen[id], f ? [Math.min(f[0], x), Math.max(f[1], x)] : [x, x]);
  }
  let n = 0;
  for (const [id, x] of shape.px) {
    const f = files.get(c.gen[id]);
    if (f && x > f[0] && x < f[1] && !fam.has(id)) n++;
  }
  return n;
}

function evaluate(t: Tree, gen: Record<string, number>, o: LayoutOptions, fix: Fixades, dec: Decisions, root: string, arrel = root) {
  const b = build(t, gen, o, fix, dec, root, arrel);
  const detall = costCups(b);
  const salts = costJumps(b);
  const cost: LayoutCost = { encreuamentsForcats: detall.length + salts.reduce((s, x) => s + x.creua, 0), detall, salts, inversions: inversions(t, b.shape.px), girades: dec.girades.length, forasters: comptaForasters(b), amplada: Math.round(b.shape.width) };
  return { b, cost };
}

/** Compara dos costos: encreuaments i forasters de la família propera (pes `w` cadascun); després, ordre i amplada. */
const better = (a: LayoutCost, b: LayoutCost, w: number) => {
  const d = a.encreuamentsForcats - b.encreuamentsForcats + w * (a.forasters - b.forasters);
  return Math.abs(d) > 1e-9 ? d < 0
  : a.inversions !== b.inversions ? a.inversions < b.inversions
  : a.girades !== b.girades ? a.girades < b.girades
  : a.amplada < b.amplada - 1e-6;
};

/** Les orientacions triades a mà, aplicades a una llista d'unions girades. */
const ambFixes = (girades: string[], fixes: Record<string, boolean> = {}) => [...girades.filter((u) => fixes[u] !== false), ...Object.keys(fixes).filter((u) => fixes[u] && !girades.includes(u))];

/** Germans d'una persona de la columna que tenen fills (les úniques decisions de costat que compten). */
function sideVars(t: Tree, idx: Index, col: ReturnType<typeof columnOf>, root: string): { sib: string; z: string }[] {
  const out: { sib: string; z: string }[] = [];
  for (const z of col.columna) {
    const ou = idx.origen.get(z);
    if (!ou) continue;
    for (const s of t.unions[ou].fills) if (s !== z && (idx.unionsDe.get(s) ?? []).some((u) => t.unions[u].fills.length)) out.push({ sib: s, z });
  }
  void root;
  return out;
}

/** Regla per defecte del costat dels germans: per naixement, però els que tenen fills van cap a fora. */
function policySides(t: Tree, idx: Index, col: ReturnType<typeof columnOf>, gen: Record<string, number>, o: LayoutOptions, dec: Decisions, root: string, only?: Set<string>): Record<string, Side> {
  const sides: Record<string, Side> = { ...dec.costats };
  const c = { t, o, dec } as unknown as Ctx;
  for (const z of col.columna) {
    if (z === root) continue;
    if (only && !only.has(z)) continue;
    const cu = col.colUnion.get(z)!;
    const ps = orderedParents(c, cu);
    const outer: -1 | 1 = ps.length === 2 ? (ps[0] === z ? -1 : 1) : 1;
    const ou = idx.origen.get(z);
    if (!ou) continue;
    const fills = t.unions[ou].fills;
    const zi = fills.indexOf(z);
    for (const s of fills) {
      if (s === z) continue;
      const bs: -1 | 1 = fills.indexOf(s) < zi ? -1 : 1;
      const hasKids = (idx.unionsDe.get(s) ?? []).some((u) => t.unions[u].fills.length);
      sides[s] = bs !== outer && hasKids ? outer : bs;
    }
  }
  void gen;
  return sides;
}

/**
 * Avantpassats comuns (parents casats entre ells): la mateixa família arriba a l'arrel per dos camins i la columna deixa
 * de ser un arbre. Cada família es col·loca un sol cop, on surt primer; a l'altre camí, qui hi enllaça hi té una fitxa
 * repetida al costat de la seva parella («persona@unió», com un portal), sense els avantpassats.
 */
function desdobla(t: Tree, gen: Record<string, number>, arrel: string): { t: Tree; gen: Record<string, number>; repetides: Map<string, { persona: string; union: string }> } {
  const idx = indexTree(t);
  const repetides = new Map<string, { persona: string; union: string }>();
  const vistes = new Set<string>([arrel]), origens = new Set<string>();
  const unions = { ...t.unions }, persones = { ...t.persones }, gen2 = { ...gen };
  let fila = [arrel];
  while (fila.length) {
    const amunt: string[] = [];
    for (const z of fila) {
      const u = idx.origen.get(z);
      if (!u || origens.has(u)) continue;
      origens.add(u);
      const parella = t.unions[u].parella.map((q) => {
        if (!t.persones[q]) return q;
        const oq = idx.origen.get(q);
        const repetit = vistes.has(q) || (oq !== undefined && (origens.has(oq) || amunt.some((a) => idx.origen.get(a) === oq)));
        if (!repetit) {
          vistes.add(q);
          amunt.push(q);
          return q;
        }
        const id = `${q}@${u}`;
        repetides.set(id, { persona: q, union: u });
        persones[id] = { ...t.persones[q], id };
        gen2[id] = gen[q];
        return id;
      });
      unions[u] = { ...t.unions[u], parella };
    }
    fila = amunt;
  }
  return repetides.size ? { t: { ...t, unions, persones }, gen: gen2, repetides } : { t, gen, repetides };
}

/** Una branca és «gran» si té almenys tantes persones i aquesta part de l'arbre. */
const BRANCA_MIN = 60, BRANCA_PART = 0.7;

/**
 * Branca gran: l'avantpassat Z (mai l'arrel) que té a sobre seu gairebé tot l'arbre. Es busca pujant sempre pel
 * progenitor amb més gent. `gent`: tothom que hi ha per sobre de Z i els seus germans, amb els seus descendents.
 */
function brancaGran(t: Tree, arrel: string): { z: string; cami: string[]; gent: Set<string> } | undefined {
  const idx = indexTree(t);
  const total = Object.keys(t.persones).length;
  const gentDe = (z: string) => {
    const out = new Set<string>();
    const amunt = (id: string, primer: boolean) => {
      if (out.has(id)) return;
      if (!primer) out.add(id);
      const u = idx.origen.get(id);
      if (!u) return;
      for (const k of t.unions[u].fills) if (k !== id && k !== z) avall(k);
      for (const q of t.unions[u].parella) if (t.persones[q]) amunt(q, false);
    };
    const avall = (id: string) => {
      if (out.has(id) || id === z) return;
      out.add(id);
      for (const v of idx.unionsDe.get(id) ?? []) {
        for (const q of t.unions[v].parella) if (!idx.origen.has(q)) out.add(q);
        for (const k of t.unions[v].fills) avall(k);
      }
    };
    amunt(z, true);
    return out;
  };
  let trobada: { z: string; cami: string[]; gent: Set<string> } | undefined;
  const cami = [arrel];
  for (;;) {
    const u = idx.origen.get(cami[cami.length - 1]);
    const ps = u ? t.unions[u].parella.filter((q) => t.persones[q]) : [];
    if (!ps.length) return trobada;
    const cand = ps.map((z) => ({ z, gent: gentDe(z) })).sort((a, b) => b.gent.size - a.gent.size)[0];
    if (cand.gent.size < BRANCA_MIN || cand.gent.size < BRANCA_PART * total) return trobada;
    cami.push(cand.z);
    // cal que l'arbre de la resta tingui sentit: la branca penja d'una parella
    if (ps.length === 2) trobada = { z: cand.z, cami: [...cami], gent: cand.gent };
  }
}

/**
 * La branca gran creix cap a la dreta des de Z: cada parella té al costat esquerre la família més petita (així
 * els cònjuges queden a prop) i tot es col·loca per contorns, de manera que cap línia no se'n creua cap altra.
 */
function dibuixaBranca(c: Ctx, z: string): Shape {
  const { idx, t, o } = c;
  const d = o.fitxaW + o.sepParella;
  const pes = new Map<string, number>();
  const pesDe = (id: string): number => {
    let n = pes.get(id);
    if (n === undefined) {
      const u = idx.origen.get(id);
      n = u ? t.unions[u].fills.length + t.unions[u].parella.reduce((a, q) => a + (t.persones[q] ? pesDe(q) : 0), 0) : 1;
      pes.set(id, n);
    }
    return n;
  };
  const puja = (id: string): Shape => {
    c.placed.add(id);
    c.bloc[id] = id;
    const base = new Shape();
    addCard(c, base, id, 0);
    const u = idx.origen.get(id);
    if (!u) return base;
    c.expanded.add(u);
    const germans = t.unions[u].fills.filter((k) => k !== id && !c.placed.has(k)).map((k) => descTree(c, k, 1, id));
    const fila = row([base, ...germans], o.sepGermans, o.sepBarres, c.avisos, `germans de ${fullName(t, id)}`);
    const xs = t.unions[u].fills.map((k) => fila.px.get(k)).filter((x): x is number => x !== undefined);
    const ps = orderedParents(c, u).filter((q) => t.persones[q]).sort((a, b) => pesDe(a) - pesDe(b));
    if (!ps.length) return fila;
    const r = c.gen[ps[0]];
    const out = new Shape().absorb(fila);
    // el primer progenitor, mitja parella a l'esquerra de la persona: la unió cau just a sobre seu
    const A = puja(ps[0]);
    const x0 = ps.length === 2 ? -d / 2 : 0;
    const dA = Math.max(x0 - A.px.get(ps[0])!, sep(new Shape(), A, 0, 0));
    out.absorb(A.shift(dA));
    out.ux.set(u, 0);
    let dreta = 0;
    if (ps.length === 2) {
      const B = puja(ps[1]);
      const min = sep(A, B, o.sepBlocs, o.sepBarres);
      const dB = Math.max(d / 2 - B.px.get(ps[1])!, min);
      out.absorb(B.shift(dB));
      dreta = out.px.get(ps[1])!;
    }
    out.extend(2 * r + 1, Math.min(x0, ...xs), Math.max(dreta, ...xs));
    return out;
  };
  return puja(z);
}

export function layoutColumnBlocks(t: Tree, gen: Record<string, number>, opts: Partial<LayoutOptions> = {}, fixades: Fixades = {}): LayoutResult {
  const arrel = opts.arrel ?? (t as Tree & { arrel?: string }).arrel ?? t.ordre[0];
  if (!t.persones[arrel]) return columnaIBlocs(t, gen, opts, fixades);
  const d = desdobla(t, gen, arrel);
  const g = Object.keys(fixades).length ? undefined : brancaGran(d.t, arrel);
  if (!d.repetides.size && !g) return columnaIBlocs(t, gen, opts, fixades);
  const r = g ? ambBranca(d.t, d.gen, { ...opts, arrel }, g) : columnaIBlocs(d.t, d.gen, { ...opts, arrel }, fixades);
  for (const [id, { persona, union }] of d.repetides) {
    const p = r.layout.persones[id];
    if (!p) continue;
    r.portals.push({ id, persona, union, x: p.x, y: p.y });
    delete r.layout.persones[id];
    delete r.bloc[id];
  }
  r.columna = r.columna.filter((id) => !d.repetides.has(id));
  return r;
}

/** El nucli (tot menys la branca gran) amb el motor de sempre, i la branca gran a la seva dreta. */
function ambBranca(t: Tree, gen: Record<string, number>, opts: Partial<LayoutOptions>, g: { z: string; cami: string[]; gent: Set<string> }): LayoutResult {
  const o: LayoutOptions = { ...DEFAULT_LAYOUT, ...opts };
  const idx = indexTree(t);
  const fora = (id: string) => g.gent.has(id);
  const uZ = idx.origen.get(g.z)!;
  const nucli: Tree = {
    ...t,
    persones: Object.fromEntries(Object.entries(t.persones).filter(([id]) => !fora(id))),
    ordre: t.ordre.filter((id) => !fora(id)),
    unions: Object.fromEntries(Object.entries(t.unions).filter(([id, u]) => id !== uZ && !u.parella.some(fora) && !u.fills.some(fora))),
  };
  // de l'arrel fins a Z, sempre a la dreta de la seva parella: Z queda a l'extrem
  const fixes: Record<string, boolean> = { ...opts.decisions?.fixes };
  const regla = { t, o, dec: { girades: [], costats: {} } } as unknown as Ctx;
  g.cami.slice(1).forEach((q, i) => {
    const u = idx.origen.get(g.cami[i])!;
    if (t.unions[u].parella.length === 2) fixes[u] = orderedParents(regla, u)[0] === q;
  });
  const decisions = opts.decisions && { ...opts.decisions, fixes };
  // sense decisions desades, l'optimitzador ha de poder triar la resta: només es passen les orientacions
  const r = columnaIBlocs(nucli, gen, { ...opts, decisions: decisions ?? ({ costats: {}, fixes } as unknown as Decisions) });
  const { fixes: _, ...dec } = r.decisions;
  r.decisions = opts.decisions?.fixes ? { ...dec, fixes: opts.decisions.fixes } : dec;

  const c: Ctx = { t, idx, gen, o, fix: {}, dec: { girades: [], costats: {} }, columna: new Set(), colUnion: new Map(), expanded: new Set(), placed: new Set(Object.keys(nucli.persones)), bloc: {}, avisos: r.avisos, portals: new Map(), jumps: [], arrel: g.z };
  c.placed.delete(g.z);
  const b = dibuixaBranca(c, g.z);
  // contorn del nucli, per no tocar-lo: si cal, Z i la branca es desplacen cap a la dreta
  const w = o.fitxaW / 2;
  const cn = new Shape();
  for (const [id, p] of [...Object.entries(r.layout.persones), ...r.portals.map((p) => [p.persona, p] as const)]) if (id !== g.z) cn.extend(2 * gen[id], p.x - w, p.x + w);
  for (const [u, p] of Object.entries(r.layout.unions)) {
    const un = nucli.unions[u];
    const cap = un.parella.find((q) => r.layout.persones[q]);
    if (!cap || un.parella.includes(g.z)) continue;
    const xs = [p.x, ...[...un.parella, ...un.fills].map((q) => r.layout.persones[q]?.x).filter((x): x is number => x !== undefined)];
    cn.extend(2 * gen[cap] + 1, Math.min(...xs), Math.max(...xs));
  }
  const pz = r.layout.persones[g.z];
  const dx = Math.max(pz.x - b.px.get(g.z)!, sep(cn, b, o.sepBlocs, o.sepBarres));
  b.shift(dx);
  const y0 = pz.y - gen[g.z] * o.altFila;
  const yBarra = o.fitxaH / 2 + 6 + 0.45 * (o.altFila - o.fitxaH - 12);
  const a2 = (x: number) => Math.round(x * 100) / 100;
  for (const [id, x] of b.px) r.layout.persones[id] = { x: a2(x), y: y0 + gen[id] * o.altFila };
  for (const [u, x] of b.ux) {
    const cap = t.unions[u].parella.find((q) => b.px.has(q))!;
    r.layout.unions[u] = { x: a2(x), y: y0 + gen[cap] * o.altFila + yBarra };
  }
  for (const [id, p] of b.ghosts) r.portals.push({ id, persona: p.persona, union: p.union, x: a2(p.x), y: y0 + gen[t.unions[p.union].parella.find((q) => q !== p.persona)!] * o.altFila });
  // la unió de Z baixa recta cap als seus fills, i els germans de la parella que «saltaven» Z ja no passen per sobre de ningú
  for (const u of idx.unionsDe.get(g.z) ?? []) {
    const ps = t.unions[u].parella.map((q) => r.layout.persones[q]?.x).filter((x): x is number => x !== undefined);
    if (ps.length !== 2 || !r.layout.unions[u]) continue;
    const xs = t.unions[u].fills.map((k) => r.layout.persones[k]?.x).filter((x): x is number => x !== undefined);
    const centre = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : (ps[0] + ps[1]) / 2;
    const marge = Math.min(o.fitxaW / 4, Math.abs(ps[0] - ps[1]) / 2);
    r.layout.unions[u].x = a2(Math.max(Math.min(...ps) + marge, Math.min(Math.max(...ps) - marge, centre)));
    for (const q of t.unions[u].parella) {
      const uq = r.layout.unions[idx.origen.get(q) ?? ''] as (UnionPoint | undefined);
      if (uq && q !== g.z) delete uq.sy;
    }
  }
  Object.assign(r.bloc, c.bloc);
  const col = columnOf(t, idx, r.arrel);
  r.columna = [...col.columna];
  r.unionsColumna = col.unions;
  return r;
}

function columnaIBlocs(t: Tree, gen: Record<string, number>, opts: Partial<LayoutOptions> = {}, fixades: Fixades = {}): LayoutResult {
  const o: LayoutOptions = { ...DEFAULT_LAYOUT, ...opts };
  const arrel = o.arrel ?? (t as Tree & { arrel?: string }).arrel ?? t.ordre[0];
  if (!t.persones[arrel]) throw new Error(`arrel desconeguda: ${arrel}`);
  const idx = indexTree(t);
  const root = capDeColumna(t, idx, arrel);
  const col = columnOf(t, idx, root);
  const fixes = o.decisions?.fixes;
  const w = o.forastersPerEncreuament ? 1 / o.forastersPerEncreuament : 0;
  const nova = (girades: string[], costats: Record<string, Side>): Decisions => ({ girades, costats, ...(fixes ? { fixes } : {}) });
  let dec: Decisions = nova(ambFixes(o.decisions?.girades ?? [], fixes), { ...(o.decisions?.costats ?? {}) });
  const forced = new Set(Object.keys(o.decisions?.costats ?? {}));
  dec.costats = { ...policySides(t, idx, col, gen, o, dec, root), ...(o.decisions?.costats ?? {}) };
  let best = evaluate(t, gen, o, fixades, dec, root, arrel);
  let evals = 1;
  const candidates: { dec: Decisions; ev: ReturnType<typeof evaluate> }[] = [];
  if (o.optimitzar && !o.decisions?.girades) {
    const flipVars = col.unions.filter((u) => t.unions[u].parella.length === 2 && fixes?.[u] === undefined);
    const sv = sideVars(t, idx, col, root);
    const sibsOf = (p: string) => (t.unions[idx.origen.get(p) ?? '']?.fills ?? []).filter((s) => s !== p);
    const hasKids = (s: string) => (idx.unionsDe.get(s) ?? []).some((u) => t.unions[u].fills.length);
    const canShort = (z: string) => z !== root && t.unions[col.colUnion.get(z)!].parella.length === 2;
    const search = (start: Decisions) => {
      let cur = start;
      let curEv = evaluate(t, gen, o, fixades, cur, root, arrel);
      evals++;
      const tryDec = (trial: Decisions) => {
        const ev = evaluate(t, gen, o, fixades, trial, root, arrel);
        evals++;
        if (better(ev.cost, curEv.cost, w)) {
          cur = trial;
          curEv = ev;
          return true;
        }
        return false;
      };
      for (let pass = 0; pass < 8; pass++) {
        let improved = false;
        for (const u of flipVars) {
          const girades = cur.girades.includes(u) ? cur.girades.filter((x) => x !== u) : [...cur.girades, u];
          const base = nova(girades, { ...cur.costats });
          const ps = new Set(t.unions[u].parella);
          for (const p of ps) for (const s of sibsOf(p)) if (!forced.has(s)) delete base.costats[s];
          base.costats = { ...policySides(t, idx, col, gen, o, base, root, ps), ...base.costats };
          if (tryDec(base)) { improved = true; continue; }
          // girar i fer saltar els germans amb fills d'un dels dos cònjuges
          for (const p of ps) {
            const j = nova(girades, { ...base.costats });
            for (const s of sibsOf(p)) if (!forced.has(s) && hasKids(s)) j.costats[s] = 2;
            if (tryDec(j)) { improved = true; break; }
            const j3 = nova(girades, { ...j.costats });
            for (const s of sibsOf(p)) if (!forced.has(s) && hasKids(s)) j3.costats[s] = 3;
            if (tryDec(j3)) { improved = true; break; }
          }
        }
        // moviment en grup: tots els germans amb fills d'una persona de la columna al mateix costat
        for (const z of col.columna) {
          if (z === root) continue;
          const ss = sibsOf(z).filter((s) => !forced.has(s) && hasKids(s));
          if (ss.length < 2) continue;
          for (const v of (canShort(z) ? [-1, 1, 2, 3] : [-1, 1, 2]) as Side[]) {
            if (ss.every((s) => cur.costats[s] === v)) continue;
            const cs2 = { ...cur.costats };
            for (const s of ss) cs2[s] = v;
            if (tryDec(nova(cur.girades, cs2))) improved = true;
          }
        }
        for (const { sib, z } of sv) {
          if (forced.has(sib)) continue;
          for (const v of (z === root ? [-1, 1] : canShort(z) ? [-1, 1, 2, 3] : [-1, 1, 2]) as Side[]) {
            if ((cur.costats[sib] ?? 0) === v) continue;
            if (tryDec(nova(cur.girades, { ...cur.costats, [sib]: v }))) improved = true;
          }
        }
        if (!improved) break;
      }
      return { cur, curEv };
    };
    const first = search(dec);
    dec = first.cur;
    best = first.curEv;
    candidates.push({ dec: first.cur, ev: first.curEv });
    // reinicis amb llavor fixa (resultat reproduïble)
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let k = 0; k < (o.reinicis ?? 4); k++) {
      const start = nova(ambFixes(flipVars.filter(() => rnd() < 0.5), fixes), {});
      start.costats = { ...policySides(t, idx, col, gen, o, start, root), ...start.costats };
      const r2 = search(start);
      candidates.push({ dec: r2.cur, ev: r2.curEv });
      if (better(r2.curEv.cost, best.cost, w)) {
        best = r2.curEv;
        dec = r2.cur;
      }
    }
  }
  const toLayout = (bb: Built) => {
    const c = bb.ctx;
    let dx = bb.shape.pin ? 0 : -(bb.shape.px.get(arrel) ?? 0);
    if (!bb.shape.pin && o.anterior) {
      // desplaçament més freqüent respecte de la disposició anterior
      const count = new Map<number, number[]>();
      for (const [id, x] of bb.shape.px) {
        const p = o.anterior.persones[id];
        if (!p) continue;
        const k = Math.round(p.x - x);
        count.set(k, [...(count.get(k) ?? []), p.x - x]);
      }
      const top = [...count.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0])[0];
      if (top) dx = top[1].reduce((a, v) => a + v, 0) / top[1].length;
    }
    const yOf = (id: string) => fixades[id]?.y ?? gen[id] * o.altFila;
    const lay: Layout = { nom: 'D', arbre: t.id, font: `motor columna + blocs (arrel ${fullName(t, arrel)})`, persones: {}, unions: {} };
    for (const [id, x] of bb.shape.px) lay.persones[id] = { x: Math.round((x + dx) * 100) / 100, y: yOf(id) };
    const lo = o.fitxaH / 2 + 6;
    const portals: Portal[] = [];
    for (const [gid, g] of bb.shape.ghosts) {
      const real = c.t.unions[g.union].parella.find((q) => q !== g.persona)!;
      portals.push({ id: gid, persona: g.persona, union: g.union, x: g.x + dx, y: yOf(real) });
    }
    const colU = new Set(col.unions);
    const jumpU = new Set(c.jumps.map((j) => idx.origen.get(j.z)!));
    for (const [u, x] of bb.shape.ux) {
      const sp = t.unions[u].parella.filter((p) => lay.persones[p]);
      const ry = sp.length ? Math.max(...sp.map((p) => lay.persones[p].y)) : undefined;
      if (ry === undefined) continue;
      // la barra de les parelles de la columna va per sota de les de dins (carril inferior)
      const uy = ry + lo + (colU.has(u) ? 0.45 * (o.altFila - o.fitxaH - 12) : 0);
      const pt: UnionPoint = { x: Math.round((x + dx) * 100) / 100, y: uy };
      // barra de germans d'un salt: just per sota de la barra de parella, per sobre de les que travessa
      if (jumpU.has(u)) pt.sy = uy + 7;
      lay.unions[u] = pt;
    }
    return { lay, portals };
  };
  // tria final pels encreuaments reals del traçat entre els millors candidats
  const realCross = (bb: Built) => {
    const { lay, portals } = toLayout(bb);
    const rt = treeForRouting(t, { layout: lay, portals } as LayoutResult);
    const ro = routeLayout(rt.tree, rt.layout, { cardW: o.fitxaW, cardH: o.fitxaH });
    return crossings(ro.segments).punts.length;
  };
  let chosen = best;
  if (candidates.length > 1) {
    let bestReal = Infinity;
    const seen = new Set<string>();
    for (const cand of candidates) {
      const key = JSON.stringify([cand.dec.girades.slice().sort(), Object.entries(cand.dec.costats).sort()]);
      if (seen.has(key)) continue;
      seen.add(key);
      const rc = realCross(cand.ev.b);
      cand.ev.cost.encreuamentsReals = rc;
      const nota = rc + w * cand.ev.cost.forasters;
      if (nota < bestReal - 1e-9 || (nota < bestReal + 1e-9 && better(cand.ev.cost, chosen.cost, w))) {
        bestReal = nota;
        chosen = cand.ev;
        dec = cand.dec;
      }
    }
  }
  const finalize = (bb: Built) => {
    const cc = bb.ctx;
    let { lay, portals } = toLayout(bb);
    if (o.compactar !== false) {
      const rt = treeForRouting(t, { layout: lay, portals } as LayoutResult);
      const fixX: Record<string, number> = {};
      for (const [id, f] of Object.entries(fixades)) fixX[id] = f.x;
      const ancora: Record<string, number> | undefined = o.anterior ? Object.fromEntries(Object.entries(o.anterior.persones).map(([k, p]) => [k, p.x])) : undefined;
      const bloc = { ...cc.bloc };
      for (const g of portals) bloc[g.id] = cc.bloc[g.persona];
      const cr = compactLayout(rt.tree, rt.layout, { ...o, bloc, centre: arrel, ancora, fixades: fixX });
      const lay2: Layout = { ...lay, persones: {}, unions: cr.layout.unions };
      for (const id of Object.keys(lay.persones)) lay2.persones[id] = cr.layout.persones[id];
      portals = portals.map((g) => ({ ...g, x: cr.layout.persones[g.id].x }));
      lay = lay2;
      cc.avisos.push(`compactació: ${cr.iteracions} iteracions, ${cr.ms} ms`);
    }
    return { lay, portals };
  };
  const moved = (l: Layout) => {
    let k = 0;
    for (const [id, p] of Object.entries(o.anterior!.persones)) if (l.persones[id] && Math.abs(l.persones[id].x - p.x) > 0.5) k++;
    return k;
  };
  let fin = finalize(chosen.b);
  // Reoptimització local (mode incremental): es tornen a decidir els costats dels germans de la columna
  // que són avantpassats d'una persona nova (p. ex. un germà sense fills que en rep un i queda atrapat a
  // l'interior). Es tria la variant amb menys encreuaments i, després, la que mou menys persones.
  if (o.anterior && o.decisions && o.optimitzar && o.reoptimitzar !== false) {
    const nous = t.ordre.filter((id) => !o.anterior!.persones[id] && gen[id] !== undefined);
    const anc = new Set<string>();
    for (const id of nous) {
      anc.add(id);
      for (const a of ancestors(t, idx, id)) anc.add(a);
    }
    const local = sideVars(t, idx, col, root).filter(({ sib }) => anc.has(sib));
    if (local.length && local.length <= 3) {
      const canShort = (z: string) => z !== root && t.unions[col.colUnion.get(z)!].parella.length === 2;
      let combos: Record<string, Side>[] = [{}];
      for (const { sib, z } of local) combos = combos.flatMap((cb) => ((z === root ? [-1, 1] : canShort(z) ? [-1, 1, 2, 3] : [-1, 1, 2]) as Side[]).map((v) => ({ ...cb, [sib]: v })));
      let bestFin = fin, bestKey = [realCross(chosen.b), moved(fin.lay)];
      for (const cb of combos) {
        const d2 = nova(dec.girades, { ...dec.costats, ...cb });
        if (Object.entries(cb).every(([k, v]) => dec.costats[k] === v)) continue;
        const ev = evaluate(t, gen, o, fixades, d2, root, arrel);
        evals++;
        if (ev.cost.encreuamentsForcats > chosen.cost.encreuamentsForcats) continue;
        const rc = realCross(ev.b);
        if (rc > bestKey[0]) continue;
        const f2 = finalize(ev.b);
        const key = [rc, moved(f2.lay)];
        if (key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) {
          bestKey = key;
          bestFin = f2;
          chosen = ev;
          dec = d2;
        }
      }
      fin = bestFin;
    }
  }
  const { b, cost } = chosen;
  const c = b.ctx;
  const { lay: layout, portals } = fin;
  const portalsNets = ajuntaRepetides(t, layout, portals);
  separaTrepitjades(t, layout, portalsNets, o.fitxaW, o.fitxaW + o.sepParella);
  // Cap enfora, la columna és sempre la de l'arrel (llinatges, colors i blocs que es pleguen).
  const col0 = root === arrel ? col : columnOf(t, idx, arrel);
  if (root !== arrel) {
    const baixa = (id: string, de: string) => {
      c.bloc[id] = col0.columna.has(id) ? id : de;
      for (const u of idx.unionsDe.get(id) ?? []) {
        for (const q of t.unions[u].parella) if (!idx.origen.has(q)) c.bloc[q] = col0.columna.has(q) ? q : de;
        for (const k of t.unions[u].fills) baixa(k, col0.columna.has(k) ? k : de);
      }
    };
    // de dalt a baix: els germans de cada persona de la columna pengen d'ella
    for (let z = root; z !== arrel; ) {
      const u = col0.colUnion.get(z)!;
      const fill = t.unions[u].fills.find((k) => col0.columna.has(k))!;
      for (const q of t.unions[u].parella) c.bloc[q] = q;
      for (const k of t.unions[u].fills) baixa(k, fill);
      z = fill;
    }
  }
  return {
    layout,
    arrel,
    columna: [...col0.columna],
    unionsColumna: col0.unions,
    bloc: c.bloc,
    decisions: dec,
    cost,
    portals: portalsNets,
    avisos: c.avisos,
    avaluacions: evals,
  };
}

/**
 * Qui ha tingut parella amb dos germans surt un cop al costat d'un i un altre, repetida, al costat de l'altre. Quan
 * són tots de costat (germà, germà, repetida, persona), no cal repetir-la: va entremig dels dos germans, i els pares
 * dels germans es tornen a centrar. Només si la segona unió no té fills i la persona no té pares a l'arbre.
 */
function ajuntaRepetides(t: Tree, lay: Layout, portals: Portal[]): Portal[] {
  const idx = indexTree(t);
  const cent = (x: number) => Math.round(x * 100) / 100;
  let queden = portals;
  for (const g of portals) {
    const altraId = t.unions[g.union].parella.find((q) => q !== g.persona) ?? '';
    const seves = (idx.unionsDe.get(g.persona) ?? []).filter((u) => u !== g.union);
    if (seves.length !== 1 || t.unions[g.union].fills.length || idx.origen.has(g.persona) || (idx.unionsDe.get(altraId) ?? []).length !== 1) continue;
    const primeraId = t.unions[seves[0]].parella.find((q) => q !== g.persona) ?? '';
    const uGermans = idx.origen.get(primeraId);
    if (!uGermans || idx.origen.get(altraId) !== uGermans) continue;
    const [primera, altra, real] = [lay.persones[primeraId], lay.persones[altraId], lay.persones[g.persona]];
    if (!primera || !altra || !real || [altra, g, real].some((p) => p.y !== primera.y)) continue;
    const ordre = [primera, altra, g, real].map((p) => p.x);
    const creix = ordre[0] < ordre[3];
    const [lo, hi] = [Math.min(...ordre), Math.max(...ordre)];
    if (ordre.some((x, i) => i > 0 && x > ordre[i - 1] !== creix)) continue;
    if ([...Object.values(lay.persones), ...queden].filter((p) => p.y === g.y && p.x >= lo - 0.5 && p.x <= hi + 0.5).length !== 4) continue;
    const pas = altra.x - primera.x;
    [primera.x, real.x, altra.x] = [ordre[1], ordre[2], ordre[3]];
    if (lay.unions[seves[0]]) lay.unions[seves[0]].x = cent((primera.x + real.x) / 2);
    if (lay.unions[g.union]) lay.unions[g.union].x = cent((real.x + altra.x) / 2);
    queden = queden.filter((q) => q !== g);
    // els pares dels dos germans, si no tenen ningú més a sobre ni al costat, al mig dels fills
    const pares = t.unions[uGermans].parella.filter((q) => lay.persones[q]);
    const xs = t.unions[uGermans].fills.map((k) => lay.persones[k]?.x).filter((x): x is number => x !== undefined);
    const mou = (Math.min(...xs) + Math.max(...xs)) / 2 - (lay.unions[uGermans]?.x ?? 0);
    const sols = pares.every((q) => !idx.origen.has(q) && idx.unionsDe.get(q)!.length === 1);
    const xocs = pares.some((q) => [...Object.entries(lay.persones), ...queden.map((p) => [p.id, p] as const)].some(([id, p]) => !pares.includes(id) && p.y === lay.persones[q].y && Math.abs(p.x - lay.persones[q].x - mou) < Math.abs(pas)));
    if (sols && !xocs && lay.unions[uGermans]) {
      for (const q of pares) lay.persones[q].x = cent(lay.persones[q].x + mou);
      lay.unions[uGermans].x = cent(lay.unions[uGermans].x + mou);
    }
  }
  return queden;
}

/**
 * Última passada: cap fitxa a sobre d'una altra. Amb avantpassats comuns (cosins casats entre ells) la mateixa
 * família entra a la columna per dos costats i la compactació pot rebre restriccions que es contradiuen. Només es
 * toquen les files amb fitxes trepitjades: es conserva l'ordre i cada una es mou tan poc com es pot.
 */
function separaTrepitjades(t: Tree, lay: Layout, portals: Portal[], ample: number, sep: number) {
  const files = new Map<number, { x: number; y: number; id: string }[]>();
  const punts = [...Object.entries(lay.persones).map(([id, p]) => ({ id, p })), ...portals.map((p) => ({ id: p.id, p }))];
  for (const { id, p } of punts) files.set(p.y, [...(files.get(p.y) ?? []), { id, x: p.x, y: p.y }]);
  const mogudes = new Map<string, number>();
  for (const fila of files.values()) {
    fila.sort((a, b) => a.x - b.x || a.id.localeCompare(b.id));
    if (!fila.some((f, i) => i > 0 && f.x - fila[i - 1].x < ample - 0.5)) continue;
    // regressió isotònica sobre x − i·sep: el moviment total mínim que deixa «sep» entre veïnes
    const grups: { n: number; suma: number }[] = [];
    fila.forEach((f, i) => {
      grups.push({ n: 1, suma: f.x - i * sep });
      while (grups.length > 1 && grups[grups.length - 2].suma / grups[grups.length - 2].n > grups[grups.length - 1].suma / grups[grups.length - 1].n) {
        const g = grups.pop()!;
        grups[grups.length - 1].n += g.n;
        grups[grups.length - 1].suma += g.suma;
      }
    });
    let i = 0;
    for (const g of grups) for (let k = 0; k < g.n; k++, i++) {
      const x = Math.round((g.suma / g.n + i * sep) * 100) / 100;
      if (Math.abs(x - fila[i].x) > 0.01) mogudes.set(fila[i].id, x);
    }
  }
  if (!mogudes.size) return;
  for (const { id, p } of punts) if (mogudes.has(id)) p.x = mogudes.get(id)!;
  const portal = new Map(portals.map((g) => [`${g.union}|${g.persona}`, g]));
  for (const [u, pt] of Object.entries(lay.unions)) {
    const ps = t.unions[u].parella.map((q) => portal.get(`${u}|${q}`) ?? { ...lay.persones[q], id: q }).filter((q) => q.x !== undefined);
    if (ps.length === 2 && ps.some((q) => mogudes.has(q.id))) pt.x = Math.round(((ps[0].x + ps[1].x) / 2) * 100) / 100;
  }
}

/** Arbre per al traçat: les unions amb portal fan servir la fitxa fantasma en lloc de la persona real. */
export function treeForRouting(t: Tree, r: LayoutResult): { tree: Tree; layout: Layout } {
  if (!r.portals.length) return { tree: t, layout: r.layout };
  const tree: Tree = { ...t, persones: { ...t.persones }, unions: { ...t.unions } };
  const layout: Layout = { ...r.layout, persones: { ...r.layout.persones } };
  for (const g of r.portals) {
    tree.persones[g.id] = { ...t.persones[g.persona], id: g.id };
    const u = t.unions[g.union];
    tree.unions[g.union] = { ...u, parella: u.parella.map((q) => (q === g.persona ? g.id : q)) };
    layout.persones[g.id] = { x: g.x, y: g.y };
  }
  return { tree, layout };
}

/** Alias curt: layout(tree, opcions, fixades). */
export function layout(t: Tree & { generacio: Record<string, number> }, opts: Partial<LayoutOptions> = {}, fixades: Fixades = {}): LayoutResult {
  return layoutColumnBlocks(t, t.generacio, opts, fixades);
}
