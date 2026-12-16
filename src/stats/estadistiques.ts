// Estadístiques d'un arbre (4.3). Funció pura: rep l'arbre, les generacions del mapa i la taula de llocs, i
// torna xifres ja agrupades perquè la pantalla només les pinti (i les proves les puguin comprovar).
import { distanciaKm } from '../edit/llocs';
import type { Person, Tree } from '../model/types';

export interface LlocTaula {
  nom: string;
  nomLocal?: string;
  ambit?: string;
  lat?: number;
  lon?: number;
}
export interface EntradaStats {
  tree: Tree;
  /** Generació de cada persona que es veu al mapa (les que no hi són no compten: eliminades, desconnectades). */
  gen: Record<string, number>;
  arrel: string;
  llocs?: LlocTaula[];
  avui?: Date;
}
export interface Compte {
  nom: string;
  n: number;
}
export interface Mitjana {
  n: number;
  m: number;
  min?: number;
  max?: number;
}
export interface PerSegle {
  segle: number;
  tots: Mitjana;
  homes?: Mitjana;
  dones?: Mitjana;
}
export interface Estadistiques {
  resum: {
    persones: number;
    homes: number;
    dones: number;
    vives: number;
    mortes: number;
    unions: number;
    generacions: number;
    ambNaixement: number;
    ambLlocNaixement: number;
    cognoms: number;
    llocs: number;
    anyMin?: number;
    anyMax?: number;
  };
  /** De la generació més antiga a la més jove. `avantpassats` = ascendents directes de l'arrel coneguts. */
  perGeneracio: { g: number; n: number; avantpassats?: number; possibles?: number }[];
  /** 4.11: km entre el lloc de naixement del pare o la mare i el del fill, per generació del fill (la més antiga primer). */
  distancies: { g: number; n: number; m: number; mediana: number }[];
  cognoms: Compte[];
  llocsNaixement: Compte[];
  llocsDefuncio: Compte[];
  ambits: Compte[];
  /** Edat de la mort per segle de naixement. */
  vida: PerSegle[];
  /** Edat en casar-se (data de la unió) per segle de naixement. */
  casament: PerSegle[];
  /** Edat en tenir el primer fill, per segle de naixement: homes = pares, dones = mares. */
  primerFill: PerSegle[];
  /** Fills per família (unions amb algun fill), per segle de naixement del primer fill. */
  fills: { segle: number; unions: number; m: number; max: number }[];
  mesos: number[];
  nomsHomes: Compte[];
  nomsDones: Compte[];
  /** 4.2: professions més freqüents i quantes persones en tenen alguna. */
  professions: Compte[];
  ambProfessio: number;
  /** 4.2: causes de la mort (buit si n'hi ha poques: menys de MIN_CAUSES persones). */
  causes: Compte[];
  ambCausa: number;
  records: {
    longeva?: { id: string; anys: number };
    familia?: { unio: string; parella: string[]; fills: number };
    antic?: { id: string; any: number };
    descendents?: { id: string; n: number };
  };
}

export const segleDe = (any: number) => Math.floor((any - 1) / 100) + 1;
const ROMANS: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function roma(n: number) {
  let s = '';
  for (const [v, r] of ROMANS) while (n >= v) (s += r), (n -= v);
  return s;
}

const compta = (xs: string[], maxim = 15): Compte[] => {
  const m = new Map<string, number>();
  for (const x of xs) if (x) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()]
    .map(([nom, n]) => ({ nom, n }))
    .sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, 'ca'))
    .slice(0, maxim);
};
/** Causes de la mort: la llista només surt si n'hi ha prou per dir alguna cosa. */
export const MIN_CAUSES = 5;
/** Compta sense mirar majúscules ni espais («Pagès» i «pagès» són la mateixa); es mostra la forma més habitual. */
const comptaText = (xs: string[], maxim = 15): Compte[] => {
  const formes = new Map<string, Map<string, number>>();
  for (const x0 of xs) {
    const x = x0.trim().replace(/\s+/g, ' ');
    if (!x) continue;
    const k = x.toLocaleLowerCase('ca');
    const f = formes.get(k) ?? new Map<string, number>();
    f.set(x, (f.get(x) ?? 0) + 1);
    formes.set(k, f);
  }
  return [...formes.values()]
    .map((f) => ({ nom: [...f.entries()].sort((a, b) => b[1] - a[1])[0][0], n: [...f.values()].reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, 'ca'))
    .slice(0, maxim);
};
const anysEntre = (k1: number, k2: number) => {
  let n = Math.floor(k2 / 10000) - Math.floor(k1 / 10000);
  if (k1 % 10000 >= 100 && k2 % 10000 >= 100 && k2 % 10000 < k1 % 10000) n--;
  return n;
};
const clau = (e: { year?: number; sortKey?: number }) => (e.year ? (e.sortKey && Math.floor(e.sortKey / 10000) === e.year ? e.sortKey : e.year * 10000) : undefined);

class Acumula {
  private m = new Map<number, { tots: number[]; M: number[]; F: number[] }>();
  posa(segle: number, sexe: Person['sexe'], v: number) {
    let x = this.m.get(segle);
    if (!x) this.m.set(segle, (x = { tots: [], M: [], F: [] }));
    x.tots.push(v);
    if (sexe === 'M' || sexe === 'F') x[sexe].push(v);
  }
  surt(minim = 3): PerSegle[] {
    const mit = (v: number[]): Mitjana | undefined => (v.length ? { n: v.length, m: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10, min: Math.min(...v), max: Math.max(...v) } : undefined);
    return [...this.m.entries()]
      .filter(([, x]) => x.tots.length >= minim)
      .sort((a, b) => a[0] - b[0])
      .map(([segle, x]) => ({ segle, tots: mit(x.tots)!, ...(x.M.length ? { homes: mit(x.M) } : {}), ...(x.F.length ? { dones: mit(x.F) } : {}) }));
  }
}

export function estadistiques(e: EntradaStats): Estadistiques {
  const avui = e.avui ?? new Date();
  const kAvui = avui.getFullYear() * 10000 + (avui.getMonth() + 1) * 100 + avui.getDate();
  const ids = Object.keys(e.gen).filter((id) => e.tree.persones[id]);
  const P = ids.map((id) => e.tree.persones[id]);
  const dins = new Set(ids);
  const unions = Object.values(e.tree.unions).filter((u) => u.parella.some((p) => dins.has(p)) || u.fills.some((f) => dins.has(f)));
  const ambit = new Map((e.llocs ?? []).map((l) => [l.nom, l.ambit || '']));

  // ---- Resum
  const morta = (p: Person) => !!(p.defuncio.year || p.defuncio.isDead || p.defuncio.date) || (!!p.naixement.year && anysEntre(clau(p.naixement)!, kAvui) > 100);
  const anys = P.map((p) => p.naixement.year).filter((y): y is number => !!y);
  const cognomsDe = (p: Person) => [...new Set([p.cognom1, p.cognom2].map((c) => c?.trim()).filter(Boolean))];
  const llocsUsats = new Set(P.flatMap((p) => [p.naixement.place, p.defuncio.place]).filter(Boolean));
  const gens = [...new Set(ids.map((id) => e.gen[id]))].sort((a, b) => a - b);

  // ---- Avantpassats directes de l'arrel, per generació (sense repetir: implex)
  const origen = new Map<string, string[]>();
  for (const u of Object.values(e.tree.unions)) for (const f of u.fills) origen.set(f, u.parella);
  const avant = new Map<number, Set<string>>();
  const vist = new Set([e.arrel]);
  let nivell = [e.arrel];
  for (let k = 1; nivell.length && k < 40; k++) {
    const seg: string[] = [];
    for (const id of nivell) for (const pa of origen.get(id) ?? []) if (!vist.has(pa) && dins.has(pa)) (vist.add(pa), seg.push(pa));
    if (seg.length) avant.set(-k, new Set(seg));
    nivell = seg;
  }
  const genArrel = e.gen[e.arrel] ?? 0;

  // ---- Edats
  const vida = new Acumula(), casament = new Acumula(), primer = new Acumula();
  let longeva: Estadistiques['records']['longeva'];
  for (const p of P) {
    const k1 = clau(p.naixement), k2 = clau(p.defuncio);
    if (!k1 || !k2) continue;
    const n = anysEntre(k1, k2);
    if (n < 0 || n > 115) continue;
    vida.posa(segleDe(p.naixement.year!), p.sexe, n);
    if (!longeva || n > longeva.anys) longeva = { id: p.id, anys: n };
  }
  const fillsPer = new Map<string, Set<string>>();
  for (const u of unions) {
    const kU = u.data ? clau(u.data) : undefined;
    for (const pid of u.parella) {
      const p = e.tree.persones[pid];
      if (!p || !dins.has(pid)) continue;
      const k1 = clau(p.naixement);
      if (k1 && kU) {
        const n = anysEntre(k1, kU);
        if (n >= 12 && n <= 85) casament.posa(segleDe(p.naixement.year!), p.sexe, n);
      }
      let s = fillsPer.get(pid);
      if (!s) fillsPer.set(pid, (s = new Set()));
      for (const f of u.fills) s.add(f);
    }
  }
  for (const [pid, fs] of fillsPer) {
    const p = e.tree.persones[pid];
    const k1 = clau(p.naixement);
    if (!k1) continue;
    const ks = [...fs].map((f) => e.tree.persones[f] && clau(e.tree.persones[f].naixement)).filter((k): k is number => !!k);
    if (!ks.length) continue;
    const n = anysEntre(k1, Math.min(...ks));
    if (n >= 12 && n <= (p.sexe === 'F' ? 55 : 90)) primer.posa(segleDe(p.naixement.year!), p.sexe, n);
  }

  // ---- Fills per família
  const perSegleFills = new Map<number, number[]>();
  let familia: Estadistiques['records']['familia'];
  for (const u of unions) {
    if (!u.fills.length) continue;
    if (!familia || u.fills.length > familia.fills) familia = { unio: u.id, parella: u.parella, fills: u.fills.length };
    const ys = u.fills.map((f) => e.tree.persones[f]?.naixement.year).filter((y): y is number => !!y);
    if (!ys.length) continue;
    const s = segleDe(Math.min(...ys));
    perSegleFills.set(s, [...(perSegleFills.get(s) ?? []), u.fills.length]);
  }

  // ---- Descendents (rècord): qui en té més dins l'arbre
  const fillsDe = new Map<string, string[]>();
  for (const u of Object.values(e.tree.unions)) for (const p of u.parella) fillsDe.set(p, [...(fillsDe.get(p) ?? []), ...u.fills]);
  let descendents: Estadistiques['records']['descendents'];
  for (const id of ids) {
    const v = new Set<string>();
    const pila = [...(fillsDe.get(id) ?? [])];
    while (pila.length) {
      const x = pila.pop()!;
      if (v.has(x) || !dins.has(x)) continue;
      v.add(x);
      pila.push(...(fillsDe.get(x) ?? []));
    }
    if (!descendents || v.size > descendents.n) descendents = { id, n: v.size };
  }

  // ---- Distància entre pares i fills (4.11): només enllaços directes amb els dos llocs i les coordenades
  const coords = new Map((e.llocs ?? []).filter((l) => l.lat !== undefined && l.lon !== undefined).map((l) => [l.nom, { lat: l.lat!, lon: l.lon! }]));
  const perGenKm = new Map<number, Map<string, number>>();
  for (const u of unions)
    for (const f of u.fills)
      for (const p of u.parella) {
        if (!dins.has(f) || !dins.has(p)) continue;
        const a = coords.get(e.tree.persones[p].naixement.place ?? ''), b = coords.get(e.tree.persones[f].naixement.place ?? '');
        if (!a || !b) continue;
        const m = perGenKm.get(e.gen[f]) ?? new Map<string, number>();
        perGenKm.set(e.gen[f], m.set(`${p}|${f}`, distanciaKm(a, b)));
      }
  const distancies = [...perGenKm]
    .sort((a, b) => a[0] - b[0])
    .map(([g, m]) => {
      const xs = [...m.values()].sort((a, b) => a - b), k = xs.length >> 1;
      return { g, n: xs.length, m: xs.reduce((a, b) => a + b, 0) / xs.length, mediana: xs.length % 2 ? xs[k] : (xs[k - 1] + xs[k]) / 2 };
    });

  // ---- Mesos de naixement
  const mesos = Array(12).fill(0);
  for (const p of P) {
    const k = clau(p.naixement);
    const mes = k ? Math.floor((k % 10000) / 100) : 0;
    if (mes >= 1 && mes <= 12) mesos[mes - 1]++;
  }

  const antic = P.filter((p) => p.naixement.year).sort((a, b) => a.naixement.year! - b.naixement.year!)[0];
  const primerNom = (p: Person) => (p.noms || '').trim().split(/\s+/)[0];

  return {
    resum: {
      persones: P.length,
      homes: P.filter((p) => p.sexe === 'M').length,
      dones: P.filter((p) => p.sexe === 'F').length,
      vives: P.filter((p) => !morta(p)).length,
      mortes: P.filter(morta).length,
      unions: unions.length,
      generacions: gens.length,
      ambNaixement: anys.length,
      ambLlocNaixement: P.filter((p) => p.naixement.place).length,
      cognoms: new Set(P.flatMap(cognomsDe)).size,
      llocs: llocsUsats.size,
      ...(anys.length ? { anyMin: Math.min(...anys), anyMax: Math.max(...anys) } : {}),
    },
    perGeneracio: gens.map((g) => {
      const n = ids.filter((id) => e.gen[id] === g).length;
      const k = g - genArrel;
      const a = avant.get(k);
      return k < 0 ? { g, n, avantpassats: a?.size ?? 0, possibles: 2 ** -k } : { g, n };
    }),
    distancies,
    cognoms: compta(P.flatMap(cognomsDe)),
    llocsNaixement: compta(P.map((p) => p.naixement.place ?? '')),
    llocsDefuncio: compta(P.map((p) => p.defuncio.place ?? '')),
    ambits: compta(P.flatMap((p) => [...new Set([p.naixement.place, p.defuncio.place].filter(Boolean).map((l) => ambit.get(l!) || ''))])),
    vida: vida.surt(),
    casament: casament.surt(),
    primerFill: primer.surt(),
    fills: [...perSegleFills.entries()]
      .filter(([, v]) => v.length >= 2)
      .sort((a, b) => a[0] - b[0])
      .map(([segle, v]) => ({ segle, unions: v.length, m: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10, max: Math.max(...v) })),
    mesos,
    nomsHomes: compta(P.filter((p) => p.sexe === 'M').map(primerNom), 10),
    nomsDones: compta(P.filter((p) => p.sexe === 'F').map(primerNom), 10),
    professions: comptaText(P.flatMap((p) => [...new Set((p.professions ?? []).map((x) => x.trim().toLocaleLowerCase('ca')))].map((k) => p.professions!.find((x) => x.trim().toLocaleLowerCase('ca') === k)!)), 12),
    ambProfessio: P.filter((p) => p.professions?.length).length,
    causes: P.filter((p) => p.defuncio.causa).length >= MIN_CAUSES ? comptaText(P.map((p) => p.defuncio.causa ?? ''), 10) : [],
    ambCausa: P.filter((p) => p.defuncio.causa).length,
    records: {
      ...(longeva ? { longeva } : {}),
      ...(familia ? { familia } : {}),
      ...(antic ? { antic: { id: antic.id, any: antic.naixement.year! } } : {}),
      ...(descendents && descendents.n ? { descendents } : {}),
    },
  };
}
