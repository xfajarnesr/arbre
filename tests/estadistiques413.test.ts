// Sessió 4.13b: geometria dels gràfics de les estadístiques, qui hi ha darrere de cada dada i arbres de totes mides.
import { describe, expect, it } from 'vitest';
import { mapDataDe } from '../src/viz/dades';
import { etiquetesGeneracions } from '../src/viz/generacions';
import { PALETTE_ORIGINAL } from '../src/viz/theme';
import { estadistiques, nHiHaProu, type EntradaStats } from '../src/stats/estadistiques';
import { pila, radiArea, riu, sector } from '../src/stats/formes';
import { construeix, pintaEstadistiques, tintaSobre } from '../src/viewer/estadistiques';
import type { TreeFile } from '../src/model/types';
import { arbreMida, arbreProva, LLOCS } from './e2e/arbreProva';

const entrada = (t: TreeFile): EntradaStats => {
  const { md } = mapDataDe(t, undefined, false), ps = md.persones.filter((p) => !p.pr);
  return {
    tree: t, arrel: md.arrel, gen: Object.fromEntries(ps.map((p) => [p.id, p.g])), ll: Object.fromEntries(ps.map((p) => [p.id, p.ll])),
    llinatges: md.llinatges.map((l) => l.nom), gens: etiquetesGeneracions(md), avui: new Date(2026, 11, 16),
    llocs: LLOCS.map((l, i) => ({ nom: l.nom, nomLocal: l.nom, ambit: l.ambit, lat: 41 + i / 5, lon: 2 })),
  };
};

describe('riu', () => {
  const n = [[0, 4], [2, 4], [6, 0], [3, 1]], r = riu(n, 400, 10, 110);
  it('l’alçada de cada tros és proporcional i la columna més plena omple tota l’alçada', () => {
    const h = (i: number, k: number) => r.trams.filter((t) => t.i === i && t.k === k).reduce((a, t) => a + t.y1 - t.y0, 0);
    expect(h(1, 0)).toBeCloseTo(100 / 3);
    expect(h(1, 1)).toBeCloseTo((100 * 4) / 6);
    expect(r.vores[1][0]).toBeCloseTo(10);
    expect(r.vores[0][0] + r.vores[0][1]).toBeCloseTo(120); // centrat
    expect(r.trams).toHaveLength(6); // on no hi ha ningú, no es pot tocar res
  });
  it('una branca que s’interromp es dibuixa en dos trossos', () => {
    expect(r.bandes.filter((b) => b.k === 1)).toHaveLength(2);
    expect(r.bandes.map((b) => b.d).join()).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('aguanta una sola generació i un arbre buit', () => {
    expect(riu([[3]], 300, 0, 100).bandes[0].d).toMatch(/^M0,0L150,0L300,0L300,100L150,100L0,100Z$/);
    expect(riu([], 300, 0, 100).bandes).toEqual([]);
  });
});

describe('altres formes', () => {
  it('pètals: l’àrea, no la llargada, és proporcional', () => {
    const a = (v: number) => radiArea(v, 10, 5, 50) ** 2 - 25;
    expect(a(10) / a(5)).toBeCloseTo(2);
    expect(radiArea(0, 0, 5, 50)).toBe(5);
  });
  it('punts: cap no se’n tapa un altre', () => {
    for (const px of [2.5, 4, 10.4]) {
      const p = pila([70, 70, 71, 72, 3, 100], px, 10);
      expect(p.pas * px).toBeGreaterThanOrEqual(10);
      expect(new Set(p.punts.map((q) => `${q.c}|${q.j}`)).size).toBe(6);
    }
  });
  it('sector sense valors estranys', () => expect(sector(0, 0, 0, 10, -Math.PI, 0)).not.toMatch(/NaN/));
});

describe.each([['gran', arbreMida('gran')], ['petit', arbreMida('petit')], ['de proves', arbreProva()]] as const)('arbre %s', (mida, t) => {
  const e = entrada(t), s = estadistiques(e), nom = (id: string) => t.persones[id].noms || '?';
  it('el riu porta tothom un sol cop i quadra amb les persones per generació', () => {
    const ids = s.riu.flatMap((g) => g.per.flat());
    expect(new Set(ids).size).toBe(s.resum.persones);
    expect(ids).toHaveLength(s.resum.persones);
    expect(s.riu.map((g) => g.per.flat().length)).toEqual(s.perGeneracio.map((g) => g.n));
    expect(s.riu.at(-1)!.num).toBe(1);
  });
  it('el ventall quadra amb els avantpassats coneguts (pare a l’esquerra, mare a la dreta)', () => {
    for (const f of s.ventall) {
      expect(new Set(f.celes.map((c) => c.pos)).size).toBe(f.celes.length);
      expect(f.celes.every((c) => c.pos >= 0 && c.pos < 2 ** f.k && (t.persones[c.id].sexe === 'F') === (c.pos % 2 === 1))).toBe(true);
      expect(new Set(f.celes.map((c) => c.id)).size).toBe(s.perGeneracio.find((g) => g.g === -f.k)!.avantpassats);
    }
  });
  it('cada dada sap qui té al darrere', () => {
    for (const c of [...s.cognoms, ...s.comarques, ...s.nomsHomes, ...s.comarques.flatMap((x) => x.llocs)]) expect(new Set(c.ids).size).toBe(c.n);
    expect(s.mesosQui.map((m) => m.length)).toEqual(s.mesos);
    for (const x of [...s.vida, ...s.casament, ...s.primerFill]) expect(x.persones).toHaveLength(x.tots.n);
    for (const d of s.distancies) expect(d.enllacos).toHaveLength(d.n);
    expect(s.falta.any.length + s.resum.ambNaixement).toBe(s.resum.persones);
  });
  it.each([300, 520, 1080])('tots els gràfics a %i px: sense valors estranys, amb nom, text i detall', (w) => {
    const p = construeix(s, nom, e.ll), h = pintaEstadistiques(s, nom, e.ll, w);
    expect(h).not.toMatch(/NaN|undefined|Infinity|null/);
    for (const g of p.grafics.keys()) expect(h.split(`data-t="${g}"`)[1].split('</section>')[0]).toMatch(/<svg[^>]+aria-label[\s\S]+<table>/);
    const claus = [...h.matchAll(/data-q="([^"]+)"/g)].map((m) => m[1].replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    expect(new Set(claus).size).toBe(claus.length);
    for (const g of p.grafics.values()) g(w);
    for (const k of claus) {
      const d = p.detalls.get(k)!();
      expect(d.titol, k).toBeTruthy();
      expect(d.grups.flatMap((x) => x.persones).every((x) => t.persones[x.id]), k).toBe(true);
      expect(d.grups.flatMap((x) => x.persones).length, k).toBeGreaterThan(0);
    }
  });
  if (mida === 'petit') it('sense prou dates, ho diu', () => expect(pintaEstadistiques(s, nom, e.ll)).toContain('Calen almenys 3 persones'));
});

describe('quan falten dades', () => {
  it('una sola persona sense res', () => {
    const t = arbreProva(), id = t.arrel, p = { ...t.persones[id], cognom1: '', noms: '', naixement: {}, defuncio: {} };
    const h = pintaEstadistiques(estadistiques({ tree: { ...t, persones: { [id]: p }, unions: {} }, gen: { [id]: 0 }, arrel: id }), () => '?');
    expect(h).toContain('1 persona');
    expect(h).toContain('no té pares');
    expect(h).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('professions i causes: llista petita fins que n’hi ha prou', () => {
    const c = (n: number) => [{ nom: 'pagès', n, ids: [] }];
    expect(nHiHaProu(c(2), 15)).toBe(false); // moltes, però cap de repetida de debò
    expect(nHiHaProu(c(3), 9)).toBe(false);
    expect(nHiHaProu(c(3), 10)).toBe(true);
    const t = arbreProva(), ids = Object.keys(t.persones);
    const h = (n: number) => {
      const x = { ...t, persones: Object.fromEntries(ids.map((id, i) => [id, i < n ? { ...t.persones[id], professions: [i % 2 ? 'pagès' : `ofici ${i}`] } : t.persones[id]])) };
      const e = entrada(x);
      return pintaEstadistiques(estadistiques(e), (id) => id, e.ll);
    };
    expect(h(3)).toContain('També en sabem');
    expect(h(3)).not.toContain('De què vivien');
    expect(h(12)).toContain('De què vivien');
    expect(h(12)).not.toContain('També en sabem');
  });
});

it('el nom de cada branca es llegeix sobre el seu color (3 o més)', () => {
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const c of PALETTE_ORIGINAL) {
    const [a, b] = [lum(c), lum(tintaSobre(c))].sort((x, y) => y - x);
    expect((a + 0.05) / (b + 0.05), c).toBeGreaterThanOrEqual(3);
  }
});
