// Disposició C (ELK Layered): capes per generació, unions com a nodes, i dades reals.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeGenerations } from '../src/analysis/generations';
import { layoutElk, layoutElkCerca } from '../src/layout/elk';
import { computeMetrics } from '../src/metrics/metrics';
import type { Person, Sex, Tree, TreeFile } from '../src/model/types';
import { routeLayout } from '../src/render/route';

function tree(p: Record<string, [Sex, number?]>, u: Record<string, [string[], string[]]>, root: string) {
  const persones: Record<string, Person> = {};
  for (const [id, [sexe, year]] of Object.entries(p))
    persones[id] = { id, noms: id, cognom1: '', cognom2: '', sexe, naixement: year ? { year, sortKey: year * 10000 } : {}, defuncio: {}, notes: '', fonts: [] };
  const unions: Tree['unions'] = {};
  for (const [id, [parella, fills]] of Object.entries(u)) unions[id] = { id, parella, fills, tipus: 'matrimoni' };
  const t: Tree = { id: 'prova', nom: 'Prova', font: { fitxer: 'a mà', format: 'gedcom' }, persones, unions, ordre: Object.keys(p) };
  return { ...t, arrel: root, generacio: computeGenerations(t, root).gen };
}

// Pedigrí de tres generacions amb una tia (TA) casada amb un cònjuge fulla (TS) i una cosina (C).
const t3 = tree(
  { R: ['M', 1990], F: ['M', 1960], M: ['F', 1962], FF: ['M'], FM: ['F'], MF: ['M'], MM: ['F'], TA: ['F', 1958], TS: ['M'], C: ['F', 1985] },
  { UR: [['F', 'M'], ['R']], UF: [['FF', 'FM'], ['TA', 'F']], UM: [['MF', 'MM'], ['M']], UT: [['TS', 'TA'], ['C']] },
  'R',
);

describe('ELK: capes fixades per generació', () => {
  it('tothom a la fila de la seva generació, cada unió entre les dues files', async () => {
    const r = await layoutElk(t3);
    expect(r.capesOk).toBe(true);
    for (const [id, p] of Object.entries(r.layout.persones)) expect(p.y).toBe(t3.generacio[id] * 130);
    const m = computeMetrics(t3, r.layout, routeLayout(t3, r.layout), t3.generacio);
    expect(m.foraDeFila).toBe(0);
    expect(m.parellesDesalineades).toBe(0);
    expect(m.encreuaments).toBe(0);
    expect(Object.keys(r.layout.unions).sort()).toEqual(['UF', 'UM', 'UR', 'UT']);
  });
  it('la cerca és reproduïble i tria el candidat amb menys encreuaments', async () => {
    const a = await layoutElkCerca(t3, { llavors: [1, 2] });
    const b = await layoutElkCerca(t3, { llavors: [1, 2] });
    expect(a.layout).toEqual(b.layout);
    expect(a.candidats).toHaveLength(8);
    expect(a.triat.encreuaments).toBe(Math.min(...a.candidats.map((c) => c.encreuaments)));
  });
});

const DATA = resolve(import.meta.dirname, '../data');
describe.skipIf(!existsSync(resolve(DATA, 'torres.json')))('ELK amb dades reals', () => {
  it('Torres: capes respectades i 0 encreuaments', async () => {
    const tor = JSON.parse(readFileSync(resolve(DATA, 'torres.json'), 'utf8')) as TreeFile;
    const r = await layoutElk(tor, { elk: { 'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX' } });
    expect(r.capesOk).toBe(true);
    const m = computeMetrics(tor, r.layout, routeLayout(tor, r.layout), tor.generacio);
    expect(m.foraDeFila).toBe(0);
    expect(m.encreuaments).toBe(0);
  });
  it('definitiu: capes respectades (una configuració)', async () => {
    const def = JSON.parse(readFileSync(resolve(DATA, 'definitiu.json'), 'utf8')) as TreeFile;
    const r = await layoutElk(def, { elk: { 'elk.layered.considerModelOrder.strategy': 'PREFER_NODES', 'elk.randomSeed': '3' }, ordreModel: false });
    expect(r.capesOk).toBe(true);
    expect(Object.keys(r.layout.persones)).toHaveLength(453);
  }, 30000);
});
