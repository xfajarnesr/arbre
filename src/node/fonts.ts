// Fonts (OFL, paquets @fontsource) incrustades en base64 a les pàgines autònomes.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
type Face = [family: string, pkg: string, weight: number, style: 'normal' | 'italic', subset?: string, range?: string];

export const FACES: Face[] = [
  ['Plex Cond', 'ibm-plex-sans-condensed', 400, 'normal'],
  ['Plex Cond', 'ibm-plex-sans-condensed', 600, 'normal'],
  ['Spectral', 'spectral', 400, 'italic'],
  ['Spectral', 'spectral', 500, 'normal'],
  ['Overpass', 'overpass', 300, 'normal'],
  ['Overpass', 'overpass', 400, 'normal'],
  ['Overpass', 'overpass', 700, 'normal'],
  ['Barlow SC', 'barlow-semi-condensed', 400, 'normal'],
  ['Barlow SC', 'barlow-semi-condensed', 600, 'normal'],
  ['Barlow', 'barlow', 300, 'normal'],
  ['Barlow', 'barlow', 400, 'italic'],
];

/** El punt volat d'Overpass té amplada zero («1956 ·Vic»): el nostre en té (scripts/punt-volat.py). */
const puntVolat = () =>
  [300, 400, 700].map((w) => {
    const b64 = readFileSync(resolve(import.meta.dirname, `../../page/fonts/punt-volat-${w}.woff2`)).toString('base64');
    return `@font-face{font-family:'Overpass';font-weight:${w};font-style:normal;font-display:block;unicode-range:U+00B7;src:url(data:font/woff2;base64,${b64}) format('woff2')}`;
  });

export function fontFaces(faces: Face[] = FACES): string {
  return faces
    .map(([fam, pkg, w, st, subset = 'latin', range]) => {
      const dir = dirname(require.resolve(`@fontsource/${pkg}/package.json`));
      const b64 = readFileSync(resolve(dir, 'files', `${pkg}-${subset}-${w}-${st}.woff2`)).toString('base64');
      return `@font-face{font-family:'${fam}';font-weight:${w};font-style:${st};font-display:block;${range ? `unicode-range:${range};` : ''}src:url(data:font/woff2;base64,${b64}) format('woff2')}`;
    })
    .concat(faces.some(([f]) => f === 'Overpass') ? puntVolat() : [])
    .join('\n');
}
