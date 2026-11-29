// Full de Google ⇄ model.   npm run full -- construir | llegir <fitxer.xlsx> | gedcom
//   construir  data/*.json → data/full.xlsx (per importar a Google Sheets) + data/full-control.json
//   control    suma de control per pestanya i columna (per comparar amb el full viu)
//   llegir     un .xlsx (el del full, exportat) → model, comparat amb les dades locals
//   gedcom     model → data/export/<arbre>.ged → model, comparat amb l'original
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { diffTrees } from '../src/analysis/compare';
import { exportGedcom } from '../src/export/gedcom';
import { importGedcom } from '../src/import/gedcom';
import { readFull } from '../src/import/sheet';
import { carregaEntrada } from '../src/node/full';
import { readXlsx, writeXlsx } from '../src/node/xlsx';
import { comparaFull } from '../src/sheet/compare';
import { COLUMNS, TABS } from '../src/sheet/schema';
import { control } from '../src/sheet/control';
import { buildTabs } from '../src/sheet/toSheet';

const app = resolve(import.meta.dirname, '..');
const [cmd, arg] = process.argv.slice(2);

if (cmd === 'construir') {
  const tabs = buildTabs(carregaEntrada(app));
  const fitxer = resolve(app, 'data/full.xlsx');
  writeFileSync(fitxer, writeXlsx(tabs));
  const control = Object.fromEntries(TABS.map((t) => [t, { files: tabs[t].length - 1, columnes: Object.fromEntries(COLUMNS[t].map((c, i) => [c.nom, tabs[t].slice(1).reduce((s, r) => s + (r[i] == null ? 0 : String(r[i]).length), 0)])) }]));
  writeFileSync(resolve(app, 'data/full-control.json'), JSON.stringify(control, null, 1));
  console.log(TABS.map((t) => `${t}: ${tabs[t].length - 1} files`).join('\n'));
  console.log('→', fitxer);
} else if (cmd === 'control') {
  console.log(JSON.stringify(control(buildTabs(carregaEntrada(app)))));
} else if (cmd === 'llegir') {
  if (!arg) throw new Error('Cal el camí d\'un .xlsx');
  const dades = readFull(readXlsx(readFileSync(resolve(arg))));
  const diff = comparaFull(carregaEntrada(app), dades);
  console.log(`llegit: ${dades.arbres.map((a) => `${a.id} ${Object.keys(a.tree.persones).length} persones i ${Object.keys(a.tree.unions).length} unions`).join(', ')}; ${dades.layouts.length} disposicions; ${dades.canvis.length} canvis; ${dades.enllacos.length} persones compartides`);
  console.log(diff.length ? `✗ ${diff.length} diferències:\n` + diff.join('\n') : '✓ sense diferències');
  process.exitCode = diff.length ? 1 : 0;
} else if (cmd === 'gedcom') {
  const entrada = carregaEntrada(app);
  mkdirSync(resolve(app, 'data/export'), { recursive: true });
  let dolent = 0;
  for (const a of entrada.arbres) {
    const text = exportGedcom(a.tree, { fitxer: `${a.id}.ged` });
    writeFileSync(resolve(app, `data/export/${a.id}.ged`), text, 'utf8');
    const tornat = importGedcom(new TextEncoder().encode(text), { id: a.id, nom: a.tree.nom, fitxer: `${a.id}.ged`, layoutNom: 'GEDCOM' });
    const d = diffTrees(a.tree, tornat.tree);
    const ordreOk = a.tree.ordre.join() === tornat.tree.ordre.join();
    const n = d.nomesA.length + d.nomesB.length + d.camps.length + (ordreOk ? 0 : 1);
    dolent += n;
    console.log(`${a.id}: ${text.split('\n').length - 1} línies, ${tornat.avisos.length} avisos; ${n ? '✗ ' + n + ' diferències' : '✓ sense diferències'}`);
    [...d.nomesA, ...d.nomesB, ...d.camps].slice(0, 25).forEach((x) => console.log('  ', x));
    if (!ordreOk) console.log('   l\'ordre de les persones no coincideix');
    tornat.avisos.slice(0, 10).forEach((x) => console.log('   avís:', x));
  }
  process.exitCode = dolent ? 1 : 0;
} else {
  console.log('Ús: npm run full -- construir | llegir <fitxer.xlsx> | gedcom');
}
