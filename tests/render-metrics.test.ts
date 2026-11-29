// Arbres petits fets a mà: el traçat i les mètriques es comparen amb resultats calculats a mà.
// Fitxa 60×40 (centre a la posició), marge 6, carril 6 i pas màxim entre carrils 12 (valors per defecte).
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeGenerations } from '../src/analysis/generations';
import { computeMetrics } from '../src/metrics/metrics';
import type { Layout, Person, Sex, Tree, TreeFile } from '../src/model/types';
import { colorIntervals, routeLayout } from '../src/render/route';

type Spec = {
  persones: Record<string, [number, number, Sex?]>;
  unions: Record<string, { parella: string[]; fills?: string[]; at?: [number, number] }>;
};

function build(s: Spec): { tree: Tree; layout: Layout } {
  const persones: Record<string, Person> = {};
  for (const [id, [, , sexe]] of Object.entries(s.persones))
    persones[id] = { id, noms: id, cognom1: '', cognom2: '', sexe: sexe ?? 'U', naixement: {}, defuncio: {}, notes: '', fonts: [] };
  const unions: Tree['unions'] = {};
  for (const [id, u] of Object.entries(s.unions)) unions[id] = { id, parella: u.parella, fills: u.fills ?? [], tipus: 'matrimoni' };
  const tree: Tree = { id: 'prova', nom: 'Prova', font: { fitxer: 'a mà', format: 'gedcom' }, persones, unions, ordre: Object.keys(s.persones) };
  const layout: Layout = {
    nom: 'prova',
    arbre: 'prova',
    font: 'a mà',
    persones: Object.fromEntries(Object.entries(s.persones).map(([id, [x, y]]) => [id, { x, y }])),
    unions: Object.fromEntries(Object.entries(s.unions).filter(([, u]) => u.at).map(([id, u]) => [id, { x: u.at![0], y: u.at![1] }])),
  };
  return { tree, layout };
}

function run(s: Spec, root: string) {
  const { tree, layout } = build(s);
  const r = routeLayout(tree, layout);
  const g = computeGenerations(tree, root);
  return { r, m: computeMetrics(tree, layout, r, g.gen) };
}

const bar = (r: ReturnType<typeof routeLayout>, union: string, tipus: 'parella' | 'germans') => r.bars.find((b) => b.union === union && b.tipus === tipus)!;

describe('coloració d\'intervals', () => {
  it('fa servir tants carrils com el màxim solapament', () => {
    const iv = [[0, 10], [5, 15], [12, 20], [16, 30]].map(([x1, x2]) => ({ x1, x2 }));
    expect(colorIntervals(iv)).toEqual([0, 1, 0, 1]);
    // amb separació mínima 3, [12,20] ja no cap darrere de [0,10]
    expect(colorIntervals(iv, 3)).toEqual([0, 1, 2, 0]);
  });
});

describe('arbres fets a mà', () => {
  it('1. parella amb tres fills alineats', () => {
    const { r, m } = run(
      {
        persones: { pa: [0, 0, 'M'], ma: [100, 0, 'F'], f1: [-50, 150], f2: [50, 150], f3: [150, 150] },
        unions: { U: { parella: ['pa', 'ma'], fills: ['f1', 'f2', 'f3'], at: [50, 70] } },
      },
      'pa',
    );
    expect(bar(r, 'U', 'parella').y).toBe(70);
    expect(bar(r, 'U', 'germans').y).toBe(100); // (70 + 130) / 2
    // cames 50+50, parella 100, baixada+fill central 60, germans 200, fills extrems 30+30
    expect(m.longitudTotal).toBe(520);
    expect(m.colzes).toBe(4); // 2 cònjuges + 2 fills dels extrems (el central fa T)
    expect(m.encreuaments + m.contactes + m.superposicions + m.fitxesTravessades).toBe(0);
    expect([m.amplada, m.alcada, m.area]).toEqual([260, 190, 49400]);
    expect(m.liniaMesLlarga!.longitud).toBe(160); // baixada 30 + 100 de barra + 30
    expect(m.foraDeFila).toBe(0);
    expect(m.parellesDesalineades).toBe(0);
    expect(m.germans.inversions).toBe(0);
  });

  it('2. dues famílies amb els fills creuats: dos carrils i un encreuament conegut', () => {
    const { r, m } = run(
      {
        persones: { a1: [0, 0, 'M'], a2: [100, 0, 'F'], b1: [300, 0, 'M'], b2: [400, 0, 'F'], ca: [330, 150], cb: [70, 150] },
        unions: { A: { parella: ['a1', 'a2'], fills: ['ca'], at: [50, 70] }, B: { parella: ['b1', 'b2'], fills: ['cb'], at: [350, 70] } },
      },
      'a1',
    );
    const ga = bar(r, 'A', 'germans'), gb = bar(r, 'B', 'germans');
    expect([ga.x1, ga.x2, gb.x1, gb.x2]).toEqual([50, 330, 70, 350]);
    expect([ga.carrils, ga.carril, gb.carril]).toEqual([2, 0, 1]);
    expect([ga.y, gb.y]).toEqual([94, 106]); // centre 100, pas 12
    expect(m.encreuaments).toBe(1);
    expect(m.puntsEncreuament).toEqual([{ x: 330, y: 106 }]); // la baixada al fill de A talla la barra de B
    expect(m.contactes + m.superposicions + m.fitxesTravessades).toBe(0);
    expect(m.longitudTotal).toBe(1080); // 540 per família
    expect(m.colzes).toBe(8);
    expect(m.carrils.maxCarrils).toBe(2);
  });

  it('3. un home amb dues dones: les dues barres de parella van a carrils diferents', () => {
    const { r, m } = run(
      {
        persones: { d1: [0, 0, 'F'], h: [100, 0, 'M'], d2: [200, 0, 'F'] },
        unions: { U1: { parella: ['h', 'd1'], at: [50, 70] }, U2: { parella: ['h', 'd2'], at: [150, 70] } },
      },
      'h',
    );
    expect([bar(r, 'U1', 'parella').y, bar(r, 'U2', 'parella').y]).toEqual([64, 76]);
    expect(m.longitudTotal).toBe(400); // 44+100+44 i 56+100+56
    expect(m.colzes).toBe(4);
    // les dues cames de l'home se solapen, però són de la mateixa persona: no compta
    expect(m.encreuaments + m.contactes + m.superposicions + m.fitxesTravessades).toBe(0);
  });

  it('4. fill molt lluny dels pares: la baixada voreja la fitxa que té pel mig', () => {
    const { r, m } = run(
      {
        persones: { pa: [0, 0, 'M'], ma: [100, 0, 'F'], x: [50, 150], f: [50, 450] },
        unions: { U: { parella: ['pa', 'ma'], fills: ['f'], at: [50, 70] } },
      },
      'pa',
    );
    expect(bar(r, 'U', 'germans').y).toBe(250); // (70 + 430) / 2
    const fill = r.links.find((l) => l.persona === 'f')!;
    expect(fill.punts).toEqual([
      { x: 50, y: 70 }, { x: 50, y: 124 }, { x: 14, y: 124 }, { x: 14, y: 176 }, { x: 50, y: 176 }, { x: 50, y: 430 },
    ]);
    expect(m.fitxesTravessades).toBe(0);
    expect(m.longitudTotal).toBe(632); // 100 + 100 + 54 + 36 + 52 + 36 + 254
    expect(m.colzes).toBe(6);
    expect(m.liniaMesLlarga).toMatchObject({ persona: 'f', longitud: 432 });
  });

  it('5. cònjuges desalineats i germans en ordre invers', () => {
    const { m } = run(
      {
        persones: { pa: [0, 0, 'M'], ma: [100, 150, 'F'], f1: [200, 300], f2: [100, 300], f3: [0, 300] },
        unions: { U: { parella: ['pa', 'ma'], fills: ['f1', 'f2', 'f3'], at: [50, 220] } },
      },
      'pa',
    );
    // pas de fila = mediana fill–pares = 300 − 75 = 225; la mare queda 150/225 ≈ 0,7 files més avall
    expect(m.pasFila).toBe(225);
    expect(m.foraDeFila).toBe(1);
    expect(m.parellesDesalineades).toBe(1);
    expect(m.parellesMoltDesalineades).toEqual([{ union: 'U', nom: 'pa × ma', files: 0.7 }]);
    expect(m.germans).toMatchObject({ unionsAmbGermans: 1, unionsDesordenades: 1, inversions: 3 });
    expect(m.encreuaments + m.contactes + m.superposicions + m.fitxesTravessades).toBe(0);
  });
});

// Dades reals (data/, generat per npm run import). Se salten si no hi són.

const DATA = resolve(import.meta.dirname, '../data');
describe.skipIf(!existsSync(resolve(DATA, 'definitiu.json')))('traçat de les disposicions reals', () => {
  const read = <T>(p: string) => JSON.parse(readFileSync(resolve(DATA, p), 'utf8')) as T;
  it.each([
    ['A', 'definitiu', 53],
    ['A-gno', 'definitiu', 53],
    ['B', 'definitiu', 46],
    ['T', 'torres', 0],
  ] as const)('%s: cap superposició, cap fitxa travessada i barres mai a menys d\'un carril', (k, arbre, encreuaments) => {
    const t = read<TreeFile>(`${arbre}.json`);
    const layout = read<Layout>(`layouts/${k}.json`);
    const r = routeLayout(t, layout);
    const m = computeMetrics(t, layout, r, t.generacio);
    expect(r.avisos).toEqual([]);
    expect([m.superposicions, m.contactes, m.fitxesTravessades]).toEqual([0, 0, 0]);
    for (const a of r.bars)
      for (const b of r.bars)
        if (a !== b && a.union !== b.union && a.x1 < b.x2 + r.opts.carril && b.x1 < a.x2 + r.opts.carril) expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(r.opts.carril - 1e-6);
    expect(m.encreuaments).toBe(encreuaments);
  });
});
