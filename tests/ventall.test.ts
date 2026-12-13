// 4.4: avantpassats del ventall (pare a l'esquerra, mare a la dreta, buits només sota algú conegut).
import { describe, expect, it } from 'vitest';
import { ascendents } from '../src/viewer/ventall';

const pares: Record<string, string[]> = { X: ['M1', 'P1'], P1: ['PP'], M1: ['MP', 'MM'] };
const sexe: Record<string, string> = { P1: 'M', M1: 'F', PP: 'M', MP: 'M', MM: 'F' };
describe('ventall', () => {
  it('posa el pare primer encara que vingui després', () => {
    const s = ascendents('X', 3, (id) => pares[id] ?? [], (id) => sexe[id] ?? 'U');
    expect(s.filter((x) => x.k === 1)).toEqual([{ k: 1, i: 0, id: 'P1' }, { k: 1, i: 1, id: 'M1' }]);
    expect(s.filter((x) => x.k === 2)).toEqual([{ k: 2, i: 0, id: 'PP' }, { k: 2, i: 1 }, { k: 2, i: 2, id: 'MP' }, { k: 2, i: 3, id: 'MM' }]);
    // la generació 3: buits només sobre els coneguts de la 2 (PP, MP, MM), cap sobre el buit
    expect(s.filter((x) => x.k === 3).map((x) => x.i)).toEqual([0, 1, 4, 5, 6, 7]);
  });
});
