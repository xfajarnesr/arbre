// Sessió 4.7: adreces (cases on ha viscut), notes múltiples i 3 + 3 fotos. Motor i Apps Script amb el Codi.gs de
// debò (preparaFull, operacions, desfer, llocs, migraNotes), lectura, GEDCOM (RESI, NOTE amb _TITOL) i sessió.
import { beforeEach, describe, expect, it } from 'vitest';
import { diffTrees } from '../src/analysis/compare';
import { exportGedcom, periodeGedcom } from '../src/export/gedcom';
import { importGedcom } from '../src/import/gedcom';
import { readFull } from '../src/import/sheet';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaGas, type GasSimulat } from '../src/node/gas';
import { llegeixQuan, textQuan } from '../src/sheet/llistes';
import { COLUMNS, type Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import { Sessio, completaColumnes, type Transport } from '../src/web/sessio';
import { completaBuides, NOTA_ANTIGA, operacions, senseBuides, valorsDe } from '../src/web/formulari';
import type { RespostaOk } from '../src/web/api';

const CALDES = 'Caldes de Montbui (Vallès Oriental)';
const CALDES2 = 'Caldas de Montbuy';
const VIC = 'Vic (Osona)';

const P = (id: string, noms: string, sexe: 'M' | 'F', extra: Partial<Person> = {}): Person => ({
  id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: {}, defuncio: {}, notes: '', fonts: [], ...extra,
});
function arbreA(): Tree {
  const ps = [
    P('A1', 'Enric', 'M', { naixement: { date: '1900', year: 1900, sortKey: 19000000, place: CALDES }, defuncio: { date: '1970', year: 1970, sortKey: 19700000, isDead: true }, notes: 'Nascut a Caldes' }),
    P('A2', 'Glòria', 'F', { notes: 'Molt treballadora.\nCosia per a fora.' }),
    P('A3', 'Marc', 'M', { naixement: { place: VIC } }),
  ];
  const us: Union[] = [{ id: 'AU1', parella: ['A1', 'A2'], fills: ['A3'], tipus: 'matrimoni' }];
  return { id: 'aa', nom: 'Arbre aa', font: { fitxer: 'aa.ged', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}
function arbreB(): Tree {
  const ps = [P('B1', 'Marc', 'M', { notes: 'Còpia: no s’ha de migrar' }), P('B2', 'Laia', 'F')];
  return { id: 'bb', nom: 'Arbre bb', font: { fitxer: 'bb.ged', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: {}, ordre: ps.map((p) => p.id) };
}
function fullAntic(): Record<string, Cell[][]> {
  return buildTabs({
    arbres: [{ id: 'aa', arrel: 'A3', tree: arbreA() }, { id: 'bb', arrel: 'B2', tree: arbreB() }],
    layouts: [],
    llocs: [
      { arbre: 'aa', nom: CALDES, nomLocal: 'Caldes de Montbui', ambit: 'Vallès Oriental', lat: 41.63, lon: 2.17 },
      { arbre: 'aa', nom: CALDES2, nomLocal: 'Caldas de Montbuy' },
      { arbre: 'aa', nom: VIC, nomLocal: 'Vic', ambit: 'Osona' },
      { arbre: 'bb', nom: VIC, nomLocal: 'Vic', ambit: 'Osona' },
    ],
    correccions: [],
    enllacos: [{ id: 'g1', propietari: 'aa', membres: { aa: 'A3', bb: 'B1' } }],
  }) as unknown as Record<string, Cell[][]>;
}

let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
const CODIS = { ed: { nom: 'Xavi', arbres: ['aa', 'bb'], rol: 'editor' }, lec: { nom: 'Lector', arbres: ['aa'], rol: 'lector' } };
const rev = () => Number(fulls.Config.find((r) => r[0] === 'revisio')![1]);
type R = { ok: boolean; op: string; avisos: string[]; error?: string; missatge?: string; ids: Record<string, string>; canvis: { entitat: string; id_entitat: string; camp: string }[] };
const ed = (ops: unknown[], arbre = 'aa') => gas.post({ codi: 'ed', arbre, revisio: rev(), ops }) as R;
const desfes = (op: string, arbre = 'aa') => gas.post({ codi: 'ed', arbre, ops: [{ tipus: 'desfes', op }] }) as R;
const files = (tab: string) => fulls[tab].slice(1).map((r) => Object.fromEntries(fulls[tab][0].map((c, i) => [String(c), r[i] ?? null])));
const fila = (tab: string, id: string, arbre = 'aa') => files(tab).find((r) => r.arbre === arbre && r.id === id)!;
const persona = (id: string) => fila('Persones', id);
const JPEG = '/9j/4AAQSkZJRgABAQ==';
const MINI = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

beforeEach(() => {
  fulls = fullAntic();
  gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'x' });
  gas.preparaFull();
});

describe('4.7 preparaFull', () => {
  it('crea Adreces i Notes, i afegeix «tipus» i «quan» al final de Fotos; és idempotent', () => {
    expect(fulls.Adreces[0]).toEqual(COLUMNS.Adreces.map((c) => c.nom));
    expect(fulls.Notes[0]).toEqual(COLUMNS.Notes.map((c) => c.nom));
    expect(fulls.Fotos[0].slice(-2)).toEqual(['tipus', 'quan']);
    expect(gas.preparaFull()).toEqual([]);
  });
  it('un full d’abans (sense Fotos «tipus»): preparaFull les hi posa sense tocar les files', () => {
    const f2 = fullAntic();
    const g2 = carregaGas(f2, { CODIS: JSON.stringify(CODIS), FULL_ID: 'x' });
    // Fotos d'abans de la 4.7 (sense tipus ni quan), amb una fila
    f2.Fotos = [COLUMNS.Fotos.filter((c) => !['tipus', 'quan'].includes(c.nom)).map((c) => c.nom)];
    f2.Fotos.push(['aa', 'F1', 'A3', 'x', true, null, null, 'Xavi', '2026-01-01', 600, 1200, null, 'v', MINI, false]);
    const abans = JSON.stringify(f2.Fotos[1]);
    const fet = g2.preparaFull() as string[];
    expect(fet).toEqual(expect.arrayContaining(['Pestanya «Adreces» creada', 'Pestanya «Notes» creada', 'Fotos: columna «tipus» afegida (columna 16)', 'Fotos: columna «quan» afegida (columna 17)']));
    expect(JSON.stringify(f2.Fotos[1].slice(0, 15))).toBe(abans);
  });
});

describe('4.7 adreces al motor', () => {
  it('crear, editar, eliminar, recuperar i desfer; ordre per persona; a Canvis i a l’historial', () => {
    const r1 = ed([{ tipus: 'creaAdreca', nou: 'a', persona: 'A1', camps: { lloc: CALDES, carrer: 'c/ Major, 3', des_de: '1925', fins_a: '1950', nota: 'Casa dels avis' } }]);
    expect(r1).toMatchObject({ ok: true, ids: { a: 'A1' } });
    const r2 = ed([{ tipus: 'creaAdreca', persona: 'A1', camps: { lloc: VIC, des_de: '1950' } }]);
    expect(fila('Adreces', 'A1')).toMatchObject({ persona: 'A1', ordre: 1, lloc: CALDES, carrer: 'c/ Major, 3', des_de: '1925', fins_a: '1950', nota: 'Casa dels avis', eliminada: false });
    expect(fila('Adreces', 'A2')).toMatchObject({ persona: 'A1', ordre: 2, lloc: VIC, carrer: null });
    const r3 = ed([{ tipus: 'editaAdreca', id: 'A2', camps: { carrer: 'Pl. Major 1', fins_a: '1970' } }]);
    expect(r3.canvis.map((c) => `${c.entitat} ${c.id_entitat} ${c.camp}`)).toEqual(['adreca A2 carrer', 'adreca A2 fins_a']);
    const r4 = ed([{ tipus: 'elimina', entitat: 'adreca', id: 'A1' }]);
    expect(fila('Adreces', 'A1').eliminada).toBe(true);
    expect(readFull(fulls).arbres[0].tree.persones.A1.adreces).toEqual([{ lloc: VIC, carrer: 'Pl. Major 1', desDe: '1950', finsA: '1970' }]);
    expect(desfes(r4.op)).toMatchObject({ ok: true });
    expect(ed([{ tipus: 'recupera', entitat: 'adreca', id: 'A1' }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(desfes(r3.op)).toMatchObject({ ok: true });
    expect(fila('Adreces', 'A2')).toMatchObject({ carrer: null, fins_a: null });
    const h = gas.get({ codi: 'ed', arbre: 'aa', historial: 'A1' });
    expect(h.operacions.map((o: { op: string }) => o.op)).toEqual(expect.arrayContaining([r1.op, r2.op, r3.op, r4.op]));
    expect(desfes(r1.op)).toMatchObject({ ok: true });
    expect(fila('Adreces', 'A1').eliminada).toBe(true);
    // revisió: una adreça compta com la seva persona
    expect(gas.get({ codi: 'ed', arbre: 'aa', nomes: 'revisio', des: String(rev() - 1) }).persones).toEqual(['aa/A1']);
  });

  it('validacions i avisos', () => {
    expect(ed([{ tipus: 'creaAdreca', persona: 'A1', camps: {} }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed([{ tipus: 'creaAdreca', persona: 'A1', camps: { lloc: '  ' } }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed([{ tipus: 'creaAdreca', persona: 'A9', camps: { lloc: VIC } }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed([{ tipus: 'creaAdreca', persona: 'A1', camps: { pis: '2n' } }])).toMatchObject({ ok: false, error: 'peticio' });
    expect(ed([{ tipus: 'creaAdreca', persona: 'A1', camps: { carrer: '=HYPERLINK()' } }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(gas.post({ codi: 'lec', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'creaAdreca', persona: 'A1', camps: { lloc: VIC } }] })).toMatchObject({ ok: false, error: 'permis' });
    const r = ed([{ tipus: 'creaAdreca', persona: 'A1', camps: { lloc: 'Sabadell', des_de: '1890', fins_a: '1880' } }]);
    expect(r.ok).toBe(true);
    expect(r.avisos.join(' | ')).toMatch(/Sabadell» no és a la pestanya Llocs/);
    expect(r.avisos.join(' | ')).toMatch(/«fins a» \(1880\) és abans de «des de» \(1890\)/);
    expect(r.avisos.join(' | ')).toMatch(/abans de néixer \(1900\)/);
    expect(ed([{ tipus: 'creaAdreca', persona: 'A1', camps: { des_de: '1980' } }]).avisos.join(' ')).toMatch(/després de morir \(1970\)/);
    // buidar-la del tot no: s'ha d'eliminar
    expect(ed([{ tipus: 'editaAdreca', id: 'A2', camps: { des_de: null } }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed([{ tipus: 'editaAdreca', id: 'A9', camps: { carrer: 'x' } }])).toMatchObject({ ok: false, error: 'validacio' });
  });

  it('reanomenar un lloc i fusionar-ne dos mouen les adreces (també les eliminades); desfer ho torna', () => {
    ed([{ tipus: 'creaAdreca', persona: 'A2', camps: { lloc: CALDES2, carrer: 'Raval, 5' } }]);
    ed([{ tipus: 'creaAdreca', persona: 'A3', camps: { lloc: CALDES2 } }]);
    ed([{ tipus: 'elimina', entitat: 'adreca', id: 'A2' }]);
    const f = ed([{ tipus: 'fusionaLlocs', queda: CALDES, elimina: CALDES2 }]);
    expect(f.canvis.filter((c) => c.entitat === 'adreca').map((c) => c.id_entitat)).toEqual(['A1', 'A2']);
    expect([fila('Adreces', 'A1').lloc, fila('Adreces', 'A2').lloc]).toEqual([CALDES, CALDES]);
    expect(desfes(f.op)).toMatchObject({ ok: true });
    expect([fila('Adreces', 'A1').lloc, fila('Adreces', 'A2').lloc]).toEqual([CALDES2, CALDES2]);
    const r = ed([{ tipus: 'editaLloc', nom: CALDES2, camps: { nom_local: 'Caldes de Montbui', comarca_o_provincia: 'Vallès Or.' } }]);
    expect(r.ok).toBe(true);
    expect(fila('Adreces', 'A1').lloc).toBe('Caldes de Montbui (Vallès Or.)');
    expect(desfes(r.op)).toMatchObject({ ok: true });
    expect(fila('Adreces', 'A1').lloc).toBe(CALDES2);
  });

  it('desfer la creació d’un lloc que ja fa servir una adreça: conflicte', () => {
    const c = ed([{ tipus: 'creaLloc', nom_local: 'Moià', ambit: 'Moianès' }]);
    ed([{ tipus: 'creaAdreca', persona: 'A1', camps: { lloc: 'Moià (Moianès)' } }]);
    expect(desfes(c.op)).toMatchObject({ ok: false, error: 'conflicte' });
  });

  it('persones compartides: s’editen a la fitxa canònica; la resposta de l’altre arbre porta les adreces, les notes i els llocs', () => {
    expect(ed([{ tipus: 'creaAdreca', persona: 'B1', camps: { lloc: VIC } }], 'bb')).toMatchObject({ ok: false, error: 'validacio' });
    ed([{ tipus: 'creaAdreca', persona: 'A3', camps: { lloc: CALDES2, carrer: 'Raval, 5' } }]);
    ed([{ tipus: 'creaNota', persona: 'A3', camps: { titol: 'Servei militar', text: 'A Melilla' } }]);
    const b = gas.get({ codi: 'ed', arbre: 'bb' }) as RespostaOk;
    const tree = readFull(b.fulls, { canoniques: true }).arbres.find((a) => a.id === 'bb')!.tree;
    expect(tree.persones.B1.adreces).toEqual([{ lloc: CALDES2, carrer: 'Raval, 5' }]);
    expect(tree.persones.B1.notesLlista).toEqual([{ titol: 'Servei militar', text: 'A Melilla' }]);
    expect(readFull(b.fulls).avisos.filter((a) => /Llocs/.test(a))).toEqual([]);
    const s = sessio(b);
    expect(s.adrecesDe('B1')).toMatchObject([{ id: 'aa:A1', forana: { arbre: 'aa', id: 'A1' }, lloc: CALDES2 }]);
  });
});

describe('4.7 notes al motor', () => {
  it('crear amb títol opcional, editar, eliminar; passar la nota d’abans a la pestanya en una sola operació (i desfer-ho)', () => {
    const r1 = ed([{ tipus: 'creaNota', persona: 'A3', camps: { titol: 'Ofici', text: 'Fuster a Vic' } }]);
    expect(fila('Notes', 'N1')).toMatchObject({ persona: 'A3', ordre: 1, titol: 'Ofici', text: 'Fuster a Vic' });
    expect(ed([{ tipus: 'creaNota', persona: 'A3', camps: { text: '' } }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed([{ tipus: 'creaNota', persona: 'A3', camps: { titol: 'Dues\nlínies', text: 'x' } }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed([{ tipus: 'editaNota', id: 'N1', camps: { titol: null } }])).toMatchObject({ ok: true });
    expect(fila('Notes', 'N1').titol).toBe(null);
    // La nota d'abans de Glòria (A2) passa a la pestanya Notes
    const m = ed([
      { tipus: 'creaNota', nou: 'n', persona: 'A2', camps: { text: 'Molt treballadora.\nCosia per a fora.' } },
      { tipus: 'editaPersona', id: 'A2', camps: { notes: null } },
    ]);
    expect(m.ok).toBe(true);
    expect(persona('A2').notes).toBe(null);
    expect(readFull(fulls).arbres[0].tree.persones.A2).toMatchObject({ notes: '', notesLlista: [{ text: 'Molt treballadora.\nCosia per a fora.' }] });
    expect(desfes(m.op)).toMatchObject({ ok: true });
    expect(persona('A2').notes).toBe('Molt treballadora.\nCosia per a fora.');
    expect(readFull(fulls).arbres[0].tree.persones.A2.notesLlista).toBeUndefined();
    expect(desfes(r1.op)).toMatchObject({ ok: false, error: 'conflicte' }); // la nota s'ha editat després
  });

  it('migraNotes passa totes les notes d’abans (no les de còpies de persones compartides) i desfesMigracioNotes ho torna', () => {
    const abans = JSON.stringify(fulls.Persones);
    const fet = gas.migraNotes() as string[];
    expect(fet[0]).toMatch(/aa: 2 notes passades/);
    expect(fet.join(' ')).toMatch(/1 notes de còpies/);
    expect(files('Notes').map((n) => [n.arbre, n.persona, n.text, n.titol])).toEqual([
      ['aa', 'A1', 'Nascut a Caldes', null],
      ['aa', 'A2', 'Molt treballadora.\nCosia per a fora.', null],
    ]);
    expect([persona('A1').notes, persona('A2').notes, fila('Persones', 'B1', 'bb').notes]).toEqual([null, null, 'Còpia: no s’ha de migrar']);
    expect(JSON.parse(gas.propietats.NOTES_OPS)).toHaveLength(1);
    expect(files('Canvis').at(-1)).toMatchObject({ usuari: 'migraNotes' });
    expect(gas.migraNotes()).toEqual([expect.stringMatching(/1 notes de còpies/)]);
    const d = gas.desfesMigracioNotes() as string[];
    expect(d[0]).toMatch(/desfeta/);
    const net = (t: Cell[][]) => JSON.stringify(t.map((r) => r.map((c) => (c === '' ? null : c))));
    expect(net(fulls.Persones)).toBe(net(JSON.parse(abans)));
    expect(files('Notes').every((n) => n.eliminada === true)).toBe(true);
    expect(gas.propietats.NOTES_OPS).toBeUndefined();
  });
});

describe('4.7 GEDCOM: RESI i NOTE amb _TITOL', () => {
  it('model → GEDCOM → model, sense diferències', () => {
    ed([{ tipus: 'creaAdreca', persona: 'A1', camps: { lloc: CALDES, carrer: 'c/ Major, 3', des_de: '9 Feb 1925', fins_a: 'ABT 1950', nota: 'Casa dels avis\namb hort' } }]);
    ed([{ tipus: 'creaAdreca', persona: 'A1', camps: { lloc: VIC, fins_a: '1970' } }]);
    ed([{ tipus: 'creaAdreca', persona: 'A3', camps: { carrer: 'Rambla, 1' } }]);
    ed([{ tipus: 'creaNota', persona: 'A1', camps: { titol: 'Guerra', text: 'Va anar al front\nel 1938' } }]);
    ed([{ tipus: 'creaNota', persona: 'A1', camps: { text: 'Sense títol' } }]);
    const tree = readFull(fulls).arbres[0].tree;
    const ged = exportGedcom(tree);
    expect(ged).toContain('1 RESI\n2 DATE FROM 9 FEB 1925 TO ABT 1950\n2 PLAC Caldes de Montbui (Vallès Oriental)\n2 ADDR c/ Major, 3\n2 NOTE Casa dels avis\n3 CONT amb hort\n');
    expect(ged).toContain('1 RESI\n2 DATE TO 1970\n2 PLAC Vic (Osona)\n');
    expect(ged).toContain('1 NOTE Nascut a Caldes\n1 NOTE Va anar al front\n2 CONT el 1938\n2 _TITOL Guerra\n1 NOTE Sense títol\n2 _TITOL\n');
    const r = importGedcom(new TextEncoder().encode(ged), { id: 'aa', nom: 'x', fitxer: 'x', layoutNom: 'G' });
    expect(diffTrees(tree, r.tree)).toEqual({ nomesA: [], nomesB: [], camps: [] });
    expect(r.avisos).toEqual([]);
  });
  it('un GEDCOM d’un altre programa: RESI amb una sola data, ADDR amb CITY i NOTE sense _TITOL', () => {
    const r = importGedcom(new TextEncoder().encode('0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME A /B/\n1 RESI\n2 DATE 1950\n2 ADDR\n3 ADR1 Carrer Nou 2\n3 CITY Vic\n1 NOTE Una\n1 NOTE Dues\n0 TRLR\n'), { id: 'x', nom: 'x', fitxer: 'x', layoutNom: 'G' });
    expect(r.tree.persones.I1).toMatchObject({ notes: 'Una\nDues', adreces: [{ desDe: '1950', carrer: 'Carrer Nou 2, Vic' }] });
    expect(r.tree.persones.I1.notesLlista).toBeUndefined();
    expect(periodeGedcom('abt 1950', undefined)).toBe('FROM ABT 1950');
  });
});

describe('4.7 sessió del visor i edat de les fotos', () => {
  it('completaColumnes crea Adreces i Notes buides en una còpia d’abans; usosLlocs compta les adreces', () => {
    const r1 = ed([{ tipus: 'creaAdreca', persona: 'A2', camps: { lloc: CALDES2 } }]);
    expect(r1.ok).toBe(true);
    const resp = gas.get({ codi: 'ed', arbre: 'aa' }) as RespostaOk;
    const s = sessio(resp);
    expect(s.usosLlocs().get(CALDES2)).toMatchObject({ adreces: 1, naixements: 0 });
    expect(s.usosLlocs().get(CALDES2)!.persones).toEqual(new Set(['A2']));
    expect(s.adrecesDe('A2').map((a) => a.id)).toEqual(['A1']);
    expect(s.personaAdreca('A1')).toBe('A2');
    const vella = structuredClone(resp.fulls);
    delete (vella as Record<string, unknown>).Adreces;
    delete (vella as Record<string, unknown>).Notes;
    completaColumnes(vella);
    expect(vella.Adreces).toEqual([COLUMNS.Adreces.map((c) => c.nom)]);
    expect(vella.Notes).toEqual([COLUMNS.Notes.map((c) => c.nom)]);
  });
  it('llegeixQuan i textQuan: «12 anys», «1955», «c. 1960», text lliure', () => {
    expect(llegeixQuan('12 anys', 1950)).toEqual({ edat: 12, any: 1962, aprox: false });
    expect(llegeixQuan('1955', 1932)).toEqual({ any: 1955, edat: 23, aprox: false });
    expect(llegeixQuan('c. 1960')).toEqual({ any: 1960, aprox: true });
    expect(llegeixQuan('de petit')).toBeNull();
    expect(textQuan('12 anys', 1950)).toBe('12 anys · ~1962');
    expect(textQuan('1955', 1932)).toBe('1955 · ~23 anys');
    expect(textQuan('de petit')).toBe('de petit');
    expect(textQuan('7')).toBe('7 anys');
  });
  it('pujaFoto amb format i quan; editaFoto de «quan»', () => {
    const r = ed([{ tipus: 'pujaFoto', persona: 'A3', imatge: JPEG, miniatura: MINI, mini_v: 'v1', amplada: 16, alcada: 16, format: 'cos', quan: '30 anys' }]);
    expect(r.ok).toBe(true);
    expect(fila('Fotos', 'F1')).toMatchObject({ tipus: 'cos', quan: '30 anys', principal: false });
    expect(ed([{ tipus: 'pujaFoto', persona: 'A3', imatge: JPEG, miniatura: MINI, mini_v: 'v1', amplada: 16, alcada: 16, format: 'gran' }])).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed([{ tipus: 'editaFoto', id: 'F1', camps: { quan: 'x'.repeat(41) } }])).toMatchObject({ ok: false, error: 'validacio' });
  });
});

describe('4.7 formulari: targetes d’adreces i notes', () => {
  const llocs = [{ nom: CALDES, nomLocal: 'Caldes de Montbui', ambit: 'Vallès Oriental' }, { nom: VIC, nomLocal: 'Vic', ambit: 'Osona' }];
  it('sempre hi ha una targeta buida al final; la nota d’abans és la primera; sense canvis, cap operació', () => {
    const t = arbreA();
    const v = valorsDe(t, 'A1', { adreces: [{ id: 'A4', persona: 'A1', ordre: 1, lloc: VIC, carrer: '', desDe: '1950', finsA: '', nota: '' }], notes: [{ id: 'N2', persona: 'A1', ordre: 1, titol: 'Guerra', text: 'Front' }] });
    expect(v.adreces.map((a) => a.id)).toEqual(['A4', '']);
    expect(v.notesLl.map((n) => n.id)).toEqual([NOTA_ANTIGA, 'N2', '']);
    expect(operacions('A1', v, structuredClone(v), llocs).ops).toEqual([]);
    const ara = structuredClone(v);
    ara.adreces[1].lloc = 'Caldes de Montbui';
    expect(completaBuides(ara)).toEqual({ adreca: true, nota: false });
    expect(ara.adreces).toHaveLength(3);
    expect(JSON.stringify(senseBuides(ara))).not.toBe(JSON.stringify(senseBuides(v)));
  });
  it('crear, editar, treure; dates en català; lloc desconegut = error; la nota d’abans passa a la pestanya', () => {
    const t = arbreA();
    const v = valorsDe(t, 'A1', { adreces: [{ id: 'A4', persona: 'A1', ordre: 1, lloc: VIC, carrer: '', desDe: '1950', finsA: '', nota: '' }], notes: [{ id: 'N2', persona: 'A1', ordre: 1, titol: 'Guerra', text: 'Front' }] });
    const ara = structuredClone(v);
    Object.assign(ara.adreces[1], { lloc: 'caldes de montbui (vallès oriental)', carrer: 'c/ Major, 3', des_de: 'cap a 1925', fins_a: 'maig de 1950' });
    ara.adreces[0].carrer = 'Pl. Major 1';
    ara.notesLl[0].titol = 'Naixement';
    ara.notesLl[1].treta = true;
    Object.assign(ara.notesLl[2], { text: 'Nova' });
    const r = operacions('A1', v, ara, llocs);
    expect(r.errors).toEqual({});
    expect(r.ops).toEqual([
      { tipus: 'editaPersona', id: 'A1', camps: { notes: '' } },
      { tipus: 'editaAdreca', id: 'A4', camps: { carrer: 'Pl. Major 1' } },
      { tipus: 'creaAdreca', persona: 'A1', camps: { lloc: CALDES, carrer: 'c/ Major, 3', des_de: 'ABT 1925', fins_a: 'May 1950' } },
      { tipus: 'creaNota', persona: 'A1', camps: { titol: 'Naixement', text: 'Nascut a Caldes' } },
      { tipus: 'elimina', entitat: 'nota', id: 'N2' },
      { tipus: 'creaNota', persona: 'A1', camps: { text: 'Nova' } },
    ]);
    ara.adreces[1].lloc = 'Sabadell';
    ara.adreces[1].des_de = 'ahir';
    expect(Object.keys(operacions('A1', v, ara, llocs).errors)).toEqual(['adr.1.lloc', 'adr.1.des_de']);
    // treure la nota d'abans: només es buida la columna
    const b = structuredClone(v);
    b.notesLl[0].treta = true;
    expect(operacions('A1', v, b, llocs).ops).toEqual([{ tipus: 'editaPersona', id: 'A1', camps: { notes: '' } }]);
    // buidar una adreça que existeix = treure-la
    const c = structuredClone(v);
    Object.assign(c.adreces[0], { lloc: '', des_de: '' });
    expect(operacions('A1', v, c, llocs).ops).toEqual([{ tipus: 'elimina', entitat: 'adreca', id: 'A4' }]);
  });
});

function sessio(r: RespostaOk): Sessio {
  const t: Transport = { envia: async () => ({ ok: false, error: 'intern', missatge: '' }), revisio: async () => ({ ok: true, revisio: 0, usuaris: [] }), historial: async () => ({ ok: true, operacions: [] }) };
  return new Sessio(r, 'ed', t, { canvi() {}, desfasat() {} });
}
