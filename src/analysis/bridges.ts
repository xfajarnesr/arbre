// «Ponts»: parelles on tots dos cònjuges tenen família d'origen a l'arbre.
import type { Tree } from '../model/types';
import { ancestors, indexTree } from './graph';

export interface Bridge {
  union: string;
  parella: [string, string];
  /** Tots dos cònjuges són avantpassats directes (o l'arrel mateixa). */
  avantpassats: boolean;
}

export function findBridges(t: Tree, arrel: string): Bridge[] {
  const idx = indexTree(t);
  const anc = ancestors(t, idx, arrel);
  anc.add(arrel);
  const out: Bridge[] = [];
  for (const u of Object.values(t.unions)) {
    if (u.parella.length !== 2) continue;
    const [a, b] = u.parella;
    if (idx.origen.has(a) && idx.origen.has(b)) out.push({ union: u.id, parella: [a, b], avantpassats: anc.has(a) && anc.has(b) });
  }
  return out;
}
