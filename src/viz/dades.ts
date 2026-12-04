// Arbre → MapData (disposició D amb les separacions de D2, triada a la 0.5; fitxes de 120 × 56).
// Codi pur: el fan servir Node (visor local, pòster) i el navegador (visor publicat, dins d'un worker).
import { layout, type Decisions, type Fixades, type LayoutOptions } from '../layout/columnBlocks';
import type { Layout } from '../model/types';
import type { TreeFile } from '../model/types';
import { buildMapData, type MapData } from './mapData';
import { precalcula } from './refold';

export const VIZ_OPTS: Partial<LayoutOptions> & { fitxaW: number; fitxaH: number; altFila: number } = {
  sepParella: 10,
  sepGermans: 12,
  sepBlocs: 20,
  sepBarres: 10,
  fitxaW: 120,
  fitxaH: 56,
  altFila: 150,
};

/** Versió de les opcions del motor: si canvien, les decisions desades ja no serveixen. */
export const VERSIO_MOTOR = 'D2-120x56-v1';

export interface MapDataInfo {
  md: MapData;
  /** Decisions de l'optimitzador (girades i costats): amb elles, el motor no ha de tornar a optimitzar. */
  decisions: Decisions;
  ms: { motor: number; mapa: number; plegats: number };
  optimitzat: boolean;
}

const ara = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Sense decisions, el motor optimitza (~12 s a l'escriptori amb 453 persones, 4.000 avaluacions).
 * Amb les decisions d'una optimització anterior, fa una sola avaluació (~60 ms) i el resultat és idèntic.
 * `fixades`: fitxes que l'editor ha fixat a mà (pestanya Posicions, disposició «visor»).
 */
export function mapDataDe(t: TreeFile, decisions?: Decisions, ambPlegats = true, fixades: Fixades = {}): MapDataInfo {
  const t0 = ara();
  const r = layout(t, decisions ? { ...VIZ_OPTS, decisions } : VIZ_OPTS, fixades);
  return acaba(t, r, t0, ambPlegats, fixades, !decisions);
}

/**
 * Mode incremental (3.3): la disposició nova queda ancorada a l'anterior (el que no canvia no es mou) i el motor
 * torna a decidir només els costats dels blocs afectats. Sense plegats: es calculen a part (`plegatsDe`).
 */
export function mapDataIncremental(t: TreeFile, decisions: Decisions, anterior: Layout, fixades: Fixades = {}, reoptimitzar = true): MapDataInfo {
  const t0 = ara();
  const r = layout(t, { ...VIZ_OPTS, decisions, anterior, reoptimitzar }, fixades);
  return acaba(t, r, t0, false, fixades, false);
}

function acaba(t: TreeFile, r: ReturnType<typeof layout>, t0: number, ambPlegats: boolean, fixades: Fixades, optimitzat: boolean): MapDataInfo {
  const t1 = ara();
  const { sepParella, sepGermans, sepBlocs, sepBarres } = VIZ_OPTS as Required<typeof VIZ_OPTS>;
  const md = buildMapData(t, r, { cardW: VIZ_OPTS.fitxaW, cardH: VIZ_OPTS.fitxaH }, VIZ_OPTS.altFila, { sepParella, sepGermans, sepBlocs, sepBarres });
  for (const p of md.persones) if (!p.pr && fixades[p.id]) p.fx = 1;
  const t2 = ara();
  if (ambPlegats) md.plegats = precalcula(md);
  const t3 = ara();
  return { md, decisions: r.decisions, ms: { motor: Math.round(t1 - t0), mapa: Math.round(t2 - t1), plegats: Math.round(t3 - t2) }, optimitzat };
}

/** Posicions precalculades amb blocs plegats (la part lenta de preparar el mapa; es pot fer després). */
export const plegatsDe = (md: MapData) => precalcula(md);

/** Optimització completa de les decisions (la fa el worker de l'editor quan canvia l'estructura del mapa). */
export function optimitzaDecisions(t: TreeFile, fixades: Fixades = {}): { decisions: Decisions; ms: number; cost: ReturnType<typeof layout>['cost'] } {
  const t0 = ara();
  const r = layout(t, VIZ_OPTS, fixades);
  return { decisions: r.decisions, cost: r.cost, ms: Math.round(ara() - t0) };
}
