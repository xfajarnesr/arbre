// Dades del visor local i del pòster (Node). El càlcul és a src/viz/dades.ts, compartit amb el visor publicat.
import type { TreeFile } from '../model/types';
import { mapDataDe, VIZ_OPTS } from '../viz/dades';
import type { MapData } from '../viz/mapData';

export { VIZ_OPTS };

export function vizData(t: TreeFile): MapData {
  return mapDataDe(t).md;
}
