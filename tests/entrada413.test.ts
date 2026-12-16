// Sessió 4.13: geometria de l'entrada (línies que s'ajunten i on van a parar al mapa) i contrast de la guia visual.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mapDataDe } from '../src/viz/dades';
import { camins, entremig, liniesEntrada, tracLinia } from '../src/web/liniesEntrada';
import { computeGenerations } from '../src/analysis/generations';
import { arbreProva } from './e2e/arbreProva';

describe('línies de l’entrada', () => {
  for (const [W, gruix] of [[360, 5], [1300, 7], [2560, 7]] as const)
    it(`a ${W} px: vuit línies dins de la pantalla que s'ajunten de dos en dos sense trepitjar-se`, () => {
      const ls = liniesEntrada(W, 300, gruix);
      expect(ls).toHaveLength(8);
      for (const l of ls) for (const [x] of l) expect(x > 0 && x < W).toBe(true);
      // a cada nivell, d'esquerra a dreta i mai més juntes que el gruix
      for (let k = 0; k < 4; k++) for (let i = 1; i < 8; i++) expect(ls[i][k][0] - ls[i - 1][k][0]).toBeGreaterThanOrEqual(gruix - 1e-6);
      // al tronc, totes es toquen i queden centrades
      expect(ls[7][3][0] - ls[0][3][0]).toBeCloseTo(7 * gruix);
      expect((ls[7][3][0] + ls[0][3][0]) / 2).toBeCloseTo(W / 2);
    });
  it('entremig va de l’entrada al mapa i el traç no té mai cap valor estrany', () => {
    const [a] = liniesEntrada(390, 240, 5), b = a.map(([x, y]) => [x + 100, y + 50]) as typeof a;
    expect(entremig(a, b, 0)).toEqual(a);
    expect(entremig(a, b, 1)).toEqual(b);
    expect(tracLinia(entremig(a, b, 0.5))).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('camins cap al mapa', () => {
  const t = arbreProva();
  const md = mapDataDe({ ...t, generacio: computeGenerations(t, t.arrel).gen }, undefined, false).md;
  const per = new Map(md.persones.map((p) => [p.id, p]));
  it('cada llinatge baixa del seu besavi a l’arrel, generació a generació', () => {
    const cs = camins(md);
    expect(cs).toHaveLength(8);
    cs.forEach((c, i) => {
      expect(c).toHaveLength(4);
      expect(c[3]).toBe(md.arrel);
      expect(per.get(c[0])!.ll).toBe(i);
      expect(c.map((id) => per.get(id)!.g - per.get(md.arrel)!.g)).toEqual([-3, -2, -1, 0]);
    });
    expect(new Set(cs.map((c) => c[0])).size).toBe(8);
  });
  it('amb pocs avantpassats, també surten vuit camins que acaben a l’arrel', () => {
    const curt = { ...md, persones: md.persones.map((p) => (p.g < per.get(md.arrel)!.g - 1 ? { ...p, col: undefined } : p)) };
    for (const c of camins(curt)) expect([c.length, c[3]]).toEqual([4, md.arrel]);
  });
});

describe('guia visual: contrast', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../page/base.css'), 'utf8');
  const v = (n: string) => new RegExp(`--${n}:(#[0-9A-Fa-f]{3,6})`).exec(css)![1].replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  it.each([['ink', 'lila-2'], ['soft', 'paper'], ['soft', 'fons'], ['soft', 'lila-2'], ['lila', 'paper'], ['lila', 'lila-2'], ['paper', 'lila'], ['paper', 'lila-fosc'], ['paper', 'ink'], ['paper', 'graf'], ['ink', 'graf-1'], ['ink', 'lila-3'], ['error', 'paper'], ['error', 'error-1'], ['be', 'be-1'], ['atencio', 'atencio-1']])('text %s sobre %s: 4,5 o més', (a, b) => {
    expect(contrast(v(a), v(b))).toBeGreaterThanOrEqual(4.5);
  });
  it('la vora dels camps i dels botons es veu (3 o més)', () => expect(contrast(v('vora'), v('paper'))).toBeGreaterThanOrEqual(3));
});
