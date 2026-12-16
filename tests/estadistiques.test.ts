// 4.3: estadístiques d'un arbre petit inventat.
import { describe, expect, it } from 'vitest';
import type { Person, Tree, Union } from '../src/model/types';
import { estadistiques, roma, segleDe } from '../src/stats/estadistiques';

const per = (id: string, noms: string, c1: string, sexe: 'M' | 'F', naix?: number, mort?: number, lloc?: string, mes = 0): Person => ({
  id, noms, cognom1: c1, cognom2: '', sexe, notes: '', fonts: [],
  naixement: naix ? { date: String(naix), year: naix, sortKey: naix * 10000 + mes * 100 + (mes ? 1 : 0), place: lloc } : {},
  defuncio: mort ? { date: String(mort), year: mort, sortKey: mort * 10000 } : {},
});
const persones = [
  per('A', 'Pere', 'Vila', 'M', 1880, 1950, 'Caldes', 3), per('B', 'Rosa', 'Puig', 'F', 1885, 1970, 'Caldes', 3),
  per('C', 'Joan', 'Vila', 'M', 1910, 1990, 'Sabadell', 5), per('D', 'Anna', 'Vila', 'F', 1912),
  per('E', 'Maria', 'Roca', 'F', 1915, 2000), per('F', 'Jordi', 'Vila', 'M', 1945), per('G', 'Laia', 'Vila', 'F', 1985),
];
const unions: Union[] = [
  { id: 'U1', parella: ['A', 'B'], fills: ['C', 'D'], tipus: 'matrimoni', data: { year: 1908, sortKey: 19080000 } },
  { id: 'U2', parella: ['C', 'E'], fills: ['F'], tipus: 'matrimoni', data: { year: 1940, sortKey: 19400000 } },
  { id: 'U3', parella: ['F'], fills: ['G'], tipus: 'desconegut' },
];
const tree: Tree = { id: 't', nom: 'Prova', font: { fitxer: '', format: 'gedcom' }, persones: Object.fromEntries(persones.map((p) => [p.id, p])), unions: Object.fromEntries(unions.map((u) => [u.id, u])) } as Tree;
const gen = { A: -3, B: -3, C: -2, D: -2, E: -2, F: -1, G: 0 };
const s = estadistiques({ tree, gen, arrel: 'G', llocs: [{ nom: 'Caldes', ambit: 'Vallès Oriental' }, { nom: 'Sabadell', ambit: 'Vallès Occidental' }], avui: new Date(2026, 11, 13) });

describe('estadístiques', () => {
  it('resum', () => {
    expect(s.resum).toMatchObject({ persones: 7, homes: 3, dones: 4, unions: 3, generacions: 4, cognoms: 3, llocs: 2, anyMin: 1880, anyMax: 1985 });
    expect(s.resum.mortes).toBe(5); // 4 amb data + Anna (1912, sense defunció, més de 100 anys)
  });
  it('avantpassats coneguts de l’arrel', () => {
    expect(s.perGeneracio.find((g) => g.g === -1)).toMatchObject({ avantpassats: 1, possibles: 2 });
    expect(s.perGeneracio.find((g) => g.g === -2)).toMatchObject({ avantpassats: 2, possibles: 4 });
    expect(s.perGeneracio.find((g) => g.g === -3)).toMatchObject({ n: 2, avantpassats: 2, possibles: 8 });
  });
  it('cognoms, llocs i àmbits', () => {
    expect(s.cognoms[0]).toEqual({ nom: 'Vila', n: 5, ids: ['A', 'C', 'D', 'F', 'G'] });
    expect(s.llocsNaixement[0]).toEqual({ nom: 'Caldes', n: 2, ids: ['A', 'B'] });
    expect(s.ambits.map((a) => a.nom)).toEqual(['Vallès Oriental', 'Vallès Occidental']);
  });
  it('edats per segle (calen 3 persones)', () => {
    expect(s.vida).toEqual([]); // 2 al s. XIX, 2 al XX
    const totes = estadistiques({ tree, gen, arrel: 'G', avui: new Date(2026, 11, 13) });
    expect(totes.records.longeva).toEqual({ id: 'B', anys: 85 });
    expect(totes.records.familia).toMatchObject({ unio: 'U1', fills: 2 });
    expect(totes.records.antic).toEqual({ id: 'A', any: 1880 });
    expect(totes.records.descendents).toEqual({ id: 'A', n: 4 });
  });
  it('mesos i noms', () => {
    expect(s.mesos[2]).toBe(2);
    expect(s.mesos[4]).toBe(1);
    expect(s.nomsDones.length).toBe(4);
  });
  it('segles en xifres romanes', () => {
    expect([segleDe(1900), segleDe(1901), segleDe(1880)]).toEqual([19, 20, 19]);
    expect([roma(18), roma(19), roma(20), roma(21)]).toEqual(['XVIII', 'XIX', 'XX', 'XXI']);
  });
});
