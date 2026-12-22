// npm run web → dist/: el visor publicat a GitHub Pages (index.html, app.js, worker.js), sense cap dada.
// L'adreça de l'Apps Script arriba per la variable d'entorn ARBRE_API (a GitHub, una variable del repositori).
// Si hi ha dades locals (data/), comprova que cap nom de persona no ha acabat a la compilació.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const [app, worker, leaflet] = await Promise.all([
  build({ ...comu, entryPoints: [resolve(APP, 'src/web/main.ts')], define: { __API__: JSON.stringify(API) } }),
  build({ ...comu, entryPoints: [resolve(APP, 'src/web/worker.ts')] }),
  // 4.6: Leaflet en un fitxer a part (mapa.js), amb el seu CSS; el visor el baixa només en obrir «Llocs».
  build({ ...comu, entryPoints: [resolve(APP, 'src/web/mapaLeaflet.ts')], legalComments: 'inline' }),
]);
const cssLeaflet = readFileSync(resolve(APP, 'node_modules/leaflet/dist/leaflet.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
const mapaJs = `${leaflet.outputFiles[0].text};(function(){var s=document.createElement('style');s.id='leafletcss';s.textContent=${JSON.stringify(cssLeaflet)};document.head.prepend(s);})();`;
const fonts = fontFaces(THEME_FACES);
const llegeix = (f: string) => readFileSync(resolve(APP, f), 'utf8');
let html = llegeix('page/visor.html');
const canvia = (a: string | RegExp, b: string) => {
  const abans = html;
  html = html.replace(a, () => b);
  if (html === abans) throw new Error(`page/visor.html: no hi ha «${a}»`);
};
canvia('/*BASE*/', llegeix('page/base.css'));
canvia('/*FONTS*/', llegeix('page/porta.css'));
canvia('<style>', `<style id="fonts">${fonts}</style>\n<style>`);
canvia('<body>', '<body class="entrada">\n' + llegeix('page/porta.html'));
canvia('<header>', '<header>\n    <img class="logo" src="icones/logo.svg" alt="" width="32" height="32">');
canvia('<details class="menu" id="exporta">', '<button class="boto nomes-menu" id="surt" title="Oblida el codi en aquest aparell">Surt</button>\n      <details class="menu" id="exporta">');
canvia(/<script>window\.__MAP__[\s\S]*?<\/script>\s*<script>\/\*APP\*\/<\/script>/, '<script>window.__FONTCSS__ = document.getElementById("fonts").textContent;</script>\n<script src="app.js"></script>');
canvia('<meta charset="utf-8">', '<meta charset="utf-8">\n<link rel="icon" href="icones/favicon-16.png" sizes="16x16" type="image/png">\n<link rel="icon" href="icones/favicon-32.png" sizes="32x32" type="image/png">\n<link rel="icon" href="icones/favicon-48.png" sizes="48x48" type="image/png">\n<link rel="apple-touch-icon" href="icones/apple-touch-icon.png">\n<link rel="manifest" href="manifest.webmanifest">\n<meta name="theme-color" content="#ffffff">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Arbre">\n<meta name="robots" content="noindex,nofollow">\n<meta name="referrer" content="no-referrer">');
// Política de seguretat: la pàgina només parla amb ella mateixa, l'Apps Script i les tessel·les del mapa, i només executa
// els seus scripts (els de dins de la pàgina, pel seu resum).
const resums = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
const csp = [
  "default-src 'none'", `script-src 'self' ${resums.join(' ')}`, "style-src 'self' 'unsafe-inline'", "font-src data:", "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com", "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');
canvia('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">`);
writeFileSync(resolve(DIST, 'index.html'), html);
writeFileSync(resolve(DIST, 'app.js'), app.outputFiles[0].text);
writeFileSync(resolve(DIST, 'worker.js'), worker.outputFiles[0].text);
writeFileSync(resolve(DIST, 'mapa.js'), mapaJs);
writeFileSync(resolve(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
// 4.1: logo i aplicació instal·lable (manifest + service worker).
cpSync(resolve(APP, 'page/icones'), resolve(DIST, 'icones'), { recursive: true });
writeFileSync(resolve(DIST, 'sw.js'), llegeix('page/sw.js'));
writeFileSync(
  resolve(DIST, 'manifest.webmanifest'),
  JSON.stringify(
    {
      name: 'Arbre genealògic',
      short_name: 'Arbre',
      description: 'Tota la família en un sol mapa',
      lang: 'ca',
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#ffffff',
      icons: [
        { src: 'icones/icona-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icones/icona-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icones/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: 'icones/logo.svg', sizes: 'any', type: 'image/svg+xml' },
      ],
    },
    null,
    2,
  ),
);
const kb = (s: string) => `${(s.length / 1024).toFixed(0)} kB`;
console.log(`dist/: index.html ${kb(html)}, app.js ${kb(app.outputFiles[0].text)}, worker.js ${kb(worker.outputFiles[0].text)}, mapa.js ${kb(mapaJs)}; API ${API ? 'configurada' : 'sense configurar'}`);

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
