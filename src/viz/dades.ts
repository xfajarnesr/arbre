// Arbre → MapData (disposició D amb les separacions de D2, triada a la 0.5; fitxes de 120 × 56).
// Codi pur: el fan servir Node (visor local, pòster) i el navegador (visor publicat, dins d'un worker).
import { layout, type Decisions, type LayoutOptions } from '../layout/columnBlocks';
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
 */
export function mapDataDe(t: TreeFile, decisions?: Decisions, ambPlegats = true): MapDataInfo {
  const t0 = ara();
  const r = layout(t, decisions ? { ...VIZ_OPTS, decisions } : VIZ_OPTS);
  const t1 = ara();
  const { sepParella, sepGermans, sepBlocs, sepBarres } = VIZ_OPTS as Required<typeof VIZ_OPTS>;
  const md = buildMapData(t, r, { cardW: VIZ_OPTS.fitxaW, cardH: VIZ_OPTS.fitxaH }, VIZ_OPTS.altFila, { sepParella, sepGermans, sepBlocs, sepBarres });
  const t2 = ara();
  if (ambPlegats) md.plegats = precalcula(md);
  const t3 = ara();
  return { md, decisions: r.decisions, ms: { motor: Math.round(t1 - t0), mapa: Math.round(t2 - t1), plegats: Math.round(t3 - t2) }, optimitzat: !decisions };
}
