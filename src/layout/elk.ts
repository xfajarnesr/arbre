// Disposició C: ELK Layered (elkjs) com a referència genèrica.
//
// Graf: un node per persona (fitxa) i un node per unió (petit). Arestes cònjuge → unió → fill.
// Capes fixades per generació: persona de generació g a la capa 2(g − gmin), la seva unió a la capa
// 2(g − gmin) + 1. Totes les arestes salten exactament una capa. ELK decideix l'ordre dins de cada capa
// (minimització d'encreuaments) i la x (col·locació de nodes). Després la y es fixa a generació × altFila
// perquè les files coincideixin amb les de D; ELK ja posa cada capa a una sola alçada, així que només és un
// canvi d'escala vertical (es comprova i s'avisa si no es compleix).
import ELK from 'elkjs/lib/elk.bundled.js';
import type { Layout, Tree } from '../model/types';
import { routeLayout, type UnionPoint } from '../render/route';
import { crossings } from '../metrics/metrics';

export interface ElkOptions {
  altFila: number;
  fitxaW: number;
  fitxaH: number;
  /** Mida del node d'unió. */
  unioW: number;
  /** Opcions d'ELK (claus «elk.…») que se sumen a les de base. */
  elk: Record<string, string>;
  /** Ordre de model: persones de cada capa per ordre de naixement dels germans (ELK el pot respectar). */
  ordreModel: boolean;
}

export const DEFAULT_ELK: ElkOptions = { altFila: 130, fitxaW: 60, fitxaH: 40, unioW: 8, elk: {}, ordreModel: true };

export const ELK_BASE: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.layering.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.spacing.nodeNode': '20',
  'elk.layered.spacing.nodeNodeBetweenLayers': '40',
  'elk.layered.spacing.edgeNodeBetweenLayers': '10',
  'elk.layered.thoroughness': '7',
  'elk.randomSeed': '1',
  'elk.separateConnectedComponents': 'false',
};

export interface ElkResult {
  layout: Layout;
  /** Capa assignada per ELK a cada node (per comprovar que respecta les generacions). */
  capesOk: boolean;
  avisos: string[];
  ms: number;
  opcions: Record<string, string>;
}

let elk: InstanceType<typeof ELK> | undefined;

export async function layoutElk(t: Tree & { generacio: Record<string, number> }, opts: Partial<ElkOptions> = {}, nom = 'C'): Promise<ElkResult> {
  const o: ElkOptions = { ...DEFAULT_ELK, ...opts, elk: { ...(opts.elk ?? {}) } };
  const gen = t.generacio;
  const gmin = Math.min(...Object.values(gen));
  const avisos: string[] = [];
  elk ??= new ELK();

  // Ordre de model: recorregut des dels més antics, germans per naixement (Union.fills ja ve ordenat).
  const order: string[] = [];
  const seen = new Set<string>();
  const unionsOf = new Map<string, string[]>();
  for (const u of Object.values(t.unions)) for (const p of u.parella) unionsOf.set(p, [...(unionsOf.get(p) ?? []), u.id]);
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    order.push(id);
    for (const uid of unionsOf.get(id) ?? []) {
      for (const q of t.unions[uid].parella) visit(q);
      for (const c of t.unions[uid].fills) visit(c);
    }
  };
  const ids = Object.keys(t.persones).filter((id) => gen[id] !== undefined);
  [...ids].sort((a, b) => gen[a] - gen[b] || t.ordre.indexOf(a) - t.ordre.indexOf(b)).forEach(visit);

  const layerOf = (id: string) => 2 * (gen[id] - gmin) + 2; // marge de 2 per a unions sense pares
  const nodes: { id: string; width: number; height: number; layoutOptions: Record<string, string> }[] = [];
  const edges: { id: string; sources: string[]; targets: string[] }[] = [];
  const unionLayer: Record<string, number> = {};
  const useUnion = Object.values(t.unions).filter((u) => {
    const sp = u.parella.filter((p) => gen[p] !== undefined), ch = u.fills.filter((c) => gen[c] !== undefined);
    return sp.length + ch.length >= 2 && !(sp.length === 1 && ch.length === 0);
  });
  for (const id of order) nodes.push({ id: `P:${id}`, width: o.fitxaW, height: o.fitxaH, layoutOptions: { 'elk.layered.layering.layerChoiceConstraint': String(layerOf(id)) } });
  for (const u of useUnion) {
    const sp = u.parella.filter((p) => gen[p] !== undefined);
    const L = sp.length ? layerOf(sp[0]) + 1 : layerOf(u.fills[0]) - 1;
    unionLayer[u.id] = L;
    nodes.push({ id: `U:${u.id}`, width: o.unioW, height: o.unioW, layoutOptions: { 'elk.layered.layering.layerChoiceConstraint': String(L) } });
    for (const p of sp) edges.push({ id: `e:${p}:${u.id}`, sources: [`P:${p}`], targets: [`U:${u.id}`] });
    for (const c of u.fills.filter((c) => gen[c] !== undefined)) edges.push({ id: `e:${u.id}:${c}`, sources: [`U:${u.id}`], targets: [`P:${c}`] });
  }
  const opcions = { ...ELK_BASE, ...(o.ordreModel ? { 'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES' } : {}), ...o.elk };
  const t0 = Date.now();
  const g = await elk.layout({ id: 'root', layoutOptions: opcions, children: nodes, edges });
  const ms = Date.now() - t0;

  // Comprovació de capes: totes les persones d'una generació a la mateixa y, i generacions en ordre.
  const pos = new Map<string, { x: number; y: number }>();
  for (const n of g.children ?? []) pos.set(n.id, { x: (n.x ?? 0) + (n.width ?? 0) / 2, y: (n.y ?? 0) + (n.height ?? 0) / 2 });
  const yByGen = new Map<number, Set<number>>();
  for (const id of ids) {
    const p = pos.get(`P:${id}`)!;
    yByGen.set(gen[id], (yByGen.get(gen[id]) ?? new Set()).add(Math.round(p.y)));
  }
  const gens = [...yByGen.keys()].sort((a, b) => a - b);
  let capesOk = gens.every((k) => yByGen.get(k)!.size === 1);
  for (let i = 1; capesOk && i < gens.length; i++) if ([...yByGen.get(gens[i])!][0] <= [...yByGen.get(gens[i - 1])!][0]) capesOk = false;
  for (const u of useUnion) {
    const sp = u.parella.filter((p) => gen[p] !== undefined);
    const pu = pos.get(`U:${u.id}`)!;
    if (sp.length && pu.y <= pos.get(`P:${sp[0]}`)!.y) capesOk = false;
  }
  if (!capesOk) avisos.push('ELK no ha respectat les capes per generació');

  const x0 = Math.min(...ids.map((id) => pos.get(`P:${id}`)!.x));
  const persones: Layout['persones'] = {};
  for (const id of ids) persones[id] = { x: Math.round((pos.get(`P:${id}`)!.x - x0) * 100) / 100, y: gen[id] * o.altFila };
  const unions: Record<string, UnionPoint> = {};
  for (const u of useUnion) {
    const sp = u.parella.filter((p) => gen[p] !== undefined);
    const row = sp.length ? gen[sp[0]] * o.altFila : (gen[u.fills[0]] - 1) * o.altFila;
    unions[u.id] = { x: Math.round((pos.get(`U:${u.id}`)!.x - x0) * 100) / 100, y: row + o.fitxaH / 2 + 30 };
  }
  return { layout: { nom, arbre: t.id, font: `ELK Layered (elkjs), capes per generació`, persones, unions }, capesOk, avisos, ms, opcions };
}

export interface ElkCandidat {
  nom: string;
  opcions: Record<string, string>;
  ordreModel: boolean;
  encreuaments: number;
  longitud: number;
  amplada: number;
  ms: number;
}

/**
 * Cerca petita sobre ELK (l'equivalent dels reinicis de D): llavors × estratègia de col·locació × ordre de
 * model. Cada candidat es traça amb el traçat comú i es tria pels encreuaments reals i després per la
 * longitud de línies. Reproduïble (llavors fixes).
 */
export async function layoutElkCerca(
  t: Tree & { generacio: Record<string, number> },
  cfg: { llavors?: number[]; placements?: string[]; ordres?: ('PREFER_NODES' | 'NONE')[]; base?: Partial<ElkOptions> } = {},
  nom = 'C',
): Promise<ElkResult & { candidats: ElkCandidat[]; triat: ElkCandidat }> {
  const llavors = cfg.llavors ?? [1, 2, 3, 4, 5, 6, 7, 8];
  const placements = cfg.placements ?? ['BRANDES_KOEPF', 'NETWORK_SIMPLEX'];
  const ordres = cfg.ordres ?? ['PREFER_NODES', 'NONE'];
  const candidats: ElkCandidat[] = [];
  let best: { r: ElkResult; c: ElkCandidat } | undefined;
  for (const ordre of ordres)
    for (const pl of placements)
      for (const s of llavors) {
        const elkOpts = { 'elk.randomSeed': String(s), 'elk.layered.nodePlacement.strategy': pl, ...(ordre === 'PREFER_NODES' ? { 'elk.layered.considerModelOrder.strategy': 'PREFER_NODES' } : {}) };
        const r = await layoutElk(t, { ...cfg.base, elk: { ...(cfg.base?.elk ?? {}), ...elkOpts }, ordreModel: false }, nom);
        const rt = routeLayout(t, r.layout);
        const cr = crossings(rt.segments).punts.length;
        const longitud = Math.round(rt.segments.reduce((a, x) => a + (x.x2 - x.x1) + (x.y2 - x.y1), 0));
        const xs = Object.values(r.layout.persones).map((p) => p.x);
        const c: ElkCandidat = { nom: `${ordre === 'PREFER_NODES' ? 'ordre' : 'lliure'} · ${pl === 'BRANDES_KOEPF' ? 'BK' : 'NS'} · llavor ${s}`, opcions: r.opcions, ordreModel: ordre === 'PREFER_NODES', encreuaments: cr, longitud, amplada: Math.round(Math.max(...xs) - Math.min(...xs) + (cfg.base?.fitxaW ?? 60)), ms: r.ms };
        candidats.push(c);
        if (r.capesOk && (!best || cr < best.c.encreuaments || (cr === best.c.encreuaments && longitud < best.c.longitud))) best = { r, c };
      }
  if (!best) throw new Error('ELK: cap candidat respecta les capes');
  return { ...best.r, candidats, triat: best.c };
}
