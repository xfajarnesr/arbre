// npm run corregir [-- --incloure cat1,cat2] [--revertir] [--estricte]
// Llegeix data/definitiu.json + data/correccions.json i escriu data/definitiu-net.json (i data/correccions-informe.json).
// definitiu.json no es toca mai. Idempotent: es pot executar tants cops com calgui.
// --revertir: desfà les correccions sobre definitiu-net.json i ho escriu a data/definitiu-revertit.json (ha de ser igual a definitiu.json).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { aplicarCorreccions, revertirCorreccions, validarCorreccions } from '../src/corrections/apply';
import type { FitxerCorreccions } from '../src/corrections/types';
import type { TreeFile } from '../src/model/types';

const DATA = resolve(import.meta.dirname, '../data');
const args = process.argv.slice(2);
const val = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const incloure = (val('--incloure') ?? '').split(',').filter(Boolean);
const llegir = <T>(f: string) => JSON.parse(readFileSync(resolve(DATA, f), 'utf8')) as T;
const escriure = (f: string, o: unknown) => writeFileSync(resolve(DATA, f), JSON.stringify(o, null, 2) + '\n', 'utf8');

if (!existsSync(resolve(DATA, 'correccions.json'))) { console.error('Falta data/correccions.json: executa primer «npm run auditar».'); process.exit(2); }
const cs = llegir<FitxerCorreccions>('correccions.json').correccions;
const errs = validarCorreccions(cs);
if (errs.length) { console.error(errs.join('\n')); process.exit(2); }

if (args.includes('--revertir')) {
  const { arbre, informe } = revertirCorreccions(llegir<TreeFile>('definitiu-net.json'), cs, { incloure });
  escriure('definitiu-revertit.json', arbre);
  const igual = JSON.stringify(arbre) === JSON.stringify(llegir<TreeFile>('definitiu.json'));
  console.log(`Revertit: ${JSON.stringify(informe.recompte)} · igual a definitiu.json: ${igual ? 'sí' : 'NO'}`);
  process.exit(igual ? 0 : 1);
}

const origen = llegir<TreeFile>('definitiu.json');
const { arbre, informe } = aplicarCorreccions(origen, cs, { incloure });
const net: TreeFile = { ...arbre, nom: origen.nom };
escriure('definitiu-net.json', net);
escriure('correccions-informe.json', informe);
console.log(`definitiu-net.json: ${Object.keys(net.persones).length} persones · ${JSON.stringify(informe.recompte)}`);
for (const r of informe.resultats.filter((x) => x.resultat === 'conflicte' || x.resultat === 'inexistent')) console.log(`  ${r.id}: ${r.resultat} — ${r.detall}`);
if (args.includes('--estricte') && (informe.recompte.conflicte || informe.recompte.inexistent)) process.exit(1);
