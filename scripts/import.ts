// npm run import → llegeix els fitxers de GenoPro de la carpeta pare i escriu data/ i out/diagnostic-0.1.md.
// Els fitxers d'origen només es llegeixen; no se'n modifica cap.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { findBridges } from '../src/analysis/bridges';
import { diffLayouts, diffTrees } from '../src/analysis/compare';
import { matchAcrossTrees } from '../src/analysis/crossTree';
import { computeGenerations } from '../src/analysis/generations';
import { findByName, fullName } from '../src/analysis/graph';
import { diagnoseLayout, type LayoutDiagnosis } from '../src/analysis/layoutDiagnosis';
import type { CrossLink, Layout, Tree, TreeFile } from '../src/model/types';
import { GENO_DIR, load, SOURCES } from '../src/node/sources';
import { casos } from '../src/node/casos';

const APP = resolve(import.meta.dirname, '..');
const DATA = resolve(APP, 'data');
const OUT = resolve(APP, 'out');
mkdirSync(resolve(DATA, 'layouts'), { recursive: true });
mkdirSync(OUT, { recursive: true });
const write = (p: string, o: unknown) => writeFileSync(p, JSON.stringify(o, null, 2) + '\n', 'utf8');

console.log(`Fonts: ${GENO_DIR}`);
const r = { Aged: load('Aged'), Agno: load('Agno'), Bgno: load('Bgno'), Bged: load('Bged'), Tged: load('Tged'), Tgno: load('Tgno') };
const md: string[] = [`# Diagnòstic de la sessió 0.1`, ``, `Generat: ${new Date().toISOString()}`, ``];

// --- Coincidència entre formats -------------------------------------------------------------
function compareSection(titol: string, a: keyof typeof r, b: keyof typeof r) {
  const dt = diffTrees(r[a].tree, r[b].tree);
  const dl = diffLayouts(r[a].layout, r[b].layout);
  const groups = new Map<string, string[]>();
  for (const id of Object.keys(r[a].layout.persones)) {
    const pa = r[a].layout.persones[id], pb = r[b].layout.persones[id];
    if (!pb) continue;
    const k = `${pb.x - pa.x},${pb.y - pa.y}`;
    groups.set(k, [...(groups.get(k) ?? []), id]);
  }
  md.push(`## ${titol}`, ``, `- ${SOURCES[a].fitxer} ↔ ${SOURCES[b].fitxer}`);
  md.push(`- Persones/unions només a un costat: ${dt.nomesA.length + dt.nomesB.length}. Camps diferents: ${dt.camps.length}.`);
  for (const c of dt.camps) md.push(`  - ${c}`);
  md.push(`- Posicions: ${dl.totalPersones - dl.persones.length}/${dl.totalPersones} persones i ${dl.totalUnions - dl.unions.length}/${dl.totalUnions} unions amb el desplaçament comú (${dl.translacio.x}, ${dl.translacio.y}).`);
  if (groups.size > 1 && groups.size < 20)
    for (const [k, ids] of [...groups.entries()].sort((x, y) => y[1].length - x[1].length))
      md.push(`  - Δ(${k}): ${ids.length} persones (p. ex. ${fullName(r[a].tree, ids[0])})`);
  else if (groups.size >= 20) md.push(`  - ${groups.size} desplaçaments diferents: és una redistribució completa.`);
  md.push('');
  return { dt, dl, grups: groups.size };
}
const cA = compareSection('A · GEDCOM (5) vs .gno (4)', 'Aged', 'Agno');
const cB = compareSection('B · .gno vs .ged (autoorganitzat)', 'Bgno', 'Bged');
compareSection('A (.gno) vs B (.gno): què ha fet l\'autoorganització', 'Agno', 'Bgno');
const cT = compareSection('T · .ged vs .gno (Torres)', 'Tged', 'Tgno');

// --- Arbres i generacions ---------------------------------------------------------------------
// Dades del definitiu: el .gno (4), que és el mestre i conté uns primers cognoms que el .ged (5) va perdre.
const def = r.Agno.tree;
const tor = r.Tgno.tree;
const CASOS = casos();
const arrelD = findByName(def, CASOS.arrels.definitiu)[0];
const arrelT = findByName(tor, CASOS.arrels.torres)[0];
const gDef = computeGenerations(def, arrelD);
const gTor = computeGenerations(tor, arrelT);
const asFile = (t: Tree, g: ReturnType<typeof computeGenerations>): TreeFile => ({ ...t, arrel: g.arrel, generacio: g.gen });
write(resolve(DATA, 'definitiu.json'), asFile(def, gDef));
write(resolve(DATA, 'torres.json'), asFile(tor, gTor));

const layouts: Record<string, Layout> = {
  A: r.Aged.layout,
  'A-gno': { ...r.Agno.layout, nom: 'A-gno' },
  B: r.Bgno.layout,
  T: r.Tgno.layout,
};
for (const [k, l] of Object.entries(layouts)) write(resolve(DATA, 'layouts', `${k}.json`), l);

const bDef = findBridges(def, arrelD);
const bTor = findBridges(tor, arrelT);
md.push(`## Arbres`, ``);
for (const [nom, t, g, b, arrel] of [['Definitiu', def, gDef, bDef, arrelD], ['Torres', tor, gTor, bTor, arrelT]] as const) {
  const gens = [...new Set(Object.values(g.gen))].sort((x, y) => x - y);
  md.push(`### ${nom} (arrel: ${fullName(t, arrel)})`, ``);
  md.push(`- ${Object.keys(t.persones).length} persones, ${Object.keys(t.unions).length} famílies, ${g.components} component(s).`);
  md.push(`- Generacions ${gens[0]}…${gens[gens.length - 1]}; conflictes: ${g.conflictes.length}.`);
  md.push(`- Mediana d'any de naixement per generació: ${gens.filter((x) => g.medianaAny[x]).map((x) => `${x}: ${g.medianaAny[x]}`).join(', ')}.`);
  md.push(`- Ponts: ${b.length}, dels quals avantpassats directes de l'arrel: ${b.filter((x) => x.avantpassats).length}.`);
  md.push(`- Incoherències amb l'any de naixement: ${g.incoherencies.length}.`);
  for (const i of g.incoherencies) md.push(`  - ${i.tipus}: ${i.detall}`);
  md.push('');
}

// --- Persones compartides ---------------------------------------------------------------------
const matches = matchAcrossTrees(def, tor);
const slug = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const links: CrossLink[] = matches.map((m) => {
  const p = def.persones[m.a];
  // Propietari: l'arbre on té la família d'origen.
  // Si en té a tots dos, el definitiu, que és on hi ha més dades.
  const hasParents = (t: Tree, id: string) => Object.values(t.unions).some((u) => u.fills.includes(id) && u.parella.length > 0);
  const propietari = !hasParents(def, m.a) && hasParents(tor, m.b) ? 'torres' : 'definitiu';
  return { id: `${slug(`${p.noms} ${p.cognom1}`)}-${p.naixement.year ?? 'x'}`, propietari, membres: { definitiu: m.a, torres: m.b }, ...(m.diferencies.length ? { notes: m.diferencies.join('; ') } : {}) };
});
write(resolve(DATA, 'enllacos.json'), links);
md.push(`## Persones compartides (definitiu ↔ Torres)`, ``);
for (const m of matches) md.push(`- ${m.nomA} (${m.a}) ↔ ${m.nomB} (${m.b}), confiança ${m.confianca}${m.diferencies.length ? ` — ${m.diferencies.join('; ')}` : ''}`);
md.push('');

// --- Diagnòstic de disposicions --------------------------------------------------------------
const casT1 = findByName(tor, CASOS.destacats.torres[0])[0];
const casT2 = findByName(tor, CASOS.destacats.torres[1])[0];
const diag: Record<string, LayoutDiagnosis> = {
  A: diagnoseLayout(def, layouts.A, gDef.gen),
  'A-gno': diagnoseLayout(def, layouts['A-gno'], gDef.gen),
  B: diagnoseLayout(def, layouts.B, gDef.gen),
  T: diagnoseLayout(tor, layouts.T, gTor.gen, [casT1, casT2]),
};
write(resolve(OUT, 'diagnostic-layouts.json'), diag);
md.push(`## Distribucions GenoPro`, ``, `Fila comuna = y més freqüent de cada generació. «Files» = distància dividida pel pas de fila típic (mediana fill–pares).`, ``);
for (const [k, d] of Object.entries(diag)) {
  const t = k === 'T' ? tor : def;
  md.push(`### ${k} (${layouts[k].font}) — pas de fila ${d.pasFila}, ${d.totalForaDeFila} persones fora de la fila comuna`, ``);
  md.push(`| Gen | Persones | Fora de fila | Fill més lluny dels pares |`, `|---|---|---|---|`);
  for (const f of d.files) md.push(`| ${f.gen} | ${f.persones} | ${f.foraDeFila} | ${f.maxFillPares ? `${f.maxFillPares.nom}: ${f.maxFillPares.dy} (${f.maxFillPares.files} files)` : '—'} |`);
  md.push('', `- Parelles amb els cònjuges a alçades diferents: ${d.parellesDesalineades.length}. Pitjors: ${d.parellesDesalineades.slice(0, 3).map((p) => `${fullName(t, p.a)} / ${fullName(t, p.b)} (${p.files} files)`).join('; ')}.`);
  md.push(`- Fills per sobre o a l'altura dels pares: ${d.fillsPerSobre.length}.`);
  for (const x of Object.values(d.destacats))
    md.push(`- **${x.nom}** (gen ${x.gen}): ${x.filesForaFila} files per sota de la seva fila${x.filesPares !== undefined ? `, ${x.filesPares} files per sota dels pares` : ''}.`);
  md.push('');
}
writeFileSync(resolve(OUT, 'diagnostic-0.1.md'), md.join('\n'), 'utf8');

console.log(`definitiu: ${Object.keys(def.persones).length} persones, ${Object.keys(def.unions).length} famílies, conflictes ${gDef.conflictes.length}, ponts ${bDef.length}`);
console.log(`torres: ${Object.keys(tor.persones).length} persones, ${Object.keys(tor.unions).length} famílies`);
console.log(`A.ged↔A.gno: ${cA.dt.camps.length} camps, ${cA.grups} grups de posició · B.gno↔B.ged: ${cB.dt.camps.length} camps, ${cB.dl.persones.length + cB.dl.unions.length} posicions diferents · T: ${cT.dt.camps.length}`);
console.log(`Escrit: data/definitiu.json, data/torres.json, data/enllacos.json, data/layouts/{${Object.keys(layouts).join(',')}}.json, out/diagnostic-0.1.md`);
