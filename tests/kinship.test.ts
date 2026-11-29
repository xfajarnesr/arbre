import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { article, frase, KinshipIndex, nomSang, type KGraph } from '../src/viz/kinship';
import type { TreeFile } from '../src/model/types';

/** Graf a partir d'una llista curta: persones [id, sexe], unions [id, [pares], [fills]]. */
function graf(ps: [string, 'M' | 'F'][], us: [string, string[], string[]][]): KGraph {
  const persones = ps.map(([id, s]) => ({ id, s, u: [] as string[], o: undefined as string | undefined }));
  const by = new Map(persones.map((p) => [p.id, p]));
  for (const [id, p, f] of us) {
    for (const x of p) by.get(x)!.u.push(id);
    for (const x of f) by.get(x)!.o = id;
  }
  return { persones, unions: us.map(([id, p, f]) => ({ id, p, f })) };
}

describe('noms de parentiu de sang', () => {
  it('línia directa', () => {
    expect(nomSang(1, 0, 'M')).toBe('pare');
    expect(nomSang(3, 0, 'F')).toBe('besàvia');
    expect(nomSang(4, 0, 'M')).toBe('rebesavi');
    expect(nomSang(0, 2, 'F')).toBe('néta');
    expect(nomSang(0, 7, 'M')).toBe('descendent de 7 generacions avall');
  });
  it('col·laterals', () => {
    expect(nomSang(1, 1, 'F')).toBe('germana');
    expect(nomSang(2, 1, 'M')).toBe('oncle');
    expect(nomSang(3, 1, 'F')).toBe('tia àvia');
    expect(nomSang(1, 2, 'F')).toBe('neboda');
    expect(nomSang(1, 3, 'M')).toBe('renebot');
    expect(nomSang(2, 2, 'M')).toBe('cosí germà');
    expect(nomSang(3, 3, 'F')).toBe('cosina segona');
    expect(nomSang(4, 4, 'M')).toBe('cosí tercer');
    expect(nomSang(3, 2, 'F')).toBe('tia segona');
    expect(nomSang(2, 3, 'M')).toBe('nebot segon');
    expect(nomSang(4, 2, 'M')).toBe("cosí germà de l'avi");
    expect(nomSang(2, 4, 'F')).toBe('néta del cosí germà');
  });
  it('article', () => {
    expect(article('àvia', 'F')).toBe("l'àvia");
    expect(article('oncle avi', 'M')).toBe("l'oncle avi");
    expect(article('cosí germà', 'M')).toBe('el cosí germà');
    expect(article('tia segona', 'F')).toBe('la tia segona');
  });
});

describe('parentiu en un arbre fet a mà', () => {
  // avi × àvia → pare, tia; pare × mare → jo, germanastre(mig: pare × segona); tia × oncle → cosina
  const g = graf(
    [['avi', 'M'], ['avia', 'F'], ['pare', 'M'], ['mare', 'F'], ['tia', 'F'], ['oncle', 'M'], ['jo', 'M'], ['germa', 'M'], ['cosina', 'F'], ['segona', 'F'], ['mig', 'F'], ['dona', 'F'], ['fill', 'M'], ['sogre', 'M']],
    [
      ['U1', ['avi', 'avia'], ['pare', 'tia']],
      ['U2', ['pare', 'mare'], ['jo', 'germa']],
      ['U3', ['oncle', 'tia'], ['cosina']],
      ['U4', ['pare', 'segona'], ['mig']],
      ['U5', ['jo', 'dona'], ['fill']],
      ['U6', ['sogre'], ['dona']],
    ],
  );
  const k = new KinshipIndex(g);
  it('sang, amb el camí per l\'avantpassat comú', () => {
    expect(k.parentiu('jo', 'cosina')).toMatchObject({ tipus: 'sang', nom: 'cosina germana', a: 2, b: 2, cami: ['jo', 'pare', 'avi', 'tia', 'cosina'] });
    expect(k.parentiu('jo', 'germa').nom).toBe('germà');
    expect(k.parentiu('jo', 'mig')).toMatchObject({ nom: 'germana per una sola branca', mig: true });
    expect(k.parentiu('cosina', 'pare').nom).toBe('oncle');
    expect(k.parentiu('fill', 'avia').nom).toBe('besàvia');
  });
  it('afinitat', () => {
    expect(k.parentiu('jo', 'dona').nom).toBe('muller');
    expect(k.parentiu('jo', 'sogre').nom).toBe('sogre');
    expect(k.parentiu('sogre', 'jo').nom).toBe('gendre');
    expect(k.parentiu('jo', 'oncle').nom).toBe('oncle polític');
    expect(k.parentiu('dona', 'germa').nom).toBe('cunyat');
    expect(k.parentiu('mare', 'segona').tipus).toBe('llunyà');
  });
  it('distàncies per al mode focus', () => {
    const d = k.distancies('jo', 2);
    expect(d.get('pare')).toBe(1);
    expect(d.get('dona')).toBe(1);
    expect(d.get('avi')).toBe(2);
    expect(d.has('cosina')).toBe(false);
  });
});

const DEF = resolve(import.meta.dirname, '../data/definitiu.json');
describe.skipIf(!existsSync(DEF))('parentiu a l\'arbre definitiu', () => {
  // vitest executa el cos dels describe saltats: sense dades no s'ha de llegir res
  if (!existsSync(DEF)) return void it.skip('sense dades', () => {});
  const t = JSON.parse(readFileSync(DEF, 'utf8')) as TreeFile;
  const persones = Object.values(t.persones).map((p) => ({ id: p.id, s: p.sexe, u: [] as string[], o: undefined as string | undefined }));
  const by = new Map(persones.map((p) => [p.id, p]));
  for (const u of Object.values(t.unions)) {
    for (const x of u.parella) by.get(x)!.u.push(u.id);
    for (const x of u.fills) by.get(x)!.o = u.id;
  }
  const k = new KinshipIndex({ persones, unions: Object.values(t.unions).map((u) => ({ id: u.id, p: u.parella, f: u.fills })) });
  const X = 'FI43';
  it.each([
    ['RI8', 'besàvia'],
    ['RI7', 'avi'],
    ['FI40', 'mare'],
    ['RI11', 'oncle avi'],
    ['RI25', 'tia segona'],
    ['RI20', 'cosina segona'],
    ['FI186', 'fill'],
    ['FI185', 'muller'],
    ['RI21', 'tia àvia política'],
  ])("%s és %s de l'arrel", (b, nom) => {
    expect(k.parentiu(X, b).nom).toBe(nom);
  });
  it('la parella de l\'arrel i un avi de l\'arrel', () => {
    const r = k.parentiu('FI185', 'RI7');
    expect(r.nom).toBe('avi polític');
    expect(frase(r, 'Anna Puig Roca', 'Joan Vila Prat', 'M')).toBe("Joan Vila Prat és l'avi polític de Anna Puig Roca.");
  });
  it("tothom està connectat amb l'arrel", () => {
    const d = k.distancies(X);
    expect(d.size).toBe(Object.keys(t.persones).length);
  });
});
