// npm run mostres → sessió 0.5, punt 1: tres direccions visuals sobre el mateix tros d'arbre.
// Escriu out/mostres.html (autònoma: dades i fonts a dins; out/ és ignorat per git).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { layout } from '../src/layout/columnBlocks';
import { buildMapData } from '../src/viz/mapData';
import type { TreeFile } from '../src/model/types';
import { fontFaces } from '../src/node/fonts';

const APP = resolve(import.meta.dirname, '..');
const t = JSON.parse(readFileSync(resolve(APP, 'data/definitiu.json'), 'utf8')) as TreeFile;
export const VIZ = { sepParella: 10, sepGermans: 12, sepBlocs: 20, sepBarres: 10, fitxaW: 120, fitxaH: 56, altFila: 150 };
const r = layout(t, VIZ);
const md = buildMapData(t, r, { cardW: VIZ.fitxaW, cardH: VIZ.fitxaH }, VIZ.altFila);
// Tros: dues branques de la línia materna, de besavis a la generació de l'arrel.
const fragment = { x0: 6040, x1: 7800, g0: -3, g1: 0 };
const tpl = readFileSync(resolve(APP, 'page/mostres.html'), 'utf8');
const html = tpl
  .replace('/*FONTS*/', fontFaces())
  .replace('/*DATA*/null', JSON.stringify({ md, fragment }));
mkdirSync(resolve(APP, 'out'), { recursive: true });
writeFileSync(resolve(APP, 'out/mostres.html'), html, 'utf8');
console.log(`out/mostres.html: ${(html.length / 1024).toFixed(0)} kB`);
