// Comparació de l'entrada original amb el que torna del full (o del GEDCOM). Tornar una llista buida vol dir «sense diferències».
import { computeGenerations } from '../analysis/generations';
import { diffLayouts, diffTrees } from '../analysis/compare';
import type { FullData } from '../import/sheet';
import type { FullInput } from './toSheet';

const limita = (xs: string[], max = 25) => (xs.length > max ? [...xs.slice(0, max), `… i ${xs.length - max} més`] : xs);

export function comparaFull(input: FullInput, llegit: FullData): string[] {
  const out: string[] = [];
  for (const a of input.arbres) {
    const b = llegit.arbres.find((x) => x.id === a.id);
    if (!b) {
      out.push(`${a.id}: l'arbre no és al full`);
      continue;
    }
    const d = diffTrees(a.tree, b.tree);
    out.push(...limita(d.nomesA.map((x) => `${a.id}: només a l'original: ${x}`)), ...limita(d.nomesB.map((x) => `${a.id}: només al full: ${x}`)), ...limita(d.camps.map((x) => `${a.id}: ${x}`)));
    if (a.tree.ordre.join() !== b.tree.ordre.join()) out.push(`${a.id}: l'ordre de les persones no coincideix`);
    if (a.arrel !== b.arrel) out.push(`${a.id}: arrel ${a.arrel} → ${b.arrel}`);
    if (a.tree.nom !== b.tree.nom) out.push(`${a.id}: nom ${a.tree.nom} → ${b.tree.nom}`);
    if (JSON.stringify(a.tree.font) !== JSON.stringify(b.tree.font)) out.push(`${a.id}: font ${JSON.stringify(a.tree.font)} → ${JSON.stringify(b.tree.font)}`);
    if (a.arrel && a.tree.persones[a.arrel]) {
      const ga = computeGenerations(a.tree, a.arrel).gen;
      const gb = computeGenerations(b.tree, b.arrel).gen;
      if (JSON.stringify(Object.entries(ga).sort()) !== JSON.stringify(Object.entries(gb).sort())) out.push(`${a.id}: les generacions calculades no coincideixen`);
    }
  }
  for (const l of input.layouts) {
    const g = llegit.layouts.find((x) => x.disposicio === l.disposicio)?.layout;
    if (!g) {
      out.push(`disposició ${l.disposicio}: no és al full`);
      continue;
    }
    const d = diffLayouts(l.layout, g);
    const n = (o: object) => Object.keys(o).length;
    if (n(l.layout.persones) !== n(g.persones) || n(l.layout.unions) !== n(g.unions)) out.push(`disposició ${l.disposicio}: ${n(l.layout.persones)}+${n(l.layout.unions)} posicions → ${n(g.persones)}+${n(g.unions)}`);
    if (d.translacio.x !== 0 || d.translacio.y !== 0 || d.persones.length || d.unions.length) out.push(`disposició ${l.disposicio}: ${d.persones.length} persones i ${d.unions.length} unions en un altre lloc`);
  }
  const ca = input.correccions.map((x) => JSON.stringify({ ...x.c, context: x.c.context ?? null }));
  const cb = llegit.canvis.map((x) => JSON.stringify({ ...x.c, context: x.c.context ?? null }));
  if (ca.length !== cb.length) out.push(`canvis: ${ca.length} → ${cb.length}`);
  ca.forEach((s, i) => cb[i] !== s && out.length < 200 && out.push(`canvis[${i}]: ${s.slice(0, 120)} → ${(cb[i] ?? '').slice(0, 120)}`));
  const norm = (e: FullInput['enllacos'][number]) => JSON.stringify({ id: e.id, propietari: e.propietari, membres: Object.entries(e.membres).sort(), notes: e.notes ?? null });
  if (JSON.stringify(input.enllacos.map(norm)) !== JSON.stringify(llegit.enllacos.map(norm))) out.push('compartides: els enllaços entre arbres no coincideixen');
  out.push(...llegit.avisos.map((x) => `avís de lectura: ${x}`));
  return out;
}
