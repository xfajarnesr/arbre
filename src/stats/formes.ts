// Geometria dels gràfics de les estadístiques (4.13b). Pur: rep xifres i torna punts i camins SVG.
const f1 = (v: number) => Math.round(v * 10) / 10;

export interface Riu {
  /** Centre de cada columna (generació). */
  x: number[];
  col: number;
  /** Un camí per a cada tros seguit de cada llinatge (s'aprima fins a zero on comença i on s'acaba). */
  bandes: { k: number; d: string }[];
  /** Tros de cada generació i llinatge amb algú: la zona que es toca. */
  trams: { i: number; k: number; y0: number; y1: number }[];
  /** Part de dalt i de baix de cada columna. */
  vores: [number, number][];
}
/** Riu: columnes apilades i centrades, unides amb corbes suaus. `n[i][k]` = persones de la generació i, llinatge k. */
export function riu(n: number[][], W: number, dalt: number, baix: number): Riu {
  const col = W / Math.max(1, n.length), x = n.map((_, i) => (i + 0.5) * col);
  const totals = n.map((r) => r.reduce((a, b) => a + b, 0));
  const e = (baix - dalt) / Math.max(1, ...totals), mig = (dalt + baix) / 2;
  const ys = n.map((r, i) => {
    let y = mig - (totals[i] * e) / 2;
    return r.map((v): [number, number] => [y, (y += v * e)]);
  });
  const bandes: Riu['bandes'] = [], trams: Riu['trams'] = [];
  const K = Math.max(0, ...n.map((r) => r.length));
  for (let k = 0; k < K; k++)
    for (let i = 0; i < n.length; i++) {
      if (!n[i][k]) continue;
      let j = i;
      while (j + 1 < n.length && n[j + 1][k]) j++;
      for (let q = i; q <= j; q++) trams.push({ i: q, k, y0: ys[q][k][0], y1: ys[q][k][1] });
      const a = Math.max(0, i - 1), b = Math.min(n.length - 1, j + 1);
      const corba = (c: 0 | 1, de: number, fins: number) => {
        const pas = de < fins ? 1 : -1;
        let d = '';
        for (let q = de; q !== fins; q += pas) {
          const m = f1((x[q] + x[q + pas]) / 2);
          d += `C${m},${f1(ys[q][k][c])} ${m},${f1(ys[q + pas][k][c])} ${f1(x[q + pas])},${f1(ys[q + pas][k][c])}`;
        }
        return d;
      };
      // Les puntes del riu arriben fins a la vora de la columna
      const x0 = a === 0 ? 0 : f1(x[a]), x1 = b === n.length - 1 ? f1(W) : f1(x[b]);
      bandes.push({ k, d: `M${x0},${f1(ys[a][k][0])}L${f1(x[a])},${f1(ys[a][k][0])}${corba(0, a, b)}L${x1},${f1(ys[b][k][0])}L${x1},${f1(ys[b][k][1])}L${f1(x[b])},${f1(ys[b][k][1])}${corba(1, b, a)}L${x0},${f1(ys[a][k][1])}Z` });
      i = j;
    }
  return { x, col, bandes, trams, vores: totals.map((t) => [mig - (t * e) / 2, mig + (t * e) / 2]) };
}

/** Tros d'anell entre dos radis i dos angles (radians, sentit del rellotge a la pantalla). */
export function sector(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const p = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  const g = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r0, a0)}L${p(r1, a0)}A${f1(r1)},${f1(r1)} 0 ${g} 1 ${p(r1, a1)}L${p(r0, a1)}A${f1(r0)},${f1(r0)} 0 ${g} 0 ${p(r0, a0)}Z`;
}
/** Radi perquè l'àrea (no la llargada) sigui proporcional al valor. */
export const radiArea = (v: number, maxim: number, r0: number, r1: number) => Math.sqrt(r0 * r0 + (maxim ? v / maxim : 0) * (r1 * r1 - r0 * r0));

/** Punts apilats: anys per columna (perquè hi càpiga un punt) i la posició de cada valor a la pila. */
export function pila(valors: number[], pxPerAny: number, diametre: number) {
  const pas = [1, 2, 4, 5, 10].find((p) => p * pxPerAny >= diametre) ?? 10;
  const alt = new Map<number, number>();
  const punts = valors.map((v) => {
    const c = Math.floor(v / pas) * pas, j = alt.get(c) ?? 0;
    alt.set(c, j + 1);
    return { c: c + pas / 2, j };
  });
  return { pas, punts, alcada: Math.max(0, ...alt.values()) };
}
