// Sessió 3.1: escriptura segura. Totes les proves executen apps-script/Codi.gs (el fitxer que s'enganxa a Google)
// amb el Google simulat de src/node/gas.ts.
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { readFull } from '../src/import/sheet';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaGas, CODI_GS_PATH, type GasSimulat } from '../src/node/gas';
import { generaCodiGs } from '../src/node/gasBuild';
import { COLUMNS, type Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import { aplicaLocal } from '../src/web/api';

const P = (id: string, noms: string, sexe: 'M' | 'F', any?: number): Person => ({
  id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: any ? { date: String(any), year: any, sortKey: any * 10000 } : {}, defuncio: {}, notes: '', fonts: [],
});
/** Avis A1+A2 → A7, A5; avis A3+A4 → A6; A5+A6 → A8, A9. */
function arbre(): Tree {
  const ps = [P('A1', 'Avi', 'M', 1930), P('A2', 'Àvia', 'F', 1932), P('A3', 'Avi', 'M', 1931), P('A4', 'Àvia', 'F', 1933), P('A5', 'Pare', 'M', 1960), P('A6', 'Mare', 'F', 1962), P('A7', 'Tia', 'F', 1958), P('A8', 'Fill', 'M', 1990), P('A9', 'Filla', 'F', 1993)];
  const U = (n: number, parella: string[], fills: string[]): Union => ({ id: `AU${n}`, parella, fills, tipus: 'matrimoni' });
  const us = [U(1, ['A1', 'A2'], ['A7', 'A5']), U(2, ['A3', 'A4'], ['A6']), U(3, ['A5', 'A6'], ['A8', 'A9'])];
  return { id: 'aa', nom: 'Arbre aa', font: { fitxer: 'aa.ged', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}
const segon = (): Tree => ({ ...arbre(), id: 'bb', nom: 'Arbre bb' });

/** Un full com el de la 2.1: sense la columna «eliminada» ni la clau «revisio». */
function fullAntic(): Record<string, Cell[][]> {
  const t = buildTabs({ arbres: [{ id: 'aa', arrel: 'A8', tree: arbre() }, { id: 'bb', arrel: 'A8', tree: segon() }], layouts: [], llocs: [{ arbre: 'aa', nom: 'Caldes de Montbui (Vallès Oriental)' }], correccions: [], enllacos: [] });
  for (const tab of ['Persones', 'Unions', 'Fills', 'Posicions', 'Llocs']) {
    const k = t[tab as 'Persones'][0].indexOf('eliminada');
    for (const r of t[tab as 'Persones']) r.splice(k, 1);
  }
  return t as unknown as Record<string, Cell[][]>;
}

const CODIS = {
  'ed-xavi-1': { nom: 'Xavi', arbres: ['aa', 'bb'], rol: 'editor' },
  'ed-maria-2': { nom: 'Maria', arbres: ['aa'], rol: 'editor' },
  'lec-3': { nom: 'Lectora', arbres: ['aa'], rol: 'lector' },
  'antic-4': { arbre: 'aa', rol: 'lector' }, // format de la 2.1
  'ed-sense-nom': { arbres: ['aa'], rol: 'editor' },
};
const XAVI = 'ed-xavi-1';
const MARIA = 'ed-maria-2';

let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
function nou(props: Record<string, string> = {}) {
  fulls = fullAntic();
  gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'id-del-full', ...props });
  gas.preparaFull();
  gas.escriptures.n = 0;
}
const ed = (codi: string, revisio: number, ...ops: unknown[]) => gas.post({ codi, arbre: 'aa', revisio, ops });
const desfes = (codi: string, op: string) => gas.post({ codi, arbre: 'aa', ops: [{ tipus: 'desfes', op }] });
const model = () => readFull(fulls).arbres.find((a) => a.id === 'aa')!.tree;
const fila = (tab: string, id: string) => {
  const t = fulls[tab];
  const r = t.find((x) => x[0] === 'aa' && x[1] === id)!;
  return Object.fromEntries(t[0].map((c, i) => [String(c), r[i]]));
};
const canvis = () => fulls.Canvis.slice(1).map((r) => Object.fromEntries(fulls.Canvis[0].map((c, i) => [String(c), r[i]])));
const revisio = () => Number(fulls.Config.find((r) => r[0] === 'revisio')![1]);
/** Una fotografia de les pestanyes de dades (per comprovar que una operació fallida no ha escrit res). */
const foto = () => JSON.stringify(fulls);

describe('Codi.gs', () => {
  it('està al dia amb src/gas i src/edit (si falla: npm run gas)', async () => {
    expect(readFileSync(CODI_GS_PATH, 'utf8')).toBe(await generaCodiGs());
  });
  it('no té mòduls ni coses de Node', () => {
    const t = readFileSync(CODI_GS_PATH, 'utf8');
    expect(t).not.toMatch(/\brequire\(|\bimport\s|import\.meta|process\.env|__VERSIO_PENDENT__/);
  });
});

describe('preparaFull', () => {
  it('afegeix «eliminada» i «revisio» sense tocar res més, i és idempotent', () => {
    fulls = fullAntic();
    const abans = JSON.parse(JSON.stringify(fulls)) as Record<string, Cell[][]>;
    gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS) });
    expect(() => readFull(fulls)).not.toThrow(); // el visor llegeix el full antic
    expect(gas.post({ codi: XAVI, arbre: 'aa', revisio: 0, ops: [{ tipus: 'editaPersona', id: 'A1', camps: { notes: 'x' } }] })).toMatchObject({ ok: false, error: 'config' });
    const fet = gas.preparaFull() as string[];
    expect(fet).toHaveLength(10); // + pestanya Fotos i carpeta privada de fotos (3.4); 4.7: pestanyes Adreces i Notes
    expect(fulls.Fotos[0]).toEqual(COLUMNS.Fotos.map((c) => c.nom));
    expect(fulls.Adreces[0]).toEqual(COLUMNS.Adreces.map((c) => c.nom));
    expect(fulls.Notes[0]).toEqual(COLUMNS.Notes.map((c) => c.nom));
    for (const tab of ['Persones', 'Unions', 'Fills', 'Posicions', 'Llocs']) {
      expect(fulls[tab][0].at(-1)).toBe('eliminada');
      expect(fulls[tab].slice(1)).toEqual(abans[tab].slice(1)); // les files de dades, igual
    }
    expect(fulls.Config.at(-1)!.slice(0, 2)).toEqual(['revisio', '0']);
    expect(gas.preparaFull()).toEqual([]);
    expect(gas.get({ codi: XAVI })).toMatchObject({ ok: true, revisio: 0 });
  });
});

describe('codis i permisos', () => {
  beforeEach(() => nou());
  it('lectura: format antic i nou, diversos arbres, arbre no permès', () => {
    expect(gas.get({ codi: 'antic-4' })).toMatchObject({ ok: true, arbre: 'aa', arbres: ['aa'], rol: 'lector' });
    expect(gas.get({ codi: XAVI })).toMatchObject({ ok: true, arbre: 'aa', arbres: ['aa', 'bb'], rol: 'editor', usuari: 'Xavi' });
    expect(gas.get({ codi: XAVI, arbre: 'bb' })).toMatchObject({ ok: true, arbre: 'bb' });
    expect(gas.get({ codi: MARIA, arbre: 'bb' })).toMatchObject({ ok: false, error: 'permis' });
    expect(gas.get({ codi: 'res' })).toMatchObject({ ok: false, error: 'codi' });
  });
  it('un lector que intenta escriure: error de permís, sense obrir el full ni agafar el bloqueig', () => {
    const f = foto();
    for (const codi of ['lec-3', 'antic-4']) expect(ed(codi, 0, { tipus: 'editaPersona', id: 'A1', camps: { noms: 'Hacker' } })).toMatchObject({ ok: false, error: 'permis' });
    expect(gas.lock.vegades).toBe(0);
    expect(gas.escriptures.n).toBe(0);
    expect(foto()).toBe(f);
  });
  it('un editor no pot escriure en un arbre que no és seu; un editor sense nom no pot escriure', () => {
    expect(gas.post({ codi: MARIA, arbre: 'bb', revisio: 0, ops: [{ tipus: 'elimina', entitat: 'persona', id: 'A1' }] })).toMatchObject({ ok: false, error: 'permis' });
    expect(ed('ed-sense-nom', 0, { tipus: 'editaPersona', id: 'A1', camps: { noms: 'x' } })).toMatchObject({ ok: false, error: 'config' });
  });
  it('codi incorrecte a doPost: compta com a intent fallit', () => {
    expect(ed('dolent', 0, { tipus: 'editaPersona', id: 'A1', camps: {} })).toMatchObject({ ok: false, error: 'codi' });
    expect(gas.esperes).toEqual([700]);
    expect(gas.post('no és json')).toMatchObject({ ok: false, error: 'peticio' });
  });
});

describe('operacions', () => {
  beforeEach(() => nou());
  it('editar una persona: cel·les, columnes derivades, Canvis amb qui, quan, valor antic i nou, i revisió', () => {
    const r = ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { noms: 'Quim', naix_data: 'ABT 1929', naix_lloc: 'Caldes de Montbui (Vallès Oriental)', difunt: true } });
    expect(r).toMatchObject({ ok: true, op: 'o1', revisio: 1, avisos: [], altres: [] });
    expect(fila('Persones', 'A1')).toMatchObject({ noms: 'Quim', naix_data: 'ABT 1929', naix_any: 1929, naix_qual: 'ABT', naix_precisio: 'any', difunt: true });
    expect(revisio()).toBe(1);
    const cs = canvis();
    expect(cs.map((c) => [c.id, c.usuari, c.entitat, c.id_entitat, c.camp, c.valor_antic, c.valor_nou, c.estat, c.categoria])).toEqual([
      ['o1.1', 'Xavi', 'persona', 'A1', 'noms', 'Avi', 'Quim', 'aplicada', 'edicio'],
      ['o1.2', 'Xavi', 'persona', 'A1', 'naix_data', 1930, 'ABT 1929', 'aplicada', 'edicio'].map((x) => (x === 1930 ? '1930' : x)),
      ['o1.3', 'Xavi', 'persona', 'A1', 'naix_lloc', null, 'Caldes de Montbui (Vallès Oriental)', 'aplicada', 'edicio'],
      ['o1.4', 'Xavi', 'persona', 'A1', 'difunt', 'FALSE', 'TRUE', 'aplicada', 'edicio'],
    ]);
    expect(cs[0].data_hora).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(JSON.parse(String(cs[0].context))).toEqual({ op: 'o1', rev: 1, tipus: 'editaPersona' });
    // el visor ho llegeix bé
    expect(model().persones.A1).toMatchObject({ noms: 'Quim', naixement: { date: 'ABT 1929', year: 1929, place: 'Caldes de Montbui (Vallès Oriental)' }, defuncio: { isDead: true } });
  });
  it('un any escrit com a text es queda text (format @), no es converteix en número', () => {
    ed(XAVI, 0, { tipus: 'editaPersona', id: 'A2', camps: { naix_data: '1931', cognom2: '1234' } });
    expect(fila('Persones', 'A2')).toMatchObject({ naix_data: '1931', cognom2: '1234', naix_any: 1931 });
  });
  it('un canvi que no canvia res no fa cap operació', () => {
    expect(ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { noms: 'Avi' } })).toMatchObject({ ok: true, op: '', revisio: 0, canvis: [] });
    expect(canvis()).toHaveLength(0);
  });
  it('crear una família en una sola operació (referències $), amb ids nous únics', () => {
    const r = ed(
      XAVI, 0,
      { tipus: 'creaPersona', nou: 'pare', camps: { noms: 'Nou', sexe: 'M', naix_data: '1 Mar 1995' } },
      { tipus: 'creaPersona', nou: 'filla', camps: { noms: 'Petita', sexe: 'F', naix_data: '2020' } },
      { tipus: 'creaUnio', nou: 'u', parella: ['A9', '$pare'], camps: { tipus: 'parella' } },
      { tipus: 'afegeixFill', unio: '$u', fill: '$filla' },
    );
    expect(r).toMatchObject({ ok: true, op: 'o1', ids: { pare: 'P1', filla: 'P2', u: 'U1' } });
    expect(new Set(canvis().map((c) => JSON.parse(String(c.context)).op))).toEqual(new Set(['o1'])); // un sol id d'operació
    const t = model();
    expect(t.unions.U1).toMatchObject({ parella: ['A9', 'P1'], fills: ['P2'], tipus: 'parella' });
    expect(t.persones.P1).toMatchObject({ noms: 'Nou', naixement: { date: '1 Mar 1995' } });
    // una altra persona: P3 (el número segueix)
    expect(ed(XAVI, 1, { tipus: 'creaPersona', camps: { noms: 'Una altra' } })).toMatchObject({ ok: true, ids: { P3: 'P3' } });
  });
  it('posar i treure parella i fills', () => {
    const u = ed(XAVI, 0, { tipus: 'creaUnio', parella: ['A7'] }).ids.U1;
    expect(ed(XAVI, 1, { tipus: 'posaParella', unio: u, persona: 'A3' })).toMatchObject({ ok: true });
    expect(model().unions.U1.parella).toEqual(['A7', 'A3']);
    expect(ed(XAVI, 2, { tipus: 'treuParella', unio: u, persona: 'A7' })).toMatchObject({ ok: true });
    expect(model().unions.U1.parella).toEqual(['A3']);
    expect(ed(XAVI, 3, { tipus: 'treuFill', unio: 'AU3', fill: 'A9' })).toMatchObject({ ok: true });
    expect(model().unions.AU3.fills).toEqual(['A8']);
    const fillsAa = () => fulls.Fills.filter((r) => r[0] === 'aa').length;
    expect(fillsAa()).toBe(5); // cap fila esborrada
    expect(ed(XAVI, 4, { tipus: 'afegeixFill', unio: 'AU3', fill: 'A9' })).toMatchObject({ ok: true }); // reactiva la mateixa fila
    expect(fillsAa()).toBe(5);
    expect(model().unions.AU3.fills).toEqual(['A8', 'A9']);
  });
  it('eliminar és una marca: la persona desapareix del mapa, la fila es queda, i es pot recuperar', () => {
    const r = ed(XAVI, 0, { tipus: 'elimina', entitat: 'persona', id: 'A9' });
    expect(r.ok).toBe(true);
    expect(r.avisos[0]).toMatch(/desapareix/);
    expect(fulls.Persones.filter((r) => r[0] === 'aa')).toHaveLength(9);
    expect(fila('Persones', 'A9').eliminada).toBe(true);
    const t = model();
    expect(t.persones.A9).toBeUndefined();
    expect(t.unions.AU3.fills).toEqual(['A8']);
    expect(readFull(fulls).avisos).toEqual([]);
    expect(ed(XAVI, 1, { tipus: 'elimina', entitat: 'persona', id: 'A9' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed(XAVI, 1, { tipus: 'editaPersona', id: 'A9', camps: { noms: 'x' } })).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed(XAVI, 1, { tipus: 'recupera', entitat: 'persona', id: 'A9' })).toMatchObject({ ok: true });
    expect(model().unions.AU3.fills).toEqual(['A8', 'A9']);
    // eliminar una unió
    expect(ed(XAVI, 2, { tipus: 'elimina', entitat: 'unio', id: 'AU2' })).toMatchObject({ ok: true });
    expect(model().unions.AU2).toBeUndefined();
    expect(readFull(fulls).avisos).toEqual([]);
  });
  it('fixar posició i desar decisions del motor', () => {
    expect(ed(XAVI, 0, { tipus: 'fixaPosicio', disposicio: 'D2', element: 'persona', id: 'A1', x: 10, y: 150 })).toMatchObject({ ok: true });
    expect(ed(XAVI, 1, { tipus: 'fixaPosicio', disposicio: 'D2', element: 'persona', id: 'A1', x: 30, y: 150 })).toMatchObject({ ok: true, canvis: [{ camp: 'x', valor_antic: '10', valor_nou: '30' }] });
    expect(readFull(fulls).layouts[0].layout.persones.A1).toEqual({ x: 30, y: 150 });
    const valor = JSON.stringify({ versio: 'D2-120x56-v1', girades: ['AU1'], costats: {} });
    expect(ed(XAVI, 2, { tipus: 'desaDecisions', valor })).toMatchObject({ ok: true });
    expect(readFull(fulls).config['motor.aa.decisions']).toBe(valor);
    expect(gas.get({ codi: XAVI }).fulls.Config.some((r: Cell[]) => r[0] === 'motor.aa.decisions')).toBe(true);
    expect(ed(XAVI, 3, { tipus: 'desaDecisions', valor: '{"versio":1}' })).toMatchObject({ ok: false, error: 'validacio' });
  });
});

describe('validacions', () => {
  beforeEach(() => nou());
  const falla = (...ops: unknown[]) => {
    const f = foto();
    const r = ed(XAVI, 0, ...ops);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/validacio|peticio/) });
    expect(foto()).toBe(f); // res escrit
    return r.missatge as string;
  };
  it('no es pot ser fill i pare de la mateixa persona (ni crear cicles)', () => {
    expect(falla({ tipus: 'afegeixFill', unio: 'AU3', fill: 'A5' })).toMatch(/fill i pare/);
    expect(falla({ tipus: 'afegeixFill', unio: 'AU3', fill: 'A1' })).toMatch(/descendent/); // l'avi, fill del seu nét
    expect(falla({ tipus: 'posaParella', unio: 'AU1', persona: 'A3' })).toMatch(/ja té dues/);
    const u = ed(XAVI, 0, { tipus: 'creaUnio', parella: ['A8'] }).ids.U1; // o1
    expect(ed(XAVI, 1, { tipus: 'afegeixFill', unio: u, fill: 'A1' })).toMatchObject({ ok: false, error: 'validacio' }); // l'avi, fill del nét
    expect(ed(XAVI, 1, { tipus: 'afegeixFill', unio: u, fill: 'A9' })).toMatchObject({ ok: true }); // o2: la germana, filla de A8 (estrany, però no és un cicle)
    expect(ed(XAVI, 2, { tipus: 'posaParella', unio: u, persona: 'A9' })).toMatchObject({ ok: false, error: 'validacio', missatge: expect.stringMatching(/fill de la mateixa/) });
    // una unió sense parella amb A5 de fill: A8 (fill d'A5) no en pot ser el pare
    expect(ed(XAVI, 2, { tipus: 'creaUnio' }, { tipus: 'afegeixFill', unio: '$w', fill: 'A5' })).toMatchObject({ ok: false, error: 'peticio' }); // $w sense «nou»
    const w2 = ed(XAVI, 2, { tipus: 'creaUnio', nou: 'w' }, { tipus: 'afegeixFill', unio: '$w', fill: 'A5' });
    expect(w2).toMatchObject({ ok: true });
    expect(ed(XAVI, 3, { tipus: 'posaParella', unio: w2.ids.w, persona: 'A8' })).toMatchObject({ ok: false, error: 'validacio', missatge: expect.stringMatching(/descendent/) });
    expect(ed(XAVI, 3, { tipus: 'creaUnio', parella: ['A8', 'A8'] })).toMatchObject({ ok: false, error: 'validacio' });
  });
  it('ids únics, encara que la persona estigui eliminada', () => {
    expect(falla({ tipus: 'creaPersona', id: 'A1', camps: {} })).toMatch(/Ja hi ha/);
    ed(XAVI, 0, { tipus: 'elimina', entitat: 'persona', id: 'A9' });
    expect(ed(XAVI, 1, { tipus: 'creaPersona', id: 'A9', camps: {} })).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed(XAVI, 1, { tipus: 'creaPersona', id: 'a b', camps: {} })).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed(XAVI, 1, { tipus: 'creaPersona', id: 'X1', camps: {} }, { tipus: 'creaPersona', id: 'X1', camps: {} })).toMatchObject({ ok: false, error: 'validacio' });
  });
  it('tot o res: si una operació falla, les anteriors de la mateixa petició no s\'escriuen', () => {
    falla({ tipus: 'editaPersona', id: 'A1', camps: { noms: 'Canviat' } }, { tipus: 'afegeixFill', unio: 'AU3', fill: 'A5' });
  });
  it('camps i valors incorrectes', () => {
    falla({ tipus: 'editaPersona', id: 'A1', camps: { naix_any: 1900 } }); // derivada: no editable
    falla({ tipus: 'editaPersona', id: 'A1', camps: { sexe: 'X' } });
    falla({ tipus: 'editaPersona', id: 'A1', camps: { notes: '=IMPORTXML("http://x")' } });
    falla({ tipus: 'editaPersona', id: 'A1', camps: { difunt: 'sí' } });
    falla({ tipus: 'editaPersona', id: 'NO', camps: { noms: 'x' } });
    falla({ tipus: 'editaUnio', id: 'AU1', camps: { tipus: 'casament' } });
    falla({ tipus: 'esborraTot' });
    expect(ed(XAVI, 5, { tipus: 'editaPersona', id: 'A1', camps: { noms: 'x' } })).toMatchObject({ ok: false, error: 'peticio' }); // revisió futura
    expect(gas.post({ codi: XAVI, arbre: 'aa', ops: [{ tipus: 'editaPersona', id: 'A1', camps: { noms: 'x' } }] })).toMatchObject({ ok: false, error: 'peticio' }); // sense revisió
  });
  it('dates impossibles i incoherents: avís, però es desa', () => {
    const r = ed(XAVI, 0,
      { tipus: 'editaPersona', id: 'A8', camps: { naix_data: '30 Feb 1990', mort_data: '1980' } },
      { tipus: 'editaPersona', id: 'A9', camps: { naix_data: '2999', naix_lloc: 'Lloc inventat' } },
      { tipus: 'editaPersona', id: 'A6', camps: { naix_data: 'BET 1890 AND 1880' } },
      { tipus: 'editaPersona', id: 'A5', camps: { naix_data: '1985' } },
      { tipus: 'editaPersona', id: 'A7', camps: { naix_data: 'cap al 1900' } },
    );
    expect(r.ok).toBe(true);
    const a = r.avisos.join('\n');
    expect(a).toMatch(/30 Feb no existeix el 1990/);
    expect(a).toMatch(/mor \(1980\) abans de néixer \(1990\)/);
    expect(a).toMatch(/2999 és al futur/);
    expect(a).toMatch(/«Lloc inventat» no és a la pestanya Llocs/);
    expect(a).toMatch(/entre 1890 i 1880/);
    expect(a).toMatch(/Pare Prat \(A5\) tenia 5 anys quan va néixer/);
    expect(a).toMatch(/«cap al 1900» no és una data GEDCOM/);
    expect(a).toMatch(/Tia Prat \(A7\) neix 30 anys abans que Avi Prat \(A1\)/);
    expect(fila('Persones', 'A8').naix_data).toBe('30 Feb 1990');
  });
});

describe('revisió i conflictes', () => {
  beforeEach(() => nou());
  it('revisió vella i les mateixes files: conflicte amb el que ha canviat, i res escrit', () => {
    expect(ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { notes: 'del Xavi' } })).toMatchObject({ ok: true, revisio: 1 });
    const f = foto();
    const r = ed(MARIA, 0, { tipus: 'editaPersona', id: 'A1', camps: { cognom1: 'Puig' } });
    expect(r).toMatchObject({ ok: false, error: 'conflicte', revisio: 1, canvis: [{ op: 'o1', usuari: 'Xavi', entitat: 'persona', id_entitat: 'A1', camp: 'notes', valor_nou: 'del Xavi' }] });
    expect(r.missatge).toMatch(/Xavi \(o1, persona A1 · notes\)/);
    expect(foto()).toBe(f);
    // amb la revisió al dia, sí
    expect(ed(MARIA, 1, { tipus: 'editaPersona', id: 'A1', camps: { cognom1: 'Puig' } })).toMatchObject({ ok: true, revisio: 2, altres: [] });
  });
  it('revisió vella però altres files: s\'aplica i diu què ha canviat mentrestant', () => {
    ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { notes: 'del Xavi' } });
    const r = ed(MARIA, 0, { tipus: 'editaPersona', id: 'A2', camps: { notes: 'de la Maria' } });
    expect(r).toMatchObject({ ok: true, revisio: 2, altres: [{ op: 'o1', usuari: 'Xavi', id_entitat: 'A1' }] });
  });
  it('fill nou a una unió que un altre ha editat: és una altra fila (Fills), no hi ha conflicte', () => {
    ed(XAVI, 0, { tipus: 'editaUnio', id: 'AU3', camps: { notes: 'x' } });
    expect(ed(MARIA, 0, { tipus: 'creaPersona', nou: 'n', camps: {} }, { tipus: 'afegeixFill', unio: 'AU3', fill: '$n' })).toMatchObject({ ok: true });
  });
  it('els meus propis canvis no em fan conflicte (dos aparells del mateix usuari amb la mateixa revisió)', () => {
    ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { notes: 'tauleta' } });
    expect(ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { cognom1: 'ordinador' } })).toMatchObject({ ok: true });
  });
  it('concurrència: si una altra execució té el bloqueig, «ocupat» i res escrit; després es pot desar', () => {
    gas.lock.ocupat = true;
    const f = foto();
    expect(ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { notes: 'x' } })).toMatchObject({ ok: false, error: 'ocupat' });
    expect(foto()).toBe(f);
    gas.lock.ocupat = false;
    expect(ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { notes: 'x' } })).toMatchObject({ ok: true });
    expect(gas.lock.agafat).toBe(false);
  });
  it('concurrència: el bloqueig s\'allibera també quan l\'operació falla o peta', () => {
    ed(XAVI, 0, { tipus: 'afegeixFill', unio: 'AU3', fill: 'A5' });
    expect(gas.lock.agafat).toBe(false);
    const persones = fulls.Persones;
    delete (fulls as Record<string, unknown>).Persones;
    expect(ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { notes: 'x' } })).toMatchObject({ ok: false, error: 'config' });
    expect(gas.lock.agafat).toBe(false);
    fulls.Persones = persones;
  });
  it('concurrència: deu escriptures seguides de dos usuaris en files diferents, amb la revisió de la càrrega', () => {
    for (let i = 0; i < 10; i++) {
      const codi = i % 2 ? MARIA : XAVI;
      expect(ed(codi, 0, { tipus: 'editaPersona', id: `A${i % 2 ? 2 : 1}`, camps: { notes: `n${i}` } })).toMatchObject({ ok: true, revisio: i + 1 });
    }
    expect(revisio()).toBe(10);
    expect(new Set(canvis().map((c) => c.id)).size).toBe(10);
  });
});

describe('desfer', () => {
  beforeEach(() => nou());
  it('l\'última operació de cada usuari («darrera»)', () => {
    ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { noms: 'Quim', naix_data: '1929' } });
    ed(MARIA, 1, { tipus: 'editaPersona', id: 'A2', camps: { noms: 'Rosa' } });
    const r = desfes(XAVI, 'darrera');
    expect(r).toMatchObject({ ok: true, op: 'o3', revisio: 3 });
    expect(fila('Persones', 'A1')).toMatchObject({ noms: 'Avi', naix_data: '1930', naix_any: 1930 });
    expect(fila('Persones', 'A2').noms).toBe('Rosa');
    expect(canvis().filter((c) => c.estat === 'desfeta').map((c) => c.id)).toEqual(['o1.1', 'o1.2']);
    expect(canvis().filter((c) => c.categoria === 'desfer').map((c) => [c.camp, c.valor_antic, c.valor_nou])).toEqual([['naix_data', '1929', '1930'], ['noms', 'Quim', 'Avi']]);
    expect(JSON.parse(String(canvis().at(-1)!.context))).toMatchObject({ tipus: 'desfes', desfa: 'o1' });
    // ja no en queda cap del Xavi per desfer, i no es pot desfer dues vegades
    expect(desfes(XAVI, 'darrera')).toMatchObject({ ok: false, error: 'validacio' });
    expect(desfes(XAVI, 'o1')).toMatchObject({ ok: false, error: 'validacio' });
    expect(desfes(MARIA, 'darrera')).toMatchObject({ ok: true });
  });
  it('qualsevol altra operació, si no té conflictes', () => {
    ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { notes: 'a' } }); // o1
    ed(XAVI, 1, { tipus: 'editaPersona', id: 'A2', camps: { notes: 'b' } }); // o2
    ed(MARIA, 2, { tipus: 'editaPersona', id: 'A1', camps: { notes: 'c' } }); // o3: toca el mateix que o1
    const f = foto();
    const r = desfes(XAVI, 'o1');
    expect(r).toMatchObject({ ok: false, error: 'conflicte', canvis: [{ op: 'o3', usuari: 'Maria' }] });
    expect(r.missatge).toMatch(/ja no val «a» sinó «c»/);
    expect(foto()).toBe(f);
    expect(desfes(MARIA, 'o2')).toMatchObject({ ok: true }); // la Maria pot desfer una del Xavi sense conflicte
    expect(fila('Persones', 'A2').notes).toBeNull();
    // si es desfà primer o3, llavors o1 ja es pot desfer
    expect(desfes(MARIA, 'o3')).toMatchObject({ ok: true });
    expect(desfes(XAVI, 'o1')).toMatchObject({ ok: true });
    expect(fila('Persones', 'A1').notes).toBeNull();
  });
  it('desfer una creació la marca com a eliminada, i el full torna a ser el d\'abans per al visor', () => {
    const abans = model();
    const r = ed(XAVI, 0,
      { tipus: 'creaPersona', nou: 'a', camps: { noms: 'Nova' } },
      { tipus: 'creaUnio', nou: 'u', parella: ['A8', '$a'] },
      { tipus: 'creaPersona', nou: 'f', camps: { noms: 'Filla nova' } },
      { tipus: 'afegeixFill', unio: '$u', fill: '$f' },
    );
    expect(desfes(XAVI, r.op)).toMatchObject({ ok: true });
    expect(model()).toEqual(abans);
    expect(fulls.Persones.filter((r) => r[0] === 'aa')).toHaveLength(11); // les files hi són, marcades
    // i desfer el desfer ho recupera
    expect(desfes(XAVI, 'o2')).toMatchObject({ ok: true });
    expect(model().unions.U1).toMatchObject({ parella: ['A8', 'P1'], fills: ['P2'] });
  });
  it('no es pot desfer una creació si després algú ha tocat el que es va crear', () => {
    const r = ed(XAVI, 0, { tipus: 'creaPersona', camps: { noms: 'Nova' } });
    ed(MARIA, 1, { tipus: 'editaPersona', id: 'P1', camps: { notes: 'hola' } });
    expect(desfes(XAVI, r.op)).toMatchObject({ ok: false, error: 'conflicte' });
  });
  it('desfer posicions i decisions', () => {
    ed(XAVI, 0, { tipus: 'fixaPosicio', disposicio: 'D2', element: 'unio', id: 'AU1', x: 1, y: 2 });
    ed(XAVI, 1, { tipus: 'desaDecisions', valor: JSON.stringify({ versio: 'v', girades: [], costats: {} }) });
    expect(desfes(XAVI, 'darrera')).toMatchObject({ ok: true });
    expect(readFull(fulls).config['motor.aa.decisions']).toBe('');
    expect(desfes(XAVI, 'darrera')).toMatchObject({ ok: true });
    expect(readFull(fulls).layouts).toEqual([]);
  });
  it('un lector no pot desfer', () => {
    ed(XAVI, 0, { tipus: 'editaPersona', id: 'A1', camps: { notes: 'a' } });
    expect(desfes('lec-3', 'o1')).toMatchObject({ ok: false, error: 'permis' });
  });
});

describe('navegador: mateix motor sobre la còpia local', () => {
  it('aplicaLocal dona el mateix resultat que l\'Apps Script', () => {
    nou();
    const local = JSON.parse(JSON.stringify(fulls)) as Record<string, Cell[][]>;
    const pet = { codi: XAVI, arbre: 'aa', revisio: 0, ops: [{ tipus: 'creaPersona' as const, nou: 'a', camps: { noms: 'Nova', naix_data: '1999' } }, { tipus: 'afegeixFill' as const, unio: 'AU3', fill: '$a' }] };
    const ara = new Date('2026-12-04T10:00:00Z');
    const rl = aplicaLocal(local, pet, { nom: 'Xavi', arbres: ['aa'], rol: 'editor' }, ara);
    const rs = gas.post(pet);
    expect(rl.ok && rs.ok).toBe(true);
    const sense = (r: typeof rs) => r.canvis.map((c: { data_hora: string }) => ({ ...c, data_hora: '' }));
    expect(sense(rl)).toEqual(sense(rs));
    expect(readFull(local).arbres[0].tree).toEqual(readFull(fulls).arbres[0].tree);
  });
});

describe('còpies de seguretat', () => {
  beforeEach(() => nou());
  it('còpia manual i diària a la carpeta; es conserven les 30 diàries més noves', () => {
    gas.copiaManual();
    for (let i = 0; i < 35; i++) gas.copiaDiaria();
    const copies = gas.drive.carpetes.filter((c) => c.nom === 'Arbre — còpies de seguretat');
    expect(copies).toHaveLength(1); // (l'altra és la de fotos, que crea preparaFull)
    expect(gas.propietats.CARPETA_COPIES).toBe(copies[0].id);
    const vives = gas.drive.fitxers.filter((f) => !f.paperera);
    expect(vives.filter((f) => f.nom.endsWith('(diària)'))).toHaveLength(30);
    expect(vives.filter((f) => f.nom.endsWith('(manual)'))).toHaveLength(1);
    expect(gas.drive.fitxers.filter((f) => f.paperera)).toHaveLength(5);
    // les que van a la paperera són les més antigues
    const diaries = gas.drive.fitxers.filter((f) => f.nom.endsWith('(diària)'));
    expect(diaries.slice(0, 5).every((f) => f.paperera)).toBe(true);
    expect(vives[0].nom).toMatch(/^Dades Arbre — còpia \d{4}-\d\d-\d\d \d\d\.\d\d \(manual\)$/);
  });
  it('l\'activador diari s\'instal·la una sola vegada encara que s\'executi dues', () => {
    gas.instalaCopiaDiaria();
    gas.instalaCopiaDiaria();
    expect(gas.activadors).toEqual([{ funcio: 'copiaDiaria', hora: 3 }]);
  });
});

describe('entorn de proves', () => {
  it('provaEscriptura només corre amb ENTORN = proves, i deixa el full com estava', () => {
    nou();
    expect(() => gas.provaEscriptura()).toThrow(/ENTORN = proves/);
    nou({ ENTORN: 'proves' });
    expect(gas.get({ codi: XAVI }).entorn).toBe('proves');
    const abans = model();
    gas.provaEscriptura();
    expect(gas.logs.at(-1)).toMatch(/^✓ Tot correcte: revisió 0 → 2; notes restaurades/);
    expect(model()).toEqual(abans);
  });
});

const XLSX = new URL('../data/full.xlsx', import.meta.url);
describe.skipIf(!existsSync(XLSX))('amb el full real (data/full.xlsx)', () => {
  it('preparaFull, editar i desfer: el model torna a ser exactament el mateix', async () => {
    const { readXlsx } = await import('../src/node/xlsx');
    const f = readXlsx(readFileSync(XLSX)) as Record<string, Cell[][]>;
    const abans = readFull(f);
    const g = carregaGas(f, { CODIS: JSON.stringify({ k: { nom: 'Prova', arbres: ['fajarnes-rosell', 'torres'], rol: 'editor' } }), FULL_ID: 'x' });
    g.preparaFull();
    const arrel = abans.config['arbre.fajarnes-rosell.arrel'];
    const t0 = Date.now();
    const r = g.post({ codi: 'k', arbre: 'fajarnes-rosell', revisio: 0, ops: [
      { tipus: 'editaPersona', id: arrel, camps: { notes: 'prova', naix_data: 'ABT 1980' } },
      { tipus: 'creaPersona', nou: 'n', camps: { noms: 'Prova' } },
      { tipus: 'creaUnio', nou: 'u', parella: [arrel, '$n'] },
    ] });
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(r).toMatchObject({ ok: true, revisio: 1 });
    expect(readFull(f).arbres[0].tree.persones[arrel].notes).toBe('prova');
    expect(g.post({ codi: 'k', arbre: 'fajarnes-rosell', ops: [{ tipus: 'desfes', op: 'darrera' }] })).toMatchObject({ ok: true });
    const despres = readFull(f);
    expect(despres.arbres).toEqual(abans.arbres);
    expect(despres.avisos.filter((a) => !a.startsWith('Config!valor'))).toEqual(abans.avisos.filter((a) => !a.startsWith('Config!valor')));
  });
});
