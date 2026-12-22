// Sessió 3.2: dates en català, formulari → operacions, llocs nous i la sessió d'escriptura (contra l'Apps Script simulat).
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { gedcomACa, parseDataCa } from '../src/edit/datesCa';
import type { Peticio } from '../src/edit/protocol';
import { canonDate } from '../src/import/common';
import { readFull } from '../src/import/sheet';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaGas, type GasSimulat } from '../src/node/gas';
import type { Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import type { RespostaOk } from '../src/web/api';
import { cercaLlocs, dataPerEditar, llocExacte, operacions, valorsDe } from '../src/web/formulari';
import { Sessio, type Transport } from '../src/web/sessio';

describe('dates en català → GEDCOM', () => {
  const casos: [string, string][] = [
    ['9 de febrer de 1900', '9 Feb 1900'], ['9 febrer 1900', '9 Feb 1900'], ['09/02/1900', '9 Feb 1900'], ['9-2-1900', '9 Feb 1900'], ['1900-02-09', '9 Feb 1900'],
    ['febrer de 1900', 'Feb 1900'], ['2/1900', 'Feb 1900'], ['1900', '1900'], ["l'any 1900", '1900'], ['9 de febrer', '9 Feb'], ["1 d'abril de 1920", '1 Apr 1920'],
    ['1r de maig de 1931', '1 May 1931'], ['3 d’agost', '3 Aug'], ['12 de març de 1899', '12 Mar 1899'], ['12 marc 1899', '12 Mar 1899'], ['Març del 1899', 'Mar 1899'],
    ['cap a 1900', 'ABT 1900'], ['Cap al 1900', 'ABT 1900'], ['vers 1900', 'ABT 1900'], ['aprox. 1900', 'ABT 1900'], ['1900?', 'ABT 1900'], ['cap a l’abril de 1900', 'ABT Apr 1900'],
    ['abans de 1850', 'BEF 1850'], ['abans del 3 de maig de 1850', 'BEF 3 May 1850'], ['després de 1850', 'AFT 1850'], ['entre 1880 i 1890', 'BET 1880 AND 1890'],
    ['entre el gener de 1880 i el març de 1881', 'BET Jan 1880 AND Mar 1881'], ['estimat 1900', 'EST 1900'], ['calculat: 1900', 'CAL 1900'],
    ['de 1936 a 1939', 'FROM 1936 TO 1939'], ['des de 1950', 'FROM 1950'], ['fins al 1950', 'TO 1950'],
    // el text GEDCOM també val
    ['ABT 1900', 'ABT 1900'], ['9 Feb 1900', '9 Feb 1900'], ['bet 1880 and 1890', 'BET 1880 AND 1890'], ['', ''],
  ];
  it.each(casos)('«%s» → %s', (ca, ged) => {
    expect(parseDataCa(ca)).toMatchObject({ ok: true, gedcom: ged });
  });
  it.each(['demà', 'febrer', '9/2/00', '32 de maig de 1900', '9/13/1900', '1880-1890', 'entre 1880', 'cap a', '9', '00'])('«%s» no s’entén i ho diu', (x) => {
    const r = parseDataCa(x);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(5);
  });
  it('anada i tornada', () => {
    for (const g of ['9 Feb 1900', '1 Apr 1920', '11 Aug 1920', 'Oct 1920', '1920', '9 Feb', '1 Oct', 'ABT 1900', 'ABT 1 May 1900', 'ABT Apr 1900', 'BEF 1850', 'BEF 3 May 1850', 'AFT Aug 1850', 'AFT 11 May 1850', 'EST 1900', 'CAL 3 Jan 1900', 'BET 1880 AND 1890', 'BET 1 May 1880 AND 11 Jun 1880', 'BET Apr 1880 AND Oct 1880', 'FROM 1936 TO 1939', 'FROM Apr 1936 TO 1 May 1939', 'FROM 1950', 'TO Aug 1950', 'FROM 11 Oct 1950']) {
      const ca = gedcomACa(g);
      expect(parseDataCa(ca), `${g} → ${ca}`).toMatchObject({ ok: true, gedcom: g });
    }
  });
  it('text que no és GEDCOM: s’ensenya tal com és', () => {
    expect(dataPerEditar('primavera del 36')).toBe('primavera del 36');
    expect(dataPerEditar('1900/01')).toBe('1900/01');
  });
  const dades = ['data/definitiu-net.json', 'data/torres.json'].filter((f) => existsSync(f));
  it.skipIf(!dades.length)('totes les dates de les dades reals van i tornen', () => {
    let n = 0;
    for (const f of dades) {
      const t = JSON.parse(readFileSync(f, 'utf8')) as Tree;
      const totes = [...Object.values(t.persones).flatMap((p) => [p.naixement.date, p.defuncio.date]), ...Object.values(t.unions).map((u) => u.data?.date)];
      for (const d of totes) {
        if (!d) continue;
        const r = parseDataCa(dataPerEditar(d));
        expect(r.ok ? r.gedcom : r.error).toBe(canonDate(d));
        n++;
      }
    }
    expect(n).toBeGreaterThan(300);
  });
});

const P = (id: string, noms: string, sexe: 'M' | 'F', any?: number): Person => ({
  id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: any ? { date: String(any), year: any, sortKey: any * 10000 } : {}, defuncio: {}, notes: '', fonts: [],
});
const CALDES = 'Caldes de Montbui (Vallès Oriental)';
function arbre(): Tree {
  const ps = [P('A5', 'Pare', 'M', 1960), P('A6', 'Mare', 'F', 1962), P('A8', 'Fill', 'M', 1990)];
  const us: Union[] = [{ id: 'AU3', parella: ['A5', 'A6'], fills: ['A8'], tipus: 'matrimoni' }];
  return { id: 'aa', nom: 'Arbre aa', font: { fitxer: 'aa.ged', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}
const CODIS = { x: { nom: 'Xavi', arbres: ['aa'], rol: 'editor' }, m: { nom: 'Maria', arbres: ['aa'], rol: 'editor' }, l: { nom: 'Lectora', arbres: ['aa'], rol: 'lector' } };

let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
beforeEach(() => {
  fulls = buildTabs({ arbres: [{ id: 'aa', arrel: 'A8', tree: arbre() }], layouts: [], llocs: [{ arbre: 'aa', nom: CALDES, nomLocal: 'Caldes de Montbui', ambit: 'Vallès Oriental' }], correccions: [], enllacos: [] }) as unknown as Record<string, Cell[][]>;
  gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'id' });
  gas.preparaFull();
});

/** Un navegador: sessió oberta amb la resposta del doGet i el transport contra l'Apps Script simulat. */
function obre(codi: 'x' | 'm', xarxa: { talla?: 'abans' | 'despres' } = {}) {
  const esdeveniments = { canvis: 0, desfasat: [] as string[][] };
  const t: Transport = {
    envia: async (pet: Peticio) => {
      if (xarxa.talla === 'abans') throw new Error('sense xarxa');
      const r = gas.post(JSON.parse(JSON.stringify(pet)));
      if (xarxa.talla === 'despres') throw new Error('resposta perduda');
      return r;
    },
    revisio: async (des) => gas.get({ codi, arbre: 'aa', nomes: 'revisio', des: String(des) }),
    historial: async (p) => gas.get({ codi, arbre: 'aa', historial: p }),
  };
  const resposta = JSON.parse(JSON.stringify(gas.get({ codi }))) as RespostaOk;
  const s = new Sessio(resposta, codi, t, { canvi: () => esdeveniments.canvis++, desfasat: (u) => esdeveniments.desfasat.push(u) });
  s.esperes = [0, 0];
  return { s, esdeveniments, xarxa };
}
const model = () => readFull(fulls).arbres[0].tree;
type S = ReturnType<typeof obre>['s'];
function edita(s: S, id: string, canvia: (v: ReturnType<typeof valorsDe>) => void, nous: { nomLocal: string; ambit: string }[] = []) {
  const inicial = valorsDe(s.tree, id);
  const ara = structuredClone(inicial);
  canvia(ara);
  return operacions(id, inicial, ara, s.llocs, nous);
}

describe('formulari → operacions', () => {
  it('sense tocar res no hi ha operacions', () => {
    expect(edita(obre('x').s, 'A5', () => {})).toEqual({ ops: [], errors: {} });
  });
  it('només els camps tocats; les dates en GEDCOM; la defunció marca difunt; unions a part', () => {
    const r = edita(obre('x').s, 'A5', (v) => {
      v.mort_data = 'cap a 2020';
      v.mort_lloc = 'caldes de montbui';
      v.unions[0].data = '9 de febrer de 1985';
    });
    expect(r.errors).toEqual({});
    expect(r.ops).toEqual([
      { tipus: 'editaPersona', id: 'A5', camps: { mort_data: 'ABT 2020', mort_lloc: CALDES, difunt: true } },
      { tipus: 'editaUnio', id: 'AU3', camps: { data: '9 Feb 1985' } },
    ]);
  });
  it('una data o un lloc que no s’entenen impedeixen desar', () => {
    const r = edita(obre('x').s, 'A5', (v) => ((v.naix_data = 'fa molt'), (v.naix_lloc = 'Enlloc')));
    expect(Object.keys(r.errors)).toEqual(['naix_data', 'naix_lloc']);
  });
  it('un lloc nou es crea a la mateixa petició, només si es fa servir', () => {
    const r = edita(obre('x').s, 'A5', (v) => (v.naix_lloc = 'Sentmenat (Vallès Occidental)'), [{ nomLocal: 'Sentmenat', ambit: 'Vallès Occidental' }, { nomLocal: 'Sobrant', ambit: 'X' }]);
    expect(r.ops.map((o) => o.tipus)).toEqual(['creaLloc', 'editaPersona']);
  });
  it('cerca de llocs sense accents', () => {
    const llocs = obre('x').s.llocs;
    expect(cercaLlocs(llocs, 'valles')).toHaveLength(1);
    expect(llocExacte(llocs, 'CALDES DE MONTBUI')?.nom).toBe(CALDES);
  });
});

describe('desar', () => {
  it('canvi optimista, confirmació i revisió al dia; es pot encadenar i desfer', async () => {
    const { s, esdeveniments } = obre('x');
    const nous = [{ nomLocal: 'Sentmenat', ambit: 'Vallès Occidental' }];
    const p = s.desa(edita(s, 'A5', (v) => ((v.noms = 'Josep'), (v.naix_lloc = 'Sentmenat (Vallès Occidental)')), nous).ops);
    expect(s.tree.persones.A5.noms).toBe('Josep'); // abans que contesti el servidor
    const r = await p;
    expect(r).toMatchObject({ ok: true, op: 'o1', avisos: [] });
    expect(model().persones.A5.noms).toBe('Josep');
    expect(readFull(fulls).avisos).toEqual([]);
    expect(s.llocs.map((l) => l.nom)).toContain('Sentmenat (Vallès Occidental)');
    expect(s.revisio).toBe(1);
    expect(await s.desa(edita(s, 'A5', (v) => (v.notes = 'nota')).ops)).toMatchObject({ ok: true, op: 'o2' });
    expect(await s.desfes('o2')).toMatchObject({ ok: true, estructura: false });
    expect(await s.desfes('o1')).toMatchObject({ ok: true, estructura: false });
    expect(s.tree.persones.A5.noms).toBe('Pare');
    expect(s.llocs.map((l) => l.nom)).toEqual([CALDES]);
    expect(model().persones.A5.noms).toBe('Pare');
    expect(readFull(fulls).llocs.map((l) => l.nom)).toEqual([CALDES]);
    expect(s.revisio).toBe(4);
    // després de desfer es pot continuar desant, i el lloc eliminat es pot tornar a crear
    expect(await s.desa(edita(s, 'A5', (v) => (v.naix_lloc = 'Sentmenat (Vallès Occidental)'), nous).ops)).toMatchObject({ ok: true });
    expect(readFull(fulls).llocs).toHaveLength(2);
    expect(esdeveniments.desfasat).toEqual([]);
  });
  it('no es pot desfer la creació d’un lloc que ja fa servir algú altre', async () => {
    const a = obre('x');
    await a.s.desa(edita(a.s, 'A5', (v) => (v.naix_lloc = 'Gallifa (Vallès Occidental)'), [{ nomLocal: 'Gallifa', ambit: 'Vallès Occidental' }]).ops);
    const b = obre('m');
    await b.s.desa(edita(b.s, 'A6', (v) => (v.naix_lloc = 'Gallifa (Vallès Occidental)')).ops);
    const abans = JSON.stringify(fulls);
    expect(await a.s.desfes('o1')).toMatchObject({ ok: false, motiu: 'conflicte' });
    expect(JSON.stringify(fulls)).toBe(abans);
  });
  it('conflicte: torna enrere, ho explica i avisa que el full ha canviat', async () => {
    const a = obre('x'), b = obre('m');
    await b.s.desa(edita(b.s, 'A5', (v) => (v.noms = 'Maria hi era')).ops);
    const p = a.s.desa(edita(a.s, 'A5', (v) => (v.notes = 'meva')).ops);
    expect(a.s.tree.persones.A5.notes).toBe('meva');
    const r = await p;
    expect(r).toMatchObject({ ok: false, motiu: 'conflicte' });
    expect(a.s.tree.persones.A5.notes).toBe('');
    expect(a.esdeveniments.desfasat).toEqual([['Maria']]);
    expect(model().persones.A5.notes).toBe('');
  });
  it('si el canvi d’un altre és en una altra fitxa, es desa i s’avisa (i la revisió no avança)', async () => {
    const a = obre('x'), b = obre('m');
    await b.s.desa(edita(b.s, 'A6', (v) => (v.notes = 'b')).ops);
    expect(await a.s.desa(edita(a.s, 'A5', (v) => (v.notes = 'a')).ops)).toMatchObject({ ok: true });
    expect(a.esdeveniments.desfasat).toEqual([['Maria']]);
    expect(a.s.revisio).toBe(0);
    // la fitxa de l'altra continua protegida
    expect(await a.s.desa(edita(a.s, 'A6', (v) => (v.notes = 'trepitjo')).ops)).toMatchObject({ ok: false, motiu: 'conflicte' });
    expect(model().persones.A6.notes).toBe('b');
  });
  it('sense xarxa: marxa enrere; si només s’ha perdut la resposta, el canvi es dona per desat', async () => {
    const { s, xarxa } = obre('x');
    const ops = edita(s, 'A5', (v) => (v.notes = 'n')).ops;
    xarxa.talla = 'abans';
    expect(await s.desa(ops)).toMatchObject({ ok: false, motiu: 'xarxa' });
    expect(s.tree.persones.A5.notes).toBe('');
    xarxa.talla = 'despres';
    expect(await s.desa(ops)).toMatchObject({ ok: true, op: 'o1' });
    expect(model().persones.A5.notes).toBe('n');
    xarxa.talla = undefined;
    expect(await s.desa(ops)).toMatchObject({ ok: true, op: '' });
    expect(fulls.Canvis).toHaveLength(2);
    // i es pot desfer com qualsevol altre
    expect(await s.desfes('o1')).toMatchObject({ ok: true });
  });
  it('una persona nova amb la resposta perduda no es crea dues vegades', async () => {
    const { s, xarxa } = obre('x');
    const n = Object.keys(model().persones).length;
    xarxa.talla = 'despres';
    const r = await s.desa([{ tipus: 'creaPersona', nou: 'p', camps: { noms: 'Nova' } }]);
    expect(r).toMatchObject({ ok: true, op: 'o1', ids: { p: 'P1' } });
    expect(s.tree.persones.P1.noms).toBe('Nova');
    expect(Object.keys(model().persones)).toHaveLength(n + 1);
    expect(s.revisio).toBe(1);
  });
  it('si mentrestant ha escrit algú altre, no es dona per desat: demana de recarregar', async () => {
    const a = obre('x'), b = obre('m');
    await b.s.desa(edita(b.s, 'A6', (v) => (v.notes = 'b')).ops);
    a.xarxa.talla = 'abans';
    const r = await a.s.desa(edita(a.s, 'A5', (v) => (v.notes = 'a')).ops);
    expect(r).toMatchObject({ ok: false, motiu: 'xarxa' });
    expect((r as { missatge: string }).missatge).toMatch(/Recarrega/);
    expect(a.s.tree.persones.A5.notes).toBe('');
  });
});

describe('revisió i historial', () => {
  it('la consulta de revisió avisa un sol cop dels canvis d’altri', async () => {
    const a = obre('x');
    await a.s.comprova();
    expect(a.esdeveniments.desfasat).toEqual([]);
    const b = obre('m');
    await b.s.desa(edita(b.s, 'A6', (v) => (v.notes = 'b')).ops);
    await a.s.comprova();
    await a.s.comprova();
    expect(a.esdeveniments.desfasat).toEqual([['Maria']]);
  });
  it('historial d’una persona: les seves operacions i les de les seves unions; els lectors no', async () => {
    const { s } = obre('x');
    await s.desa(edita(s, 'A5', (v) => (v.unions[0].data = '1985')).ops);
    await s.desa(edita(s, 'A8', (v) => (v.notes = 'fill')).ops);
    await s.desa(edita(s, 'A6', (v) => (v.notes = 'mare')).ops);
    const h = await s.historial('A5');
    expect(h.map((o) => o.op)).toEqual(['o1']); // ni les notes del fill ni les de la parella són de la seva fitxa
    expect(h[0].canvis[0]).toMatchObject({ entitat: 'unio', camp: 'data', valor_nou: '1985' });
    expect(gas.get({ codi: 'l', historial: 'A5' })).toMatchObject({ ok: false, error: 'permis' });
  });
  it('el codi equivocat no veu la revisió', () => {
    expect(gas.get({ codi: 'zzz', nomes: 'revisio' })).toMatchObject({ ok: false, error: 'codi' });
  });
});
