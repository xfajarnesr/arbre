// Generació de cada persona: cònjuges a la mateixa fila, fills a +1. Relativa a una persona arrel (0).
import type { Tree } from '../model/types';
import { fullName } from './graph';

export interface GenConflict {
  persona: string;
  /** Generació ja assignada i la que demana la restricció. */
  te: number;
  demana: number;
  via: string;
}

export interface Incoherence {
  persona: string;
  tipus: 'fora-de-generacio' | 'pare-massa-jove' | 'pare-massa-gran' | 'parella-molt-desigual';
  detall: string;
}

export interface GenerationResult {
  arrel: string;
  gen: Record<string, number>;
  /** Persones no connectades amb l'arrel (cada component amb la seva pròpia referència). */
  components: number;
  conflictes: GenConflict[];
  /** Any de naixement mitjà (mediana) per generació. */
  medianaAny: Record<number, number>;
  incoherencies: Incoherence[];
}

export function computeGenerations(t: Tree, arrel: string, opts = { tolerancia: 30, minPares: 15, maxPares: 60, maxParella: 25 }): GenerationResult {
  // Arestes: persona → [veí, delta]
  const adj = new Map<string, { to: string; d: number; via: string }[]>();
  const add = (a: string, b: string, d: number, via: string) => {
    adj.set(a, [...(adj.get(a) ?? []), { to: b, d, via }]);
    adj.set(b, [...(adj.get(b) ?? []), { to: a, d: -d, via }]);
  };
  for (const u of Object.values(t.unions)) {
    const [a, b] = u.parella;
    if (a && b) add(a, b, 0, `parella ${u.id}`);
    const ref = u.parella[0];
    if (ref) for (const c of u.fills) add(ref, c, 1, `fill ${u.id}`);
    else if (u.fills.length > 1) for (const c of u.fills.slice(1)) add(u.fills[0], c, 0, `germans ${u.id}`);
  }
  const gen: Record<string, number> = {};
  const conflictes: GenConflict[] = [];
  let components = 0;
  const starts = [arrel, ...t.ordre.filter((id) => id !== arrel)];
  for (const s of starts) {
    if (s in gen || !t.persones[s]) continue;
    components++;
    gen[s] = 0;
    const queue = [s];
    while (queue.length) {
      const p = queue.shift()!;
      for (const e of adj.get(p) ?? []) {
        const want = gen[p] + e.d;
        if (!(e.to in gen)) {
          gen[e.to] = want;
          queue.push(e.to);
        } else if (gen[e.to] !== want && e.to > p) {
          // cada aresta es veu dues vegades; comptem-la un sol cop
          conflictes.push({ persona: e.to, te: gen[e.to], demana: want, via: e.via });
        }
      }
    }
  }

  // Coherència amb l'any de naixement
  const years: Record<number, number[]> = {};
  for (const id of t.ordre) {
    const y = t.persones[id].naixement.year;
    if (y !== undefined) (years[gen[id]] ??= []).push(y);
  }
  const medianaAny: Record<number, number> = {};
  for (const [g, ys] of Object.entries(years)) {
    const s = [...ys].sort((a, b) => a - b);
    medianaAny[Number(g)] = s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
  }
  const incoherencies: Incoherence[] = [];
  for (const id of t.ordre) {
    const y = t.persones[id].naixement.year;
    const m = medianaAny[gen[id]];
    if (y !== undefined && m !== undefined && Math.abs(y - m) > opts.tolerancia)
      incoherencies.push({ persona: id, tipus: 'fora-de-generacio', detall: `${fullName(t, id)} (${y}) a la generació ${gen[id]}, on la mediana és ${m}` });
  }
  for (const u of Object.values(t.unions)) {
    const ys = u.parella.map((p) => t.persones[p].naixement.year);
    if (ys.length === 2 && ys[0] !== undefined && ys[1] !== undefined && Math.abs(ys[0] - ys[1]) > opts.maxParella)
      incoherencies.push({ persona: u.parella[0], tipus: 'parella-molt-desigual', detall: `${fullName(t, u.parella[0])} (${ys[0]}) i ${fullName(t, u.parella[1])} (${ys[1]})` });
    for (const c of u.fills) {
      const yc = t.persones[c].naixement.year;
      if (yc === undefined) continue;
      u.parella.forEach((p, i) => {
        const yp = ys[i];
        if (yp === undefined) return;
        const gap = yc - yp;
        if (gap < opts.minPares)
          incoherencies.push({ persona: c, tipus: 'pare-massa-jove', detall: `${fullName(t, c)} (${yc}) amb progenitor ${fullName(t, p)} (${yp}): ${gap} anys` });
        else if (gap > opts.maxPares)
          incoherencies.push({ persona: c, tipus: 'pare-massa-gran', detall: `${fullName(t, c)} (${yc}) amb progenitor ${fullName(t, p)} (${yp}): ${gap} anys` });
      });
    }
  }
  return { arrel, gen, components, conflictes, medianaAny, incoherencies };
}
