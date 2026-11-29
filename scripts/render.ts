// npm run render → calcula la disposició D (motor columna + blocs) per al definitiu i el Torres,
// traça A, A-gno, B, T, D i D-T amb el mateix traçat, n'escriu els SVG a out/ i la taula comparativa a
// out/metriques-0.3.md (+ .json). Llegeix data/ (npm run import si no hi és).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { diagnoseLayout } from '../src/analysis/layoutDiagnosis';
import { findByName, fullName, indexTree } from '../src/analysis/graph';
import { computeMetrics, type Metrics } from '../src/metrics/metrics';
import type { Layout, TreeFile } from '../src/model/types';
import { layout as layoutD, treeForRouting, type LayoutResult } from '../src/layout/columnBlocks';
import { routeLayout, type Segment } from '../src/render/route';
import { renderSvg } from '../src/render/svg';
import { casos } from '../src/node/casos';

const APP = resolve(import.meta.dirname, '..');
const DATA = resolve(APP, 'data');
const OUT = resolve(APP, 'out');
if (!existsSync(resolve(DATA, 'definitiu.json'))) throw new Error('No hi ha data/definitiu.json: executa primer npm run import');
mkdirSync(OUT, { recursive: true });
const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;

const def = readJson<TreeFile>(resolve(DATA, 'definitiu.json'));
const tor = readJson<TreeFile>(resolve(DATA, 'torres.json'));
const KEYS = ['A', 'A-gno', 'B', 'D', 'T', 'D-T'] as const;
const DESC: Record<string, string> = {
  A: 'manual, .ged (5) · referència',
  'A-gno': 'manual, .gno (4)',
  B: 'autoorganitzat GenoPro',
  D: 'motor columna + blocs',
  T: 'Torres (.gno)',
  'D-T': 'Torres, motor (arrel de l\'arbre)',
};
const isTorres = (k: string) => k === 'T' || k === 'D-T';

// --- Disposició D ---------------------------------------------------------------------------
const t0 = Date.now();
const dRes: Record<string, LayoutResult> = { D: layoutD(def), 'D-T': layoutD(tor) };
console.log(`D calculada en ${Date.now() - t0} ms (${dRes.D.avaluacions} + ${dRes['D-T'].avaluacions} avaluacions)`);
mkdirSync(resolve(DATA, 'layouts'), { recursive: true });
for (const k of ['D', 'D-T']) writeFileSync(resolve(DATA, 'layouts', `${k}.json`), JSON.stringify(dRes[k].layout, null, 2) + '\n', 'utf8');

const CASOS = casos();
const casD1 = findByName(def, CASOS.destacats.definitiu[0])[0];
const casT1 = findByName(tor, CASOS.destacats.torres[0])[0];
const casT2 = findByName(tor, CASOS.destacats.torres[1])[0];
const CASOS_DEF = CASOS.destacats.definitiu;
const casosDef = CASOS_DEF.flatMap((n) => findByName(def, n));
const destacatsDe = (k: string) => (isTorres(k) ? [casT1, casT2] : k === 'D' ? casosDef : [casD1]).filter(Boolean);

const res: Record<string, { m: Metrics; d: ReturnType<typeof diagnoseLayout>; avisos: string[]; segs: Segment[]; layout: Layout }> = {};
for (const k of KEYS) {
  const t = isTorres(k) ? tor : def;
  const layout = readJson<Layout>(resolve(DATA, 'layouts', `${k}.json`));
  const rt = dRes[k] ? treeForRouting(t, dRes[k]) : { tree: t, layout };
  const r = routeLayout(rt.tree, rt.layout);
  const m = computeMetrics(t, layout, r, t.generacio);
  const d = diagnoseLayout(t, layout, t.generacio, destacatsDe(k));
  res[k] = { m, d, avisos: r.avisos, segs: r.segments, layout };
  const marcats = [...destacatsDe(k), ...m.fillPares.lluny.map((x) => x.persona)];
  const svg = renderSvg(t, t.generacio, r, m, {
    titol: `${k} · ${DESC[k]} · ${t.nom}`,
    subtitol: [
      `${m.encreuaments} encreuaments (cercles vermells) · línia més llarga en vermell: ${m.liniaMesLlarga?.nom} (${m.liniaMesLlarga?.longitud})`,
      `longitud ${m.longitudTotal} · ${m.colzes} colzes · ${m.amplada} × ${m.alcada} · ${m.foraDeFila} fora de fila · halo taronja: casos marcats`,
    ],
    marcats,
  });
  writeFileSync(resolve(OUT, `${k}.svg`), svg, 'utf8');
}
writeFileSync(
  resolve(OUT, 'metriques-0.3.json'),
  JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, { ...res[k].m, avisosTracat: res[k].avisos, ...(dRes[k] ? { motor: { decisions: dRes[k].decisions, cost: dRes[k].cost, avisos: dRes[k].avisos } } : {}) }])), null, 2) + '\n',
  'utf8',
);

// --- Informe --------------------------------------------------------------------------------
const f = (n: number) => n.toLocaleString('ca-ES', { maximumFractionDigits: 2 });
const row = (label: string, fn: (m: Metrics) => string) => `| ${label} | ${KEYS.map((k) => fn(res[k].m)).join(' | ')} |`;
const md: string[] = [
  `# Comparació de disposicions (sessió 0.3)`,
  ``,
  `Generat: ${new Date().toISOString()}. Mateix traçat (0.2) per a totes: fitxa 60 × 40 centrada a la posició, línies ortogonals amb carrils.`,
  `«Files» = distància dividida pel pas de fila de la disposició (mediana fill–pares), com al diagnòstic de la 0.1. T i D-T són el Torres (19 persones): es comparen entre elles.`,
  `A de referència: .ged (5). D: motor «columna + blocs» (src/layout/columnBlocks.ts), opcions per defecte (fila 130, separacions 16/20/36, barres 14).`,
  ``,
  `| Mètrica | ${KEYS.map((k) => `${k} (${DESC[k]})`).join(' | ')} |`,
  `|---|${KEYS.map(() => '---').join('|')}|`,
  row('Encreuaments', (m) => `**${m.encreuaments}**`),
  row('Contactes · superposicions · fitxes travessades', (m) => `${m.contactes} · ${m.superposicions} · ${m.fitxesTravessades}`),
  row('Longitud total de línies', (m) => f(m.longitudTotal)),
  row('Colzes', (m) => f(m.colzes)),
  row('Amplada × alçada', (m) => `${f(m.amplada)} × ${f(m.alcada)}`),
  row('Àrea (milions u²) · proporció', (m) => `${f(Math.round(m.area / 1e5) / 10)} · ${f(m.proporcio)}`),
  row('Línia més llarga', (m) => (m.liniaMesLlarga ? `${f(m.liniaMesLlarga.longitud)} (${m.liniaMesLlarga.tipus === 'conjuge' ? 'cònjuge' : 'fill'}: ${m.liniaMesLlarga.nom})` : '—')),
  row('Pas de fila', (m) => f(m.pasFila)),
  row('Persones fora de la seva fila', (m) => `${m.foraDeFila} de ${m.persones}`),
  row('Fill–pares: desviació mitjana respecte d\'1 fila', (m) => f(m.fillPares.mitjanaDesviacio)),
  row('Fill–pares: pitjor cas', (m) => (m.fillPares.max ? `${m.fillPares.max.nom}: ${f(m.fillPares.max.files)} files` : '—')),
  row('Fills a més de 2,5 files dels pares (desviació > 1,5)', (m) => `${m.fillPares.lluny.length}`),
  row('Parelles desalineades (≥ 0,5 files)', (m) => `${m.parellesDesalineades} (${m.parellesMoltDesalineades.length})`),
  row('Germans fora d\'ordre de naixement: unions · inversions', (m) => `${m.germans.unionsDesordenades} de ${m.germans.unionsAmbGermans} · ${m.germans.inversions}`),
  row('Barres · màxim de carrils en una franja', (m) => `${m.carrils.barres} · ${m.carrils.maxCarrils}`),
  ``,
];
md.push(...dSections());
md.push(`## Casos marcats (diagnòstic per fila)`, ``);
for (const k of KEYS)
  for (const [id, x] of Object.entries(res[k].d.destacats))
    md.push(`- **${x.nom}** a ${k}: ${x.filesForaFila >= 0 ? '+' : ''}${f(x.filesForaFila)} files respecte de la fila de la seva generació; ${x.filesPares !== undefined ? `${f(x.filesPares)} files per sota dels pares` : 'sense pares a l\'arbre'} (${id}).`);
const cas2Parella = Object.values(tor.unions).find((u) => u.parella.includes(casT2));
const cc = res.T.m.parellesMoltDesalineades.find((p) => p.union === cas2Parella?.id);
if (cc) md.push(`- **Parella ${cc.nom}** (T): ${f(cc.files)} files de diferència entre els cònjuges.`);
md.push('');
for (const k of KEYS) {
  const t = isTorres(k) ? tor : def;
  const m = res[k].m;
  md.push(`### ${k}: altres casos`, ``);
  md.push(`- Fills lluny dels pares (≥ 2,5 files): ${m.fillPares.lluny.length ? m.fillPares.lluny.map((x) => `${x.nom} (${f(x.files)})`).join('; ') : 'cap'}.`);
  md.push(`- Parelles desalineades ≥ 0,5 files: ${m.parellesMoltDesalineades.length ? m.parellesMoltDesalineades.map((x) => `${x.nom} (${f(x.files)})`).join('; ') : 'cap'}.`);
  md.push(`- Germans fora d'ordre: ${m.germans.detall.length ? m.germans.detall.map((x) => `${t.unions[x.union].parella.map((p) => fullName(t, p)).join(' × ')} (${x.inversions} inv., ${x.fills} fills)`).join('; ') : 'cap'}.`);
  if (res[k].avisos.length) md.push(`- Avisos del traçat: ${res[k].avisos.join('; ')}`);
  md.push('');
}
writeFileSync(resolve(OUT, 'metriques-0.3.md'), md.join('\n'), 'utf8');
console.log(md.join('\n'));

// --- Seccions de la disposició D ------------------------------------------------------------
function dSections(): string[] {
  const out: string[] = [];
  const D = res.D.m, B = res.B.m;
  const ok = (b: boolean) => (b ? '✅' : '❌');
  out.push(`## Objectius de la D (definitiu)`, ``);
  out.push(`| Objectiu | D | Referència | |`, `|---|---|---|---|`);
  out.push(`| Encreuaments | ${D.encreuaments} | 0 | ${ok(D.encreuaments === 0)} |`);
  out.push(`| Persones fora de fila | ${D.foraDeFila} | 0 | ${ok(D.foraDeFila === 0)} |`);
  out.push(`| Parelles desalineades | ${D.parellesDesalineades} | 0 | ${ok(D.parellesDesalineades === 0)} |`);
  out.push(`| Germans fora d'ordre (unions · inversions) | ${D.germans.unionsDesordenades} · ${D.germans.inversions} | 0 · 0 | ${ok(D.germans.inversions === 0)} |`);
  out.push(`| Àrea (M u²) | ${f(Math.round(D.area / 1e5) / 10)} | < ${f(Math.round(B.area / 1e5) / 10)} (B) | ${ok(D.area < B.area)} |`);
  out.push(`| Longitud de línies | ${f(D.longitudTotal)} | < ${f(B.longitudTotal)} (B) | ${ok(D.longitudTotal < B.longitudTotal)} |`);
  out.push(``);
  for (const k of ['D', 'D-T'] as const) {
    const r = dRes[k], t = k === 'D' ? def : tor;
    out.push(`### Decisions del motor (${k})`, ``);
    out.push(`- Parelles de la columna girades (mare a l'esquerra): ${r.decisions.girades.length ? r.decisions.girades.map((u) => t.unions[u].parella.map((p) => fullName(t, p)).join(' × ')).join('; ') : 'cap'}.`);
    const salts = Object.entries(r.decisions.costats).filter(([, v]) => v === 2).map(([id]) => fullName(t, id));
    out.push(`- Germans que «salten» per fora de la branca de l'altre cònjuge: ${salts.length ? salts.join(', ') : 'cap'}.`);
    out.push(`- Estimació d'encreuaments inevitables: ${r.cost.encreuamentsForcats} (atrapats ${r.cost.detall.length}, salts ${r.cost.salts.reduce((a, x) => a + x.creua, 0)}); reals: ${res[k].m.encreuaments}. Avisos: ${r.avisos.length ? r.avisos.join('; ') : 'cap'}.`);
    out.push(``);
  }
  // causa de cada encreuament
  out.push(`### Encreuaments de la D, un per un`, ``);
  const t = def;
  const H = res.D.segs.filter((s) => Math.abs(s.y1 - s.y2) < 1e-6), V = res.D.segs.filter((s) => Math.abs(s.y1 - s.y2) >= 1e-6);
  const fam = (u: string) => {
    const un = t.unions[u];
    return `${un.parella.map((p) => fullName(t, p)).join(' × ')}`;
  };
  let n = 0;
  for (const h of H)
    for (const v of V) {
      if (h.union === v.union) continue;
      if (v.x1 > h.x1 + 0.5 && v.x1 < h.x2 - 0.5 && h.y1 > v.y1 + 0.5 && h.y1 < v.y2 - 0.5) {
        n++;
        out.push(`${n}. (${Math.round(v.x1)}, ${Math.round(h.y1)}): barra de ${fam(h.union)} × vertical de ${fam(v.union)}${v.persona ? ` (cama de ${fullName(t, v.persona)})` : ''}.`);
      }
    }
  out.push(``);
  // casos un per un
  out.push(`### Casos de la llista`, ``);
  out.push(`| Persona | Disp. | Fila | Files sota els pares | Desplaçament respecte del punt d'unió dels pares | Cònjuge alineat | Posició entre germans |`, `|---|---|---|---|---|---|---|`);
  const idxD = indexTree(def), idxT = indexTree(tor);
  const caseRow = (k: string, id: string) => {
    const tt = isTorres(k) ? tor : def, idx = isTorres(k) ? idxT : idxD;
    const L = res[k].layout, r = dRes[k];
    const p = L.persones[id];
    const fila = (r ? r.layout : L) && Math.abs(p.y - tt.generacio[id] * 130) < 1 ? 'a la seva fila' : `y=${Math.round(p.y)}`;
    const ou = idx.origen.get(id);
    let fp = '—', dx = '—', pos = '—';
    if (ou) {
      const ps = tt.unions[ou].parella.filter((q) => L.persones[q]);
      if (ps.length) {
        const py = ps.reduce((a, q) => a + L.persones[q].y, 0) / ps.length;
        fp = f(Math.round(((p.y - py) / 130) * 10) / 10);
        const ux = L.unions[ou]?.x ?? ps.reduce((a, q) => a + L.persones[q].x, 0) / ps.length;
        dx = `${f(Math.round(((p.x - ux) / 80) * 10) / 10)} fitxes`;
      }
      const sibs = tt.unions[ou].fills.filter((q) => L.persones[q]);
      const byX = [...sibs].sort((a, b) => L.persones[a].x - L.persones[b].x);
      pos = `${byX.indexOf(id) + 1}a de ${sibs.length} (naixement: ${sibs.indexOf(id) + 1}a)`;
    }
    const sp = (idx.unionsDe.get(id) ?? []).map((u) => tt.unions[u].parella.find((q) => q !== id)).filter((q): q is string => !!q && !!L.persones[q]);
    const al = sp.length ? (sp.every((q) => Math.abs(L.persones[q].y - p.y) < 1) ? 'sí' : 'no') : '—';
    return `| ${fullName(tt, id)} | ${k} | ${fila} | ${fp} | ${dx} | ${al} | ${pos} |`;
  };
  for (const id of casosDef) out.push(caseRow('D', id));
  for (const id of [casT1, casT2].filter(Boolean)) out.push(caseRow('D-T', id));
  out.push(``, `Desplaçament en «fitxes» de 80 u (fitxa 60 + separació 20). A la D tothom és a la seva fila (y = generació × 130).`, ``);
  // estabilitat
  out.push(`### Prova d'estabilitat (afegir un fill fictici, mateixes decisions, mode incremental)`, ``);
  out.push(`| Persona que rep el fill | Bloc | Persones que es mouen (de ${Object.keys(dRes.D.layout.persones).length}) | Fora del seu bloc |`, `|---|---|---|---|`);
  for (const n of CASOS.proves.renderEstabilitat as string[]) {
    const s = stability(n);
    if (s) out.push(`| ${s.nom} | ${s.bloc} | ${s.mogudes} | ${s.fora} |`);
  }
  out.push(``);
  return out;
}

function stability(name: string) {
  const id = findByName(def, name)[0];
  if (!id) return undefined;
  const base = dRes.D;
  const t2 = structuredClone(def);
  const idx = indexTree(t2);
  const nou = 'NOU-PROVA';
  t2.persones[nou] = { id: nou, noms: 'Nou', cognom1: 'Prova', cognom2: '', sexe: 'U', naixement: { year: 2026, sortKey: 20260000 }, defuncio: {}, notes: '', fonts: [] };
  t2.ordre.push(nou);
  t2.generacio[nou] = t2.generacio[id] + 1;
  const us = idx.unionsDe.get(id) ?? [];
  if (us.length) t2.unions[us[0]].fills.push(nou);
  else t2.unions['U-NOU'] = { id: 'U-NOU', parella: [id], fills: [nou], tipus: 'desconegut' };
  const r = layoutD(t2, { decisions: base.decisions, anterior: base.layout });
  let mogudes = 0, fora = 0;
  for (const [k, v] of Object.entries(base.layout.persones)) {
    if (Math.abs(r.layout.persones[k].x - v.x) > 0.5) {
      mogudes++;
      if (base.bloc[k] !== base.bloc[id]) fora++;
    }
  }
  return { nom: fullName(def, id), bloc: fullName(def, base.bloc[id]), mogudes, fora };
}
