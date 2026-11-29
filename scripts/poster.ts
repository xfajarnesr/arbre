// npm run poster → sessió 0.5: out/poster.svg (vectorial, fonts a dins), out/poster.pdf (una sola tira) i
// out/poster-A3.pdf (portada + fulls A3 apaïsats per enganxar). out/ és ignorat per git.
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import PDFDocument from 'pdfkit';
import SVGtoPDF from 'svg-to-pdfkit';
import { carregaDefinitiu } from '../src/node/dades';
import { casos, hiHaCasos } from '../src/node/casos';
import { fontFaces } from '../src/node/fonts';
import { fontFile, nodeMeasure } from '../src/node/measure';
import { vizData } from '../src/node/vizData';
import { posterSvg } from '../src/viz/poster';
import { THEME_FACES } from '../src/viz/theme';

const APP = resolve(import.meta.dirname, '..');
const OUT = resolve(APP, 'out');
mkdirSync(OUT, { recursive: true });
const t = carregaDefinitiu(APP);
const md = vizData(t);
const data = new Date().toLocaleDateString('ca', { day: 'numeric', month: 'long', year: 'numeric' });
const arrel = md.persones.find((p) => p.id === md.arrel)!;
const opts = {
  titol: hiHaCasos() ? casos().titol : `Família ${md.nom}`,
  subtitol: `${md.persones.filter((p) => !p.pr).length} persones en ${md.bands.length} generacions, a partir de ${[arrel.n, arrel.c1, arrel.c2].join(' ')}. ${data}.`,
};
const P = posterSvg(md, nodeMeasure, { ...opts, fontCss: fontFaces(THEME_FACES) });
writeFileSync(resolve(OUT, 'poster.svg'), P.svg, 'utf8');
console.log(`out/poster.svg: ${P.width} × ${P.height} u, ${(P.svg.length / 1024).toFixed(0)} kB`);

// Per al PDF: sense <style>; cada pes d'Overpass és una font registrada a part.
const pdfSvg = posterSvg(md, nodeMeasure, opts).svg.replace(/font-family="Overpass"([^>]*?)font-weight="(\d+)"/g, 'font-family="Overpass-$2"$1')
  .replace(/†/g, '<tspan font-family="Overpass-ext">†</tspan>');
const MM = 72 / 25.4;
function nouDoc(path: string) {
  const doc = new PDFDocument({ autoFirstPage: false, info: { Title: opts.titol, Subject: opts.subtitol, Creator: 'Arbre Geno (sessió 0.5)' } });
  for (const w of [300, 400, 700]) doc.registerFont(`Overpass-${w}`, fontFile('overpass', w, 'normal', 'woff'));
  doc.registerFont('Overpass-ext', fontFile('overpass', 300, 'normal', 'woff').replace('-latin-', '-latin-ext-'));
  doc.pipe(createWriteStream(path));
  return doc;
}
/** Dibuixa el pòster amb l'origen a (x, y) i una escala (pt per unitat del mapa). */
function dibuixa(doc: PDFKit.PDFDocument, x: number, y: number, s: number) {
  doc.save().translate(x, y).scale(s);
  SVGtoPDF(doc, pdfSvg, 0, 0, { width: P.width, height: P.height, fontCallback, assumePt: true, preserveAspectRatio: 'xMinYMin meet' });
  doc.restore();
}
const fontCallback = (family: string) => (/^Overpass-(\d+|ext)$/.test(family) ? family : 'Overpass-400');
const fet = (doc: PDFKit.PDFDocument) => new Promise<void>((r) => (doc.on('end', () => r()), doc.end()));

// 1) Una sola tira: 300 mm d'alt (el límit de pàgina del PDF és de 5,08 m).
{
  const h = 300 * MM, w = (h * P.width) / P.height;
  const doc = nouDoc(resolve(OUT, 'poster.pdf'));
  doc.addPage({ size: [w, h], margin: 0 });
  dibuixa(doc, 0, 0, h / P.height);
  await fet(doc);
  console.log(`out/poster.pdf: ${(w / MM / 1000).toFixed(2)} m × 30 cm`);
}
// 2) Fulls A3 apaïsats: portada amb el pòster sencer i el mapa per trossos amb l'alçada del full.
{
  const W = 420 * MM, H = 297 * MM, m = 10 * MM;
  const doc = nouDoc(resolve(OUT, 'poster-A3.pdf'));
  doc.addPage({ size: [W, H], margin: 0 });
  const sc = (W - 2 * m) / P.width;
  dibuixa(doc, m, (H - P.height * sc) / 2, sc);
  // Trossos: tot el pòster (amb capçalera) escalat a l'alçada útil, desplaçat full a full.
  const esc = (H - 2 * m - 8 * MM) / P.height;
  const pas = (W - 2 * m) / esc;
  const n = Math.ceil(P.width / pas);
  for (let i = 0; i < n; i++) {
    doc.addPage({ size: [W, H], margin: 0 });
    doc.save().rect(m, m, W - 2 * m, H - 2 * m - 8 * MM).clip();
    dibuixa(doc, m - i * pas * esc, m, esc);
    doc.restore();
    doc.font('Overpass-300').fontSize(9).fillColor('#222').text(`Full ${i + 1} de ${n}. ${opts.titol}. Encaixa la vora dreta amb l'esquerra del full següent.`, m, H - m - 5 * MM);
  }
  await fet(doc);
  console.log(`out/poster-A3.pdf: portada + ${n} fulls A3`);
}
