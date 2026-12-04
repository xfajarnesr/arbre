// npm run decisions [fitxer.xlsx] → les decisions del motor de cada arbre, per enganxar a la pestanya Config.
// Fa el mateix camí que el visor publicat: Apps Script (simulat) → resposta → model → motor complet.
// Per defecte llegeix data/full.xlsx (el que es va pujar al full); amb un .xlsx exportat del full viu, aquest.
// Escriu data/decisions-config.tsv (clau, valor, descripció): tres columnes per enganxar al final de Config.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { carregaGas } from '../src/node/gas';
import { readXlsx } from '../src/node/xlsx';
import { mapDataDe } from '../src/viz/dades';
import { arbreDeResposta, clauDecisions, decisionsPerDesar, type Resposta } from '../src/web/api';

const APP = resolve(import.meta.dirname, '..');
const fitxer = resolve(process.argv[2] ?? resolve(APP, 'data/full.xlsx'));
const fulls = readXlsx(readFileSync(fitxer));
const arbres = [...new Set(fulls.Config.slice(1).map((r) => String(r[0]).match(/^arbre\.([^.]+)\./)?.[1]).filter((x): x is string => !!x))];
const codis = Object.fromEntries(arbres.map((a) => [`prova-${a}`, { arbre: a, rol: 'lector' }]));
const gas = carregaGas(fulls, { CODIS: JSON.stringify(codis) });
const files: string[] = [];
for (const a of arbres) {
  const r = JSON.parse(gas.doGet({ parameter: { codi: `prova-${a}` } }).getContent()) as Resposta;
  if (!r.ok) throw new Error(`${a}: ${r.missatge}`);
  const { t, fixades } = arbreDeResposta(r);
  const info = mapDataDe(t, undefined, false, fixades);
  console.log(`${a}: ${Object.keys(t.persones).length} persones, motor complet ${info.ms.motor} ms`);
  files.push([clauDecisions(a), decisionsPerDesar(info.decisions), `Decisions de l'optimitzador del motor (npm run decisions). Sense això, cada aparell ha d'optimitzar el primer cop.`].join('\t'));
}
writeFileSync(resolve(APP, 'data/decisions-config.tsv'), files.join('\n') + '\n');
console.log(`→ data/decisions-config.tsv (${files.length} files per afegir a Config)`);
