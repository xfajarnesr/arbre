// Repàs del 22/12: noms de les generacions llunyanes, enllaços «?api=» i anys repetits al metro.
import { describe, expect, it } from 'vitest';
import { mortesSegures } from '../src/viz/mortes';
import { exportGedcom } from '../src/export/gedcom';
import { genNom } from '../src/viz/theme';
import { apiAcceptada } from '../src/web/api';
import { textEstacio } from '../src/web/metro';
import type { Tree } from '../src/model/types';

describe('repàs 22/12', () => {
  it('les generacions més enllà dels rebesavis es compten des de l’arrel', () => {
    expect([-4, -5, -9, -10, 0, 2, 3].map(genNom)).toEqual(['Rebesavis', '5 generacions amunt', '9 generacions amunt', '10 generacions amunt', "L'arrel i cosins", 'Néts', '3 generacions avall']);
  });
  it('«?api=»: només el mateix lloc o la implementació de proves', async () => {
    const o = 'https://exemple.cat';
    expect(await apiAcceptada('https://exemple.cat/api', o)).toBe(true);
    for (const x of ['https://dolent.cat/api', 'https://script.google.com/macros/s/altra/exec', 'javascript:alert(1)', 'res']) expect(await apiAcceptada(x, o)).toBe(false);
  });
  it('metro: dues persones del mateix any, l’any un sol cop', () => {
    const p = (year: number) => ({ naixement: { year } });
    const t = { persones: { a: p(1856), b: p(1856), c: p(1860) } } as unknown as Tree;
    const e = (ids: string[]) => ({ ids }) as Parameters<typeof textEstacio>[1];
    expect(textEstacio(t, e(['a', 'b']))).toBe('1856');
    expect(textEstacio(t, e(['c', 'a']))).toBe('1856 · 1860');
  });
  it('difunts pels anys dels descendents o del casament; mai per una data oberta, i no surt al GEDCOM', () => {
    const p = (id: string, date?: string) => ({ id, noms: id, cognom1: '', cognom2: '', sexe: 'U', naixement: date ? { date, year: Number(date.match(/\d{4}/)![0]) } : {}, defuncio: {}, notes: '', fonts: [] });
    const ps = [p('besavi'), p('avia'), p('pare', '1930'), p('jove'), p('fill', '1990'), p('casat'), p('obert'), p('fillObert', 'AFT 1850'), p('centenari', '1926'), p('vell', '1925'), p('sol')];
    const u = (id: string, parella: string[], fills: string[], data?: object) => ({ id, parella, fills, tipus: 'desconegut', ...(data ? { data } : {}) });
    const us = [u('1', ['besavi'], ['avia']), u('2', ['avia'], ['pare']), u('3', ['jove'], ['fill']), u('4', ['casat'], [], { date: '1900', year: 1900 }), u('5', ['obert'], ['fillObert'])];
    const t = { id: 't', nom: 't', persones: Object.fromEntries(ps.map((x) => [x.id, x])), unions: Object.fromEntries(us.map((x) => [x.id, x])), ordre: ps.map((x) => x.id) } as unknown as Tree;
    // l'àvia, com a molt tard del 1918; el besavi, del 1906
    expect([...mortesSegures(t, new Date('2026-12-22'))].sort()).toEqual(['avia', 'besavi', 'casat', 'vell']);
    expect(exportGedcom(t)).not.toContain('DEAT');
  });
});
