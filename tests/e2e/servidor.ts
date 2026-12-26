// Servidor de proves de navegador (4.5), sense cap dada real: serveix dist/ i fa d'Apps Script amb el Codi.gs de
// debò i Google simulat, sobre l'arbre inventat de tests/e2e/arbreProva.ts.
//   ARBRE_API= npm run web && npx tsx tests/e2e/servidor.ts      → http://localhost:8766/?api=http://localhost:8766/api
// Codis: «edi» (editor), «lec» (lector). RETARD=1500 simula l'Apps Script. /peticions compta les crides.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { carregaGas } from '../../src/node/gas';
import type { Cell } from '../../src/sheet/schema';
import { buildTabs } from '../../src/sheet/toSheet';
import { arbreMare, arbreMida, arbreProva, LLOCS } from './arbreProva';

const PORT = +(process.env.PORT ?? 8766);
const RETARD = +(process.env.RETARD ?? 0);
const DIST = resolve(import.meta.dirname, '../../dist');
/** MIDA=gran|petit: només per mirar les estadístiques (4.13b); prova.py fa servir l'arbre de sempre. */
const MIDA = process.env.MIDA as 'gran' | 'petit' | undefined;
const t = MIDA ? arbreMida(MIDA) : arbreProva();
/** DOS=1: un segon arbre (la família de la Laia) que comparteix la parella i els fills, per a prova_ventall.py. */
const dos = process.env.DOS ? arbreMare() : undefined;
const deT = (noms: string) => Object.keys(t.persones).find((k) => t.persones[k].noms === noms)!;
const fulls = buildTabs({
  arbres: [{ id: t.id, arrel: t.arrel, tree: t }, ...(dos ? [{ id: dos.id, arrel: dos.arrel, tree: dos }] : [])],
  layouts: [],
  llocs: LLOCS.map((l) => ({ arbre: t.id, nom: l.nom, nomLocal: l.nom, ambit: l.ambit })),
  correccions: [],
  enllacos: dos
? ['Xavier', 'Laia', 'Pau', 'Jana'].map((n, i) => ({ id: `C${i + 1}`, propietari: t.id, membres: { [t.id]: deT(n), [dos.id]: Object.keys(dos.persones).find((k) => dos.persones[k].noms === n)! } }))
    : [],
}) as unknown as Record<string, Cell[][]>;
// 4.2: com un full d'abans, sense les columnes noves: les ha d'afegir preparaFull (com al full de Google).
for (const [tab, cols] of [['Persones', ['professio', 'mort_causa', 'biografia']], ['Unions', ['divorci', 'div_data', 'div_lloc']]] as const)
  for (const c of cols) {
    const k = fulls[tab][0].indexOf(c);
    for (const r of fulls[tab]) r.splice(k, 1);
  }
// 4.6: Llocs d'abans (sense «per_revisar») i un lloc repetit amb una altra grafia, que fan servir dues persones.
{
  const k = fulls.Llocs[0].indexOf('per_revisar');
  for (const r of fulls.Llocs) r.splice(k, 1);
  fulls.Llocs.push([t.id, 'Caldas de Montbuy', 'Caldas de Montbuy', null, null, null, null, null, false]);
  const n = fulls.Persones[0].indexOf('naix_lloc');
  fulls.Persones.filter((r) => r[n] === 'Caldes de Montbui').slice(0, 2).forEach((r) => (r[n] = 'Caldas de Montbuy'));
}
// 4.7: l'Enric té una nota a la columna «notes» (la forma d'abans): el visor la mostra com la primera de la llista.
{
  const P = fulls.Persones;
  if (!MIDA) P.find((r) => r[P[0].indexOf('noms')] === 'Enric')![P[0].indexOf('notes')] = 'Pagès a Caldes, com el seu pare.';
  // 5.2: i dues fonts, una amb enllaç
  if (!MIDA) P.find((r) => r[P[0].indexOf('noms')] === 'Enric')![P[0].indexOf('fonts')] = 'Padró de prova: https://exemple.cat/padro; Records de família';
}
// 4.11: de l'àvia Maria no se'n sap el lloc, però del seu pare sí: estació buida al plànol de metro.
{
  const P = fulls.Persones, c = (n: string) => P[0].indexOf(n);
  if (!MIDA) P.find((r) => r[c('noms')] === 'Maria' && r[c('naix_any')] === 1915)![c('naix_lloc')] = null;
}
/** Geocodificador inventat: Vic no es troba (es posa a mà); «Caldas» cau a 100 m de Caldes. */
const GEO: Record<string, { lat: number; lon: number }> = {
  'Caldes de Montbui, Vallès Oriental': { lat: 41.6326, lon: 2.1673 },
  'Sabadell, Vallès Occidental': { lat: 41.5486, lon: 2.1074 },
  'Caldas de Montbuy': { lat: 41.6334, lon: 2.1665 },
};
const CODIS = { edi: { nom: 'Editor', arbres: [t.id], rol: 'editor' }, lec: { nom: 'Lector', arbres: [t.id], rol: 'lector' }, ...(dos ? { dos: { nom: 'Tots dos', arbres: [t.id, dos.id], rol: 'editor' } } : {}) };
const gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'proves', ENTORN: 'proves' }, { geocodifica: (q) => GEO[q] ?? null });
console.log((gas.preparaFull() as string[]).join('\n'));
console.log((gas.ubicaLlocs() as string[]).join('\n'));
let peticions = 0;
const TIPUS: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const espera = () => new Promise((r) => setTimeout(r, RETARD));

createServer(async (req, res) => {
  const url = new URL(req.url!, `http://localhost:${PORT}`);
  if (url.pathname === '/peticions') return res.end(String(peticions));
  if (url.pathname === '/api') {
    peticions++;
    await espera();
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'POST') {
      let cos = '';
      for await (const c of req) cos += c;
      return res.end(gas.doPost({ postData: { contents: cos, type: 'text/plain' } }).getContent());
    }
    return res.end(gas.doGet({ parameter: Object.fromEntries(url.searchParams) }).getContent());
  }
  let f = join(DIST, decodeURIComponent(url.pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!f.startsWith(DIST) || !existsSync(f)) return ((res.statusCode = 404), res.end());
  res.setHeader('Content-Type', TIPUS[extname(f)] ?? 'application/octet-stream');
  res.end(readFileSync(f));
}).listen(PORT, () => console.log(`http://localhost:${PORT}/?api=http://localhost:${PORT}/api  (codis: edi, lec)`));
