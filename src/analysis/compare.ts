// Comparació entre dues importacions (mateix arbre, formats o versions diferents).
import type { Layout, Point, Tree } from '../model/types';

export interface TreeDiff {
  nomesA: string[];
  nomesB: string[];
  /** Diferències camp a camp: "FI12.naixement.place: 'X' → 'Y'". */
  camps: string[];
}

const norm = (v: unknown): unknown => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v);

function diffObj(prefix: string, a: any, b: any, out: string[]) {
  const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
  for (const k of keys) {
    if (k === 'id') continue;
    const va = a?.[k];
    const vb = b?.[k];
    if (va && vb && typeof va === 'object' && !Array.isArray(va)) diffObj(`${prefix}.${k}`, va, vb, out);
    else if (JSON.stringify(norm(Array.isArray(va) ? va.join('|') : va) ?? null) !== JSON.stringify(norm(Array.isArray(vb) ? vb.join('|') : vb) ?? null))
      out.push(`${prefix}.${k}: ${JSON.stringify(va)} → ${JSON.stringify(vb)}`);
  }
}

export function diffTrees(a: Tree, b: Tree): TreeDiff {
  const camps: string[] = [];
  const pa = new Set(Object.keys(a.persones));
  const pb = new Set(Object.keys(b.persones));
  for (const id of pa) if (pb.has(id)) diffObj(id, a.persones[id], b.persones[id], camps);
  const ua = new Set(Object.keys(a.unions));
  const ub = new Set(Object.keys(b.unions));
  for (const id of ua) if (ub.has(id)) diffObj(id, a.unions[id], b.unions[id], camps);
  return {
    nomesA: [...pa].filter((x) => !pb.has(x)).concat([...ua].filter((x) => !ub.has(x))),
    nomesB: [...pb].filter((x) => !pa.has(x)).concat([...ub].filter((x) => !ua.has(x))),
    camps,
  };
}

export interface LayoutDiff {
  /** Desplaçament més freqüent (B − A): si tot el mapa s'ha mogut en bloc. */
  translacio: Point;
  /** Elements que no segueixen la translació comuna. */
  persones: { id: string; a: Point; b: Point; delta: Point }[];
  unions: { id: string; a: Point; b: Point; delta: Point }[];
  totalPersones: number;
  totalUnions: number;
}

function mode(ds: Point[]): Point {
  const c = new Map<string, number>();
  for (const d of ds) c.set(`${d.x},${d.y}`, (c.get(`${d.x},${d.y}`) ?? 0) + 1);
  const best = [...c.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '0,0';
  const [x, y] = best.split(',').map(Number);
  return { x, y };
}

export function diffLayouts(a: Layout, b: Layout): LayoutDiff {
  const pairs = (ma: Record<string, Point>, mb: Record<string, Point>) =>
    Object.keys(ma).filter((id) => mb[id]).map((id) => ({ id, a: ma[id], b: mb[id], delta: { x: mb[id].x - ma[id].x, y: mb[id].y - ma[id].y } }));
  const pp = pairs(a.persones, b.persones);
  const pu = pairs(a.unions, b.unions);
  const translacio = mode(pp.map((p) => p.delta));
  const off = (e: { delta: Point }) => e.delta.x !== translacio.x || e.delta.y !== translacio.y;
  return { translacio, persones: pp.filter(off), unions: pu.filter(off), totalPersones: pp.length, totalUnions: pu.length };
}
