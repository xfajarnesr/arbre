// Esquelet del visor (sessió 0.1): només comprova que les dades importades es poden carregar.
// El renderitzador SVG arriba a la sessió 0.2.
import type { Layout, TreeFile } from './model/types';

async function getJson<T>(path: string): Promise<T | undefined> {
  const res = await fetch(path);
  return res.ok ? ((await res.json()) as T) : undefined;
}

async function main() {
  const el = document.getElementById('app')!;
  const rows: string[] = [];
  for (const id of ['definitiu', 'torres']) {
    const t = await getJson<TreeFile>(`data/${id}.json`);
    if (!t) {
      rows.push(`<li>${id}: no trobat (executa <code>npm run import</code>)</li>`);
      continue;
    }
    const gens = Object.values(t.generacio);
    rows.push(`<li><b>${t.nom}</b>: ${Object.keys(t.persones).length} persones, ${Object.keys(t.unions).length} unions, generacions ${Math.min(...gens)}…${Math.max(...gens)}</li>`);
  }
  for (const l of ['A', 'B', 'T']) {
    const lay = await getJson<Layout>(`data/layouts/${l}.json`);
    if (lay) rows.push(`<li>Disposició ${l} (${lay.font}): ${Object.keys(lay.persones).length} posicions</li>`);
  }
  el.innerHTML = `<h1>Arbre genealògic · laboratori</h1><ul>${rows.join('')}</ul>`;
}

main();
