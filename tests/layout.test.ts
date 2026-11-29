import { findByName } from '../src/analysis/graph';
import { casos, hiHaCasos } from '../src/node/casos';
// Motor «columna + blocs» (disposició D) amb arbres petits fets a mà.
// Opcions per defecte: fitxa 60, fila 130, cònjuges a 60+16 = 76, germans a 60+20 = 80, peces a 60+36 = 96.
import { describe, expect, it } from 'vitest';
import { computeGenerations } from '../src/analysis/generations';
import { findBridges } from '../src/analysis/bridges';
import { layoutColumnBlocks, treeForRouting, type LayoutOptions, type Fixades } from '../src/layout/columnBlocks';
import { computeMetrics } from '../src/metrics/metrics';
import type { Person, Sex, Tree } from '../src/model/types';
import { routeLayout } from '../src/render/route';
import { hasSource, load } from '../src/node/sources';

type Spec = { p: Record<string, [Sex, number?]>; u: Record<string, [string[], string[]]> };

function tree(s: Spec): Tree {
  const persones: Record<string, Person> = {};
  for (const [id, [sexe, year]] of Object.entries(s.p))
    persones[id] = { id, noms: id, cognom1: '', cognom2: '', sexe, naixement: year ? { year, sortKey: year * 10000 } : {}, defuncio: {}, notes: '', fonts: [] };
  const unions: Tree['unions'] = {};
  for (const [id, [parella, fills]] of Object.entries(s.u)) unions[id] = { id, parella, fills, tipus: 'matrimoni' };
  return { id: 'prova', nom: 'Prova', font: { fitxer: 'a mà', format: 'gedcom' }, persones, unions, ordre: Object.keys(s.p) };
}

function run(s: Spec, root: string, opts: Partial<LayoutOptions> = {}, fix: Fixades = {}) {
  const t = tree(s);
  const g = computeGenerations(t, root).gen;
  // les proves d'estructura miren el motor sense la compactació final (sessió 0.6)…
  const r = layoutColumnBlocks(t, g, { arrel: root, compactar: false, ...opts }, fix);
  const rt = treeForRouting(t, r);
  const ro = routeLayout(rt.tree, rt.layout);
  const m = computeMetrics(t, r.layout, ro, g);
  // …i, de passada, comproven que la compactació conserva la topologia i no eixampla res
  if (opts.compactar === undefined) {
    const rc = layoutColumnBlocks(t, g, { arrel: root, ...opts }, fix);
    const rtc = treeForRouting(t, rc);
    const mc = computeMetrics(t, rc.layout, routeLayout(rtc.tree, rtc.layout), g);
    expect(mc.encreuaments).toBe(m.encreuaments);
    expect(mc.contactes + mc.superposicions + mc.fitxesTravessades).toBeLessThanOrEqual(m.contactes + m.superposicions + m.fitxesTravessades);
    expect(mc.germans.inversions).toBe(m.germans.inversions);
    expect(mc.foraDeFila).toBe(m.foraDeFila);
    expect(mc.amplada).toBeLessThanOrEqual(m.amplada + 1);
    for (const [id, f] of Object.entries(fix)) expect(rc.layout.persones[id].x).toBeCloseTo(f.x, 1);
  }
  const x = (id: string) => r.layout.persones[id].x;
  const y = (id: string) => r.layout.persones[id].y;
  return { t, g, r, m, x, y };
}

// Pedigrí de tres generacions: R; pares F × M; avis FF × FM i MF × MM.
const pedigree: Spec = {
  p: { R: ['M', 1990], F: ['M', 1960], M: ['F', 1962], FF: ['M'], FM: ['F'], MF: ['M'], MM: ['F'] },
  u: { UR: [['F', 'M'], ['R']], UF: [['FF', 'FM'], ['F']], UM: [['MF', 'MM'], ['M']] },
};

describe('columna', () => {
  it('pedigrí: pare a l\'esquerra i mare a la dreta, recursivament; files per generació', () => {
    const { x, y, r, m } = run(pedigree, 'R');
    expect(x('FF')).toBeLessThan(x('FM'));
    expect(x('FM')).toBeLessThan(x('MF'));
    expect(x('MF')).toBeLessThan(x('MM'));
    expect(x('F')).toBeLessThan(x('R'));
    expect(x('R')).toBeLessThan(x('M'));
    expect([y('R'), y('F'), y('M'), y('FF'), y('MM')]).toEqual([0, -130, -130, -260, -260]);
    // fills centrats sota el punt d'unió, que és entre els cònjuges
    expect(x('R')).toBeCloseTo((x('F') + x('M')) / 2, 6);
    expect(x('F')).toBeCloseTo((x('FF') + x('FM')) / 2, 6);
    expect(r.layout.unions.UR.x).toBeCloseTo((x('F') + x('M')) / 2, 6);
    // compacte: cada branca de la columna és una peça; entre peces, la separació mínima (60 + 36)
    expect(x('MF') - x('FM')).toBe(96);
    expect(x('FM') - x('FF')).toBe(96);
    expect(r.columna.sort()).toEqual(['F', 'FF', 'FM', 'M', 'MF', 'MM', 'R']);
    expect(m.encreuaments).toBe(0);
    expect(m.foraDeFila).toBe(0);
  });

  it('l\'arrel es pot canviar i paternEsquerra: false gira totes les parelles', () => {
    const a = run(pedigree, 'F');
    expect(a.r.columna.sort()).toEqual(['F', 'FF', 'FM']);
    const b = run(pedigree, 'R', { paternEsquerra: false });
    expect(b.x('M')).toBeLessThan(b.x('F'));
    expect(b.x('MM')).toBeLessThan(b.x('MF'));
  });
});

describe('blocs', () => {
  // F té una germana gran S (casada amb SP, dos fills) i un germà petit B sense fills; M té un germà gran MB amb un fill.
  const spec: Spec = {
    p: { ...pedigree.p, S: ['F', 1955], SP: ['M'], S1: ['M', 1980], S2: ['F', 1982], B: ['M', 1965], MB: ['M', 1958], MB1: ['F', 1985], MBW: ['F'] },
    u: { ...pedigree.u, UF: [['FF', 'FM'], ['S', 'F', 'B']], US: [['SP', 'S'], ['S1', 'S2']], UM: [['MF', 'MM'], ['MB', 'M']], UMB: [['MB', 'MBW'], ['MB1']] },
  };

  it('els germans amb fills van cap a fora; el cònjuge fulla, a l\'exterior; germans per ordre de naixement', () => {
    const { x, m, r } = run(spec, 'R');
    // costat patern: S (amb fills) a l'esquerra de F; B (sense fills, més petit) a la dreta per naixement
    expect(x('S')).toBeLessThan(x('F'));
    expect(x('B')).toBeGreaterThan(x('F'));
    expect(x('SP')).toBeLessThan(x('S'));
    expect(x('S1')).toBeLessThan(x('S2'));
    // el bloc de S: fills centrats sota la unió S × SP
    expect((x('S1') + x('S2')) / 2).toBeCloseTo(r.layout.unions.US.x, 6);
    // costat matern: MB (amb fills) a la dreta de M encara que sigui més gran → 1 inversió d'ordre
    expect(x('MB')).toBeGreaterThan(x('M'));
    expect(x('MBW')).toBeGreaterThan(x('MB'));
    expect(m.germans.inversions).toBe(1);
    expect(m.encreuaments).toBe(0);
    expect(m.parellesDesalineades).toBe(0);
    expect(r.bloc.S1).toBe('F');
    expect(r.bloc.MB1).toBe('M');
  });

  it('diverses unions: a banda i banda, cada grup de fills sota la seva unió', () => {
    const { x, r, m } = run(
      { p: { P: ['M', 1950], W1: ['F'], W2: ['F'], A: ['M', 1975], B: ['F', 1977], C: ['M', 1990] }, u: { U1: [['P', 'W1'], ['A', 'B']], U2: [['P', 'W2'], ['C']] } },
      'P',
    );
    expect(x('W1')).toBeLessThan(x('P'));
    expect(x('W2')).toBeGreaterThan(x('P'));
    expect(Math.max(x('A'), x('B'))).toBeLessThan(x('C'));
    expect(r.layout.unions.U1.x).toBeCloseTo((x('A') + x('B')) / 2, 6);
    expect(r.layout.unions.U2.x).toBeCloseTo(x('C'), 6);
    expect(m.encreuaments).toBe(0);
  });
});

describe('compactació per files', () => {
  it('un germà sense descendents s\'encaixa a la seva fila, no a la caixa del germà ample', () => {
    // A té un fill A1 amb tres fills (fila +2 ampla); B no té fills: B queda a 80 d'A, no al final de la caixa
    const { x } = run(
      {
        p: { P: ['M', 1940], Q: ['F'], A: ['M', 1965], B: ['F', 1967], A1: ['M', 1990], X1: ['F'], X2: ['F'], X3: ['F'], AW: ['F'], A1W: ['F'] },
        u: { U: [['P', 'Q'], ['A', 'B']], UA: [['A', 'AW'], ['A1']], UA1: [['A1', 'A1W'], ['X1', 'X2', 'X3']] },
      },
      'P',
    );
    expect(x('X2') - x('X1')).toBe(80);
    expect(x('X3') - x('X2')).toBe(80);
    // A i el seu cònjuge, i B a la separació mínima de la fitxa de més a la dreta de la fila
    const rightmost = Math.max(x('A'), x('AW'));
    expect(x('B') - rightmost).toBe(80);
    // la caixa del bloc d'A arriba fins a X3 + 30: B hi queda a sota de l'ample, a la seva fila
    expect(x('B')).toBeLessThan(x('X3') + 30);
  });
});

describe('casos especials', () => {
  it('família atrapada dins d\'una parella de la columna: el motor la treu (salt) i el compte estimat coincideix amb el real', () => {
    // FM té una germana T amb una filla TD que té fills (fila de F): sense salt quedaria dins de F × M
    const spec: Spec = {
      p: { ...pedigree.p, FMP: ['M'], FMQ: ['F'], T: ['F', 1930], TD: ['F', 1955], TDK: ['M', 1980], TH: ['M'], TDH: ['M'] },
      u: { ...pedigree.u, UFM: [['FMP', 'FMQ'], ['FM', 'T']], UT: [['TH', 'T'], ['TD']], UTD: [['TDH', 'TD'], ['TDK']] },
    };
    const fixed = run(spec, 'R', { decisions: { girades: [], costats: { T: 1 } } });
    expect(fixed.r.cost.detall.map((d) => d.persona)).toEqual(['TD']);
    expect(fixed.m.encreuaments).toBe(1);
    const opt = run(spec, 'R');
    expect(opt.m.encreuaments).toBe(opt.r.cost.encreuamentsForcats);
    expect(opt.m.encreuaments).toBe(0);
  });

  it('pont fora de la columna (cosins casats): portal amb fitxa fantasma', () => {
    const spec: Spec = {
      p: { G: ['M'], GW: ['F'], A: ['M', 1950], B: ['F', 1952], AW: ['F'], BH: ['M'], A1: ['M', 1975], B1: ['F', 1977], K: ['F', 2000] },
      u: { UG: [['G', 'GW'], ['A', 'B']], UA: [['A', 'AW'], ['A1']], UB: [['BH', 'B'], ['B1']], UK: [['A1', 'B1'], ['K']] },
    };
    const t = tree(spec);
    expect(findBridges(t, 'G').map((b) => b.union)).toEqual(['UK']);
    const { r } = run(spec, 'G');
    expect(r.portals).toHaveLength(1);
    expect(r.avisos.some((a) => a.includes('portal'))).toBe(true);
    const rt = treeForRouting(t, r);
    const g = r.portals[0];
    expect(rt.tree.unions.UK.parella).toContain(g.id);
    expect(rt.layout.persones[g.id]).toEqual({ x: g.x, y: g.y });
  });

  it('posicions fixades: es respecten i la resta del bloc es mou amb elles', () => {
    const spec: Spec = {
      p: { P: ['M', 1940], Q: ['F'], A: ['M', 1965], B: ['F', 1967], A1: ['M', 1990], AW: ['F'] },
      u: { U: [['P', 'Q'], ['A', 'B']], UA: [['A', 'AW'], ['A1']] },
    };
    const free = run(spec, 'P');
    const { x, y } = run(spec, 'P', {}, { A: { x: 1000 }, P: { x: 0, y: -20 } });
    expect(x('A')).toBe(1000);
    expect(x('A1') - x('A')).toBeCloseTo(free.x('A1') - free.x('A'), 6);
    expect(x('P')).toBe(0);
    expect(y('P')).toBe(-20);
  });
});

describe.skipIf(!hasSource('Agno') || !hiHaCasos())('dades reals (definitiu)', () => {
  it('D: tothom a la seva fila, parelles alineades, menys àrea i línia que B, encreuaments = estimació', { timeout: 120_000 }, () => {
    const { tree: t } = load('Agno');
    const arrelD = findByName(t, casos().arrels.definitiu)[0];
    const g = computeGenerations(t, arrelD).gen;
    const r = layoutColumnBlocks(t, g, { arrel: arrelD });
    const rt = treeForRouting(t, r);
    const m = computeMetrics(t, r.layout, routeLayout(rt.tree, rt.layout), g);
    expect(Object.keys(r.layout.persones)).toHaveLength(453);
    expect(m.foraDeFila).toBe(0);
    expect(m.parellesDesalineades).toBe(0);
    expect(m.fillPares.lluny).toEqual([]);
    expect(m.encreuaments).toBe(r.cost.encreuamentsForcats);
    expect(m.encreuaments).toBeLessThanOrEqual(4);
    expect(m.area).toBeLessThan(37.7e6);
    expect(m.longitudTotal).toBeLessThan(116_542);
    expect(m.contactes + m.superposicions + m.fitxesTravessades).toBe(0);
  });
});
