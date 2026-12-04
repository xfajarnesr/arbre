// Worker del visor publicat: els càlculs del motor, sense bloquejar la pantalla.
//   · càrrega inicial: resposta de l'Apps Script → MapData (amb les decisions desades, si n'hi ha);
//   · mode incremental (3.3): l'arbre ha canviat → mapa nou ancorat a l'anterior, i després els plegats;
//   · optimització (3.3): les decisions del motor de nou, quan l'estructura del mapa ha canviat.
import type { Decisions, Fixades } from '../layout/columnBlocks';
import type { Layout, TreeFile } from '../model/types';
import { mapDataDe, mapDataIncremental, optimitzaDecisions, plegatsDe } from '../viz/dades';
import { arbreDeResposta, type RespostaOk } from './api';

export interface Peticio {
  tipus?: 'carrega';
  resposta: RespostaOk;
  /** Decisions calculades abans en aquest aparell (si el full no en té). */
  decisionsLocals?: Decisions;
}
export interface PeticioIncremental {
  tipus: 'incremental';
  id: number;
  t: TreeFile;
  decisions: Decisions;
  anterior: Layout;
  fixades: Fixades;
  /** false: aplica les decisions tal com són (p. ex. les que acaba de calcular l'optimitzador). */
  reoptimitzar?: boolean;
}
export interface PeticioOptimitza {
  tipus: 'optimitza';
  id: number;
  t: TreeFile;
  fixades: Fixades;
}

const ara = () => performance.now();

self.onmessage = (e: MessageEvent<Peticio | PeticioIncremental | PeticioOptimitza>) => {
  const d = e.data;
  try {
    if (d.tipus === 'incremental') {
      const t0 = ara();
      const info = mapDataIncremental(d.t, d.decisions, d.anterior, d.fixades, d.reoptimitzar ?? true);
      self.postMessage({ tipus: 'mapa', id: d.id, md: info.md, decisions: info.decisions, ms: { ...info.ms, total: Math.round(ara() - t0) } });
      const t1 = ara();
      const plegats = plegatsDe(info.md);
      self.postMessage({ tipus: 'plegats', id: d.id, plegats, ms: Math.round(ara() - t1) });
      return;
    }
    if (d.tipus === 'optimitza') {
      const r = optimitzaDecisions(d.t, d.fixades);
      self.postMessage({ tipus: 'optimitzat', id: d.id, decisions: r.decisions, ms: r.ms, encreuaments: r.cost.encreuamentsReals ?? r.cost.encreuamentsForcats });
      return;
    }
    const t0 = ara();
    const { t, decisions, fixades, avisos } = arbreDeResposta(d.resposta);
    const t1 = ara();
    const origen = decisions ? 'full' : d.decisionsLocals ? 'aparell' : 'cap';
    if (origen === 'cap') self.postMessage({ tipus: 'optimitzant' });
    const info = mapDataDe(t, decisions ?? d.decisionsLocals, true, fixades);
    self.postMessage({ tipus: 'fet', ...info, origen, avisos, ms: { lectura: Math.round(t1 - t0), ...info.ms } });
  } catch (err) {
    self.postMessage({ tipus: 'error', id: (d as { id?: number }).id, missatge: err instanceof Error ? err.message : String(err) });
  }
};
