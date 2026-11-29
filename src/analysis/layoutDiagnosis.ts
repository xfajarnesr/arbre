// Diagnòstic d'una disposició respecte de les generacions: files comunes i distàncies fill–pares.
import type { Layout, Tree } from '../model/types';
import { fullName, indexTree, parentsOf } from './graph';

export interface GenRow {
  gen: number;
  persones: number;
  /** y més freqüent de la generació (la «fila comuna»). */
  filaY: number;
  foraDeFila: number;
  /** Pitjor fill d'aquesta generació: distància vertical fins a la mitjana dels seus pares. */
  maxFillPares?: { persona: string; nom: string; dy: number; files: number };
}

export interface LayoutDiagnosis {
  layout: string;
  /** Separació típica entre files (mediana de dy fill–pares). */
  pasFila: number;
  files: GenRow[];
  totalForaDeFila: number;
  /** Fills que queden més amunt (o a la mateixa alçada) que els pares. */
  fillsPerSobre: string[];
  /** Parelles amb els cònjuges a alçades diferents, de més a menys. */
  parellesDesalineades: { union: string; a: string; b: string; dy: number; files: number }[];
  /** Fitxa individual per a persones destacades. */
  destacats: Record<string, { nom: string; gen: number; y: number; filaY: number; filesForaFila: number; dyPares?: number; filesPares?: number }>;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

export function diagnoseLayout(t: Tree, layout: Layout, gen: Record<string, number>, destacar: string[] = [], tol = 1): LayoutDiagnosis {
  const idx = indexTree(t);
  const y = (id: string) => layout.persones[id]?.y;
  const dyPares = (id: string) => {
    const ps = parentsOf(t, idx, id).filter((p) => y(p) !== undefined);
    if (!ps.length || y(id) === undefined) return undefined;
    return y(id)! - ps.reduce((s, p) => s + y(p)!, 0) / ps.length;
  };
  const allDy = t.ordre.map(dyPares).filter((d): d is number => d !== undefined);
  const pasFila = median(allDy) || 1;

  const byGen = new Map<number, string[]>();
  for (const id of t.ordre) if (y(id) !== undefined) byGen.set(gen[id], [...(byGen.get(gen[id]) ?? []), id]);
  const filaY = new Map<number, number>();
  const files: GenRow[] = [];
  let totalForaDeFila = 0;
  for (const g of [...byGen.keys()].sort((a, b) => a - b)) {
    const ids = byGen.get(g)!;
    const count = new Map<number, number>();
    for (const id of ids) count.set(y(id)!, (count.get(y(id)!) ?? 0) + 1);
    const fy = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    filaY.set(g, fy);
    const fora = ids.filter((id) => Math.abs(y(id)! - fy) > tol).length;
    totalForaDeFila += fora;
    let worst: GenRow['maxFillPares'];
    for (const id of ids) {
      const d = dyPares(id);
      if (d === undefined) continue;
      if (!worst || Math.abs(d) > Math.abs(worst.dy)) worst = { persona: id, nom: fullName(t, id), dy: Math.round(d), files: Math.round((d / pasFila) * 10) / 10 };
    }
    files.push({ gen: g, persones: ids.length, filaY: fy, foraDeFila: fora, ...(worst ? { maxFillPares: worst } : {}) });
  }

  const fillsPerSobre = t.ordre.filter((id) => (dyPares(id) ?? 1) <= 0);
  const parellesDesalineades = Object.values(t.unions)
    .filter((u) => u.parella.length === 2 && u.parella.every((p) => y(p) !== undefined))
    .map((u) => {
      const dy = Math.abs(y(u.parella[0])! - y(u.parella[1])!);
      return { union: u.id, a: u.parella[0], b: u.parella[1], dy, files: Math.round((dy / pasFila) * 10) / 10 };
    })
    .filter((p) => p.dy > tol)
    .sort((a, b) => b.dy - a.dy);

  const destacats: LayoutDiagnosis['destacats'] = {};
  for (const id of destacar) {
    if (y(id) === undefined) continue;
    const d = dyPares(id);
    const fy = filaY.get(gen[id])!;
    destacats[id] = {
      nom: fullName(t, id),
      gen: gen[id],
      y: y(id)!,
      filaY: fy,
      filesForaFila: Math.round(((y(id)! - fy) / pasFila) * 10) / 10,
      ...(d !== undefined ? { dyPares: Math.round(d), filesPares: Math.round((d / pasFila) * 10) / 10 } : {}),
    };
  }
  return { layout: layout.nom, pasFila, files, totalForaDeFila, fillsPerSobre, parellesDesalineades, destacats };
}
