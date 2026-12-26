// Sessió 4.2: professió i causa de la mort, divorci, llocs sense comarca ni província i la finestra d'edició
// (formulari com a dades). Les proves del motor executen apps-script/Codi.gs amb el Google simulat.
import { beforeEach, describe, expect, it } from 'vitest';
import { exportGedcom } from '../src/export/gedcom';
import { importGedcom } from '../src/import/gedcom';
import { readFull } from '../src/import/sheet';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaGas, type GasSimulat } from '../src/node/gas';
import { nomLloc } from '../src/edit/protocol';
import type { Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import { estadistiques } from '../src/stats/estadistiques';
import { KinshipIndex } from '../src/viz/kinship';
import { operacions, parteixLloc, valorsDe } from '../src/web/formulari';
import { textDivorci } from '../src/web/fitxa';
import { completaColumnes } from '../src/web/sessio';
import { aplicaLocal } from '../src/web/api';

const P = (id: string, noms: string, sexe: 'M' | 'F', any?: number): Person => ({
  id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: any ? { date: String(any), year: any, sortKey: any * 10000 } : {}, defuncio: {}, notes: '', fonts: [],
});
function arbre(): Tree {
  const ps = [P('A1', 'Enric', 'M', 1950), P('A2', 'Glòria', 'F', 1952), P('A3', 'Pilar', 'F', 1955), P('A4', 'Marc', 'M', 1980)];
  const us: Union[] = [
    { id: 'AU1', parella: ['A1', 'A2'], fills: ['A4'], tipus: 'matrimoni', data: { date: '1978', year: 1978, sortKey: 19780000 } },
    { id: 'AU2', parella: ['A1', 'A3'], fills: [], tipus: 'matrimoni' },
  ];
  return { id: 'aa', nom: 'Arbre aa', font: { fitxer: 'aa.ged', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}

/** Un full d'abans de la 4.2: sense les columnes noves (les ha d'afegir preparaFull). */
function fullAntic(): Record<string, Cell[][]> {
  const t = buildTabs({ arbres: [{ id: 'aa', arrel: 'A4', tree: arbre() }], layouts: [], llocs: [{ arbre: 'aa', nom: 'Vic (Osona)', nomLocal: 'Vic', ambit: 'Osona' }], correccions: [], enllacos: [] }) as unknown as Record<string, Cell[][]>;
  for (const [tab, cols] of [['Persones', ['professio', 'mort_causa', 'biografia']], ['Unions', ['divorci', 'div_data', 'div_lloc']]] as const)
    for (const c of cols) {
      const k = t[tab][0].indexOf(c);
      for (const r of t[tab]) r.splice(k, 1);
    }
  return t;
}

let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
const CODIS = { ed: { nom: 'Xavi', arbres: ['aa'], rol: 'editor' } };
const rev = () => Number(fulls.Config.find((r) => r[0] === 'revisio')![1]);
const ed = (...ops: unknown[]) => gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops }) as { ok: boolean; op: string; avisos: string[]; error?: string; missatge?: string };
const desfes = (op: string) => gas.post({ codi: 'ed', arbre: 'aa', ops: [{ tipus: 'desfes', op }] });
const model = () => readFull(fulls).arbres[0].tree;
const fila = (tab: string, id: string, clau = 'id') => {
  const t = fulls[tab];
  const k = t[0].indexOf(clau);
  const r = t.find((x) => x[0] === 'aa' && x[k] === id)!;
  return Object.fromEntries(t[0].map((c, i) => [String(c), r[i]]));
};

beforeEach(() => {
  fulls = fullAntic();
  gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'x' });
});

describe('4.2 al full i al motor', () => {
  it('un full antic es llegeix; editar un camp nou sense preparaFull demana executar-lo', () => {
    expect(readFull(fulls).arbres[0].tree.persones.A1.professions).toBeUndefined();
    gas.preparaFull();
    // treu la columna que acaba d'afegir, per simular un full que encara no la té
    const k = fulls.Persones[0].indexOf('professio');
    for (const r of fulls.Persones) r.splice(k, 1);
    const r = ed({ tipus: 'editaPersona', id: 'A1', camps: { professio: 'pagès' } });
    expect(r).toMatchObject({ ok: false, error: 'config' });
    expect(r.missatge).toMatch(/preparaFull/);
  });

  it('preparaFull afegeix les columnes al final, sense tocar les dades', () => {
    const abans = fulls.Persones.map((r) => r.slice());
    const fet = gas.preparaFull() as string[];
    expect(fet).toEqual(expect.arrayContaining([expect.stringMatching(/Persones: columna «professio»/), expect.stringMatching(/Persones: columna «mort_causa»/), expect.stringMatching(/Unions: columna «divorci»/), expect.stringMatching(/Unions: columna «div_lloc»/)]));
    expect(fulls.Persones[0].slice(-4)).toEqual(['eliminada', 'professio', 'mort_causa', 'biografia']);
    expect(fulls.Unions[0].slice(-4)).toEqual(['eliminada', 'divorci', 'div_data', 'div_lloc']);
    for (let i = 1; i < abans.length; i++) expect(fulls.Persones[i].slice(0, abans[i].length)).toEqual(abans[i]);
    expect(gas.preparaFull()).toEqual([]);
  });

  it('professió i causa de la mort: es desen, surten a Canvis, a la fitxa i es desfan', () => {
    gas.preparaFull();
    const r = ed({ tipus: 'editaPersona', id: 'A1', camps: { professio: 'pagès ;teixidor\nboter', mort_causa: 'Pulmonia', mort_data: '2020' } });
    expect(r).toMatchObject({ ok: true });
    expect(fila('Persones', 'A1')).toMatchObject({ professio: 'pagès; teixidor; boter', mort_causa: 'Pulmonia' });
    expect(model().persones.A1).toMatchObject({ professions: ['pagès', 'teixidor', 'boter'], defuncio: { causa: 'Pulmonia' } });
    const canvis = fulls.Canvis.filter((x) => x[6] === 'professio' || x[6] === 'mort_causa');
    expect(canvis.length).toBe(2);
    expect(desfes(r.op)).toMatchObject({ ok: true });
    expect(model().persones.A1.professions).toBeUndefined();
    expect(model().persones.A1.defuncio.causa).toBeUndefined();
    // una persona nova amb professió
    expect(ed({ tipus: 'creaPersona', nou: 'p', camps: { noms: 'Nou', professio: 'mestre' } })).toMatchObject({ ok: true });
    expect(Object.values(model().persones).find((p) => p.noms === 'Nou')?.professions).toEqual(['mestre']);
  });

  it('divorci: sí/no, data i lloc; avís si és abans de la unió; es veu al model i es desfà', () => {
    gas.preparaFull();
    const r = ed({ tipus: 'editaUnio', id: 'AU1', camps: { divorci: true, div_data: '1985', div_lloc: 'Vic (Osona)' } });
    expect(r).toMatchObject({ ok: true, avisos: [] });
    expect(fila('Unions', 'AU1')).toMatchObject({ divorci: true, div_data: '1985', div_lloc: 'Vic (Osona)' });
    expect(model().unions.AU1.divorci).toMatchObject({ date: '1985', year: 1985, place: 'Vic (Osona)' });
    expect(ed({ tipus: 'editaUnio', id: 'AU1', camps: { div_data: '1970' } }).avisos).toContain('El divorci (1970) és anterior a la unió (1978).');
    expect(ed({ tipus: 'editaUnio', id: 'AU1', camps: { divorci: 'sí' } })).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed({ tipus: 'editaUnio', id: 'AU1', camps: { div_lloc: 'Lloc inventat' } }).avisos).toContain('El lloc «Lloc inventat» no és a la pestanya Llocs.');
    expect(desfes(r.op)).toMatchObject({ ok: false, error: 'conflicte' }); // la data i el lloc s'han tornat a canviar
    // una unió nova ja divorciada
    expect(ed({ tipus: 'creaUnio', nou: 'u', parella: ['A2', 'A3'], camps: { divorci: true } })).toMatchObject({ ok: true });
    expect(Object.values(model().unions).filter((u) => u.divorci).length).toBe(2);
  });

  it('llocs: només el nom n’hi ha prou; amb país; validacions; desfer', () => {
    gas.preparaFull();
    const r = ed({ tipus: 'creaLloc', nom_local: 'Massanes' });
    expect(r).toMatchObject({ ok: true });
    expect(fila('Llocs', 'Massanes', 'nom')).toMatchObject({ nom_local: 'Massanes', comarca_o_provincia: null });
    expect(ed({ tipus: 'creaLloc', nom_local: 'Lió', pais: 'França' })).toMatchObject({ ok: true });
    expect(fila('Llocs', 'Lió (França)', 'nom')).toMatchObject({ pais: 'França' });
    expect(ed({ tipus: 'creaLloc', nom_local: 'Tolosa', ambit: 'Alta Garona', pais: 'França' })).toMatchObject({ ok: true });
    expect(readFull(fulls).llocs.map((l) => l.nom)).toEqual(expect.arrayContaining(['Massanes', 'Lió (França)', 'Tolosa (Alta Garona, França)']));
    expect(ed({ tipus: 'creaLloc', nom_local: '' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed({ tipus: 'creaLloc', nom_local: 'Vic (Osona)' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed({ tipus: 'creaLloc', nom_local: 'Vic', ambit: 'Osona, Catalunya' })).toMatchObject({ ok: false, error: 'validacio' });
    // usat i desfet en una sola petició (com fa el formulari)
    const u = ed({ tipus: 'creaLloc', nom_local: 'Buenos Aires', pais: 'Argentina' }, { tipus: 'editaPersona', id: 'A3', camps: { naix_lloc: 'Buenos Aires (Argentina)' } });
    expect(u.avisos).toEqual([]);
    expect(desfes(u.op)).toMatchObject({ ok: true });
    expect(readFull(fulls).llocs.map((l) => l.nom)).not.toContain('Buenos Aires (Argentina)');
    expect(nomLloc('Vic', 'Osona')).toBe('Vic (Osona)');
  });
});

describe('4.2 al visor (sense DOM)', () => {
  const t = () => {
    const a = arbre();
    a.unions.AU1.divorci = { date: '1985', year: 1985 };
    a.persones.A1.professions = ['pagès'];
    return a;
  };
  it('formulari: professió, causa (marca difunt), divorci (una data el marca) i lloc nou amb país', () => {
    const v = valorsDe(t(), 'A1');
    expect(v).toMatchObject({ professio: 'pagès', mort_causa: '' });
    expect(v.unions[0]).toMatchObject({ divorci: true, div_data: '1985', div_lloc: '' });
    const ara = structuredClone(v);
    ara.professio = 'pagès;  boter';
    ara.mort_causa = 'Accident';
    ara.unions[1].div_data = 'cap a 1999';
    ara.unions[1].div_lloc = 'Lió (França)';
    const r = operacions('A1', v, ara, [{ nom: 'Vic (Osona)', nomLocal: 'Vic', ambit: 'Osona' }], [{ nomLocal: 'Lió', ambit: '', pais: 'França' }]);
    expect(r.errors).toEqual({});
    expect(r.ops).toEqual([
      { tipus: 'creaLloc', nom_local: 'Lió', pais: 'França' },
      { tipus: 'editaPersona', id: 'A1', camps: { mort_causa: 'Accident', professio: 'pagès; boter', difunt: true } },
      { tipus: 'editaUnio', id: 'AU2', camps: { div_data: 'ABT 1999', div_lloc: 'Lió (França)', divorci: true } },
    ]);
  });
  it('una còpia de l’aparell d’abans de preparaFull: el navegador hi afegeix les columnes i pot assajar', () => {
    const f = fullAntic();
    gas = carregaGas(f, { CODIS: JSON.stringify(CODIS), FULL_ID: 'x' });
    gas.preparaFull();
    const vella = fullAntic();
    vella.Config = f.Config.map((r) => [...r]);
    const pet = { codi: 'ed', arbre: 'aa', revisio: 0, ops: [{ tipus: 'editaPersona' as const, id: 'A1', camps: { professio: 'pagès' } }] };
    const acces = { nom: 'Xavi', arbres: ['aa'], rol: 'editor' as const };
    expect(aplicaLocal(structuredClone(vella), pet, acces)).toMatchObject({ ok: false, error: 'config' });
    completaColumnes(vella);
    expect(vella.Persones[0].slice(-3)).toEqual(['professio', 'mort_causa', 'biografia']);
    expect(aplicaLocal(vella, pet, acces)).toMatchObject({ ok: true });
  });
  it('parteix el text d’un lloc nou', () => {
    expect(parteixLloc('Lió (França)', ['França'])).toEqual({ nomLocal: 'Lió', ambit: '', pais: 'França' });
    expect(parteixLloc('Tolosa (Alta Garona, França)')).toEqual({ nomLocal: 'Tolosa', ambit: 'Alta Garona', pais: 'França' });
    expect(parteixLloc('Vic (Osona)')).toEqual({ nomLocal: 'Vic', ambit: 'Osona' });
    expect(parteixLloc('Massanes')).toEqual({ nomLocal: 'Massanes', ambit: '' });
  });
  it('fitxa: «Divorciats el 1985»', () => {
    expect(textDivorci({ date: '1985' })).toBe('Divorciats el 1985');
    expect(textDivorci({ date: '3 May 1985', place: 'Vic (Osona)' })).toBe('Divorciats el 3 de maig de 1985 · Vic (Osona)');
    expect(textDivorci({ date: 'ABT 1985' })).toBe('Divorciats cap a 1985');
    expect(textDivorci({})).toBe('Divorciats');
  });
  it('parentiu: exparella només si totes les unions entre tots dos són de divorciats', () => {
    const k = new KinshipIndex({
      persones: [{ id: 'A1', s: 'M', u: ['AU1', 'AU2'] }, { id: 'A2', s: 'F', u: ['AU1'] }, { id: 'A3', s: 'F', u: ['AU2'] }],
      unions: [{ id: 'AU1', p: ['A1', 'A2'], f: [], dv: 1 }, { id: 'AU2', p: ['A1', 'A3'], f: [] }],
    });
    expect(k.parentiu('A1', 'A2').nom).toBe('exparella');
    expect(k.parentiu('A2', 'A1').nom).toBe('exparella');
    expect(k.parentiu('A1', 'A3').nom).toBe('muller');
  });
  it('estadístiques: professions més freqüents; causes de la mort', () => {
    const a = t();
    a.persones.A2.professions = ['Pagès', 'modista'];
    a.persones.A3.professions = ['modista'];
    a.persones.A2.defuncio = { causa: 'tifus' };
    const gen = { A1: 0, A2: 0, A3: 0, A4: 1 };
    const s = estadistiques({ tree: a, gen, arrel: 'A4' });
    expect(s.professions.map(({ nom, n }) => ({ nom, n }))).toEqual([{ nom: 'modista', n: 2 }, { nom: 'pagès', n: 2 }]);
    expect(s.ambProfessio).toBe(3);
    expect(s.causes).toEqual([{ nom: 'tifus', n: 1, ids: ['A2'] }]);
    for (const id of ['A1', 'A3', 'A4']) a.persones[id].defuncio = { causa: 'Tifus' };
    a.persones.A1.defuncio = { causa: 'tifus' };
    const extra = { ...a, persones: { ...a.persones, A5: { ...P('A5', 'X', 'M'), defuncio: { causa: 'Accident' } } } };
    const s2 = estadistiques({ tree: extra, gen: { ...gen, A5: 1 }, arrel: 'A4' });
    expect(s2.causes[0]).toMatchObject({ nom: 'tifus', n: 4 });
  });
  it('GEDCOM d’anada i tornada amb els camps nous', () => {
    const a = t();
    a.persones.A2.defuncio = { isDead: true, causa: 'Tifus' };
    a.unions.AU1.divorci = { date: '1985', year: 1985, sortKey: 19850000, place: 'Vic (Osona)' };
    const r = importGedcom(new TextEncoder().encode(exportGedcom(a)), { id: 'aa', nom: 'x', fitxer: 'x', layoutNom: 'G' });
    expect(r.tree.persones.A1.professions).toEqual(['pagès']);
    expect(r.tree.persones.A2.defuncio).toEqual({ isDead: true, causa: 'Tifus' });
    expect(r.tree.unions.AU1.divorci).toEqual({ date: '1985', year: 1985, sortKey: 19850000, place: 'Vic (Osona)' });
  });
});
