// 4.9: les dades de la pantalla «Mapa» (punts, filtres, grups i colors). Sense DOM ni Leaflet: es prova a Node.
// Tot surt de l'arbre (Tree) de la sessió, que per a les persones compartides ja porta les dades de la canònica.
import type { Tree } from '../model/types';
import { periode } from '../sheet/llistes';
import { gedcomACa } from '../edit/datesCa';
import { mix } from '../viz/theme';
import { anysVida, type TipusLloc } from './fitxaGranDades';

export const TIPUS_FET: TipusLloc[] = ['naixement', 'defuncio', 'unio', 'casa'];
export const NOM_FET: Record<TipusLloc, string> = { naixement: 'Naixements', defuncio: 'Defuncions', unio: 'Unions', casa: 'Cases' };

/** El que el mapa de l'arbre sap de cada persona: número de la generació (1 = la fila més jove) i llinatge. */
export interface PosicioPersona {
  num: number;
  ll: number;
}

export interface Fet {
  tipus: TipusLloc;
  text: string;
}
export interface PersonaPunt {
  id: string;
  nom: string;
  anys: string;
  num: number;
  ll: number;
  fets: Fet[];
}
export interface Punt {
  nom: string;
  lat: number;
  lon: number;
  perRevisar: boolean;
  /** Per generació (la més jove primer) i any de naixement. */
  persones: PersonaPunt[];
}
export interface SenseCoordenades {
  nom: string;
  persones: number;
}

export interface Filtres {
  /** Buit = totes. Números de la columna (1 = la fila més jove). */
  gens: Set<number>;
  /** Buit = tots. Índexs de llinatge. */
  llinatges: Set<number>;
  tipus: Set<TipusLloc>;
  /** Només aquesta persona i els seus avantpassats. */
  avantpassatsDe?: string;
  /** Només els llocs d'aquesta persona («Obre al mapa» de la fitxa gran). */
  persona?: string;
}

export const filtresInicials = (): Filtres => ({ gens: new Set(), llinatges: new Set(), tipus: new Set(TIPUS_FET) });

/** La persona i tots els seus avantpassats. */
export function ascendents(t: Tree, id: string): Set<string> {
  const pares = new Map<string, string[]>();
  for (const u of Object.values(t.unions)) for (const f of u.fills) pares.set(f, [...(pares.get(f) ?? []), ...u.parella]);
  const vist = new Set<string>();
  const cua = [id];
  while (cua.length) {
    const x = cua.pop()!;
    if (vist.has(x) || !t.persones[x]) continue;
    vist.add(x);
    cua.push(...(pares.get(x) ?? []));
  }
  return vist;
}

export interface DadesMapa {
  punts: Punt[];
  sense: SenseCoordenades[];
  /** Persones diferents que surten en algun punt. */
  persones: number;
}

export function dadesMapa(
  t: Tree,
  llocs: { nom: string; lat?: number; lon?: number; perRevisar?: boolean }[],
  posicio: Map<string, PosicioPersona>,
  f: Filtres,
): DadesMapa {
  const avant = f.avantpassatsDe && t.persones[f.avantpassatsDe] ? ascendents(t, f.avantpassatsDe) : null;
  const passa = (id: string) => {
    const p = posicio.get(id);
    if (!p || !t.persones[id]) return false;
    if (f.persona) return id === f.persona;
    if (avant && !avant.has(id)) return false;
    if (f.gens.size && !f.gens.has(p.num)) return false;
    return !f.llinatges.size || f.llinatges.has(p.ll);
  };
  // lloc → persona → fets
  const per = new Map<string, Map<string, Fet[]>>();
  const posa = (lloc: string | undefined, id: string, tipus: TipusLloc, text: string) => {
    // «Obre al mapa» ensenya tots els llocs de la persona, triï el que triï el filtre de tipus
    if (!lloc || (!f.persona && !f.tipus.has(tipus)) || !passa(id)) return;
    let m = per.get(lloc);
    if (!m) per.set(lloc, (m = new Map()));
    const fets = m.get(id);
    if (fets) fets.push({ tipus, text });
    else m.set(id, [{ tipus, text }]);
  };
  const ambAny = (t0: string, any?: number) => (any ? `${t0} (${any})` : t0);
  const nom = (id: string) => [t.persones[id]?.noms || '?', t.persones[id]?.cognom1].filter(Boolean).join(' ');
  for (const [id, p] of Object.entries(t.persones)) {
    posa(p.naixement.place, id, 'naixement', ambAny('Naixement', p.naixement.year));
    for (const a of p.adreces ?? []) {
      const quan = periode(a.desDe ? gedcomACa(a.desDe) : '', a.finsA ? gedcomACa(a.finsA) : '');
      posa(a.lloc, id, 'casa', ['Casa', quan, a.carrer].filter(Boolean).join(' · '));
    }
    posa(p.defuncio.place, id, 'defuncio', ambAny('Defunció', p.defuncio.year));
  }
  for (const u of Object.values(t.unions)) {
    for (const id of u.parella) {
      const altra = u.parella.find((x) => x !== id);
      posa(u.data?.place, id, 'unio', ambAny(`Unió${altra && t.persones[altra] ? ` amb ${nom(altra)}` : ''}`, u.data?.year));
    }
  }

  const coords = new Map(llocs.filter((l) => l.lat !== undefined && l.lon !== undefined).map((l) => [l.nom, l]));
  const punts: Punt[] = [];
  const sense: SenseCoordenades[] = [];
  const tots = new Set<string>();
  const ordreFet = (x: Fet) => ['naixement', 'unio', 'casa', 'defuncio'].indexOf(x.tipus);
  for (const [lloc, m] of per) {
    const l = coords.get(lloc);
    if (!l) {
      sense.push({ nom: lloc, persones: m.size });
      continue;
    }
    const persones = [...m].map(([id, fets]) => ({
      id,
      nom: [t.persones[id].noms || '?', t.persones[id].cognom1, t.persones[id].cognom2].filter(Boolean).join(' '),
      anys: anysVida(t.persones[id]),
      ...posicio.get(id)!,
      fets: fets.sort((a, b) => ordreFet(a) - ordreFet(b)),
    }));
    persones.sort((a, b) => a.num - b.num || (t.persones[a.id].naixement.sortKey ?? 9e8) - (t.persones[b.id].naixement.sortKey ?? 9e8));
    persones.forEach((x) => tots.add(x.id));
    punts.push({ nom: lloc, lat: l.lat!, lon: l.lon!, perRevisar: !!l.perRevisar, persones });
  }
  punts.sort((a, b) => b.persones.length - a.persones.length || a.nom.localeCompare(b.nom, 'ca'));
  sense.sort((a, b) => b.persones - a.persones || a.nom.localeCompare(b.nom, 'ca'));
  return { punts, sense, persones: tots.size };
}

// ── Mides, grups i colors ───────────────────────────────────────────────────
/** Radi en píxels: l'àrea creix amb les persones. */
export const radi = (n: number) => Math.min(24, Math.max(8, 4.6 * Math.sqrt(n)));

/** 4.10: a «Migracions» els punts són més petits perquè manin les fletxes. */
export const radiMigracions = (n: number) => Math.min(13, 4 + 1.5 * Math.sqrt(n));

/** Projecció Web Mercator (la de Leaflet), en píxels al zoom `z`. */
export function projecta(lat: number, lon: number, z: number): [number, number] {
  const m = 256 * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [((lon + 180) / 360) * m, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * m];
}

export interface Grup {
  /** Al punt del lloc amb més persones del grup. */
  lat: number;
  lon: number;
  /** Persones diferents del grup. */
  persones: PersonaPunt[];
  punts: Punt[];
  r: number;
  perRevisar: boolean;
}

/** Fon en un sol cercle els llocs que al zoom `z` es taparien (els punts arriben de més gran a més petit). */
export function agrupa(punts: Punt[], z: number, mida = radi, minim = 15, separa = false): Grup[] {
  const grups: { x: number; y: number; r: number; punts: Punt[] }[] = [];
  for (const p of punts) {
    const [x, y] = projecta(p.lat, p.lon, z);
    const r = mida(p.persones.length);
    const g = grups.find((q) => Math.hypot(q.x - x, q.y - y) < q.r + r);
    if (g) g.punts.push(p);
    else grups.push({ x, y, r, punts: [p] });
  }
  const fes = (g: { punts: Punt[]; r: number }): Grup => {
    const m = new Map<string, PersonaPunt>();
    for (const p of g.punts) for (const x of p.persones) if (!m.has(x.id)) m.set(x.id, x);
    const persones = [...m.values()].sort((a, b) => a.num - b.num);
    return {
      lat: g.punts[0].lat,
      lon: g.punts[0].lon,
      persones,
      punts: g.punts,
      // un grup porta el nombre a dins: una mica més gran perquè s'hi llegeixi
      r: g.punts.length > 1 ? Math.max(minim, mida(persones.length)) : g.r,
      perRevisar: g.punts.some((p) => p.perRevisar),
    };
  };
  const out = grups.map(fes);
  if (!separa) return out;
  // 4.10: en créixer, dos grups es poden tornar a tapar (i amagar la fletxa que els uneix): es fonen fins que no n'hi ha cap
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++) {
      const [a, b] = [out[i], out[j]], [ax, ay] = projecta(a.lat, a.lon, z), [bx, by] = projecta(b.lat, b.lon, z);
      if (Math.hypot(ax - bx, ay - by) >= a.r + b.r + 2) continue;
      out[i] = fes({ punts: [...a.punts, ...b.punts], r: a.r });
      out.splice(j, 1);
      i = -1;
      break;
    }
  return out;
}

export type ModeColor = 'llinatge' | 'generacio';
/** Degradat lila més fort que el de les bandes (que sobre el mapa gris no es veuria): més fosc, més antic. */
export const colorGeneracio = (num: number, max: number) => mix('#D3C4F7', '#24104F', max > 1 ? (num - 1) / (max - 1) : 0);

export interface Tall {
  color: string;
  n: number;
}
/** Composició d'un punt per al «formatget», en un ordre estable (llinatge o generació). */
export function talls(ps: PersonaPunt[], mode: ModeColor, paleta: string[], maxGen: number): Tall[] {
  const n = new Map<number, number>();
  for (const p of ps) {
    const k = mode === 'llinatge' ? p.ll : p.num;
    n.set(k, (n.get(k) ?? 0) + 1);
  }
  return [...n]
    .sort((a, b) => a[0] - b[0])
    .map(([k, v]) => ({ color: mode === 'llinatge' ? (paleta[k] ?? '#888888') : colorGeneracio(k, maxGen), n: v }));
}
