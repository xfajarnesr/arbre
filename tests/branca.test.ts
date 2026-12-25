// 25/12: avantpassats comuns (parents casats entre ells) i una branca molt més gran que la resta de l'arbre.
import { describe, expect, it } from 'vitest';
import { computeGenerations } from '../src/analysis/generations';
import type { Person, Sex, Tree, TreeFile } from '../src/model/types';
import { mapDataDe, mapDataIncremental } from '../src/viz/dades';
import { KinshipIndex } from '../src/viz/kinship';
import { camins } from '../src/web/liniesEntrada';

function arbre(unions: Record<string, [string[], string[]]>, arrel: string): TreeFile {
  const persones: Record<string, Person> = {};
  for (const [ps, fs] of Object.values(unions))
    for (const id of [...ps, ...fs]) persones[id] ??= { id, noms: id, cognom1: '', cognom2: '', sexe: (/^(m|M)/.test(id) ? 'F' : 'M') as Sex, naixement: {}, defuncio: {}, notes: '', fonts: [] };
  const t: Tree = { id: 'p', nom: 'P', font: { fitxer: 'a mà', format: 'gedcom' }, persones, ordre: Object.keys(persones),
    unions: Object.fromEntries(Object.entries(unions).map(([id, [parella, fills]]) => [id, { id, parella, fills, tipus: 'matrimoni' as const }])) };
  return { ...t, arrel, generacio: computeGenerations(t, arrel).gen } as TreeFile;
}
/** R; pares pP i mP; la mare té els avis del costat petit i el pare, `n` generacions senceres a sobre. */
function gran(n: number, comu = false) {
  const u: Record<string, [string[], string[]]> = { u0: [['pP', 'mP'], ['R', 'S']], uM: [['pMa', 'mMa'], ['mP', 'mT']], uT: [['pX', 'mT'], ['pC1', 'pC2']] };
  let fila = ['pP'];
  for (let g = 0; g < n; g++) {
    const seg: string[] = [];
    fila.forEach((k, i) => {
      const [p, m] = [`p${g}_${i}`, `m${g}_${i}`];
      u[`u${g}_${i}`] = [[p, m], g === 1 ? [k, `pg${i}`] : [k]];
      seg.push(p, m);
    });
    fila = seg;
  }
  // m2_1 i p2_2 són germans: la mateixa família per dos camins
  if (comu) {
    u.u3_3[1].push('p2_2');
    delete u.u3_4;
    for (const k of Object.keys(u)) if (/^u[4-9]_/.test(k) && !Object.values(u).some(([ps, fs]) => fs.includes(u[k][1][0]) && ps.length && false)) if (!Object.entries(u).some(([q, [ps]]) => q !== k && ps.includes(u[k][1][0]))) delete u[k];
  }
  return arbre(u, 'R');
}
const files = (md: ReturnType<typeof mapDataDe>['md']) => {
  const f = new Map<number, number[]>();
  for (const p of md.persones) f.set(p.g, [...(f.get(p.g) ?? []), p.x]);
  return [...f.values()].map((v) => v.sort((a, b) => a - b));
};
const trepitjades = (md: ReturnType<typeof mapDataDe>['md']) => files(md).reduce((n, v) => n + v.filter((x, i) => i > 0 && x - v[i - 1] < 119.5).length, 0);
function encreuaments(md: ReturnType<typeof mapDataDe>['md']) {
  const s = md.links.flatMap((l) => Array.from({ length: l.pts.length / 2 - 1 }, (_, i) => ({ u: l.u, a: l.pts.slice(2 * i, 2 * i + 4) })));
  const punts = new Set<string>();
  for (const h of s) if (h.a[1] === h.a[3]) for (const v of s)
    if (v.a[0] === v.a[2] && v.u !== h.u && v.a[0] > Math.min(h.a[0], h.a[2]) + 1 && v.a[0] < Math.max(h.a[0], h.a[2]) - 1 && h.a[1] > Math.min(v.a[1], v.a[3]) + 1 && h.a[1] < Math.max(v.a[1], v.a[3]) - 1) punts.add(`${h.u}×${v.u} ${v.a[0]},${h.a[1]}`);
  return [...punts];
}

describe('una branca molt més gran que la resta', () => {
  const t = gran(6);
  const { md, decisions } = mapDataDe(t, undefined, true);
  const x = (id: string) => md.persones.find((p) => p.id === id)!.x;
  it('hi surt tothom un sol cop, sense trepitjar-se ni creuar línies', () => {
    expect(md.persones.length).toBe(Object.keys(t.persones).length);
    expect(trepitjades(md)).toBe(0);
    // només el de la tia de l'arrel, que té fills i queda entremig dels avis: cap a la branca gran
    expect(encreuaments(md).filter((e) => !e.startsWith('u0×uT'))).toEqual([]);
  });
  it('el nucli queda junt a l’esquerra i la branca creix cap a la dreta', () => {
    expect(x('mP')).toBeLessThan(x('pP'));
    expect(Math.abs(x('pP') - x('mP'))).toBeLessThan(700);
    expect(Math.min(...md.persones.filter((p) => /^[pm]\d_/.test(p.id)).map((p) => p.x))).toBeGreaterThan(x('mP'));
  });
  it('a la branca, el pare sempre queda a l’esquerra i la mare a la dreta', () => {
    const parelles = md.unions.filter((u) => /^u\d_/.test(u.id) && u.p.length === 2);
    expect(parelles.length).toBeGreaterThan(20);
    for (const u of parelles) expect(x(u.p.find((q) => q.startsWith('p'))!)).toBeLessThan(x(u.p.find((q) => q.startsWith('m'))!));
  });
  it('és estable: amb les decisions desades i en mode incremental surt el mateix', () => {
    const pos = (m: typeof md) => Object.fromEntries(m.persones.map((p) => [p.id, Math.round(p.x)]));
    expect(pos(mapDataDe(t, decisions, false).md)).toEqual(pos(md));
    const anterior = { nom: 'a', arbre: 'p', font: '', persones: Object.fromEntries(md.persones.map((p) => [p.id, { x: p.x, y: p.y }])), unions: {} };
    expect(trepitjades(mapDataIncremental(t, decisions, anterior).md)).toBe(0);
  });
});

describe('avantpassats comuns', () => {
  it('la família compartida es dibuixa un cop i només es repeteix qui hi enllaça', () => {
    const t = gran(6, true);
    const { md } = mapDataDe(t, undefined, false);
    expect(md.persones.filter((p) => p.pr).map((p) => p.pr)).toEqual(['p2_2']);
    expect(md.persones.filter((p) => !p.pr).length).toBe(Object.keys(t.persones).filter((k) => t.generacio[k] !== undefined).length);
    expect(trepitjades(md)).toBe(0);
  });
  it('qui ha tingut parella amb dos germans va entremig, sense repetir-se', () => {
    const t = arbre({ u0: [['pA', 'mD'], ['R']], u1: [['pB', 'mD'], []], u2: [['pG', 'mG'], ['pA', 'pB']] }, 'R');
    const { md } = mapDataDe(t, undefined, false);
    const x = (id: string) => md.persones.find((p) => p.id === id)!.x;
    expect(md.persones.length).toBe(6);
    expect((x('pA') - x('mD')) * (x('pB') - x('mD'))).toBeLessThan(0);
  });
});

describe('colors: un per avi i un to per besavi', () => {
  // el pare de R no té família a l'arbre: els avis són els de la mare
  const u: Record<string, [string[], string[]]> = {
    u0: [['pX', 'mY'], ['R', 'S']], u1: [['pA', 'mA'], ['mY', 'pT']],
    u2: [['pB1', 'mB1'], ['pA']], u3: [['pB2', 'mB2'], ['mA']],
    c1: [['pC1', 'mC1'], ['pB1']], c2: [['pC2', 'mC2'], ['mB1']], c3: [['pC3', 'mC3'], ['pB2']], c4: [['pC4', 'mC4'], ['mB2']],
  };
  const { md } = mapDataDe(arbre(u, 'R'), undefined, true);
  const ll = (id: string) => md.persones.find((p) => p.id === id)!.ll;
  it('amb un progenitor sense família, els colors són els dels avis de l’altre', () => {
    expect(md.cap).toBe('mY');
    expect(md.llinatges.length).toBe(8);
    // cada avi, dos tons consecutius: parell i senar de la paleta
    expect(md.llinatges.map((l) => [l.quart, l.sub])).toEqual([0, 1, 2, 3].flatMap((q) => [[q, 0], [q, 1]]));
    for (const [a, b] of [['pC1', 'mC1'], ['pC2', 'mC2'], ['pC3', 'mC3'], ['pC4', 'mC4']]) expect(Math.floor(ll(a) / 2)).toBe(Math.floor(ll(b) / 2));
    expect(ll('pB1')).toBe(ll('pC1'));
  });
  it('qui no té família a l’arbre no estrena cap color: pren el de la seva parella', () => {
    for (const id of ['pX', 'R', 'S']) expect(ll(id)).toBe(ll('mY'));
  });
  it('les línies de l’entrada surten dels vuit besavis', () => {
    expect(new Set(camins(md).map((c) => c[0])).size).toBe(8);
  });
});

describe('fitxes repetides', () => {
  it('el parentiu i els veïns travessen la fitxa repetida', () => {
    const k = new KinshipIndex({ persones: [{ id: 'A', s: 'M', u: ['u'] }, { id: 'A@u', pr: 'A', s: 'M' }, { id: 'B', s: 'F', u: ['u'] }, { id: 'C', s: 'M', o: 'u' }], unions: [{ id: 'u', p: ['A@u', 'B'], f: ['C'] }] } as never);
    expect(k.pares('C')).toEqual(['A', 'B']);
    expect(k.conjuges('A')).toEqual(['B']);
  });
});
