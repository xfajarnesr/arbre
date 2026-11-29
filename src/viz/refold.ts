// Plegar blocs amb recompactació (sessió 0.6). Amb blocs plegats, la disposició es torna a compactar
// (src/layout/compact.ts) i les línies es tornen a traçar (src/render/route.ts).
//
// - Un sol bloc plegat, o tots: les posicions es precalculen a Node (MapData.plegats) i el navegador
//   només torna a traçar les línies. És el cas habitual i ha de ser fluid a la tauleta.
// - Altres combinacions: es calcula al navegador.
// Sempre es parteix de la disposició sencera: el resultat només depèn de quins blocs hi ha plegats.
import { compactLayout } from '../layout/compact';
import type { Layout, Tree } from '../model/types';
import { routeLayout } from '../render/route';
import type { MapData, VPerson } from './mapData';

export interface Base {
  persones: Record<string, { x: number; y: number }>;
  unions: Record<string, { x: number; y: number; sy?: number }>;
}

export const snapshot = (md: MapData): Base => ({
  persones: Object.fromEntries(md.persones.map((p) => [p.id, { x: p.x, y: p.y }])),
  unions: Object.fromEntries(md.unions.map((u) => [u.id, { x: u.x, y: u.y, ...(u.sy !== undefined ? { sy: u.sy } : {}) }])),
});

export const linkKey = (u: string, p: string, t: string) => `${u}|${p}|${t}`;

export interface FoldBlock {
  id: string;
  g0: number;
  top: VPerson[];
  sota: string[];
}

/** Blocs plegables: col·laterals amb persones per sota de la primera fila. */
export function blocsPlegables(md: MapData): (MapData['blocs'][number] & FoldBlock)[] {
  const byId = new Map(md.persones.map((p) => [p.id, p]));
  return md.blocs
    .filter((b) => b.id.startsWith('bl:'))
    .map((b) => {
      const ps = b.membres.map((id) => byId.get(id)!);
      const g0 = Math.min(...ps.map((p) => p.g));
      return { ...b, g0, top: ps.filter((p) => p.g === g0), sota: ps.filter((p) => p.g > g0).map((p) => p.id) };
    })
    .filter((b) => b.sota.length > 0);
}

/** Persones i unions amagades amb aquests blocs plegats. */
export function amagats(md: MapData, blocs: FoldBlock[], plegats: Set<string>) {
  const amagades = new Set<string>(), unionsAmagades = new Set<string>();
  for (const b of blocs) if (plegats.has(b.id)) for (const id of b.sota) amagades.add(id);
  // unió amagada: algun cònjuge amagat
  for (const u of md.unions) if (u.p.some((x) => amagades.has(x))) unionsAmagades.add(u.id);
  // persones de la primera fila del bloc: els cònjuges (sense origen) també es pleguen
  for (const b of blocs)
    if (plegats.has(b.id))
      for (const p of b.top)
        if (!p.o) {
          amagades.add(p.id);
          for (const u of p.u ?? []) unionsAmagades.add(u);
        }
  return { amagades, unionsAmagades };
}

const fullTree = (md: MapData): Tree => {
  const persones: Tree['persones'] = {};
  for (const p of md.persones) persones[p.id] = { id: p.id } as Tree['persones'][string];
  const t: Tree = { id: md.arbre, nom: md.nom, font: { fitxer: '', format: 'gedcom' }, persones, unions: {}, ordre: md.persones.map((p) => p.id) };
  for (const u of md.unions) t.unions[u.id] = { id: u.id, parella: u.p, fills: u.f, tipus: 'matrimoni' } as Tree['unions'][string];
  return t;
};

export interface Positions {
  persones: Record<string, number>;
  unions: Record<string, number>;
}

/** Compacta amb els blocs plegats (persones amagades fora). */
export function compacta(md: MapData, base: Base, amagades: Set<string>, unionsAmagades: Set<string>): Positions {
  const lay: Layout = { nom: 'plegat', arbre: md.arbre, font: '', persones: {}, unions: {} };
  for (const [id, p] of Object.entries(base.persones)) lay.persones[id] = { x: p.x, y: p.y };
  for (const [id, u] of Object.entries(base.unions)) if (!unionsAmagades.has(id)) lay.unions[id] = { ...u };
  const visibles = new Set(md.persones.filter((p) => !amagades.has(p.id)).map((p) => p.id));
  const m = md.motor ?? { sepParella: 10, sepGermans: 12, sepBlocs: 20, sepBarres: 10 };
  const bloc = Object.fromEntries(md.persones.map((p) => [p.id, p.bl]));
  const cr = compactLayout(fullTree(md), lay, { ...m, fitxaW: md.card.w, bloc, centre: md.arrel, visibles, tolerancia: 0.25, millora: 1e-5, iteracions: 600 });
  const px: Record<string, number> = {}, ux: Record<string, number> = {};
  for (const id of visibles) px[id] = cr.layout.persones[id].x;
  for (const [id, u] of Object.entries(cr.layout.unions)) ux[id] = u.x;
  return { persones: px, unions: ux };
}

/** Traça les línies de les persones i unions visibles amb aquestes posicions. */
export function traca(md: MapData, base: Base, pos: Positions, amagades: Set<string>, unionsAmagades: Set<string>): Map<string, number[]> {
  const all = fullTree(md);
  const vis: Tree = { ...all, persones: {}, unions: {} };
  const lay: Layout = { nom: 'plegat', arbre: md.arbre, font: '', persones: {}, unions: {} };
  for (const p of md.persones)
    if (!amagades.has(p.id)) {
      vis.persones[p.id] = all.persones[p.id];
      lay.persones[p.id] = { x: pos.persones[p.id] ?? base.persones[p.id].x, y: base.persones[p.id].y };
    }
  for (const u of Object.values(all.unions)) {
    if (unionsAmagades.has(u.id) || !u.parella.every((p) => vis.persones[p])) continue;
    vis.unions[u.id] = { ...u, fills: u.fills.filter((k) => vis.persones[k]) };
    lay.unions[u.id] = { ...base.unions[u.id], x: pos.unions[u.id] ?? base.unions[u.id].x };
  }
  const ro = routeLayout(vis, lay, { cardW: md.card.w, cardH: md.card.h });
  const links = new Map<string, number[]>();
  const r1 = (v: number) => Math.round(v * 10) / 10;
  for (const l of ro.links) links.set(linkKey(l.union, l.persona, l.tipus === 'conjuge' ? 'c' : l.tipus === 'fill' ? 'f' : 'b'), l.punts.flatMap((q) => [r1(q.x), r1(q.y)]));
  return links;
}

/** Taula precalculada (Node): posicions amb cada bloc plegat sol i amb tots plegats ('*'). */
export function precalcula(md: MapData): NonNullable<MapData['plegats']> {
  const base = snapshot(md);
  const blocs = blocsPlegables(md);
  const out: NonNullable<MapData['plegats']> = {};
  const r1 = (v: number) => Math.round(v * 10) / 10;
  for (const ids of [...blocs.map((b) => [b.id]), blocs.map((b) => b.id)]) {
    const { amagades, unionsAmagades } = amagats(md, blocs, new Set(ids));
    const pos = compacta(md, base, amagades, unionsAmagades);
    out[ids.length === 1 && blocs.length > 1 ? ids[0] : '*'] = {
      p: md.persones.map((p) => (pos.persones[p.id] === undefined ? null : r1(pos.persones[p.id]))),
      u: md.unions.map((u) => (pos.unions[u.id] === undefined ? null : r1(pos.unions[u.id]))),
    };
  }
  return out;
}

/** Posicions per a uns blocs plegats: de la taula si hi són, si no es calculen. */
export function posicions(md: MapData, base: Base, plegats: Set<string>, nBlocs: number, amagades: Set<string>, unionsAmagades: Set<string>): { pos: Positions; precalculat: boolean } {
  const key = plegats.size === 1 ? [...plegats][0] : plegats.size === nBlocs ? '*' : undefined;
  const tab = key ? md.plegats?.[key] : undefined;
  if (tab) {
    const pos: Positions = { persones: {}, unions: {} };
    md.persones.forEach((p, i) => tab.p[i] !== null && (pos.persones[p.id] = tab.p[i]!));
    md.unions.forEach((u, i) => tab.u[i] !== null && (pos.unions[u.id] = tab.u[i]!));
    return { pos, precalculat: true };
  }
  return { pos: compacta(md, base, amagades, unionsAmagades), precalculat: false };
}
