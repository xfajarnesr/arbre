// Ventall complet: la branca de la mare en un arbre i la del pare en un altre, units per Compartides.
import { describe, expect, it } from 'vitest';
import type { Membre } from '../src/sheet/compartides';
import { ascendents } from '../src/viewer/ventall';
import { uneixArbres, type ArbreUnit } from '../src/viz/arbresUnits';
import type { MapData } from '../src/viz/mapData';

/** Arbre mínim: persona → [sexe, pares]. */
function arbre(id: string, gent: Record<string, [string, string[]]>): ArbreUnit {
  const persones = Object.entries(gent).map(([k, [s, ps]]) => ({ id: k, n: k, c1: '', c2: '', s, g: 0, x: 0, y: 0, ll: 0, bl: k, ...(ps.length ? { o: `u${k}` } : {}) }));
  const unions = Object.entries(gent).filter(([, [, ps]]) => ps.length).map(([k, [, ps]]) => ({ id: `u${k}`, p: ps, f: [k], x: 0, y: 0 }));
  return { id, nom: `Arbre ${id}`, md: { arbre: id, persones, unions } as unknown as MapData };
}
const m = (global: string, a: string, persona: string, canonica = false): Membre => ({ global, arbre: a, persona, canonica, notes: '' });

const A = arbre('a', { Nen: ['M', ['Pare', 'Mare']], Pare: ['M', ['AviP', 'AviaP']], Mare: ['F', []], AviP: ['M', []], AviaP: ['F', []] });
const B = arbre('b', { P1: ['M', ['P2', 'P3']], P2: ['M', []], P3: ['F', ['P4', 'P5']], P4: ['M', []], P5: ['F', []] });
const MS = [m('g1', 'a', 'Nen', true), m('g1', 'b', 'P1'), m('g2', 'a', 'Pare', true), m('g2', 'b', 'P2'), m('g3', 'a', 'Mare', true), m('g3', 'b', 'P3')];
const anell = (u: ReturnType<typeof uneixArbres>, id: string, k: number) => ascendents(id, 5, u.pares, (x) => u.persona(x)?.s ?? 'U').filter((s) => s.k === k).map((s) => s.id);

describe('ventall amb dos arbres', () => {
  it('l’arbre sol s’atura on s’acaba, i diu quin falta', () => {
    const u = uneixArbres(A, [], MS);
    expect(anell(u, 'Nen', 2)).toEqual(['AviP', 'AviaP', undefined, undefined]);
    expect(u.falten('Mare')).toEqual(['b']);
    expect(u.falten('Pare')).toEqual([]);
  });
  it('des de qualsevol dels dos arbres surten els quatre avis', () => {
    expect(anell(uneixArbres(A, [B], MS), 'Nen', 2)).toEqual(['AviP', 'AviaP', 'b:P4', 'b:P5']);
    expect(anell(uneixArbres(B, [A], MS), 'P1', 2)).toEqual(['a:AviP', 'a:AviaP', 'P4', 'P5']);
  });
  it('les persones que ja són a l’arbre obert no es dupliquen', () => {
    const u = uneixArbres(A, [B], MS);
    expect(u.pares('Nen')).toEqual(['Pare', 'Mare']);
    expect(u.on('b:P4')).toEqual({ arbre: 'b', persona: 'P4', nom: 'Arbre b', local: false });
    expect(u.falten('Mare')).toEqual([]);
  });
  it('si a un arbre només hi ha la mare, el pare ve de l’altre i mai no surten dues mares', () => {
    const C = arbre('c', { X: ['F', ['M1']], M1: ['F', []] });
    const D = arbre('d', { Y: ['F', ['Pa', 'Ma']], Pa: ['M', []], Ma: ['F', []] });
    expect(uneixArbres(C, [D], [m('g', 'c', 'X'), m('g', 'd', 'Y')]).pares('X')).toEqual(['M1', 'd:Pa']);
  });
});
