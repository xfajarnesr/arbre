// 4.10: les dades de la vista «Migracions» del Mapa: enllaços pare/mare → fill, trasllats dins d'una vida, línia del
// temps per dècades i fletxes agregades. Sense DOM ni Leaflet: es prova a Node. Només llegeix l'arbre de la sessió.
import { gedcomACa } from '../edit/datesCa';
import { parseDate } from '../import/common';
import type { Tree } from '../model/types';
import { periode } from '../sheet/llistes';
import { anysVida, type TipusLloc } from './fitxaGranDades';
import { ascendents, type Filtres, type Grup, type ModeColor, type PosicioPersona, type Punt, type SenseCoordenades } from './mapaDades';

export type Moviment = 'pares' | 'vida';

export interface AnyAprox {
  any: number;
  /** La data és aproximada o l'any s'ha estimat a partir de la família (es mostra amb «c.»). */
  est: boolean;
}

export interface Enllac {
  tipus: Moviment;
  de: string;
  a: string;
  /** Qui arriba a `a`: el fill, o la mateixa persona als trasllats d'una vida. */
  id: string;
  /** El pare, la mare o, si no se'n sap el lloc, l'avantpassat conegut més proper. */
  pare?: string;
  /** Generacions que se salten (0 = pare o mare; 1 = avi…). */
  salt: number;
  any?: number;
  est?: boolean;
  /** Llinatge de qui ve de `de` (la branca que es mou) i generació de qui arriba. */
  ll: number;
  num: number;
  /** Trasllats d'una vida: què és l'arribada («Casa · 1950», «Defunció»). */
  text?: string;
}

interface FetLloc {
  lloc: string;
  id: string;
  tipus: TipusLloc;
  text: string;
  any?: number;
}

export interface Migracions {
  enllacos: Enllac[];
  fets: FetLloc[];
  sense: SenseCoordenades[];
  /** Enllaços amb el lloc del fill però sense el del pare o la mare ni el de cap avantpassat d'aquella banda. */
  senseOrigen: number;
}

type Lloc = { nom: string; lat?: number; lon?: number; perRevisar?: boolean };
const APROX = /^(ABT|EST|CAL|BEF|AFT|BET|FROM|TO|INT)\b/i;
/** Anys entre una generació i la següent, per estimar anys que falten. */
export const ANYS_GENERACIO = 28;
/** Avantpassats que es busquen com a màxim per fer un pont. */
const MAX_PONT = 6;

function parentiu(t: Tree) {
  const pares = new Map<string, string[]>(), fills = new Map<string, string[]>(), parelles = new Map<string, string[]>();
  const posa = (m: Map<string, string[]>, k: string, v: string) => {
    if (!t.persones[k] || !t.persones[v]) return;
    const xs = m.get(k) ?? [];
    if (!xs.includes(v)) m.set(k, [...xs, v]);
  };
  for (const u of Object.values(t.unions)) {
    for (const p of u.parella) {
      for (const f of u.fills) posa(pares, f, p), posa(fills, p, f);
      for (const q of u.parella) if (q !== p) posa(parelles, p, q);
    }
  }
  return { pares, fills, parelles };
}

/**
 * Any de naixement de cadascú: el de la fitxa o, si no en té, una estimació (fills − 28, pares + 28, parella; per
 * onades des de qui en té), i si no hi ha ningú a prop, la mediana de la seva generació. El full no es toca.
 */
export function anysNaixement(t: Tree, posicio: Map<string, PosicioPersona>): Map<string, AnyAprox> {
  const { pares, fills, parelles } = parentiu(t);
  const out = new Map<string, AnyAprox>();
  for (const [id, p] of Object.entries(t.persones)) if (p.naixement.year) out.set(id, { any: p.naixement.year, est: APROX.test(p.naixement.date ?? '') });
  let falten = Object.keys(t.persones).filter((id) => !out.has(id));
  const perGen = new Map<number, number[]>();
  for (const [id, a] of out) {
    const n = posicio.get(id)?.num;
    if (n !== undefined) perGen.set(n, [...(perGen.get(n) ?? []), a.any]);
  }
  while (falten.length) {
    const nous: [string, number][] = [];
    for (const id of falten) {
      const any = (x: string) => out.get(x)?.any;
      const sap = (xs: (number | undefined)[]) => xs.filter((x): x is number => x !== undefined);
      const f = sap((fills.get(id) ?? []).map(any)), pa = sap((pares.get(id) ?? []).map(any)), q = sap((parelles.get(id) ?? []).map(any));
      const c = [...(f.length ? [Math.min(...f) - ANYS_GENERACIO] : []), ...(pa.length ? [Math.max(...pa) + ANYS_GENERACIO] : []), ...q];
      if (!c.length) continue;
      let v = Math.round(c.reduce((a, b) => a + b, 0) / c.length);
      if (f.length) v = Math.min(v, Math.min(...f) - 15);
      const mort = t.persones[id].defuncio.year;
      nous.push([id, mort ? Math.min(v, mort) : v]);
    }
    if (!nous.length) break;
    for (const [id, any] of nous) out.set(id, { any, est: true });
    falten = falten.filter((id) => !out.has(id));
  }
  for (const id of falten) {
    const xs = [...(perGen.get(posicio.get(id)?.num ?? -1) ?? [])].sort((a, b) => a - b);
    if (xs.length) out.set(id, { any: xs[xs.length >> 1], est: true });
  }
  return out;
}

/** Tots els moviments que passen els filtres. El filtre de generació mira el fill; el de llinatge, la branca d'on ve. */
export function migracions(t: Tree, llocs: Lloc[], posicio: Map<string, PosicioPersona>, f: Filtres, mov: Set<Moviment>): Migracions {
  const { pares } = parentiu(t);
  const anys = anysNaixement(t, posicio);
  const coords = new Set(llocs.filter((l) => l.lat !== undefined && l.lon !== undefined).map((l) => l.nom));
  const avant = f.avantpassatsDe && t.persones[f.avantpassatsDe] ? ascendents(t, f.avantpassatsDe) : null;
  const sense = new Map<string, Set<string>>();
  const teCoords = (lloc: string, id: string) => {
    if (coords.has(lloc)) return true;
    sense.set(lloc, (sense.get(lloc) ?? new Set()).add(id));
    return false;
  };
  const passaGen = (n: number) => !f.gens.size || f.gens.has(n);
  const passaLl = (n: number) => !f.llinatges.size || f.llinatges.has(n);
  const enllacos: Enllac[] = [];
  const fets: FetLloc[] = [];
  const nascuts = new Set<string>();
  const naix = (id: string) => {
    const p = t.persones[id];
    if (nascuts.has(id) || !p.naixement.place || !coords.has(p.naixement.place)) return;
    nascuts.add(id);
    fets.push({ lloc: p.naixement.place, id, tipus: 'naixement', text: p.naixement.year ? `Naixement (${p.naixement.year})` : 'Naixement', any: anys.get(id)?.any });
  };
  let senseOrigen = 0;

  for (const [id, p] of Object.entries(t.persones)) {
    const pos = posicio.get(id);
    if (!pos || (!f.persona && ((avant && !avant.has(id)) || !passaGen(pos.num)))) continue;
    const a = p.naixement.place;
    if (a && (!f.persona || f.persona === id) && (f.persona || passaLl(pos.ll)) && teCoords(a, id)) naix(id);
    const quan = anys.get(id);

    if (mov.has('pares') && a) {
      for (const pare of pares.get(id) ?? []) {
        // L'avantpassat amb lloc més proper per aquesta banda (salt 0 = el pare o la mare mateixos)
        let nivell = [pare], salt = 0;
        const vist = new Set<string>();
        while (nivell.length && salt <= MAX_PONT && !nivell.some((x) => t.persones[x].naixement.place)) {
          nivell.forEach((x) => vist.add(x));
          nivell = [...new Set(nivell.flatMap((x) => pares.get(x) ?? []))].filter((x) => !vist.has(x));
          salt++;
        }
        const origens = salt <= MAX_PONT ? nivell.filter((x) => t.persones[x].naixement.place) : [];
        const ll = (x: string) => posicio.get(x)?.ll ?? pos.ll;
        if (!origens.length) {
          if (f.persona ? f.persona === id : passaLl(ll(pare))) senseOrigen++;
          continue;
        }
        for (const o of origens) {
          if (f.persona ? f.persona !== id && f.persona !== o : !passaLl(ll(o))) continue;
          const de = t.persones[o].naixement.place!;
          const be = [teCoords(de, o), teCoords(a, id)];
          if (!be[0] || !be[1]) continue;
          naix(o), naix(id);
          enllacos.push({ tipus: 'pares', de, a, id, pare: o, salt, ...quan, ll: ll(o), num: pos.num });
        }
      }
    }

    if (mov.has('vida') && (!f.persona || f.persona === id) && (f.persona || passaLl(pos.ll))) {
      // Naixement → cases per «des de» (si no, «fins a»; les que no tenen dates, al final, com a la fitxa gran) → defunció
      const cases = (p.adreces ?? [])
        .map((x, i) => ({ x, i, d: parseDate(x.desDe), k: parseDate(x.desDe).sortKey ?? parseDate(x.finsA).sortKey ?? 9e8 }))
        .filter(({ x }) => x.lloc)
        .sort((x, y) => x.k - y.k || x.i - y.i);
      const passos: { lloc: string; tipus: TipusLloc; text: string; any?: number; est?: boolean }[] = [];
      if (a) passos.push({ lloc: a, tipus: 'naixement', text: 'Naixement', ...quan });
      cases.forEach(({ x, d }, i) => {
        const per = periode(x.desDe ? gedcomACa(x.desDe) : '', x.finsA ? gedcomACa(x.finsA) : '');
        // Sense «des de», es reparteixen a partir dels 25 anys (només per a la línia del temps)
        const any = d.year ?? (quan ? Math.min(quan.any + 25 + i * 5, parseDate(x.finsA).year ?? 9999, p.defuncio.year ?? 9999, new Date().getFullYear()) : undefined);
        passos.push({ lloc: x.lloc!, tipus: 'casa', text: ['Casa', per || 'sense dates', x.carrer].filter(Boolean).join(' · '), any, est: !d.year });
      });
      if (p.defuncio.place) {
        const any = p.defuncio.year ?? (quan ? Math.min(quan.any + 70, new Date().getFullYear()) : undefined);
        passos.push({ lloc: p.defuncio.place, tipus: 'defuncio', text: p.defuncio.year ? `Defunció (${p.defuncio.year})` : 'Defunció', any, est: !p.defuncio.year });
      }
      const bons = passos.filter((x) => teCoords(x.lloc, id));
      bons.forEach((x, i) => {
        if (x.tipus === 'naixement') naix(id);
        else fets.push({ lloc: x.lloc, id, tipus: x.tipus, text: x.text, any: x.any });
        const abans = bons[i - 1];
        if (abans && abans.lloc !== x.lloc) enllacos.push({ tipus: 'vida', de: abans.lloc, a: x.lloc, id, salt: 0, any: x.any, est: x.est, ll: pos.ll, num: pos.num, text: x.text });
      });
    }
  }
  return {
    enllacos, fets, senseOrigen,
    sense: [...sense].map(([nom, s]) => ({ nom, persones: s.size })).sort((a, b) => b.persones - a.persones || a.nom.localeCompare(b.nom, 'ca')),
  };
}

// ── Línia del temps ─────────────────────────────────────────────────────────
export const decada = (any: number) => Math.floor(any / 10) * 10;

/** Primera i última dècada amb algun fet o moviment; null si no hi ha cap any. */
export function decades(m: Migracions): [number, number] | null {
  let a = Infinity, b = -Infinity;
  for (const x of [...m.enllacos, ...m.fets]) if (x.any !== undefined) (a = Math.min(a, x.any)), (b = Math.max(b, x.any));
  return a <= b ? [decada(a), decada(b)] : null;
}

const fins = (any: number | undefined, dec: number | null) => dec === null || (any !== undefined && any < dec + 10);

/** El que ja ha passat a la dècada `dec` (null = tot): punts amb la seva gent i enllaços. */
export function visibles(t: Tree, m: Migracions, llocs: Lloc[], posicio: Map<string, PosicioPersona>, dec: number | null): { punts: Punt[]; enllacos: Enllac[] } {
  const coords = new Map(llocs.map((l) => [l.nom, l]));
  const per = new Map<string, Map<string, FetLloc[]>>();
  for (const x of m.fets) {
    if (!fins(x.any, dec)) continue;
    const l = per.get(x.lloc) ?? new Map<string, FetLloc[]>();
    l.set(x.id, [...(l.get(x.id) ?? []), x]);
    per.set(x.lloc, l);
  }
  const punts = [...per].map(([nom, ps]): Punt => {
    const l = coords.get(nom)!;
    const persones = [...ps].map(([id, fs]) => {
      const p = t.persones[id];
      return {
        id, nom: [p.noms || '?', p.cognom1, p.cognom2].filter(Boolean).join(' '), anys: anysVida(p),
        num: posicio.get(id)?.num ?? 0, ll: posicio.get(id)?.ll ?? 0, fets: fs.map((x) => ({ tipus: x.tipus, text: x.text })),
      };
    });
    persones.sort((a, b) => a.num - b.num || (t.persones[a.id].naixement.sortKey ?? 9e8) - (t.persones[b.id].naixement.sortKey ?? 9e8));
    return { nom, lat: l.lat!, lon: l.lon!, perRevisar: !!l.perRevisar, persones };
  });
  punts.sort((a, b) => b.persones.length - a.persones.length || a.nom.localeCompare(b.nom, 'ca'));
  return { punts, enllacos: m.enllacos.filter((e) => fins(e.any, dec)) };
}

// ── Fletxes ─────────────────────────────────────────────────────────────────
export interface Fletxa {
  clau: string;
  tipus: Moviment;
  /** Índexs dels grups d'on surt i on arriba. */
  i: number;
  j: number;
  enllacos: Enllac[];
  /** Persones diferents que arriben (el gruix). */
  n: number;
  /** Tots els enllaços salten alguna generació: a ratlles. */
  pont: boolean;
}

const diferents = (es: Enllac[]) => new Set(es.map((e) => e.id)).size;

/** Una fletxa per parella de grups i sentit. El que passa a dins d'un grup no es dibuixa: se'n torna el nombre. */
export function fletxes(enllacos: Enllac[], grups: Grup[]): { fletxes: Fletxa[]; interns: number[] } {
  const on = new Map<string, number>();
  grups.forEach((g, k) => g.punts.forEach((p) => on.set(p.nom, k)));
  const per = new Map<string, Enllac[]>();
  const dins: Enllac[][] = grups.map(() => []);
  for (const e of enllacos) {
    const i = on.get(e.de), j = on.get(e.a);
    if (e.de === e.a || i === undefined || j === undefined) continue;
    if (i === j) dins[i].push(e);
    else {
      const k = `${e.tipus}|${i}|${j}`;
      const l = per.get(k);
      if (l) l.push(e);
      else per.set(k, [e]);
    }
  }
  const out = [...per].map(([clau, es]): Fletxa => {
    const [tipus, i, j] = clau.split('|');
    return { clau, tipus: tipus as Moviment, i: +i, j: +j, enllacos: es, n: diferents(es), pont: es.every((e) => e.salt > 0) };
  });
  // les gruixudes primer: les primes queden a sobre i es poden tocar
  out.sort((a, b) => b.n - a.n || a.clau.localeCompare(b.clau));
  return { fletxes: out, interns: dins.map(diferents) };
}

export interface Part {
  k: number;
  n: number;
}
/** Persones per llinatge (d'on venen) o generació (de qui arriba), la part més gran primer: mana el color. */
export function parts(es: Enllac[], mode: ModeColor): Part[] {
  const m = new Map<number, Set<string>>();
  for (const e of es) {
    const k = mode === 'llinatge' ? e.ll : e.num;
    m.set(k, (m.get(k) ?? new Set()).add(e.id));
  }
  return [...m].map(([k, s]) => ({ k, n: s.size })).sort((a, b) => b.n - a.n || a.k - b.k);
}

export const gruix = (n: number) => Math.min(13, 1.6 + 0.9 * n);

/** S'esvaeix: la dècada, marcada; com més fa de l'última vegada, més suau, sense desaparèixer mai. */
export function opacitat(es: Enllac[], dec: number | null): number {
  if (dec === null) return 0.82;
  const ultim = Math.max(...es.map((e) => e.any ?? -Infinity));
  if (ultim >= dec) return 0.95;
  return Math.max(0.16, 0.6 - (dec - ultim) / 160);
}

/**
 * L'arc entre dos cercles, en píxels: corba cap a la dreta de la marxa (anada i tornada no es tapen) i amb la punta
 * tocant el cercle d'arribada. `k` = curvatura (els trasllats d'una vida van per fora dels de pares a fills).
 */
export function arc(a: { x: number; y: number; r: number }, b: { x: number; y: number; r: number }, w: number, k = 0.18) {
  const dx = b.x - a.x, dy = b.y - a.y, h = Math.hypot(dx, dy) || 1;
  const q = { x: (a.x + b.x) / 2 - dy * k, y: (a.y + b.y) / 2 + dx * k };
  const cap = (p: { x: number; y: number }, d: number) => {
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return { x: p.x + ((q.x - p.x) / l) * d, y: p.y + ((q.y - p.y) / l) * d, ux: (p.x - q.x) / l, uy: (p.y - q.y) / l };
  };
  const t = Math.min(6 + w * 1.1, h * 0.4), m = t * 0.55;
  const s = cap(a, a.r + 1), e = cap(b, b.r + 2), c = cap(b, b.r + 2 + t);
  const f = (n: number) => n.toFixed(1);
  return {
    cami: `M${f(s.x)} ${f(s.y)}Q${f(q.x)} ${f(q.y)} ${f(c.x)} ${f(c.y)}`,
    punta: `M${f(e.x)} ${f(e.y)}L${f(c.x - e.uy * m)} ${f(c.y + e.ux * m)}L${f(c.x + e.uy * m)} ${f(c.y - e.ux * m)}Z`,
  };
}
