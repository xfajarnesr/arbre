// npm run auditar → genera/amplia data/correccions.json amb les regles de src/corrections/auditoria.ts
// (i les grafies decidides a data/grafies.json). No trepitja res: les entrades que ja hi són es conserven tal qual,
// de manera que es poden editar a mà (canviar l'estat, el valor nou…) i tornar a auditar. També escriu data/llocs.json.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { auditar, fusionar, type DecisioGrafia } from '../src/corrections/auditoria';
import { taulaLlocs } from '../src/corrections/llocs';
import type { Correccio, FitxerCorreccions } from '../src/corrections/types';
import type { TreeFile } from '../src/model/types';

const DATA = resolve(import.meta.dirname, '../data');
const llegir = <T>(f: string, per?: T) => (existsSync(resolve(DATA, f)) ? (JSON.parse(readFileSync(resolve(DATA, f), 'utf8')) as T) : per!);
const escriure = (f: string, o: unknown) => writeFileSync(resolve(DATA, f), JSON.stringify(o, null, 2) + '\n', 'utf8');

const t = llegir<TreeFile>('definitiu.json');
const grafies = llegir<DecisioGrafia[]>('grafies.json', []);
const existents = llegir<FitxerCorreccions>('correccions.json', { versio: 1, correccions: [] }).correccions;
const { correccions, afegides } = fusionar(existents, auditar(t, grafies));
escriure('correccions.json', { versio: 1, correccions } satisfies FitxerCorreccions);

const per = (f: (c: Correccio) => string) => { const m: Record<string, number> = {}; for (const c of correccions) m[f(c)] = (m[f(c)] ?? 0) + 1; return m; };
console.log(`correccions.json: ${correccions.length} entrades (${afegides} de noves)`);
console.log('per estat:', per((c) => c.estat));
console.log('per categoria:', per((c) => `${c.categoria} [${c.estat}]`));

const usos: Record<string, number> = {};
for (const p of Object.values(t.persones)) for (const l of [p.naixement.place, p.defuncio.place]) if (l) usos[l] = (usos[l] ?? 0) + 1;
escriure('llocs.json', taulaLlocs(usos));
