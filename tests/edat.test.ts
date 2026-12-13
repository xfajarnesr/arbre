// 4.1: edat a la franja del nom de les fitxes.
import { describe, expect, it } from 'vitest';
import type { Person } from '../src/model/types';
import { dadesFitxa, type VPerson } from '../src/viz/mapData';
import { edat, textEdat } from '../src/viz/theme';

const avui = new Date(2026, 11, 13);
const p = (naix?: string, mort?: string | true): VPerson => {
  const any = (d?: string) => (d ? +d.match(/\d{4}/)![0] : undefined);
  const mesos = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const key = (d?: string) => {
    if (!d) return undefined;
    const m = d.match(/^(\d+) (\w{3}) (\d{4})$/);
    return m ? +m[3] * 10000 + (mesos.indexOf(m[2]) + 1) * 100 + +m[1] : any(d)! * 10000;
  };
  const persona: Person = {
    id: 'I1', noms: 'A', cognom1: 'B', cognom2: '', sexe: 'M', notes: '', fonts: [],
    naixement: { date: naix, year: any(naix), sortKey: key(naix) },
    defuncio: mort === true ? { isDead: true } : { date: mort, year: any(mort), sortKey: key(mort) },
  };
  return { id: 'I1', g: 0, x: 0, y: 0, ll: 0, bl: 'I1', ...dadesFitxa(persona) };
};

describe('edat', () => {
  it('viva: anys complerts avui, amb el dia i el mes', () => {
    expect(textEdat(p('13 DEC 1985'), avui)).toBe('41');
    expect(textEdat(p('14 DEC 1985'), avui)).toBe('40');
    expect(textEdat(p('1985'), avui)).toBe('41');
  });
  it('morta: † i l’edat de la mort', () => {
    expect(textEdat(p('20 JUN 1915', '1 JUN 2015'), avui)).toBe('† 99');
    expect(textEdat(p('3 MAR 1885', '1950'), avui)).toBe('† 65');
  });
  it('dates aproximades: c.', () => {
    expect(textEdat(p('ABT 1880', '1950'), avui)).toBe('† c.70');
    expect(textEdat(p('1980', 'BEF 2020'), avui)).toBe('† c.40');
  });
  it('† sol: morta sense data, sense naixement o més de 100 anys sense defunció', () => {
    expect(textEdat(p('1900', true), avui)).toBe('†');
    expect(textEdat(p(undefined, '1950'), avui)).toBe('†');
    expect(textEdat(p('1925'), avui)).toBe('†');
    expect(textEdat(p('1926'), avui)).toBe('100');
  });
  it('sense dades: res', () => {
    expect(edat(p(), avui)).toBeNull();
    expect(textEdat(p('2030'), avui)).toBe('');
  });
});
