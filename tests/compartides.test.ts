// Sessió 3.5: persones compartides entre arbres, enllaçar amb un altre arbre, conflictes entre aparells del mateix
// usuari, revisió per arbres i el clauer. Les proves de l'Apps Script executen el Codi.gs de debò (Google simulat).
import { beforeEach, describe, expect, it } from 'vitest';
import { readFull } from '../src/import/sheet';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaGas, type GasSimulat } from '../src/node/gas';
import { canonicaForana, foranes, llegeixMembres } from '../src/sheet/compartides';
import type { Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import { arbreDeResposta, type RespostaOk } from '../src/web/api';
import { Clauer } from '../src/web/clauer';
import { campsCopia, opsAfegeix } from '../src/web/familia';
import { fotosPerPersona } from '../src/web/fotosModel';
import { Sessio, type Transport } from '../src/web/sessio';

const P = (id: string, noms: string, sexe: 'M' | 'F', any?: number): Person => ({
  id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: any ? { date: String(any), year: any, sortKey: any * 10000 } : {}, defuncio: {}, notes: '', fonts: [],
});
function arbre(id: string): Tree {
  const ps = [P('A1', 'Avi', 'M', 1930), P('A2', 'Àvia', 'F', 1932), P('A5', 'Pare', 'M', 1960), P('A6', 'Mare', 'F', 1962), P('A8', 'Fill', 'M', 1990), P('A9', 'Filla', 'F', 1993)];
  const U = (n: number, parella: string[], fills: string[]): Union => ({ id: `AU${n}`, parella, fills, tipus: 'matrimoni' });
  const us = id === 'aa' ? [U(1, ['A1', 'A2'], ['A5']), U(3, ['A5', 'A6'], ['A8', 'A9'])] : [U(3, ['A5', 'A6'], ['A8'])];
  const vius = id === 'aa' ? ps : ps.filter((p) => ['A5', 'A6', 'A8'].includes(p.id));
  return { id, nom: `Arbre ${id}`, font: { fitxer: `${id}.ged`, format: 'gedcom' }, persones: Object.fromEntries(vius.map((p) => [p.id, { ...p, notes: `notes de ${id}` }])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: vius.map((p) => p.id) };
}
const CODIS = {
  'ed-xavi': { nom: 'Xavi', arbres: ['aa', 'bb'], rol: 'editor' },
  'lec-bb': { nom: 'Lectora', arbres: ['bb'], rol: 'lector' },
};
let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
beforeEach(() => {
  // A8 i A5 són la mateixa persona a tots dos arbres; la canònica de A8 és a aa, la de A5 a bb.
  fulls = buildTabs({
    arbres: [{ id: 'aa', arrel: 'A8', tree: arbre('aa') }, { id: 'bb', arrel: 'A8', tree: arbre('bb') }],
    layouts: [], llocs: [{ arbre: 'aa', nom: 'Caldes de Montbui (Vallès Oriental)' }], correccions: [],
    enllacos: [{ id: 'g-fill', propietari: 'aa', membres: { aa: 'A8', bb: 'A8' } }, { id: 'g-pare', propietari: 'bb', membres: { aa: 'A5', bb: 'A5' } }],
  }) as unknown as Record<string, Cell[][]>;
  gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'f' });
  gas.preparaFull();
});
const llegeix = (arbre: string, codi = 'ed-xavi') => gas.get({ codi, arbre }) as RespostaOk;
const rev = () => llegeix('aa').revisio!;
const post = (arbre: string, ops: unknown[], extra: Record<string, unknown> = {}) => gas.post({ codi: 'ed-xavi', arbre, revisio: rev(), ops, ...extra });

describe('Compartides: model', () => {
  it('canònica, foranes i files eliminades', () => {
    const ms = llegeixMembres(fulls.Compartides);
    expect(ms).toHaveLength(4);
    expect(canonicaForana(ms, 'bb', 'A8')).toMatchObject({ arbre: 'aa', persona: 'A8' });
    expect(canonicaForana(ms, 'aa', 'A8')).toBeUndefined();
    expect(foranes(ms, 'bb')).toEqual([{ local: 'A8', arbre: 'aa', persona: 'A8' }]);
    expect(foranes(ms, 'aa')).toEqual([{ local: 'A5', arbre: 'bb', persona: 'A5' }]);
  });
});

describe('Compartides: Apps Script i visor', () => {
  it('la resposta d’un arbre porta la fitxa canònica i el visor en mostra les dades', () => {
    const r = llegeix('bb');
    const ia = r.fulls.Persones[0].indexOf('arbre');
    expect(r.fulls.Persones.filter((f) => f[ia] === 'aa').map((f) => f[1])).toEqual(['A8']);
    expect(r.arbresInfo).toEqual([{ id: 'aa', nom: 'Arbre aa' }, { id: 'bb', nom: 'Arbre bb' }]);
    expect(r.fulls.Compartides.length - 1).toBe(4);
    const { t, avisos } = arbreDeResposta(r);
    expect(avisos).toEqual([]);
    expect(t.persones.A8.notes).toBe('notes de aa'); // la canònica
    expect(t.persones.A6.notes).toBe('notes de bb');
    // un lector de bb també veu les dades bones (de la persona que es veu a bb)
    expect(arbreDeResposta(llegeix('bb', 'lec-bb')).t.persones.A8.notes).toBe('notes de aa');
    // la lectura del full sencer (GEDCOM) no barreja res
    expect(readFull(fulls).arbres.find((a) => a.id === 'bb')!.tree.persones.A8.notes).toBe('notes de bb');
  });

  it('les dades d’una còpia només s’editen a la canònica, i el canvi es veu a l’altre arbre', () => {
    const no = post('bb', [{ tipus: 'editaPersona', id: 'A8', camps: { notes: 'x' } }]);
    expect(no).toMatchObject({ ok: false, error: 'validacio' });
    expect(no.missatge).toContain('Arbre aa');
    // el parentiu, sí: un fill nou a bb
    expect(post('bb', [{ tipus: 'creaPersona', nou: 'p', camps: { noms: 'Nou' } }, { tipus: 'creaUnio', nou: 'u', parella: ['A8', '$p'] }])).toMatchObject({ ok: true });
    expect(post('aa', [{ tipus: 'editaPersona', id: 'A8', camps: { notes: 'nota nova' } }])).toMatchObject({ ok: true });
    expect(arbreDeResposta(llegeix('bb')).t.persones.A8.notes).toBe('nota nova');
  });

  it('enllaçar amb una persona d’un altre arbre (com l’Hèlia), desfer-ho i tornar-ho a fer', () => {
    const t = arbreDeResposta(llegeix('aa')).t;
    const ops = opsAfegeix(arbreDeResposta(llegeix('bb')).t, 'fill', 'A5', { externa: { arbre: 'aa', id: 'A9', camps: campsCopia(t.persones.A9) } }, { unio: 'AU3' });
    expect(ops.map((o) => o.tipus)).toEqual(['creaPersona', 'afegeixFill', 'comparteix']);
    // el motor del navegador (còpia local de bb, sense les persones d'aa) ho accepta
    const r = post('bb', ops);
    expect(r).toMatchObject({ ok: true });
    const nova = r.ids.p;
    const ms = llegeixMembres(fulls.Compartides);
    expect(canonicaForana(ms, 'bb', nova)).toMatchObject({ arbre: 'aa', persona: 'A9', global: 'aa-A9' });
    const bb = arbreDeResposta(llegeix('bb')).t;
    expect(bb.unions.AU3.fills).toContain(nova);
    expect(bb.persones[nova]).toMatchObject({ noms: 'Filla', notes: 'notes de aa' });
    // la revisió diu que s'ha tocat la persona d'aa
    const rv = gas.get({ codi: 'ed-xavi', arbre: 'bb', nomes: 'revisio', des: String(r.revisio - 1) });
    expect(rv.arbres.sort()).toEqual(['aa', 'bb']);
    expect(rv.persones).toContain('aa/A9');
    // no es pot enllaçar dues vegades
    expect(post('bb', [{ tipus: 'comparteix', persona: 'A6', arbre: 'aa', id: 'A9' }])).toMatchObject({ ok: false, error: 'validacio' });
    // l'historial de la persona ho explica i es pot desfer
    const h = gas.get({ codi: 'ed-xavi', arbre: 'bb', historial: nova });
    expect(h.operacions[0].canvis.some((c: { entitat: string }) => c.entitat === 'compartida')).toBe(true);
    expect(gas.post({ codi: 'ed-xavi', arbre: 'bb', ops: [{ tipus: 'desfes', op: r.op }] })).toMatchObject({ ok: true });
    expect(canonicaForana(llegeixMembres(fulls.Compartides), 'bb', nova)).toBeUndefined();
    // tornar a enllaçar A9 (ara amb una altra persona) reaprofita el grup i la fila canònica
    expect(post('bb', [{ tipus: 'comparteix', persona: 'A6', arbre: 'aa', id: 'A9' }])).toMatchObject({ ok: true });
    expect(fulls.Compartides.length - 1).toBe(7);
    expect(canonicaForana(llegeixMembres(fulls.Compartides), 'bb', 'A6')).toMatchObject({ global: 'aa-A9' });
  });

  it('enllaçar: validacions', () => {
    expect(post('bb', [{ tipus: 'comparteix', persona: 'A6', arbre: 'aa', id: 'NO' }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(post('bb', [{ tipus: 'comparteix', persona: 'A8', arbre: 'aa', id: 'A9' }])).toMatchObject({ ok: false, error: 'validacio' }); // A8 ja és compartida
    expect(post('bb', [{ tipus: 'comparteix', persona: 'A6', arbre: 'bb', id: 'A5' }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(post('bb', [{ tipus: 'comparteix', persona: 'A6', arbre: 'zz', id: 'A5' }])).toMatchObject({ ok: false, error: 'permis' });
  });

  it('fotos d’una persona compartida: es pugen a la canònica i es veuen (no s’editen) a l’altre arbre', () => {
    const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD';
    const mini = `data:image/jpeg;base64,${JPEG}`;
    const pujar = { tipus: 'pujaFoto', persona: 'A8', imatge: JPEG, miniatura: mini, mini_v: 'v1', amplada: 10, alcada: 10 };
    expect(post('bb', [pujar])).toMatchObject({ ok: false, error: 'validacio' });
    const r = post('aa', [pujar]);
    expect(r).toMatchObject({ ok: true });
    const fbb = fotosPerPersona(llegeix('bb').fulls, 'bb').get('A8')!;
    expect(fbb.map((f) => f.id)).toEqual(['aa:F1']);
    expect(fbb[0].forana).toEqual({ arbre: 'aa', id: 'F1' });
    expect(gas.get({ codi: 'lec-bb', arbre: 'bb', nomes: 'miniatures' }).miniatures['aa:F1'].src).toBe(mini);
    expect(gas.get({ codi: 'lec-bb', arbre: 'bb', foto: 'aa:F1' })).toMatchObject({ ok: true, id: 'aa:F1' });
    // una foto d'aa d'una persona no compartida no es pot demanar des de bb
    post('aa', [{ ...pujar, persona: 'A1' }]);
    expect(gas.get({ codi: 'lec-bb', arbre: 'bb', foto: 'aa:F2' })).toMatchObject({ ok: false });
    expect(post('bb', [{ tipus: 'editaFoto', id: 'aa:F1', camps: { peu: 'x' } }])).toMatchObject({ ok: false });
  });
});

describe('Dos aparells del mateix usuari (3.5)', () => {
  it('és conflicte si l’altre aparell ha canviat el mateix; el mateix aparell, no', () => {
    const r0 = rev();
    expect(post('aa', [{ tipus: 'editaPersona', id: 'A1', camps: { notes: 'des del mòbil' } }], { aparell: 'mobil' })).toMatchObject({ ok: true });
    const c = gas.post({ codi: 'ed-xavi', arbre: 'aa', revisio: r0, aparell: 'ordinador', ops: [{ tipus: 'editaPersona', id: 'A1', camps: { notes: 'des de l’ordinador' } }] });
    expect(c).toMatchObject({ ok: false, error: 'conflicte' });
    const ok = gas.post({ codi: 'ed-xavi', arbre: 'aa', revisio: r0, aparell: 'mobil', ops: [{ tipus: 'editaPersona', id: 'A1', camps: { notes: 'altra vegada' } }] });
    expect(ok).toMatchObject({ ok: true });
    // un altre camp d'una altra fila: s'aplica i avisa que hi ha canvis d'un altre aparell
    const alt = gas.post({ codi: 'ed-xavi', arbre: 'aa', revisio: r0, aparell: 'ordinador', ops: [{ tipus: 'editaPersona', id: 'A2', camps: { notes: 'x' } }] });
    expect(alt.ok).toBe(true);
    expect(alt.altres.length).toBeGreaterThan(0);
    expect(gas.post({ codi: 'ed-xavi', arbre: 'aa', revisio: rev(), aparell: 'no vàlid!', ops: [{ tipus: 'editaPersona', id: 'A2', camps: { notes: 'y' } }] })).toMatchObject({ ok: false, error: 'peticio' });
  });
});

describe('Sessió: còpia vella o bona (3.5)', () => {
  const t: Transport = { envia: async () => ({ ok: false, error: 'intern', missatge: '' }), revisio: async () => ({ ok: true, revisio: 0, usuaris: [] }), historial: async () => ({ ok: true, operacions: [] }) };
  it('només és vella si s’ha tocat l’arbre o una fitxa canònica que s’hi veu', () => {
    const s = new Sessio(llegeix('bb'), 'ed-xavi', t, { canvi() {}, desfasat() {} });
    expect(s.dadesEditables('A8')).toBe(false);
    expect(s.dadesEditables('A5')).toBe(true);
    expect(s.compartida('A8')).toMatchObject({ aqui: false, canonica: { arbre: 'aa' } });
    expect(s.nomArbre('aa')).toBe('Arbre aa');
    const r = s.revisio;
    expect(s.esVella({ ok: true, revisio: r + 1, usuaris: [], arbres: ['aa'], persones: ['aa/A1'] })).toBe(false);
    expect(s.esVella({ ok: true, revisio: r + 1, usuaris: [], arbres: ['aa'], persones: ['aa/A8'] })).toBe(true);
    expect(s.esVella({ ok: true, revisio: r + 1, usuaris: [], arbres: ['bb'], persones: [] })).toBe(true);
    expect(s.esVella({ ok: true, revisio: r + 1, usuaris: [] })).toBe(true); // Apps Script antic
    s.avancaRevisio(r + 1);
    expect(s.revisio).toBe(r + 1);
    expect(s.esVella({ ok: true, revisio: r + 1, usuaris: [], arbres: ['bb'] })).toBe(false);
  });
});

describe('Llocs de les fitxes compartides als mapes (22/12)', () => {
  const t: Transport = { envia: async () => ({ ok: false, error: 'intern', missatge: '' }), revisio: async () => ({ ok: true, revisio: 0, usuaris: [] }), historial: async () => ({ ok: true, operacions: [] }) };
  it('els de l’altre arbre surten als mapes, però no a la llista de llocs d’aquest', () => {
    const lloc = 'Caldes de Montbui (Vallès Oriental)';
    expect(post('aa', [{ tipus: 'editaLloc', nom: lloc, camps: { lat: 41.63, lon: 2.17 } }, { tipus: 'editaPersona', id: 'A8', camps: { naix_lloc: lloc } }])).toMatchObject({ ok: true });
    const s = new Sessio(llegeix('bb'), 'ed-xavi', t, { canvi() {}, desfasat() {} });
    expect(s.tree.persones.A8.naixement.place).toBe(lloc);
    expect(s.llocs).toEqual([]);
    expect(s.llocsMapa).toMatchObject([{ nom: lloc, lat: 41.63, lon: 2.17 }]);
  });
});

describe('Clauer (3.5)', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { m, get: (k: string) => m.get(k) ?? null, set: (k: string, v: string | null) => void (v === null ? m.delete(k) : m.set(k, v)) };
  };
  it('diversos codis, el millor per arbre, l’últim arbre, recordat o només a la pestanya, i la migració', () => {
    const ap = mem(), pe = mem();
    ap.set('arbre.codi', 'antic');
    const c = new Clauer(ap, pe);
    c.migra('arbre.codi');
    expect(ap.get('arbre.codi')).toBeNull();
    expect(c.inici()).toEqual({ arbre: undefined, codi: 'antic' });
    c.posa({ codi: 'antic', rol: 'lector', arbres: [{ id: 'aa', nom: 'A' }] }, true);
    c.posa({ codi: 'nou', rol: 'editor', arbres: [{ id: 'aa', nom: 'A' }, { id: 'bb', nom: 'B' }] }, false);
    expect(c.arbres()).toEqual([{ id: 'aa', nom: 'A', codi: 'nou', rol: 'editor' }, { id: 'bb', nom: 'B', codi: 'nou', rol: 'editor' }]);
    expect(c.recordat('nou')).toBe(false);
    expect(ap.get('arbre.clauer')).not.toContain('nou');
    c.posaDarrer('bb', 'nou');
    expect(c.inici()).toEqual({ arbre: 'bb', codi: 'nou' });
    c.treu('nou');
    expect(c.inici()).toEqual({ arbre: 'aa', codi: 'antic' });
    c.oblida();
    expect(c.llista()).toEqual([]);
    expect([...ap.m.keys(), ...pe.m.keys()]).toEqual([]);
  });
  it('cada implementació (?api=) té el seu clauer', () => {
    const ap = mem(), pe = mem();
    new Clauer(ap, pe, '|proves').posa({ codi: 'p', arbres: [] }, true);
    expect(new Clauer(ap, pe).llista()).toEqual([]);
  });
});
