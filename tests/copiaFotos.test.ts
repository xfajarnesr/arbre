import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Tree } from '../src/model/types';
import { llistaFotos, nomsFotos, zipFotos } from '../src/web/copiaFotos';
import type { Foto } from '../src/web/fotosModel';

const p = (id: string, noms: string, year?: number) => ({ id, noms, cognom1: noms && 'Vila', cognom2: '', sexe: 'U', naixement: year ? { date: String(year), year } : {}, defuncio: {}, notes: '', fonts: [] });
const t = { persones: { A: p('A', 'Joan', 1943), B: p('B', 'Pau/Pere: «Xic»?'), C: p('C', '') } } as unknown as Tree;
const f = (id: string, persona: string, x: Partial<Foto> = {}): Foto => ({ id, persona, principal: false, peu: '', data: '', pujadaPer: '', pujadaEl: '', amplada: 3, alcada: 4, retall: '', mini_v: '', tipus: 'carnet', quan: '', ...x });

describe('còpia de les fotos', () => {
  it('noms: persona, any (o edat), tipus; vàlids al Windows i sense repetir', () => {
    const fs = [f('F1', 'A', { quan: '12 anys' }), f('F2', 'A', { quan: '1955' }), f('F3', 'A', { tipus: 'cos' }), f('F4', 'B', { quan: '7 anys' }), f('F5', 'C')];
    expect(nomsFotos(t, fs).map((x) => x.fitxer)).toEqual(['Joan Vila - 1955.jpg', 'Joan Vila - 1955 (2).jpg', 'Joan Vila - cos sencer.jpg', 'Pau Pere «Xic» Vila - 7 anys.jpg', 'Sense nom C.jpg']);
  });
  it('la llista no deixa passar fórmules i protegeix els «;»', () => {
    const c = llistaFotos(t, nomsFotos(t, [f('F1', 'A', { peu: '=1+1; a casa', principal: true })]));
    expect(c.startsWith('\ufeffFitxer;')).toBe(true);
    expect(c).toContain(`"'=1+1; a casa"`);
  });
  it('ZIP: reintenta un cop i diu les que falten', async () => {
    let n = 0;
    const baixa = async (id: string) => {
      if (id === 'F2' || (id === 'F1' && !n++)) throw new Error('xarxa');
      return { dades: btoa(`foto ${id}`) };
    };
    const passos: string[] = [];
    const r = await zipFotos(t, [f('F1', 'A'), f('F2', 'B'), f('F3', 'C')], baixa, (a, b) => passos.push(`${a}/${b}`));
    const z = unzipSync(r.zip);
    expect(Object.keys(z).sort()).toEqual(['Joan Vila.jpg', 'Llista de les fotos.csv', 'Sense nom C.jpg']);
    expect(strFromU8(z['Joan Vila.jpg'])).toBe('foto F1');
    expect(strFromU8(z['Llista de les fotos.csv'])).not.toContain('Pau');
    expect(r.falten.map((x) => x.foto.id)).toEqual(['F2']);
    expect(passos.at(-1)).toBe('3/3');
  });
});
