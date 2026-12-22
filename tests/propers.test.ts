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

// 22/12: un dels pares de l'arrel sense família a l'arbre (la parella que hi entra) va al costat de l'altre.
describe('progenitor de l\'arrel sense família a l\'arbre', () => {
  // P no té pares; la mare M té un germà amb fills i una cosina amb quatre fills al costat de fora.
  const t2 = arbre(
    { R: 'M', S: 'F', P: 'M', M: 'F', O: 'M', OP: 'F', o1: 'M', C: 'M', D: 'F', DP: 'M', DM: 'F', DG: 'F', d1: 'M', d2: 'F', d3: 'M', d4: 'F' },
    { UR: [['P', 'M'], ['R', 'S']], UM: [['C', 'D'], ['O', 'M']], UO: [['O', 'OP'], ['o1']], UD: [['DP', 'DM'], ['D', 'DG']], UDG: [['DG'], ['d1', 'd2', 'd3', 'd4']] },
  );
  const r = layout(t2, VIZ_OPTS);
  const { persones } = r.layout;
  it('la parella queda junta i els fills a sota', () => {
    expect(Math.abs(persones.P.x - persones.M.x)).toBeCloseTo(VIZ_OPTS.fitxaW + VIZ_OPTS.sepParella!, 0);
    expect(Math.abs((persones.R.x + persones.S.x) / 2 - (persones.P.x + persones.M.x) / 2)).toBeLessThan(VIZ_OPTS.fitxaW);
    expect(Object.keys(persones).sort()).toEqual([...t2.ordre].sort());
    expect(r.portals).toEqual([]);
  });
  it('l\'arrel, la columna i els blocs no canvien', () => {
    expect(r.arrel).toBe('R');
    expect([...r.columna].sort()).toEqual(['C', 'D', 'DM', 'DP', 'M', 'P', 'R']);
    expect(r.bloc).toMatchObject({ R: 'R', S: 'R', P: 'P', M: 'M', O: 'M', OP: 'M', o1: 'M', DG: 'D' });
  });
  it('amb les decisions desades surt el mateix mapa', () => {
    expect(layout(t2, { ...VIZ_OPTS, decisions: r.decisions }).layout).toEqual(r.layout);
  });
});
