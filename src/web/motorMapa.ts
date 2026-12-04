// El motor del mapa des del fil principal (3.3): un worker per al mode incremental (ràpid, sempre viu) i un
// altre, d'un sol ús, per a l'optimització completa (lenta: es pot aturar si l'arbre torna a canviar).
import type { Decisions, Fixades } from '../layout/columnBlocks';
import type { Layout, TreeFile } from '../model/types';
import type { MapData } from '../viz/mapData';

export interface ResultatIncremental {
  md: MapData;
  decisions: Decisions;
  ms: Record<string, number>;
  /** Les posicions plegades arriben després (la part lenta). */
  plegats: Promise<MapData['plegats']>;
}

type Pendent = { ok: (v: unknown) => void; ko: (e: Error) => void; plegats?: { ok: (v: MapData['plegats']) => void } };

export class MotorMapa {
  private w: Worker | null = null;
  private n = 0;
  private pendents = new Map<number, Pendent>();
  private opt: Worker | null = null;

  constructor(private url: URL) {}

  private worker(): Worker {
    if (this.w) return this.w;
    const w = new Worker(this.url);
    w.onmessage = (e) => {
      const d = e.data;
      const p = this.pendents.get(d.id);
      if (!p) return;
      if (d.tipus === 'error') {
        this.pendents.delete(d.id);
        p.ko(new Error(d.missatge));
      } else if (d.tipus === 'mapa') p.ok(d);
      else if (d.tipus === 'plegats') {
        this.pendents.delete(d.id);
        p.plegats?.ok(d.plegats);
      }
    };
    w.onerror = (e) => {
      for (const p of this.pendents.values()) p.ko(new Error(e.message || 'Error al worker del mapa'));
      this.pendents.clear();
      w.terminate();
      this.w = null;
    };
    return (this.w = w);
  }

  incremental(t: TreeFile, decisions: Decisions, anterior: Layout, fixades: Fixades, reoptimitzar = true): Promise<ResultatIncremental> {
    const id = ++this.n;
    let plegatsOk!: (v: MapData['plegats']) => void;
    const plegats = new Promise<MapData['plegats']>((ok) => (plegatsOk = ok));
    return new Promise((ok, ko) => {
      this.pendents.set(id, { ok: (d) => ok({ ...(d as Omit<ResultatIncremental, 'plegats'>), plegats }), ko, plegats: { ok: plegatsOk } });
      this.worker().postMessage({ tipus: 'incremental', id, t, decisions, anterior, fixades, reoptimitzar });
    });
  }

  /** Optimització completa en un worker a part. Una de nova atura l'anterior (que es rebutja amb «aturada»). */
  optimitza(t: TreeFile, fixades: Fixades): Promise<{ decisions: Decisions; ms: number }> {
    this.aturaOptimitzacio();
    const w = new Worker(this.url);
    this.opt = w;
    return new Promise((ok, ko) => {
      (w as Worker & { ko?: (e: Error) => void }).ko = ko;
      w.onmessage = (e) => {
        if (e.data.tipus === 'optimitzat') ok(e.data);
        else ko(new Error(e.data.missatge ?? 'Error a l’optimització'));
        w.terminate();
        if (this.opt === w) this.opt = null;
      };
      w.onerror = (e) => {
        ko(new Error(e.message || 'Error a l’optimització'));
        w.terminate();
        if (this.opt === w) this.opt = null;
      };
      w.postMessage({ tipus: 'optimitza', id: 0, t, fixades });
    });
  }

  aturaOptimitzacio() {
    const w = this.opt as (Worker & { ko?: (e: Error) => void }) | null;
    if (!w) return;
    w.terminate();
    w.ko?.(new Error('aturada'));
    this.opt = null;
  }

  get optimitzant() {
    return !!this.opt;
  }
}
