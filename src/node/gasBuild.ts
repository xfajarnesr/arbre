// `npm run gas`: empaqueta src/gas/main.ts (Apps Script + motor d'edició compartit) en un sol apps-script/Codi.gs.
// L'Apps Script no té mòduls: esbuild ho posa tot dins d'un IIFE i al final hi ha les funcions globals que Google crida.
// Les proves (tests/escriptura.test.ts) executen exactament aquest fitxer amb el Google simulat i comproven que està al dia.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const APP = resolve(import.meta.dirname, '../..');
export const CODI_GS = resolve(APP, 'apps-script/Codi.gs');
/** Funcions que han de ser globals a l'Apps Script (web app, activadors i menú «Executa»). */
export const GLOBALS = ['doGet', 'doPost', 'preparaFull', 'copiaManual', 'copiaDiaria', 'instalaCopiaDiaria', 'provaLector', 'provaEscriptura', 'provaFotos', 'revisaFotos', 'ubicaLlocs', 'desfesUbicacio', 'migraNotes', 'desfesMigracioNotes'];
const MARCA = '__VERSIO_PENDENT__';

export async function generaCodiGs(): Promise<string> {
  const r = await build({
    entryPoints: [resolve(APP, 'src/gas/main.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'Arbre',
    target: 'es2017',
    platform: 'neutral',
    charset: 'utf8',
    legalComments: 'none',
    define: { __VERSIO__: JSON.stringify(MARCA) },
  });
  const cos = r.outputFiles[0].text;
  const peu = GLOBALS.map((f) => `function ${f}(e) { return Arbre.${f}(e); }`).join('\n');
  const sense = `${cos}\n${peu}\n`;
  const versio = createHash('sha256').update(sense).digest('hex').slice(0, 8);
  const cap = [
    '/**',
    ' * Arbre genealògic — Apps Script (sessions 3.1–4.6: lectura, escriptura segura, fotos i coordenades dels llocs).',
    ' * FITXER GENERAT amb `npm run gas` a partir de src/gas/main.ts i src/edit/: NO L\'EDITIS A MÀ.',
    ` * Versió del codi: ${versio}. Enganxa'l sencer a Codi.gs de cada projecte i fes «Gestiona les implementacions → Versió nova».`,
    ' */',
    '',
  ].join('\n');
  return cap + sense.split(MARCA).join(versio);
}
