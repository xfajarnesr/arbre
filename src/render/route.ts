// Traçat ortogonal estil GenoPro per a QUALSEVOL conjunt de posicions (alineades per files o no).
//
// Per a cada unió:
//   1. cada cònjuge baixa des de la vora inferior de la seva fitxa fins a la barra de parella (horitzontal);
//   2. des del punt de la unió (ux) es baixa fins a la barra de germans;
//   3. de la barra de germans es baixa fins a la vora superior de cada fill.
// Les barres horitzontals que comparteixen franja es reparteixen en carrils (coloració d'intervals)
// i cap línia travessa una fitxa: els trams verticals que en trobarien una la voregen per un costat.
// Coordenades: y cap avall; la posició de cada persona és el centre de la seva fitxa.
import type { Layout, Point, Tree } from '../model/types';

export interface RouteOptions {
  cardW: number;
  cardH: number;
  /** Separació mínima entre una línia i una fitxa (i entre barra de parella i barra de germans). */
  marge: number;
  /** Separació mínima entre dues barres horitzontals que se solapen en x. */
  carril: number;
  /** Separació màxima entre carrils quan hi ha espai de sobres. */
  maxPasCarril: number;
}

export const DEFAULT_ROUTE: RouteOptions = { cardW: 60, cardH: 40, marge: 6, carril: 6, maxPasCarril: 12 };

/** Punt d'unió amb, opcionalment, l'alçada preferida de la barra de germans (sy). */
export interface UnionPoint extends Point {
  sy?: number;
}

export interface Card {
  id: string;
  /** Centre. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 'barra': barra de germans d'una unió sense pares a l'arbre (no és la connexió de ningú en concret). */
export type LinkKind = 'conjuge' | 'fill' | 'barra';

/** Connexió completa d'una persona amb una unió (de la fitxa del cònjuge al punt d'unió, o del punt d'unió al fill). */
export interface Link {
  union: string;
  persona: string;
  tipus: LinkKind;
  punts: Point[];
}

/** Tram horitzontal o vertical, normalitzat (x1 ≤ x2, y1 ≤ y2), ja fusionat dins de cada unió. */
export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  union: string;
  /** Si el tram és la cama d'un cònjuge (per no comptar com a superposició les cames d'una persona amb diverses unions). */
  persona?: string;
}

export interface Bar {
  union: string;
  tipus: 'parella' | 'germans';
  x1: number;
  x2: number;
  y: number;
  /** Franja vertical permesa. */
  lo: number;
  hi: number;
  /** Carril dins del seu grup de barres en conflicte, i nombre de carrils del grup. */
  carril: number;
  carrils: number;
}

export interface Routing {
  opts: RouteOptions;
  cards: Record<string, Card>;
  links: Link[];
  segments: Segment[];
  bars: Bar[];
  avisos: string[];
}

const EPS = 1e-6;
const top = (c: Card) => c.y - c.h / 2;
const bottom = (c: Card) => c.y + c.h / 2;
const left = (c: Card) => c.x - c.w / 2;
const right = (c: Card) => c.x + c.w / 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;

// ---------------------------------------------------------------------------------------------
// Coloració d'intervals

export interface Interval {
  x1: number;
  x2: number;
}

/**
 * Assigna un carril a cada interval de manera que dos intervals del mateix carril quedin separats
 * almenys `gap`. Primer encaix per l'extrem esquerre: és òptim en grafs d'intervals
 * (fa servir tants carrils com el màxim d'intervals que se solapen en un punt).
 */
export function colorIntervals(intervals: Interval[], gap = 0): number[] {
  const order = intervals.map((_, i) => i).sort((a, b) => intervals[a].x1 - intervals[b].x1 || intervals[a].x2 - intervals[b].x2);
  const laneEnd: number[] = [];
  const lane = new Array<number>(intervals.length);
  for (const i of order) {
    const { x1, x2 } = intervals[i];
    let k = laneEnd.findIndex((end) => x1 >= end + gap);
    if (k < 0) {
      k = laneEnd.length;
      laneEnd.push(-Infinity);
    }
    lane[i] = k;
    laneEnd[k] = Math.max(laneEnd[k], x2);
  }
  return lane;
}

// ---------------------------------------------------------------------------------------------
// Obstacles

/** La barra horitzontal (y, x1..x2) passa per la fitxa o massa a prop (clear) en vertical. */
function hHits(y: number, x1: number, x2: number, c: Card, clear: number): boolean {
  return y > top(c) - clear + EPS && y < bottom(c) + clear - EPS && x2 > left(c) - 1 && x1 < right(c) + 1;
}

/** El tram vertical (x, ya..yb) travessa la fitxa (amb un petit marge lateral). */
function vHits(x: number, ya: number, yb: number, c: Card, clear = 2): boolean {
  const lo = Math.min(ya, yb), hi = Math.max(ya, yb);
  return x > left(c) - clear && x < right(c) + clear && hi > top(c) + EPS && lo < bottom(c) - EPS;
}

/**
 * Tram vertical de (x, ya) a (x, yb) que vorejar les fitxes que trobaria pel camí.
 * Cada fitxa (o grup de fitxes contigües) es rodeja pel costat més proper i es torna a la mateixa x.
 */
function routeV(x: number, ya: number, yb: number, cards: Card[], exclude: Set<string>, o: RouteOptions, avisos: string[], ctx: string): Point[] {
  const pts: Point[] = [{ x, y: ya }];
  if (Math.abs(yb - ya) < EPS) return pts;
  const dir = yb > ya ? 1 : -1;
  let cur = ya;
  const m = o.marge;
  for (let iter = 0; iter < 100; iter++) {
    const blocking = cards.filter((c) => !exclude.has(c.id) && vHits(x, cur, yb, c));
    if (!blocking.length) break;
    const first = blocking.sort((a, b) => (dir > 0 ? top(a) - top(b) : bottom(b) - bottom(a)))[0];
    // Grup de fitxes que formen una sola paret a l'altura de la primera
    let L = left(first), R = right(first), T = top(first), B = bottom(first);
    for (let grew = true; grew; ) {
      grew = false;
      for (const c of cards) {
        if (exclude.has(c.id)) continue;
        if (left(c) >= L && right(c) <= R && top(c) >= T && bottom(c) <= B) continue;
        const nearX = right(c) > L - 2 * m && left(c) < R + 2 * m;
        const nearY = bottom(c) > T - m && top(c) < B + m;
        if (nearX && nearY) {
          L = Math.min(L, left(c));
          R = Math.max(R, right(c));
          T = Math.min(T, top(c));
          B = Math.max(B, bottom(c));
          grew = true;
        }
      }
    }
    const xl = L - m, xr = R + m;
    const xs = Math.abs(x - xl) <= Math.abs(xr - x) ? xl : xr;
    let entry = dir > 0 ? T - m : B + m;
    let exit = dir > 0 ? B + m : T - m;
    if ((entry - cur) * dir < 0) entry = cur;
    if ((yb - exit) * dir < 0) {
      avisos.push(`${ctx}: la línia acaba massa a prop d'una fitxa i no la pot vorejar del tot`);
      exit = yb;
    }
    pts.push({ x, y: entry }, { x: xs, y: entry }, { x: xs, y: exit }, { x, y: exit });
    cur = exit;
    if ((yb - cur) * dir <= EPS) break;
  }
  pts.push({ x, y: yb });
  return pts;
}

/** Treu punts repetits i punts intermedis alineats. */
export function simplify(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (q && Math.abs(q.x - p.x) < EPS && Math.abs(q.y - p.y) < EPS) continue;
    out.push({ x: p.x, y: p.y });
    while (out.length >= 3) {
      const [a, b, c] = out.slice(-3);
      const colX = Math.abs(a.x - b.x) < EPS && Math.abs(b.x - c.x) < EPS;
      const colY = Math.abs(a.y - b.y) < EPS && Math.abs(b.y - c.y) < EPS;
      // només si b està entre a i c (si la línia torna enrere, el colze es manté)
      const between = colX ? (b.y - a.y) * (c.y - b.y) >= 0 : (b.x - a.x) * (c.x - b.x) >= 0;
      if ((colX || colY) && between) out.splice(out.length - 2, 1);
      else break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Carrils

interface BarReq {
  union: string;
  tipus: Bar['tipus'];
  x1: number;
  x2: number;
  lo: number;
  hi: number;
  pref: number;
}

const xConflict = (a: { x1: number; x2: number }, b: { x1: number; x2: number }, gap: number) => a.x1 < b.x2 + gap && b.x1 < a.x2 + gap;

function placeBars(reqs: BarReq[], placed: Bar[], cards: Card[], o: RouteOptions, avisos: string[]): Bar[] {
  // Components de barres en conflicte (se solapen en x i les seves franges permeses també)
  const parent = reqs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const sorted = reqs.map((_, i) => i).sort((a, b) => reqs[a].x1 - reqs[b].x1);
  for (let ii = 0; ii < sorted.length; ii++) {
    const a = reqs[sorted[ii]];
    for (let jj = ii + 1; jj < sorted.length; jj++) {
      const b = reqs[sorted[jj]];
      if (b.x1 >= a.x2 + o.carril) break;
      if (xConflict(a, b, o.carril) && a.lo <= b.hi && b.lo <= a.hi) parent[find(sorted[ii])] = find(sorted[jj]);
    }
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < reqs.length; i++) groups.set(find(i), [...(groups.get(find(i)) ?? []), i]);

  const out: Bar[] = new Array(reqs.length);
  for (const members of [...groups.values()].sort((a, b) => reqs[a[0]].x1 - reqs[b[0]].x1)) {
    const lanes = colorIntervals(members.map((i) => reqs[i]), o.carril);
    const K = Math.max(...lanes) + 1;
    // Carrils ordenats per l'alçada preferida mitjana (empat: ordre de coloració)
    const prefOf = (k: number) => mean(members.filter((_, j) => lanes[j] === k).map((i) => reqs[i].pref));
    const laneOrder = [...Array(K).keys()].sort((a, b) => prefOf(a) - prefOf(b) || a - b);
    const rank = new Map(laneOrder.map((k, r) => [k, r]));
    const bandLo = Math.max(...members.map((i) => reqs[i].lo));
    const bandHi = Math.min(...members.map((i) => reqs[i].hi));
    const fits = K > 1 && bandHi - bandLo >= (K - 1) * o.carril - EPS;
    let step = 0, center = 0;
    if (fits) {
      step = Math.min(o.maxPasCarril, (bandHi - bandLo) / (K - 1));
      const half = (step * (K - 1)) / 2;
      center = clamp(mean(members.map((i) => reqs[i].pref)), bandLo + half, bandHi - half);
    }
    members.forEach((i, j) => {
      const r = reqs[i];
      const k = rank.get(lanes[j])!;
      const y = fits ? center + (k - (K - 1) / 2) * step : clamp(r.pref, r.lo, r.hi);
      out[i] = { union: r.union, tipus: r.tipus, x1: r.x1, x2: r.x2, y, lo: r.lo, hi: r.hi, carril: k, carrils: K };
    });
  }

  // Revisió: cap barra massa a prop d'una altra que se li solapi, ni dins d'una fitxa
  const done: Bar[] = [...placed];
  const collides = (b: Bar, y: number) =>
    done.some((d) => d.union !== b.union && xConflict(b, d, o.carril) && Math.abs(d.y - y) < o.carril - EPS) ||
    cards.some((c) => hHits(y, b.x1, b.x2, c, o.marge));
  const order = out.map((_, i) => i).sort((a, b) => out[a].y - out[b].y || out[a].x1 - out[b].x1);
  for (const i of order) {
    const b = out[i];
    if (collides(b, b.y)) {
      let best: number | undefined;
      for (let d = 1; d <= Math.ceil(b.hi - b.lo) + 1 && best === undefined; d++)
        for (const y of [b.y - d, b.y + d]) if (y >= b.lo - EPS && y <= b.hi + EPS && !collides(b, y)) { best = y; break; }
      if (best !== undefined) b.y = best;
      else avisos.push(`unió ${b.union}: la barra de ${b.tipus} no troba cap alçada lliure entre ${Math.round(b.lo)} i ${Math.round(b.hi)}`);
    }
    done.push(b);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Traçat complet

export function routeLayout(t: Tree, layout: Layout, opts: Partial<RouteOptions> = {}): Routing {
  const o: RouteOptions = { ...DEFAULT_ROUTE, ...opts };
  const avisos: string[] = [];
  const cards: Record<string, Card> = {};
  for (const [id, p] of Object.entries(layout.persones)) if (t.persones[id]) cards[id] = { id, x: p.x, y: p.y, w: o.cardW, h: o.cardH };
  const cardList = Object.values(cards);
  const m = o.marge;

  interface Fam {
    id: string;
    sp: Card[];
    ch: Card[];
    ux: number;
    uy?: number;
    /** Alçada preferida de la barra de germans (opcional, la dona el motor de distribució). */
    syPref?: number;
    cy?: number;
    sy?: number;
    regular: Card[];
    irregular: Card[];
  }
  const fams: Fam[] = [];
  for (const u of Object.values(t.unions)) {
    const sp = u.parella.map((p) => cards[p]).filter(Boolean);
    const ch = u.fills.map((c) => cards[c]).filter(Boolean);
    if (sp.length + ch.length < 2 || (sp.length === 0 && ch.length < 2) || (sp.length === 1 && ch.length === 0)) continue;
    const up = layout.unions[u.id];
    const ux = up?.x ?? (sp.length ? mean(sp.map((c) => c.x)) : mean(ch.map((c) => c.x)));
    fams.push({ id: u.id, sp, ch, ux, uy: up?.y, syPref: (up as UnionPoint | undefined)?.sy, regular: [], irregular: [] });
  }

  // Fase 1: barres de parella
  const coupleReqs: BarReq[] = [];
  const coupleFams: Fam[] = [];
  for (const f of fams) {
    if (!f.sp.length) continue;
    const lowBot = Math.max(...f.sp.map(bottom));
    const lo = lowBot + m;
    let hi = lo + 60;
    if (f.ch.length) {
      const gapBand = Math.min(...f.ch.map(top)) - lowBot;
      if (gapBand >= 4 * m) hi = lo + 0.45 * (gapBand - 2 * m);
    }
    const xs = [...f.sp.map((c) => c.x), f.ux];
    coupleReqs.push({ union: f.id, tipus: 'parella', x1: Math.min(...xs), x2: Math.max(...xs), lo, hi, pref: clamp(f.uy ?? lo + 30, lo, hi) });
    coupleFams.push(f);
  }
  const coupleBars = placeBars(coupleReqs, [], cardList, o, avisos);
  coupleFams.forEach((f, i) => (f.cy = coupleBars[i].y));

  // Fase 2: barres de germans
  const sibReqs: BarReq[] = [];
  const sibFams: Fam[] = [];
  for (const f of fams) {
    if (!f.ch.length) continue;
    if (f.cy !== undefined) {
      f.regular = f.ch.filter((c) => top(c) >= f.cy! + 2 * m);
      f.irregular = f.ch.filter((c) => top(c) < f.cy! + 2 * m);
    } else f.regular = f.ch;
    for (const c of f.irregular) avisos.push(`unió ${f.id}: ${c.id} queda per sobre de la barra de parella (traçat especial)`);
    if (!f.regular.length) continue;
    const minTop = Math.min(...f.regular.map(top));
    const lo = f.cy !== undefined ? f.cy + m : minTop - 60;
    const hi = minTop - m;
    const pref = f.syPref !== undefined ? clamp(f.syPref, lo, hi) : f.cy !== undefined ? (f.cy + minTop) / 2 : clamp(f.uy ?? (lo + hi) / 2, lo, hi);
    const xs = [...f.regular.map((c) => c.x), ...(f.cy !== undefined ? [f.ux] : [])];
    sibReqs.push({ union: f.id, tipus: 'germans', x1: Math.min(...xs), x2: Math.max(...xs), lo, hi, pref });
    sibFams.push(f);
  }
  const sibBars = placeBars(sibReqs, coupleBars, cardList, o, avisos);
  sibFams.forEach((f, i) => (f.sy = sibBars[i].y));

  // Enllaços
  const links: Link[] = [];
  for (const f of fams) {
    const ctx = `unió ${f.id}`;
    if (f.cy !== undefined)
      for (const s of f.sp) {
        const leg = routeV(s.x, bottom(s), f.cy, cardList, new Set([s.id]), o, avisos, ctx);
        links.push({ union: f.id, persona: s.id, tipus: 'conjuge', punts: simplify([...leg, { x: f.ux, y: f.cy }]) });
      }
    const ownIds = new Set([...f.sp, ...f.ch].map((c) => c.id));
    const descent = f.cy !== undefined && f.sy !== undefined ? routeV(f.ux, f.cy, f.sy, cardList, ownIds, o, avisos, ctx) : [];
    for (const c of f.regular) {
      const startX = f.cy !== undefined ? f.ux : c.x;
      const head = f.cy !== undefined ? descent : [{ x: startX, y: f.sy! }];
      const drop = routeV(c.x, f.sy!, top(c), cardList, new Set([c.id]), o, avisos, ctx);
      // sense pares: la barra uneix els germans; cada fill hi penja des del seu punt
      const pts = f.cy !== undefined ? [...head, { x: c.x, y: f.sy! }, ...drop] : drop;
      links.push({ union: f.id, persona: c.id, tipus: 'fill', punts: simplify(pts) });
    }
    if (f.cy === undefined && f.regular.length > 1) {
      // barra de germans sense pares
      const xs = f.regular.map((c) => c.x);
      links.push({ union: f.id, persona: f.regular[0].id, tipus: 'barra', punts: [{ x: Math.min(...xs), y: f.sy! }, { x: Math.max(...xs), y: f.sy! }] });
    }
    for (const c of f.irregular) {
      const cy = f.cy!;
      if (bottom(c) <= cy - m) {
        const up = routeV(c.x, cy, bottom(c), cardList, new Set([c.id]), o, avisos, ctx);
        links.push({ union: f.id, persona: c.id, tipus: 'fill', punts: simplify([{ x: f.ux, y: cy }, ...up]) });
      } else {
        const side = c.x >= f.ux ? left(c) : right(c);
        links.push({ union: f.id, persona: c.id, tipus: 'fill', punts: simplify([{ x: f.ux, y: cy }, { x: side, y: cy }]) });
      }
    }
  }

  return { opts: o, cards, links, segments: linksToSegments(links), bars: [...coupleBars, ...sibBars], avisos };
}

/** Converteix els enllaços en trams i fusiona els trams col·lineals que se solapen dins de cada unió. */
export function linksToSegments(links: Link[]): Segment[] {
  const groups = new Map<string, { a: number; b: number; persona?: string; union: string; h: boolean; c: number }[]>();
  for (const l of links)
    for (let i = 1; i < l.punts.length; i++) {
      const p = l.punts[i - 1], q = l.punts[i];
      const h = Math.abs(p.y - q.y) < EPS;
      const c = h ? p.y : p.x;
      const a = h ? Math.min(p.x, q.x) : Math.min(p.y, q.y);
      const b = h ? Math.max(p.x, q.x) : Math.max(p.y, q.y);
      if (b - a < EPS) continue;
      const key = `${l.union}|${h ? 'H' : 'V'}|${c.toFixed(4)}`;
      groups.set(key, [...(groups.get(key) ?? []), { a, b, persona: l.tipus === 'conjuge' ? l.persona : undefined, union: l.union, h, c }]);
    }
  const out: Segment[] = [];
  for (const items of groups.values()) {
    items.sort((x, y) => x.a - y.a);
    let cur = { ...items[0], personas: new Set([items[0].persona]) };
    const flush = () => {
      const persona = cur.personas.size === 1 ? [...cur.personas][0] : undefined;
      out.push(cur.h ? { x1: cur.a, y1: cur.c, x2: cur.b, y2: cur.c, union: cur.union, ...(persona ? { persona } : {}) } : { x1: cur.c, y1: cur.a, x2: cur.c, y2: cur.b, union: cur.union, ...(persona ? { persona } : {}) });
    };
    for (const it of items.slice(1)) {
      if (it.a <= cur.b + EPS) {
        cur.b = Math.max(cur.b, it.b);
        cur.personas.add(it.persona);
      } else {
        flush();
        cur = { ...it, personas: new Set([it.persona]) };
      }
    }
    flush();
  }
  return out;
}

export const polylineLength = (pts: Point[]) => pts.slice(1).reduce((s, p, i) => s + Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y), 0);
