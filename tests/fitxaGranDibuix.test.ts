import { describe, expect, it } from 'vitest';
import { aLloc, arbreProper, colocaVida, quanCa, type Vida } from '../src/web/fitxaGranDibuix';
import type { DadesFG } from '../src/web/fitxaGranDades';
import type { Tree } from '../src/model/types';

const P = (id: string, sexe: 'M' | 'F') => ({ id, noms: id, cognom1: 'Prova', sexe, naixement: {}, defuncio: {}, fonts: [] });
const munta = (nFills: number[], ambPares = true) => {
  const persones: Record<string, unknown> = { jo: P('jo', 'M') }, unions: Record<string, unknown> = {};
  const add = (id: string, s: 'M' | 'F') => ((persones[id] = P(id, s)), id);
  if (ambPares) {
    unions.up = { parella: [add('mare', 'F'), add('pare', 'M')], fills: ['jo'], tipus: 'matrimoni' };
    unions.ua = { parella: [add('a1', 'M'), add('a2', 'F')], fills: ['pare'], tipus: 'matrimoni' };
    unions.ub = { parella: [add('a3', 'M'), add('a4', 'F')], fills: ['mare'], tipus: 'matrimoni' };
  }
  const parelles = nFills.map((n, k) => ({ unio: `u${k}`, id: add(`par${k}`, 'F'), tipus: 'Unió', fills: Array.from({ length: n }, (_, i) => add(`f${k}_${i}`, i % 2 ? 'F' : 'M')) }));
  return { t: { persones, unions } as unknown as Tree, d: { id: 'jo', pares: ambPares ? ['mare', 'pare'] : [], parelles } as unknown as DadesFG };
};

describe('família de la fitxa gran', () => {
  for (const ample of [320, 352, 700, 1000])
    for (const fills of [[], [1], [3], [9], [14], [2, 0], [5, 7, 1]])
      it(`${ample} px, fills ${JSON.stringify(fills)}: hi són tots, dins i sense trepitjar-se`, () => {
        const { t, d } = munta(fills), a = arbreProper(t, d, ample);
        expect(a.nodes.filter((n) => n.rol === 'fill')).toHaveLength(fills.reduce((x, y) => x + y, 0));
        expect(a.nodes.filter((n) => n.rol === 'avi')).toHaveLength(4);
        for (const n of a.nodes) {
          expect(n.x).toBeGreaterThanOrEqual(-0.5);
          expect(n.x + n.w).toBeLessThanOrEqual(ample + 0.5);
          expect(n.y + n.h).toBeLessThanOrEqual(a.alt);
        }
        a.nodes.forEach((n, i) => a.nodes.slice(i + 1).forEach((m) => expect(n.x + n.w > m.x + 0.5 && m.x + m.w > n.x + 0.5 && n.y + n.h > m.y + 0.5 && m.y + m.h > n.y + 0.5, `${n.id} i ${m.id}`).toBe(false)));
        expect(a.linies.every((l) => !l.d.includes('NaN'))).toBe(true);
      });
  it('pare a l’esquerra, mare a la dreta, i els buits marcats', () => {
    const { t, d } = munta([1]), ps = arbreProper(t, d, 700).nodes.filter((n) => n.rol === 'pare');
    expect(ps.map((n) => n.id)).toEqual(['pare', 'mare']);
    const b = munta([], false);
    expect(arbreProper(b.t, b.d, 700).nodes.filter((n) => n.falta).map((n) => n.falta)).toEqual(['pare', 'mare']);
  });
});

describe('la vida en una línia', () => {
  it('cap text se’n surt ni en trepitja un altre', () => {
    const v: Vida = { de: 1900, fins: 1980, final: 'mor', cases: [{ de: 1900, fins: 1930, nom: 'Vila', obert: false }, { de: 1920, fins: 1980, nom: 'Poble', obert: false }], fites: [
      { any: 1900, tipus: 'neix', text: 'Vilaprova' }, { any: 1925, tipus: 'unio', text: 'es casa amb Prova' },
      ...[1926, 1927, 1929, 1935, 1940].map((any) => ({ any, tipus: 'fill' as const, text: 'Montserrat' })), { any: 1980, tipus: 'mor', text: 'mor als 80 anys' }] };
    for (const w of [330, 900]) {
      const r = colocaVida(v, w);
      expect(r.files).toBe(2);
      for (const y of [0, 1]) {
        const s = r.etiquetes.filter((e) => e.lloc?.y === y).map((e) => { const l = e.text.length * 6.7, x = e.lloc!.x; return e.lloc!.ancora === 'start' ? [x, x + l] : e.lloc!.ancora === 'end' ? [x - l, x] : [x - l / 2, x + l / 2]; }).sort((a, b) => a[0] - b[0]);
        s.forEach(([a, b], i) => { expect(a).toBeGreaterThanOrEqual(-3); expect(b).toBeLessThanOrEqual(w + 3); if (i) expect(a).toBeGreaterThan(s[i - 1][1]); });
      }
    }
  });
});

it('dates i llocs dins d’una frase', () => {
  expect(quanCa('29 JUL 1990')).toBe('el 29 de juliol de 1990');
  expect(quanCa('1 MAY 1900')).toBe('l’1 de maig de 1900');
  expect(quanCa('APR 1900')).toMatch(/^l’abril/);
  expect(quanCa('1900')).toBe('el 1900');
  expect(quanCa('ABT 1838')).toMatch(/^cap a/);
  expect(quanCa('BEF 1838')).toMatch(/^abans/);
  expect(aLloc('La Vila (Prova)')).toBe('a la Vila');
  expect(aLloc('Els Pins')).toBe('als Pins');
});
