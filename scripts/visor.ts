// npm run visor → sessió 0.5: out/visor.html, el visor complet en una sola pàgina (dades i fonts a dins;
// out/ és ignorat per git: conté dades personals). Disposició D amb separacions D2 i fitxes de 120 × 56.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { casos, hiHaCasos } from '../src/node/casos';
import { carregaDefinitiu } from '../src/node/dades';
import { fontFaces } from '../src/node/fonts';
import { vizData } from '../src/node/vizData';
import { THEME_FACES } from '../src/viz/theme';

const APP = resolve(import.meta.dirname, '..');
const t = carregaDefinitiu(APP);
const t0 = Date.now();
const md = vizData(t);
console.log(`disposició i traçat: ${Date.now() - t0} ms`);
const js = await build({ entryPoints: [resolve(APP, 'src/viewer/local.ts')], bundle: true, write: false, format: 'iife', target: 'es2020', minify: true });
const fonts = fontFaces(THEME_FACES);
const html = readFileSync(resolve(APP, 'page/visor.html'), 'utf8')
  .replace('/*BASE*/', () => readFileSync(resolve(APP, 'page/base.css'), 'utf8'))
  .replace('/*FONTS*/', () => fonts)
  .replace('/*DATA*/null', () => JSON.stringify(md).replace(/</g, '\\u003c'))
  .replace('/*FONTCSS*/""', () => JSON.stringify(fonts))
  .replace('/*TITOL*/""', () => JSON.stringify(hiHaCasos() ? casos().titol : `Família ${md.nom}`))
  .replace('/*APP*/', () => js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
mkdirSync(resolve(APP, 'out'), { recursive: true });
writeFileSync(resolve(APP, 'out/visor.html'), html, 'utf8');
writeFileSync(resolve(APP, 'out/visor.json'), JSON.stringify(md));
console.log(`out/visor.html: ${(html.length / 1024).toFixed(0)} kB (${md.persones.length} persones, ${md.links.length} línies)`);
