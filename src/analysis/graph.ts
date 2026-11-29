// Relacions bàsiques derivades del model: pares, fills, unions de cada persona.
import type { Tree } from '../model/types';

export interface Index {
  /** Unió d'origen (on la persona és fill). */
  origen: Map<string, string>;
  /** Unions on la persona és cònjuge. */
  unionsDe: Map<string, string[]>;
}

export function indexTree(t: Tree): Index {
  const origen = new Map<string, string>();
  const unionsDe = new Map<string, string[]>();
  for (const u of Object.values(t.unions)) {
    for (const c of u.fills) origen.set(c, u.id);
    for (const p of u.parella) unionsDe.set(p, [...(unionsDe.get(p) ?? []), u.id]);
  }
  return { origen, unionsDe };
}

export function parentsOf(t: Tree, idx: Index, id: string): string[] {
  const u = idx.origen.get(id);
  return u ? t.unions[u].parella : [];
}

/** Tots els avantpassats (sense incloure la persona). */
export function ancestors(t: Tree, idx: Index, id: string): Set<string> {
  const out = new Set<string>();
  const stack = [...parentsOf(t, idx, id)];
  while (stack.length) {
    const p = stack.pop()!;
    if (out.has(p)) continue;
    out.add(p);
    stack.push(...parentsOf(t, idx, p));
  }
  return out;
}

export function fullName(t: Tree, id: string): string {
  const p = t.persones[id];
  if (!p) return id;
  return [p.noms || '?', p.cognom1, p.cognom2].filter(Boolean).join(' ');
}

/** Busca persones per nom (sense accents ni majúscules). */
export function findByName(t: Tree, query: string): string[] {
  const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const q = norm(query);
  return t.ordre.filter((id) => norm(fullName(t, id)).includes(q));
}
