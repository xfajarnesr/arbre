// npm run bench → sessió 0.6: mètriques de la 0.2 per a D2 (escala 0.4: fitxes 60 × 40) i per a la
// configuració del visor (fitxes 120 × 56), i prova d'estabilitat. Escriu out/bench-<etiqueta>.json.
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { findByName, fullName, indexTree } from '../src/analysis/graph';
import { computeMetrics } from '../src/metrics/metrics';
import { carregaDefinitiu } from '../src/node/dades';
import { casos } from '../src/node/casos';
import type { TreeFile } from '../src/model/types';
import { layout, treeForRouting, type LayoutOptions, type LayoutResult } from '../src/layout/columnBlocks';
import { routeLayout } from '../src/render/route';
import { VIZ_OPTS } from '../src/node/vizData';

const APP = resolve(import.meta.dirname, '..');
const def = carregaDefinitiu(APP);
const tag = process.argv[2] ?? 'ara';
const only = process.argv[3];
const D2: Partial<LayoutOptions> = { sepParella: 10, sepGermans: 12, sepBlocs: 20, sepBarres: 10 };
const CONFIGS: Record<string, Partial<LayoutOptions>> = { D2, visor: VIZ_OPTS };

function measure(t: TreeFile, r: LayoutResult, o: Partial<LayoutOptions>) {
  const rt = treeForRouting(t, r);
  const ro = routeLayout(rt.tree, rt.layout, { cardW: o.fitxaW ?? 60, cardH: o.fitxaH ?? 40 });
  const m = computeMetrics(t, r.layout, ro, t.generacio);
  return { encreuaments: m.encreuaments, contactes: m.contactes, superposicions: m.superposicions, fitxes: m.fitxesTravessades,
    longitud: Math.round(m.longitudTotal), mesLlarga: m.liniaMesLlarga ? [Math.round(m.liniaMesLlarga.longitud), m.liniaMesLlarga.nom] : null,
    colzes: m.colzes, amplada: Math.round(m.amplada), alcada: Math.round(m.alcada), foraDeFila: m.foraDeFila,
    inversions: m.germans.inversions, unionsDesordenades: m.germans.unionsDesordenades,
    punts: m.puntsEncreuament.map((p) => [Math.round(p.x), Math.round(p.y)]) };
}

function stability(base: LayoutResult, o: Partial<LayoutOptions>, name: string) {
  const id = findByName(def, name)[0];
  const t2 = structuredClone(def);
  const idx = indexTree(t2);
  const nou = 'NOU-PROVA';
  t2.persones[nou] = { id: nou, noms: 'Nou', cognom1: 'Prova', cognom2: '', sexe: 'U', naixement: { year: 2026, sortKey: 20260000 }, defuncio: {}, notes: '', fonts: [] } as never;
  t2.ordre.push(nou);
  t2.generacio[nou] = t2.generacio[id] + 1;
  const us = idx.unionsDe.get(id) ?? [];
  if (us.length) t2.unions[us[0]].fills.push(nou);
  else t2.unions['U-NOU'] = { id: 'U-NOU', parella: [id], fills: [nou], tipus: 'desconegut' } as never;
  const r = layout(t2, { ...o, decisions: base.decisions, anterior: base.layout });
  let mogudes = 0, fora = 0, mitja = 0, max = 0;
  const half = (o.fitxaW ?? 60) / 2;
  for (const [k, v] of Object.entries(base.layout.persones)) {
    const d = Math.abs(r.layout.persones[k].x - v.x);
    max = Math.max(max, d);
    if (d > half) mitja++;
    if (d > 0.5) { mogudes++; if (base.bloc[k] !== base.bloc[id]) fora++; }
  }
  const m = measure(t2, r, o);
  return { nom: fullName(def, id), mogudes, fora, mitjaFitxa: mitja, max: Math.round(max), encreuaments: m.encreuaments };
}

const out: Record<string, unknown> = {};
for (const [k, o] of Object.entries(CONFIGS)) {
  if (only && only !== k) continue;
  const t0 = Date.now();
  const r = layout(def, o);
  const ms = Date.now() - t0;
  const m = measure(def, r, o);
  const st = casos().estabilitat.map((n) => stability(r, o, n));
  out[k] = { ms, ...m, salts: r.cost.salts, estabilitat: st, avisos: r.avisos.length };
  const { punts, ...rest } = m;
  console.log(k, ms + ' ms', JSON.stringify(rest));
  console.log('  salts', JSON.stringify(r.cost.salts.map((s) => [s.nom.slice(0, 40), s.creua])));
  console.log('  estabilitat', JSON.stringify(st.map((s) => [s.nom, s.mogudes, s.fora, s.mitjaFitxa, s.max, s.encreuaments])));
  console.log('  punts', JSON.stringify(punts));
}
mkdirSync(resolve(APP, 'out'), { recursive: true });
writeFileSync(resolve(APP, `out/bench-${tag}.json`), JSON.stringify(out, null, 1));
// decisions de la D2 actual (per a proves)
if (!only || only === 'D2') writeFileSync(resolve(APP, 'out/bench-dec.json'), JSON.stringify(layout(def, D2).decisions));
