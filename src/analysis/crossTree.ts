// Persones que apareixen en més d'un arbre: candidates a enllaçar.
import type { Tree } from '../model/types';

export interface CrossMatch {
  a: string;
  b: string;
  nomA: string;
  nomB: string;
  /** Camps que no coincideixen (sexe, data de naixement, cognoms). */
  diferencies: string[];
  confianca: 'alta' | 'mitjana';
}

const n = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const full = (t: Tree, id: string) => {
  const p = t.persones[id];
  return [p.noms || '?', p.cognom1, p.cognom2].filter(Boolean).join(' ');
};

/** Coincidència per nom de pila + primer cognom; la data de naixement en confirma o en rebaixa la confiança. */
export function matchAcrossTrees(a: Tree, b: Tree): CrossMatch[] {
  const out: CrossMatch[] = [];
  for (const ida of a.ordre) {
    const pa = a.persones[ida];
    if (!pa.noms || !pa.cognom1) continue;
    for (const idb of b.ordre) {
      const pb = b.persones[idb];
      if (n(pa.noms) !== n(pb.noms) || n(pa.cognom1) !== n(pb.cognom1)) continue;
      const dif: string[] = [];
      if (pa.sexe !== pb.sexe) dif.push(`sexe ${pa.sexe}/${pb.sexe}`);
      if (n(pa.cognom2) !== n(pb.cognom2)) dif.push(`segon cognom «${pa.cognom2}» / «${pb.cognom2}»`);
      const da = pa.naixement.sortKey, db = pb.naixement.sortKey;
      if (da !== undefined && db !== undefined && da !== db) dif.push(`naixement ${pa.naixement.date} / ${pb.naixement.date}`);
      if ((da === undefined) !== (db === undefined)) dif.push(`naixement només a un arbre (${pa.naixement.date ?? '—'} / ${pb.naixement.date ?? '—'})`);
      const sameYear = pa.naixement.year !== undefined && pa.naixement.year === pb.naixement.year;
      if (pa.naixement.year !== undefined && pb.naixement.year !== undefined && !sameYear) continue;
      out.push({ a: ida, b: idb, nomA: full(a, ida), nomB: full(b, idb), diferencies: dif, confianca: sameYear ? 'alta' : 'mitjana' });
    }
  }
  return out;
}
