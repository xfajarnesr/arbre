// Worker del visor publicat: resposta de l'Apps Script → MapData, sense bloquejar la pantalla.
import type { Decisions } from '../layout/columnBlocks';
import { mapDataDe } from '../viz/dades';
import { arbreDeResposta, type RespostaOk } from './api';

export interface Peticio {
  resposta: RespostaOk;
  /** Decisions calculades abans en aquest aparell (si el full no en té). */
  decisionsLocals?: Decisions;
}

self.onmessage = (e: MessageEvent<Peticio>) => {
  try {
    const t0 = performance.now();
    const { t, decisions, avisos } = arbreDeResposta(e.data.resposta);
    const t1 = performance.now();
    const origen = decisions ? 'full' : e.data.decisionsLocals ? 'aparell' : 'cap';
    if (origen === 'cap') self.postMessage({ tipus: 'optimitzant' });
    const info = mapDataDe(t, decisions ?? e.data.decisionsLocals);
    self.postMessage({ tipus: 'fet', ...info, origen, avisos, ms: { lectura: Math.round(t1 - t0), ...info.ms } });
  } catch (err) {
    self.postMessage({ tipus: 'error', missatge: err instanceof Error ? err.message : String(err) });
  }
};
