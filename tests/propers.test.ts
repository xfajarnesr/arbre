// 5.2: la família propera de l'arrel queda junta, i les orientacions triades a mà es respecten i es desen.
import { describe, expect, it } from 'vitest';
import { computeGenerations } from '../src/analysis/generations';
import type { Person, Sex, Tree, TreeFile } from '../src/model/types';
import { layout } from '../src/layout/columnBlocks';
import { mapDataDe, optimitzaDecisions, VIZ_OPTS } from '../src/viz/dades';
import { clauDecisions, decisionsDeConfig, decisionsPerDesar } from '../src/web/api';

type U = [string[], string[]];
function arbre(sexes: Record<string, Sex>, unions: Record<string, U>): TreeFile {
  const persones: Record<string, Person> = {};
  for (const [id, sexe] of Object.entries(sexes)) persones[id] = { id, noms: id, cognom1: '', cognom2: '', sexe, naixement: {}, defuncio: {}, notes: '', fonts: [] };
  const t: Tree = { id: 'p', nom: 'P', font: { fitxer: 'a mà', format: 'gedcom' }, persones, ordre: Object.keys(sexes),
    unions: Object.fromEntries(Object.entries(unions).map(([id, [parella, fills]]) => [id, { id, parella, fills, tipus: 'matrimoni' as const }])) };
  return { ...t, arrel: 'R', generacio: computeGenerations(t, 'R').gen } as TreeFile;
}
// R i la germana S; avis A×B i C×D; l'àvia B té una germana amb quatre fills, i A, els pares i un germà amb fills.
const t = arbre(
  { R: 'M', S: 'F', P: 'M', M: 'F', A: 'M', B: 'F', C: 'M', D: 'F', AP: 'M', AM: 'F', AG: 'M', a1: 'M', a2: 'F', BP: 'M', BM: 'F', BG: 'F', b1: 'M', b2: 'F', b3: 'M', b4: 'F' },
  { UR: [['P', 'M'], ['S', 'R']], UP: [['A', 'B'], ['P']], UM: [['C', 'D'], ['M']], UA: [['AP', 'AM'], ['AG', 'A']], UB: [['BP', 'BM'], ['B', 'BG']], UAG: [['AG'], ['a1', 'a2']], UBG: [['BG'], ['b1', 'b2', 'b3', 'b4']] },
);
const x = (md: ReturnType<typeof mapDataDe>['md'], id: string) => md.persones.find((p) => p.id === id)!.x;

describe('família propera i orientacions triades', () => {
  const entre = (pes: number) => {
    const { persones } = layout(t, { ...VIZ_OPTS, forastersPerEncreuament: pes }).layout;
    const f = (a: string, b: string) => {
      const [i, j] = [persones[a].x, persones[b].x].sort((m, n) => m - n);
      return Object.keys(persones).filter((k) => persones[k].y === persones[a].y && persones[k].x > i && persones[k].x < j);
    };
    return { pares: f('P', 'M'), germans: f('S', 'R') };
  };
  it('entre els pares hi queda la branca petita, no la gran, si treure-la costaria un encreuament', () => {
    const e = entre(10);
    expect(e.pares.every((k) => k.startsWith('a'))).toBe(true);
    expect(e.germans).toEqual([]);
  });
  it('si pesa més tenir-los junts que un encreuament, no hi queda ningú', () => {
    expect(entre(1)).toEqual({ pares: [], germans: [] });
  });
  it.each([true, false])('respecta una orientació fixada (girada: %s), també en tornar a optimitzar', (girada) => {
    const { decisions } = optimitzaDecisions(t, { UA: girada });
    expect(decisions.girades.includes('UA')).toBe(girada);
    const { md } = mapDataDe(t, decisions, false);
    expect(x(md, 'AM') < x(md, 'AP')).toBe(girada);
    const tornades = decisionsDeConfig({ [clauDecisions('p')]: decisionsPerDesar(decisions) }, 'p')!;
    expect(tornades).toEqual(decisions);
    expect(tornades.fixes).toEqual({ UA: girada });
  });
});
