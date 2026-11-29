import { describe, expect, it } from 'vitest';
import { Con, Solver, Var } from '../src/layout/vpsc';

const solve = (ds: number[], cons: [number, number, number, boolean?][], ws?: number[]) => {
  const vs = ds.map((d, i) => new Var(d, ws?.[i] ?? 1));
  const cs = cons.map(([l, r, g, eq]) => new Con(vs[l], vs[r], g, eq));
  new Solver(vs, cs).solve();
  return vs.map((v) => Math.round(v.x * 1000) / 1000);
};

describe('VPSC', () => {
  it('sense violacions deixa les posicions desitjades', () => expect(solve([0, 10], [[0, 1, 5]])).toEqual([0, 10]));
  it('separa dues variables al voltant del punt mig', () => expect(solve([5, 5], [[0, 1, 10]])).toEqual([0, 10]));
  it('respecta els pesos', () => expect(solve([0, 0], [[0, 1, 10]], [3, 1])).toEqual([-2.5, 7.5]));
  it('cadena: tres variables al mateix lloc', () => expect(solve([0, 0, 0], [[0, 1, 1], [1, 2, 1]])).toEqual([-1, 0, 1]));
  it('divideix blocs quan cal (λ negatiu)', () => expect(solve([0, 0, 10], [[0, 1, 2], [1, 2, 2]])).toEqual([-1, 1, 10]));
  it('igualtats', () => expect(solve([0, 0], [[0, 1, 4, true]])).toEqual([-2, 2]));
  it('cas amb triangle', () => {
    const x = solve([0, 1, 2, 0], [[0, 1, 3], [1, 2, 3], [3, 2, 1]]);
    expect(x[1] - x[0]).toBeGreaterThanOrEqual(3 - 1e-6);
    expect(x[2] - x[1]).toBeGreaterThanOrEqual(3 - 1e-6);
    expect(x[2] - x[3]).toBeGreaterThanOrEqual(1 - 1e-6);
    // òptim: x0=-3+δ... comprova contra força bruta simple
    expect(x[0] + x[1] + x[2]).toBeCloseTo(0 + 1 + 2, 3);
  });
});

describe('VPSC contra Hildreth (casos aleatoris)', () => {
  it('dona el mateix òptim', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let t = 0; t < 300; t++) {
      const n = 3 + Math.floor(rnd() * 12);
      const ds = Array.from({ length: n }, () => Math.round(rnd() * 40));
      const ws = Array.from({ length: n }, () => 0.5 + rnd() * 3);
      const cons: [number, number, number][] = [];
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (rnd() < 0.3) cons.push([i, j, Math.round(rnd() * 8)]);
      const x = solve(ds, cons, ws);
      for (const [l, r, g] of cons) expect(x[r] - x[l]).toBeGreaterThanOrEqual(g - 1e-3);
      // Hildreth (ascens dual per coordenades): convergeix a la projecció exacta
      const y = [...ds], lam = cons.map(() => 0);
      for (let it = 0; it < 20000; it++)
        cons.forEach(([l, r, g], k) => {
          const viol = g - (y[r] - y[l]);
          const nl = Math.max(0, lam[k] + viol / (1 / ws[l] + 1 / ws[r]));
          const dl = nl - lam[k];
          lam[k] = nl;
          y[r] += dl / ws[r];
          y[l] -= dl / ws[l];
        });
      const cost = (z: number[]) => z.reduce((s, v, i) => s + ws[i] * (v - ds[i]) ** 2, 0);
      expect(cost(x)).toBeCloseTo(cost(y), 1);
    }
  });
});
