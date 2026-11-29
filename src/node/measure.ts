// Mesura de text a Node amb fontkit (les mateixes fonts que el navegador), per al pòster.
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import type { Measure } from '../viz/theme';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fontkit = require('fontkit') as { openSync(p: string): { unitsPerEm: number; layout(s: string): { advanceWidth: number } } };

export function fontFile(pkg: string, weight: number, style = 'normal', ext: 'woff2' | 'woff' = 'woff2') {
  const dir = dirname(require.resolve(`@fontsource/${pkg}/package.json`));
  return resolve(dir, 'files', `${pkg}-latin-${weight}-${style}.${ext}`);
}

const cache = new Map<string, ReturnType<typeof fontkit.openSync>>();
export const nodeMeasure: Measure = (text, font) => {
  const m = font.match(/^(\d+) ([\d.]+)px (.+)$/);
  if (!m) throw new Error(`font desconeguda: ${font}`);
  const [, w, size, fam] = m;
  if (fam !== 'Overpass') throw new Error(`només Overpass: ${fam}`);
  const k = `${fam}-${w}`;
  if (!cache.has(k)) cache.set(k, fontkit.openSync(fontFile('overpass', Number(w))));
  const f = cache.get(k)!;
  return (f.layout(text).advanceWidth / f.unitsPerEm) * Number(size);
};
