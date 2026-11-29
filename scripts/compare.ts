// npm run compare → sessió 0.4. Calcula C (ELK) i les variants de D, traça totes les disposicions amb el
// mateix traçat (src/render/route.ts) i les mateixes mètriques (src/metrics/), i escriu:
//   data/layouts/{C,C-T,D2,D2-T}.json, out/metriques-0.4.md (+ .json), out/{C,C-T,D2,D2-T}.svg,
//   out/comparacio.json (dades de la pàgina) i out/comparacio.html (pàgina autònoma, amb dades personals:
//   no es publica enlloc públic; out/ és ignorat per git).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { diagnoseLayout } from '../src/analysis/layoutDiagnosis';
import { findByName, fullName, indexTree } from '../src/analysis/graph';
import { computeMetrics, type Metrics } from '../src/metrics/metrics';
import type { Layout, Point, TreeFile } from '../src/model/types';
import { layout as layoutD, treeForRouting, type LayoutOptions, type LayoutResult } from '../src/layout/columnBlocks';
import { layoutElkCerca } from '../src/layout/elk';
import { polylineLength, routeLayout, type Routing } from '../src/render/route';
import { renderSvg } from '../src/render/svg';
import { casos } from '../src/node/casos';

const APP = resolve(import.meta.dirname, '..');
const DATA = resolve(APP, 'data');
const OUT = resolve(APP, 'out');
if (!existsSync(resolve(DATA, 'definitiu.json'))) throw new Error('No hi ha data/definitiu.json: executa primer npm run import');
mkdirSync(OUT, { recursive: true });
const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
const writeJson = (p: string, o: unknown, pretty = true) => writeFileSync(p, JSON.stringify(o, null, pretty ? 2 : 0) + '\n', 'utf8');
const def = readJson<TreeFile>(resolve(DATA, 'definitiu.json'));
const tor = readJson<TreeFile>(resolve(DATA, 'torres.json'));
const TREES = { definitiu: def, torres: tor } as const;
type TreeKey = keyof typeof TREES;

/** Variant compacta de D (prova de la sessió 0.4): separacions més petites, la resta igual. */
const D2_OPTS: Partial<LayoutOptions> = { sepParella: 10, sepGermans: 12, sepBlocs: 20, sepBarres: 10 };

interface Entry {
  key: string;
  tree: TreeKey;
  slot: 'A' | 'B' | 'C' | 'D' | 'D2';
  desc: string;
  layout: Layout;
  dres?: LayoutResult;
  ms?: number;
}

// --- Disposicions --------------------------------------------------------------------------
const entries: Entry[] = [];
const loadL = (k: string) => readJson<Layout>(resolve(DATA, 'layouts', `${k}.json`));
entries.push({ key: 'A', tree: 'definitiu', slot: 'A', desc: 'manual GenoPro (.ged 5)', layout: loadL('A') });
entries.push({ key: 'B', tree: 'definitiu', slot: 'B', desc: 'autoorganitzat GenoPro', layout: loadL('B') });
entries.push({ key: 'T', tree: 'torres', slot: 'A', desc: 'manual GenoPro (.gno)', layout: loadL('T') });

const elkInfo: Record<string, Awaited<ReturnType<typeof layoutElkCerca>>> = {};
for (const [key, tk] of [['C', 'definitiu'], ['C-T', 'torres']] as const) {
  const t0 = Date.now();
  const r = await layoutElkCerca(TREES[tk], {}, key);
  elkInfo[key] = r;
  writeJson(resolve(DATA, 'layouts', `${key}.json`), r.layout);
  entries.push({ key, tree: tk, slot: 'C', desc: `ELK Layered (${r.triat.nom})`, layout: r.layout, ms: Date.now() - t0 });
  console.log(`${key}: ${r.candidats.length} candidats en ${Date.now() - t0} ms; triat ${r.triat.nom} (${r.triat.encreuaments} encreuaments)`);
}
for (const [key, tk, opts, slot, desc] of [
  ['D', 'definitiu', {}, 'D', 'motor columna + blocs (0.3)'],
  ['D-T', 'torres', {}, 'D', 'motor columna + blocs (arrel del Torres)'],
  ['D2', 'definitiu', D2_OPTS, 'D2', 'motor, separacions compactes'],
  ['D2-T', 'torres', D2_OPTS, 'D2', 'motor, separacions compactes'],
] as const) {
  const t0 = Date.now();
  const r = layoutD(TREES[tk], opts);
  if (key.startsWith('D2')) writeJson(resolve(DATA, 'layouts', `${key}.json`), r.layout);
  entries.push({ key, tree: tk, slot, desc, layout: r.layout, dres: r, ms: Date.now() - t0 });
  console.log(`${key}: ${Date.now() - t0} ms`);
}

// --- Casos marcats -------------------------------------------------------------------------
const CASOS: Record<TreeKey, string[]> = {
  definitiu: casos().destacats.definitiu.flatMap((n) => findByName(def, n)),
  torres: casos().destacats.torres.flatMap((n) => findByName(tor, n).slice(0, 1)),
};

// --- Traçat, mètriques i dades per persona -------------------------------------------------
const onPolyline = (pts: Point[], p: Point) =>
  pts.slice(1).some((b, i) => {
    const a = pts[i];
    return Math.abs(a.x - b.x) < 1e-6
      ? Math.abs(p.x - a.x) < 0.5 && p.y >= Math.min(a.y, b.y) - 0.5 && p.y <= Math.max(a.y, b.y) + 0.5
      : Math.abs(p.y - a.y) < 0.5 && p.x >= Math.min(a.x, b.x) - 0.5 && p.x <= Math.max(a.x, b.x) + 0.5;
  });

interface Result {
  e: Entry;
  m: Metrics;
  r: Routing;
  persones: Record<string, unknown[]>;
  marcats: string[];
}
const results: Result[] = [];
for (const e of entries) {
  const t = TREES[e.tree];
  const rt = e.dres ? treeForRouting(t, e.dres) : { tree: t, layout: e.layout };
  const r = routeLayout(rt.tree, rt.layout);
  const m = computeMetrics(t, e.layout, r, t.generacio);
  const ids = t.ordre.filter((id) => e.layout.persones[id]);
  const d = diagnoseLayout(t, e.layout, t.generacio, ids);
  const idx = indexTree(t);
  // encreuaments per persona: punts que cauen sobre alguna de les seves línies (cama, baixada)
  const crPer = new Map<string, number>();
  for (const p of m.puntsEncreuament) {
    const who = new Set(r.links.filter((l) => onPolyline(l.punts, p)).map((l) => l.persona));
    for (const w of who) crPer.set(w, (crPer.get(w) ?? 0) + 1);
  }
  const lenPer = new Map<string, number>();
  for (const l of r.links) if (l.tipus !== 'barra') lenPer.set(l.persona, (lenPer.get(l.persona) ?? 0) + polylineLength(l.punts));
  const persones: Record<string, unknown[]> = {};
  for (const id of ids) {
    const x = d.destacats[id];
    const ou = idx.origen.get(id);
    let dx: number | null = null, pos: string | null = null;
    if (ou) {
      const u = t.unions[ou];
      const ps = u.parella.filter((q) => e.layout.persones[q]);
      if (ps.length) {
        const ux = e.layout.unions[ou]?.x ?? ps.reduce((a, q) => a + e.layout.persones[q].x, 0) / ps.length;
        dx = Math.round(((e.layout.persones[id].x - ux) / 80) * 10) / 10;
      }
      const sibs = u.fills.filter((q) => e.layout.persones[q]);
      if (sibs.length > 1) {
        const byX = [...sibs].sort((a, b) => e.layout.persones[a].x - e.layout.persones[b].x);
        pos = `${byX.indexOf(id) + 1}/${sibs.length} (naix. ${sibs.indexOf(id) + 1})`;
      }
    }
    const sp = (idx.unionsDe.get(id) ?? []).map((u) => t.unions[u].parella.find((q) => q !== id)).filter((q): q is string => !!q && !!e.layout.persones[q]);
    const al = sp.length ? sp.every((q) => Math.abs(e.layout.persones[q].y - e.layout.persones[id].y) < 1) : null;
    // [fora de fila (files), files sota els pares, desplaçament (fitxes), posició entre germans, cònjuge alineat, longitud línies, encreuaments]
    persones[id] = [x.filesForaFila, x.filesPares ?? null, dx, pos, al, Math.round(lenPer.get(id) ?? 0), crPer.get(id) ?? 0];
  }
  const marcats = [...new Set([...CASOS[e.tree], ...m.fillPares.lluny.map((x) => x.persona)])];
  results.push({ e, m, r, persones, marcats });
  if (['C', 'C-T', 'D2', 'D2-T'].includes(e.key))
    writeFileSync(
      resolve(OUT, `${e.key}.svg`),
      renderSvg(rt.tree, t.generacio, r, m, {
        titol: `${e.key} · ${e.desc} · ${t.nom}`,
        subtitol: [`${m.encreuaments} encreuaments · línia més llarga: ${m.liniaMesLlarga?.nom} (${m.liniaMesLlarga?.longitud})`, `longitud ${m.longitudTotal} · ${m.colzes} colzes · ${m.amplada} × ${m.alcada}`],
        marcats,
      }),
      'utf8',
    );
}

// --- Dades de la pàgina --------------------------------------------------------------------
const r1 = (v: number) => Math.round(v * 10) / 10;
const years = (t: TreeFile, id: string) => {
  const p = t.persones[id];
  const b = p.naixement.year, dd = p.defuncio.year;
  return b && dd ? `${b}–${dd}` : b ? (p.defuncio.isDead ? `${b}–†` : `${b}`) : dd ? `†${dd}` : p.defuncio.isDead ? '†' : '';
};
const pageData = {
  generat: new Date().toISOString(),
  arbres: Object.fromEntries(
    (Object.keys(TREES) as TreeKey[]).map((k) => {
      const t = TREES[k];
      return [k, { nom: t.nom, persones: Object.fromEntries(t.ordre.map((id) => { const p = t.persones[id]; return [id, [p.noms || '?', [p.cognom1, p.cognom2].filter(Boolean).join(' '), years(t, id), p.sexe, t.generacio[id] ?? null, p.naixement.place ?? '']]; })) }];
    }),
  ),
  disposicions: results.map(({ e, m, r, persones, marcats }) => ({
    key: e.key,
    arbre: e.tree,
    slot: e.slot,
    desc: e.desc,
    cards: Object.values(r.cards).map((c) => [c.id, r1(c.x), r1(c.y)]),
    segs: r.segments.map((s) => [r1(s.x1), r1(s.y1), r1(s.x2), r1(s.y2)]),
    creus: m.puntsEncreuament.map((p) => [r1(p.x), r1(p.y)]),
    llarga: m.liniaMesLlarga ? { nom: m.liniaMesLlarga.nom, tipus: m.liniaMesLlarga.tipus, longitud: m.liniaMesLlarga.longitud, punts: m.liniaMesLlarga.punts.map((p) => [r1(p.x), r1(p.y)]) } : null,
    marcats,
    persones,
    m: {
      encreuaments: m.encreuaments, contactes: m.contactes, superposicions: m.superposicions, fitxesTravessades: m.fitxesTravessades,
      longitud: m.longitudTotal, colzes: m.colzes, amplada: m.amplada, alcada: m.alcada, area: m.area, proporcio: m.proporcio,
      llarga: m.liniaMesLlarga?.longitud ?? 0, foraDeFila: m.foraDeFila, persones: m.persones, lluny: m.fillPares.lluny.length,
      desviacio: m.fillPares.mitjanaDesviacio, desalineades: m.parellesDesalineades, unionsDesordenades: m.germans.unionsDesordenades,
      unionsAmbGermans: m.germans.unionsAmbGermans, inversions: m.germans.inversions, maxCarrils: m.carrils.maxCarrils, ms: e.ms ?? null,
    },
  })),
};
writeJson(resolve(OUT, 'comparacio.json'), pageData, false);
const tpl = readFileSync(resolve(APP, 'page', 'comparacio.html'), 'utf8');
writeFileSync(resolve(OUT, 'comparacio.html'), tpl.replace('/*__DADES__*/null', JSON.stringify(pageData).replace(/</g, '\\u003c')), 'utf8');

// --- Informe -------------------------------------------------------------------------------
const f = (n: number) => n.toLocaleString('ca-ES', { maximumFractionDigits: 2 });
const md: string[] = [`# Comparació de disposicions (sessió 0.4)`, ``, `Generat: ${pageData.generat}. Mateix traçat (src/render/route.ts) i mateixes mètriques (src/metrics/) per a totes.`, ``];
for (const tk of ['definitiu', 'torres'] as const) {
  const rs = results.filter((x) => x.e.tree === tk);
  md.push(`## ${TREES[tk].nom}`, ``, `| Mètrica | ${rs.map((x) => `${x.e.key} (${x.e.desc})`).join(' | ')} |`, `|---|${rs.map(() => '---').join('|')}|`);
  const row = (l: string, fn: (m: Metrics) => string) => md.push(`| ${l} | ${rs.map((x) => fn(x.m)).join(' | ')} |`);
  row('Encreuaments', (m) => `**${m.encreuaments}**`);
  row('Contactes · superposicions · fitxes travessades', (m) => `${m.contactes} · ${m.superposicions} · ${m.fitxesTravessades}`);
  row('Longitud total de línies', (m) => f(m.longitudTotal));
  row('Línia més llarga', (m) => (m.liniaMesLlarga ? `${f(m.liniaMesLlarga.longitud)} (${m.liniaMesLlarga.nom})` : '—'));
  row('Colzes', (m) => f(m.colzes));
  row('Amplada × alçada', (m) => `${f(m.amplada)} × ${f(m.alcada)}`);
  row('Àrea (M u²) · proporció', (m) => `${f(Math.round(m.area / 1e5) / 10)} · ${f(m.proporcio)}`);
  row('Fora de fila', (m) => `${m.foraDeFila} de ${m.persones}`);
  row('Fills a ≥ 2,5 files dels pares', (m) => `${m.fillPares.lluny.length}`);
  row('Parelles desalineades', (m) => `${m.parellesDesalineades}`);
  row('Germans fora d\'ordre (unions · inversions)', (m) => `${m.germans.unionsDesordenades} · ${m.germans.inversions}`);
  md.push(`| Temps de càlcul | ${rs.map((x) => (x.e.ms ? `${f(Math.round(x.e.ms / 100) / 10)} s` : '—')).join(' | ')} |`, ``);
}
md.push(`## C: cerca sobre ELK`, ``, `Graf amb persones (60 × 40) i unions (8 × 8) com a nodes; arestes cònjuge → unió → fill; capa fixada amb layerChoiceConstraint (persona 2g, unió 2g+1) i comprovada després. Base: ${Object.entries(elkInfo.C.opcions).filter(([k]) => !/randomSeed|nodePlacement|considerModel/.test(k)).map(([k, v]) => `${k.replace('elk.', '')}=${v}`).join(', ')}.`, ``);
for (const k of ['C', 'C-T']) {
  const cs = [...elkInfo[k].candidats].sort((a, b) => a.encreuaments - b.encreuaments || a.longitud - b.longitud);
  const ex = cs.map((c) => c.encreuaments);
  md.push(`- **${k}**: ${cs.length} candidats; encreuaments de ${Math.min(...ex)} a ${Math.max(...ex)} (mediana ${[...ex].sort((a, b) => a - b)[Math.floor(ex.length / 2)]}). Triat: ${elkInfo[k].triat.nom}. Els 5 millors: ${cs.slice(0, 5).map((c) => `${c.nom} (${c.encreuaments}, ${f(c.longitud)})`).join('; ')}.`);
}
md.push(``, `## D: variants d'opcions`, ``, `D2 = D amb sepParella ${D2_OPTS.sepParella}, sepGermans ${D2_OPTS.sepGermans}, sepBlocs ${D2_OPTS.sepBlocs}, sepBarres ${D2_OPTS.sepBarres} (la resta, per defecte).`, ``);
for (const k of ['D', 'D2']) {
  const r = results.find((x) => x.e.key === k)!.e.dres!;
  md.push(`- ${k}: girades ${r.decisions.girades.map((u) => def.unions[u].parella.map((p) => fullName(def, p)).join(' × ')).join('; ') || 'cap'}; salts ${Object.entries(r.decisions.costats).filter(([, v]) => v === 2).map(([id]) => fullName(def, id)).join(', ') || 'cap'}.`);
}
md.push(``);
writeFileSync(resolve(OUT, 'metriques-0.4.md'), md.join('\n'), 'utf8');
writeJson(resolve(OUT, 'metriques-0.4.json'), Object.fromEntries(results.map((x) => [x.e.key, { ...x.m, desc: x.e.desc, ms: x.e.ms, ...(elkInfo[x.e.key] ? { elk: { triat: elkInfo[x.e.key].triat, candidats: elkInfo[x.e.key].candidats.map(({ opcions, ...c }) => c) } } : {}) }])));
console.log(md.join('\n'));
