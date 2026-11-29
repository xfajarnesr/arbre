// npm run web → dist/: el visor publicat a GitHub Pages (index.html, app.js, worker.js), sense cap dada.
// L'adreça de l'Apps Script arriba per la variable d'entorn ARBRE_API (a GitHub, una variable del repositori).
// Si hi ha dades locals (data/), comprova que cap nom de persona no ha acabat a la compilació.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { fontFaces } from '../src/node/fonts';
import { THEME_FACES } from '../src/viz/theme';

const APP = resolve(import.meta.dirname, '..');
const DIST = resolve(APP, 'dist');
const API = process.env.ARBRE_API ?? '';
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

const comu = { bundle: true, write: false, format: 'iife', target: 'es2020', minify: true, legalComments: 'none' } as const;
const [app, worker] = await Promise.all([
  build({ ...comu, entryPoints: [resolve(APP, 'src/web/main.ts')], define: { __API__: JSON.stringify(API) } }),
  build({ ...comu, entryPoints: [resolve(APP, 'src/web/worker.ts')] }),
]);
const fonts = fontFaces(THEME_FACES);
const llegeix = (f: string) => readFileSync(resolve(APP, f), 'utf8');
let html = llegeix('page/visor.html');
const canvia = (a: string | RegExp, b: string) => {
  const abans = html;
  html = html.replace(a, () => b);
  if (html === abans) throw new Error(`page/visor.html: no hi ha «${a}»`);
};
canvia('/*FONTS*/', llegeix('page/porta.css'));
canvia('<style>', `<style id="fonts">${fonts}</style>\n<style>`);
canvia('<body>', '<body class="entrada">\n' + llegeix('page/porta.html'));
canvia('<details class="menu">', '<button class="boto" id="surt" title="Oblida el codi en aquest aparell">Surt</button>\n      <details class="menu">');
canvia(/<script>window\.__MAP__[\s\S]*?<\/script>\s*<script>\/\*APP\*\/<\/script>/, '<script>window.__FONTCSS__ = document.getElementById("fonts").textContent;</script>\n<script src="app.js"></script>');
canvia('<meta charset="utf-8">', '<meta charset="utf-8">\n<link rel="icon" href="data:,">\n<meta name="robots" content="noindex,nofollow">\n<meta name="referrer" content="no-referrer">');
writeFileSync(resolve(DIST, 'index.html'), html);
writeFileSync(resolve(DIST, 'app.js'), app.outputFiles[0].text);
writeFileSync(resolve(DIST, 'worker.js'), worker.outputFiles[0].text);
writeFileSync(resolve(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
const kb = (s: string) => `${(s.length / 1024).toFixed(0)} kB`;
console.log(`dist/: index.html ${kb(html)}, app.js ${kb(app.outputFiles[0].text)}, worker.js ${kb(worker.outputFiles[0].text)}; API ${API ? 'configurada' : 'sense configurar'}`);

// Comprovació: cap nom ni cognom de les dades locals a la compilació (només si hi ha dades).
const fitxers = ['data/definitiu-net.json', 'data/torres.json'].map((f) => resolve(APP, f)).filter(existsSync);
if (fitxers.length) {
  const paraules = new Set<string>();
  for (const f of fitxers)
    for (const p of Object.values((JSON.parse(readFileSync(f, 'utf8')) as { persones: Record<string, { noms: string; cognom1: string; cognom2: string }> }).persones))
      for (const s of [p.noms, p.cognom1, p.cognom2]) for (const w of (s || '').split(/[\s-]+/)) if (w.length >= 4) paraules.add(w);
  const text = [html, app.outputFiles[0].text, worker.outputFiles[0].text].join('\n');
  // Paraules que també són noms de lloc o de la interfície: no compten.
  const permeses = new Set(['Maria', 'Rosa', 'Vila', 'Cruz', 'Torres', 'Barrón']);
  const trobades = [...paraules].filter((w) => !permeses.has(w) && new RegExp(`(^|[^\\p{L}])${w}([^\\p{L}]|$)`, 'u').test(text));
  if (trobades.length) {
    console.error(`✗ La compilació conté ${trobades.length} noms de les dades: ${trobades.slice(0, 10).join(', ')}`);
    process.exit(1);
  }
  console.log(`✓ Cap dels ${paraules.size} noms i cognoms de les dades locals no és a dist/`);
}
