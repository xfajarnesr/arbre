// Estadístiques d'un arbre (4.3). Funció pura: rep l'arbre, les generacions del mapa i la taula de llocs, i
// torna xifres ja agrupades perquè la pantalla només les pinti (i les proves les puguin comprovar).
import { distanciaKm } from '../edit/llocs';
import type { Person, Tree } from '../model/types';
import { mortesSegures } from '../viz/mortes';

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
  /** 4.13b: llinatge (índex de color) de cada persona i noms dels llinatges, com al mapa. */
  ll?: Record<string, number>;
  llinatges?: string[];
  /** 4.13b: número de cada generació (1 = la més jove) i any típic, com a la columna del mapa. */
  gens?: { g: number; num: number; med?: number; est?: boolean }[];
  avui?: Date;
}
export interface Compte {
  nom: string;
  n: number;
  /** Qui hi ha darrere (4.13b), per ordre de naixement. */
  ids: string[];
}
export interface Valor {
  id: string;
  v: number;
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
  /** 4.13b: el valor de cada persona, de més petit a més gran. */
  persones: Valor[];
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
  distancies: { g: number; n: number; m: number; mediana: number; enllacos: { fill: string; pare: string; km: number }[] }[];
  cognoms: Compte[];
  llocsNaixement: Compte[];
  llocsDefuncio: Compte[];
  ambits: Compte[];
  /** 4.13b: comarques (o, si el lloc no en té, el lloc) amb els pobles de cada una. */
  comarques: (Compte & { llocs: (Compte & { fets?: Record<string, string> })[] })[];
  /** 4.13b: el riu. Per generació (la més antiga primer), les persones de cada llinatge. */
  riu: { g: number; num: number; med?: number; est?: boolean; per: string[][] }[];
  llinatges: string[];
  /** 4.13b: avantpassats de l'arrel per la seva casella: k = generacions amunt, pos = 0…2^k − 1 (pare, mare). */
  ventall: { k: number; celes: { pos: number; id: string }[] }[];
  /** 4.13b: qui no té cada dada. */
  falta: { any: string[]; lloc: string[]; mort: string[] };
  sexes: { homes: string[]; dones: string[]; altres: string[] };
  /** Edat de la mort per segle de naixement. */
  vida: PerSegle[];
  /** Edat en casar-se (data de la unió) per segle de naixement. */
  casament: PerSegle[];
  /** Edat en tenir el primer fill, per segle de naixement: homes = pares, dones = mares. */
  primerFill: PerSegle[];
  /** Fills per família (unions amb algun fill), per segle de naixement del primer fill. */
  fills: { segle: number; unions: number; m: number; max: number; families: { parella: string[]; n: number }[] }[];
  mesos: number[];
  mesosQui: string[][];
  nomsHomes: Compte[];
  nomsDones: Compte[];
  /** 4.2: professions més freqüents i quantes persones en tenen alguna. */
  professions: Compte[];
  ambProfessio: number;
  /** 4.2: causes de la mort. */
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

type Parell = [text: string, id: string];
const ordena = (xs: Iterable<[string, Set<string>]>, maxim: number): Compte[] =>
  [...xs]
    .map(([nom, q]) => ({ nom, n: q.size, ids: [...q] }))
    .sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, 'ca'))
    .slice(0, maxim);
/** Agrupa per text; cada persona compta un sol cop per grup. */
const compta = (xs: Parell[], maxim = 15): Compte[] => {
  const m = new Map<string, Set<string>>();
  for (const [x, id] of xs) if (x) m.set(x, (m.get(x) ?? new Set()).add(id));
  return ordena(m, maxim);
};
/** Compta sense mirar majúscules ni espais («Pagès» i «pagès» són la mateixa); es mostra la forma més habitual. */
const comptaText = (xs: Parell[], maxim = 15): Compte[] => {
  const formes = new Map<string, { f: Map<string, number>; ids: Set<string> }>();
  for (const [x0, id] of xs) {
    const x = x0.trim().replace(/\s+/g, ' ');
    if (!x) continue;
    const k = x.toLocaleLowerCase('ca');
    const e = formes.get(k) ?? { f: new Map<string, number>(), ids: new Set<string>() };
    e.f.set(x, (e.f.get(x) ?? 0) + 1);
    e.ids.add(id);
    formes.set(k, e);
  }
  return ordena([...formes.values()].map((e): [string, Set<string>] => [[...e.f.entries()].sort((a, b) => b[1] - a[1])[0][0], e.ids]), maxim);
};
/**
 * 4.13b (decisió del Xavi): professions i causes de la mort surten en una llista petita fins que n'hi ha prou per
 * fer-ne un gràfic: PROU persones amb la dada i alguna de repetida 3 cops o més.
 */
export const PROU = 10;
export const nHiHaProu = (xs: Compte[], amb: number) => amb >= PROU && (xs[0]?.n ?? 0) >= 3;
const anysEntre = (k1: number, k2: number) => {
  let n = Math.floor(k2 / 10000) - Math.floor(k1 / 10000);
  if (k1 % 10000 >= 100 && k2 % 10000 >= 100 && k2 % 10000 < k1 % 10000) n--;
  return n;
};
const clau = (e: { year?: number; sortKey?: number }) => (e.year ? (e.sortKey && Math.floor(e.sortKey / 10000) === e.year ? e.sortKey : e.year * 10000) : undefined);

class Acumula {
  private m = new Map<number, { tots: number[]; M: number[]; F: number[]; qui: Valor[] }>();
  posa(segle: number, id: string, sexe: Person['sexe'], v: number) {
    let x = this.m.get(segle);
    if (!x) this.m.set(segle, (x = { tots: [], M: [], F: [], qui: [] }));
    x.tots.push(v);
    x.qui.push({ id, v });
    if (sexe === 'M' || sexe === 'F') x[sexe].push(v);
  }
  surt(minim = 3): PerSegle[] {
    const mit = (v: number[]): Mitjana | undefined => (v.length ? { n: v.length, m: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10, min: Math.min(...v), max: Math.max(...v) } : undefined);
    return [...this.m.entries()]
      .filter(([, x]) => x.tots.length >= minim)
      .sort((a, b) => a[0] - b[0])
      .map(([segle, x]) => ({ segle, tots: mit(x.tots)!, ...(x.M.length ? { homes: mit(x.M) } : {}), ...(x.F.length ? { dones: mit(x.F) } : {}), persones: [...x.qui].sort((a, b) => a.v - b.v) }));
  }
}

export function estadistiques(e: EntradaStats): Estadistiques {
  const avui = e.avui ?? new Date();
  const kAvui = avui.getFullYear() * 10000 + (avui.getMonth() + 1) * 100 + avui.getDate();
  // Per ordre de naixement (sense any, al final): així surten totes les llistes de persones.
  const naix = (id: string) => clau(e.tree.persones[id].naixement) ?? Infinity;
  const ids = Object.keys(e.gen).filter((id) => e.tree.persones[id]).sort((a, b) => (naix(a) === naix(b) ? 0 : naix(a) - naix(b)));
  const P = ids.map((id) => e.tree.persones[id]);
  const dins = new Set(ids);
  const unions = Object.values(e.tree.unions).filter((u) => u.parella.some((p) => dins.has(p)) || u.fills.some((f) => dins.has(f)));
  const ambit = new Map((e.llocs ?? []).map((l) => [l.nom, l.ambit || '']));

  // ---- Resum
  const mortes = mortesSegures(e.tree, avui);
  const morta = (p: Person) => mortes.has(p.id) || !!(p.defuncio.year || p.defuncio.isDead || p.defuncio.date) || (!!p.naixement.year && anysEntre(clau(p.naixement)!, kAvui) > 100);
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
    vida.posa(segleDe(p.naixement.year!), p.id, p.sexe, n);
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
        if (n >= 12 && n <= 85) casament.posa(segleDe(p.naixement.year!), pid, p.sexe, n);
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
    if (n >= 12 && n <= (p.sexe === 'F' ? 55 : 90)) primer.posa(segleDe(p.naixement.year!), pid, p.sexe, n);
  }

  // ---- Fills per família
  const perSegleFills = new Map<number, { parella: string[]; n: number }[]>();
  let familia: Estadistiques['records']['familia'];
  for (const u of unions) {
    if (!u.fills.length) continue;
    if (!familia || u.fills.length > familia.fills) familia = { unio: u.id, parella: u.parella, fills: u.fills.length };
    const ys = u.fills.map((f) => e.tree.persones[f]?.naixement.year).filter((y): y is number => !!y);
    if (!ys.length) continue;
    const s = segleDe(Math.min(...ys));
    perSegleFills.set(s, [...(perSegleFills.get(s) ?? []), { parella: u.parella.filter((p) => dins.has(p)), n: u.fills.length }]);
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
  const perGenKm = new Map<number, Map<string, { fill: string; pare: string; km: number }>>();
  for (const u of unions)
    for (const f of u.fills)
      for (const p of u.parella) {
        if (!dins.has(f) || !dins.has(p)) continue;
        const a = coords.get(e.tree.persones[p].naixement.place ?? ''), b = coords.get(e.tree.persones[f].naixement.place ?? '');
        if (!a || !b) continue;
        const m = perGenKm.get(e.gen[f]) ?? new Map<string, { fill: string; pare: string; km: number }>();
        perGenKm.set(e.gen[f], m.set(`${p}|${f}`, { fill: f, pare: p, km: distanciaKm(a, b) }));
      }
  const distancies = [...perGenKm]
    .sort((a, b) => a[0] - b[0])
    .map(([g, m]) => {
      const enllacos = [...m.values()].sort((a, b) => b.km - a.km), xs = enllacos.map((x) => x.km).reverse(), k = xs.length >> 1;
      return { g, n: xs.length, m: xs.reduce((a, b) => a + b, 0) / xs.length, mediana: xs.length % 2 ? xs[k] : (xs[k - 1] + xs[k]) / 2, enllacos };
    });

  // ---- Mesos de naixement
  const mesosQui: string[][] = Array.from({ length: 12 }, () => []);
  for (const p of P) {
    const k = clau(p.naixement);
    const mes = k ? Math.floor((k % 10000) / 100) : 0;
    if (mes >= 1 && mes <= 12) mesosQui[mes - 1].push(p.id);
  }

  // ---- 4.13b: riu (generació × llinatge), ventall (caselles dels avantpassats) i comarques amb els pobles
  const nll = Math.max(e.llinatges?.length ?? 0, 1);
  const infoGen = new Map((e.gens ?? []).map((g) => [g.g, g]));
  const riu = gens.map((g, i) => {
    const per: string[][] = Array.from({ length: nll }, () => []);
    for (const id of ids) if (e.gen[id] === g) per[Math.min(nll - 1, Math.max(0, e.ll?.[id] ?? 0))].push(id);
    const x = infoGen.get(g);
    return { g, num: x?.num ?? gens.length - i, ...(x?.med !== undefined ? { med: x.med } : {}), ...(x?.est ? { est: true } : {}), per };
  });
  const ventall: Estadistiques['ventall'] = [];
  for (let k = 1, files = [{ pos: 0, id: e.arrel }]; k < 40; k++) {
    const seg: { pos: number; id: string }[] = [];
    for (const { pos, id } of files) {
      const pares = (origen.get(id) ?? []).filter((p) => dins.has(p));
      // El pare a l'esquerra i la mare a la dreta; si no se'n sap el sexe, l'ordre de la parella.
      const mare = pares.find((p) => e.tree.persones[p].sexe === 'F'), pare = pares.find((p) => p !== mare && e.tree.persones[p].sexe !== 'F');
      const segona = mare ?? pares.find((p) => p !== pare);
      const primera = pare ?? pares.find((p) => p !== segona);
      if (primera) seg.push({ pos: pos * 2, id: primera });
      if (segona) seg.push({ pos: pos * 2 + 1, id: segona });
    }
    if (!seg.length) break;
    ventall.push({ k, celes: seg });
    files = seg;
  }
  const local = new Map((e.llocs ?? []).map((l) => [l.nom, l.nomLocal || l.nom]));
  const fetsA = (poble: string, p: Person) => {
    const es = (l?: string) => !!l && (local.get(l) || l) === poble;
    return es(p.naixement.place) && es(p.defuncio.place) ? 'hi va néixer i morir' : es(p.naixement.place) ? 'hi va néixer' : 'hi va morir';
  };
  const perComarca = new Map<string, Parell[]>();
  for (const p of P)
    for (const l of new Set([p.naixement.place, p.defuncio.place])) {
      if (!l) continue;
      const c = ambit.get(l) || local.get(l) || l;
      perComarca.set(c, [...(perComarca.get(c) ?? []), [local.get(l) || l, p.id]]);
    }
  const comarques = [...perComarca]
    .map(([nom, xs]) => {
      const qui = [...new Set(xs.map(([, id]) => id))];
      return { nom, n: qui.length, ids: qui, llocs: compta(xs, Infinity).map((l) => ({ ...l, fets: Object.fromEntries(l.ids.map((id) => [id, fetsA(l.nom, e.tree.persones[id])])) })) };
    })
    .sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, 'ca'));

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
    comarques,
    riu,
    llinatges: e.llinatges ?? [],
    ventall,
    falta: { any: P.filter((p) => !p.naixement.year).map((p) => p.id), lloc: P.filter((p) => !p.naixement.place).map((p) => p.id), mort: P.filter((p) => !morta(p)).map((p) => p.id) },
    sexes: { homes: P.filter((p) => p.sexe === 'M').map((p) => p.id), dones: P.filter((p) => p.sexe === 'F').map((p) => p.id), altres: P.filter((p) => p.sexe !== 'M' && p.sexe !== 'F').map((p) => p.id) },
    cognoms: compta(P.flatMap((p) => cognomsDe(p).map((c): Parell => [c!, p.id]))),
    llocsNaixement: compta(P.map((p) => [p.naixement.place ?? '', p.id])),
    llocsDefuncio: compta(P.map((p) => [p.defuncio.place ?? '', p.id])),
    ambits: compta(P.flatMap((p) => [p.naixement.place, p.defuncio.place].map((l): Parell => [(l && ambit.get(l)) || '', p.id]))),
    vida: vida.surt(),
    casament: casament.surt(),
    primerFill: primer.surt(),
    fills: [...perSegleFills.entries()]
      .filter(([, v]) => v.length >= 2)
      .sort((a, b) => a[0] - b[0])
      .map(([segle, v]) => ({ segle, unions: v.length, m: Math.round((v.reduce((a, b) => a + b.n, 0) / v.length) * 10) / 10, max: Math.max(...v.map((f) => f.n)), families: v.sort((a, b) => b.n - a.n) })),
    mesos: mesosQui.map((m) => m.length),
    mesosQui,
    nomsHomes: compta(P.filter((p) => p.sexe === 'M').map((p) => [primerNom(p), p.id]), 10),
    nomsDones: compta(P.filter((p) => p.sexe === 'F').map((p) => [primerNom(p), p.id]), 10),
    professions: comptaText(P.flatMap((p) => (p.professions ?? []).map((x): Parell => [x, p.id])), 12),
    ambProfessio: P.filter((p) => p.professions?.length).length,
    causes: comptaText(P.map((p) => [p.defuncio.causa ?? '', p.id]), 15),
    ambCausa: P.filter((p) => p.defuncio.causa).length,
    records: {
      ...(longeva ? { longeva } : {}),
      ...(familia ? { familia } : {}),
      ...(antic ? { antic: { id: antic.id, any: antic.naixement.year! } } : {}),
      ...(descendents && descendents.n ? { descendents } : {}),
    },
  };
}
