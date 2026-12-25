// Geometria de l'entrada (4.13), sense DOM: vuit línies (una per besavi de l'arrel) que s'ajunten de dos en dos fins
// a un sol tronc, i on ha d'anar a parar cada una al mapa de debò. Cada línia són quatre punts: besavi, avi o àvia,
// pare o mare, i l'arrel. Com que l'entrada i el mapa tenen la mateixa forma, es pot passar de l'una a l'altre.
import type { MapData } from '../viz/mapData';

export type Punt = [x: number, y: number];
export type Linia = [besavi: Punt, avi: Punt, pare: Punt, arrel: Punt];

/** Les vuit línies per a una finestra de W × H: de dalt de tot fins a `tronc` (la y on comença el títol). */
export function liniesEntrada(W: number, tronc: number, gruix: number): Linia[] {
  const ample = Math.min(W, 1180), x0 = (W - ample) / 2;
  return Array.from({ length: 8 }, (_, i): Linia => {
    const junts = (grup: number) => x0 + (ample / (8 / grup)) * (Math.floor(i / grup) + 0.5) + ((i % grup) - (grup - 1) / 2) * gruix;
    return [[junts(1), -gruix], [junts(2), tronc * 0.36], [junts(4), tronc * 0.68], [W / 2 + (i - 3.5) * gruix, tronc]];
  });
}

const n1 = (v: number) => Math.round(v * 10) / 10;
/** El traç d'una línia: baixa recta a cada punt i fa una corba suau entre punt i punt. */
export function tracLinia(l: Linia): string {
  let d = `M${n1(l[0][0])} ${n1(l[0][1])}`;
  for (let k = 1; k < l.length; k++) {
    const [x0, y0] = l[k - 1], [x1, y1] = l[k];
    const r = (y1 - y0) * 0.14, m = (y0 + y1) / 2;
    d += `V${n1(y0 + r)}C${n1(x0)} ${n1(m)} ${n1(x1)} ${n1(m)} ${n1(x1)} ${n1(y1 - r)}V${n1(y1)}`;
  }
  return d;
}

/** La línia a mig camí entre l'entrada (t = 0) i el mapa (t = 1). */
export const entremig = (a: Linia, b: Linia, t: number): Linia => a.map((p, k) => [p[0] + (b[k][0] - p[0]) * t, p[1] + (b[k][1] - p[1]) * t]) as Linia;

/**
 * Els avantpassats de l'arrel pels quals passa cada llinatge al mapa, de dalt a baix: [besavi, avi, pare, arrel].
 * Si la branca és més curta, es repeteix l'últim que se'n sap. Torna un camí per a cada una de les vuit línies.
 */
export function camins(md: MapData): string[][] {
  const per = new Map(md.persones.map((p) => [p.id, p]));
  const arrel = per.get(md.cap ?? md.arrel);
  if (!arrel) return [];
  const fillDe = new Map<string, string>();
  for (const u of md.unions) {
    const f = u.f.find((x) => per.get(x)?.col || x === arrel.id);
    if (f) for (const p of u.p) if (per.get(p)?.col && !fillDe.has(p)) fillDe.set(p, f);
  }
  const perLlinatge = md.llinatges.map((_, i) => {
    const dalt = md.persones.filter((p) => p.col && !p.pr && p.ll === i && p.g >= arrel.g - 3 && p.g <= arrel.g).sort((a, b) => a.g - b.g)[0] ?? arrel;
    const c = [dalt.id];
    while (c[c.length - 1] !== arrel.id && c.length < 4) {
      const f = fillDe.get(c[c.length - 1]);
      if (!f) break;
      c.push(f);
    }
    if (c[c.length - 1] !== arrel.id) c.push(arrel.id);
    while (c.length < 4) c.unshift(c[0]);
    return c.slice(-4);
  });
  const n = perLlinatge.length;
  return n ? Array.from({ length: 8 }, (_, i) => perLlinatge[Math.floor((i * n) / 8)]) : [];
}
