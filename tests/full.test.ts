// Anada i tornada del full i del GEDCOM. Les proves sintètiques cobreixen els casos límit; les reals fan servir data/ (ignorada per git).
import { describe, expect, it } from 'vitest';
import { diffTrees } from '../src/analysis/compare';
import { dataGedcom, exportGedcom } from '../src/export/gedcom';
import { canonDate } from '../src/import/common';
import { importGedcom } from '../src/import/gedcom';
import { readFull } from '../src/import/sheet';
import { carregaEntrada, disponible } from '../src/node/full';
import { readXlsx, writeXlsx } from '../src/node/xlsx';
import type { Person, Tree, Union } from '../src/model/types';
import { comparaFull } from '../src/sheet/compare';
import { control, fnv } from '../src/sheet/control';
import { dateCells } from '../src/sheet/dates';
import { COLUMNS, TABS } from '../src/sheet/schema';
import { buildTabs, type FullInput } from '../src/sheet/toSheet';
import { parseDate } from '../src/import/common';
import { resolve } from 'node:path';

const persona = (id: string, extra: Partial<Person> = {}): Person => ({
  id, noms: 'Nom', cognom1: 'Cognom', cognom2: '', sexe: 'U', naixement: {}, defuncio: {}, notes: '', fonts: [], ...extra,
});
const ev = (date: string, place?: string) => ({ ...parseDate(date), ...(place ? { place } : {}) });

function arbreProva(): Tree {
  const persones: Record<string, Person> = {};
  const add = (p: Person) => (persones[p.id] = p);
  add(persona('P1', { noms: 'Joan', cognom1: 'Prat', cognom2: 'Serra', sexe: 'M', naixement: ev('10 Mar 1951', 'Osca (Aragó)'), notes: 'Correu a@b.cat; línia 1\nlínia 2', professions: ['pagès', 'teixidor de seda'] }));
  add(persona('P2', { noms: 'Núria', cognom1: 'Vila', cognom2: 'Ferrer', sexe: 'F', naixement: ev('Aug 1973'), defuncio: { ...ev('3 Feb 2020'), isDead: true, causa: 'Pulmonia' } }));
  add(persona('P3', { noms: '', cognom1: '', cognom2: 'Segon', sexe: 'F', naixement: ev('ABT 1900'), defuncio: { isDead: true } }));
  add(persona('P4', { noms: 'Pere', cognom1: 'Sense', cognom2: 'Any', sexe: 'M', naixement: ev('9 Feb'), revisar: ['sense-any', 'data-dubtosa'], fonts: ['Registre civil, llibre 3'] }));
  add(persona('P5', { noms: 'Joan Maria', cognom1: 'De la Torre', cognom2: '', sexe: 'M', naixement: ev('BET 1880 AND 1890'), notes: 'x'.repeat(700) + ' @@ ' + 'y'.repeat(300) }));
  add(persona('P6', { noms: 'Lídia', cognom1: 'Prat', cognom2: 'Vila', sexe: 'F', naixement: ev('1975'), defuncio: { isDead: true, place: 'Girona (Gironès)' } }));
  add(persona('P7', { noms: 'Nen', cognom1: 'Prat', cognom2: 'Vila', sexe: 'M' }));
  add(persona('P8', { noms: 'Nena', cognom1: 'Prat', cognom2: 'Vila', sexe: 'F', naixement: ev('BEF 2001') }));
  const unions: Record<string, Union> = {
    U1: { id: 'U1', parella: ['P1', 'P2'], fills: ['P6', 'P7', 'P8'], tipus: 'matrimoni', subtipus: 'Religious', data: ev('9 Nov 1976', 'Osca (Aragó)'), notes: 'Nota d\'unió', fonts: ['Llibre de família'] },
    U2: { id: 'U2', parella: ['P4', 'P3'], fills: [], tipus: 'matrimoni', divorci: ev('1985', 'Osca (Aragó)') },
    U3: { id: 'U3', parella: ['P5'], fills: ['P4'], tipus: 'parella', divorci: {} },
    U4: { id: 'U4', parella: [], fills: [], tipus: 'desconegut' },
  };
  return { id: 'prova', nom: 'Prova', font: { fitxer: 'prova.gno', format: 'gno' }, persones, unions, ordre: Object.keys(persones) };
}

function entradaProva(): FullInput {
  const tree = arbreProva();
  return {
    arbres: [{ id: 'prova', arrel: 'P6', tree }],
    layouts: [{ disposicio: 'A', arbre: 'prova', layout: { nom: 'A', arbre: 'prova', font: 'a.ged', persones: { P1: { x: 10.5, y: -20 }, P2: { x: 0, y: 3 } }, unions: { U1: { x: 5, y: 5 } } } }],
    llocs: [{ arbre: 'prova', nom: 'Osca (Aragó)', nomLocal: 'Osca', ambit: 'Aragó', nota: 'Nota' }],
    correccions: [{ arbre: 'prova', c: { id: 'C1', tipus: 'persona', objecte: 'P1', camp: 'cognom2', antic: null, nou: 'Serra', motiu: 'prova', font: 'regla', categoria: 'c', estat: 'aplicada', context: { pares: ['A', 'B'] } } }],
    enllacos: [{ id: 'x-1', propietari: 'prova', membres: { prova: 'P1' }, notes: 'Nota' }],
  };
}

describe('dates', () => {
  it('forma canònica i columnes derivades', () => {
    expect(canonDate('10 MAR 1951')).toBe('10 Mar 1951');
    expect(canonDate('(9 Feb)')).toBe('9 Feb');
    expect(canonDate('abt 1900')).toBe('ABT 1900');
    expect(canonDate('BET 1880 and 1890')).toBe('BET 1880 AND 1890');
    expect(dateCells('10 Mar 1951')).toEqual(['10 Mar 1951', 1951, 19510310, 'dia', 'exacta']);
    expect(dateCells('Aug 1973')).toEqual(['Aug 1973', 1973, 19730800, 'mes', 'exacta']);
    expect(dateCells('1959')).toEqual(['1959', 1959, 19590000, 'any', 'exacta']);
    expect(dateCells('ABT 1900')).toEqual(['ABT 1900', 1900, 19000000, 'any', 'ABT']);
    expect(dateCells('9 Feb')).toEqual(['9 Feb', null, null, 'sense_any', 'exacta']);
    expect(dateCells(undefined)).toEqual([null, null, null, null, null]);
  });
  it('GEDCOM: mesos en majúscula i data sense any com a frase', () => {
    expect(dataGedcom('10 Mar 1951')).toBe('10 MAR 1951');
    expect(dataGedcom('abt 1900')).toBe('ABT 1900');
    expect(dataGedcom('9 Feb')).toBe('(9 Feb)');
  });
});

describe('full ⇄ model (sintètic)', () => {
  const input = entradaProva();
  const tabs = buildTabs(input);

  it('totes les pestanyes tenen la capçalera de l\'esquema', () => {
    for (const t of TABS) expect(tabs[t][0]).toEqual(COLUMNS[t].map((c) => c.nom));
  });
  it('model → pestanyes → model, sense diferències', () => {
    expect(comparaFull(input, readFull(tabs as never))).toEqual([]);
  });
  it('model → .xlsx → model, sense diferències (text que sembla número o data no es converteix)', () => {
    const fulls = readXlsx(writeXlsx(tabs));
    expect(Object.keys(fulls)).toEqual([...TABS]);
    expect(comparaFull(input, readFull(fulls))).toEqual([]);
  });
  it('les columnes derivades les ignora la lectura: només compta el text de la data', () => {
    const t = structuredClone(tabs);
    const c = t.Persones[0].indexOf('naix_any');
    t.Persones[1][c] = 1234;
    expect(comparaFull(input, readFull(t as never))).toEqual([]);
  });
  it('lectura per nom de columna: l\'ordre de les columnes no importa i se\'n poden afegir', () => {
    const t = structuredClone(tabs);
    for (const rows of Object.values(t)) rows.forEach((r) => r.reverse());
    t.Persones.forEach((r, i) => r.push(i === 0 ? 'comentari' : 'qualsevol cosa'));
    expect(comparaFull(input, readFull(t as never))).toEqual([]);
  });
  it('avisa d\'un lloc que no és a Llocs i d\'una referència trencada', () => {
    const t = structuredClone(tabs);
    t.Persones[1][t.Persones[0].indexOf('naix_lloc')] = 'Un lloc inventat';
    t.Fills.push(['prova', 'U1', 9, 'NOEXISTEIX', 'biològic']);
    const avisos = readFull(t as never).avisos.join('\n');
    expect(avisos).toMatch(/Un lloc inventat/);
    expect(avisos).toMatch(/NOEXISTEIX/);
  });
  it('falla amb una columna que falta o una versió d\'esquema desconeguda', () => {
    const t = structuredClone(tabs);
    t.Fills[0] = t.Fills[0].filter((c) => c !== 'fill');
    expect(() => readFull(t as never)).toThrow(/fill/);
    const v = structuredClone(tabs);
    v.Config[1][1] = '2';
    expect(() => readFull(v as never)).toThrow(/versió/i);
  });
});

describe('suma de control del full', () => {
  it('és estable i detecta un canvi d\'una sola cel·la de text o de número', () => {
    const tabs = buildTabs(entradaProva());
    const c = control(tabs);
    expect(control(structuredClone(tabs))).toEqual(c);
    expect(c.Persones.files).toBe(8);
    expect(fnv('')).toBe('811c9dc5');
    const t = structuredClone(tabs);
    t.Persones[1][t.Persones[0].indexOf('noms')] = 'Altre';
    expect(control(t).Persones.columnes.noms).not.toBe(c.Persones.columnes.noms);
    t.Posicions[1][t.Posicions[0].indexOf('x')] = null;
    expect(control(t).Posicions.columnes.x).toBe((c.Posicions.columnes.x as number) - 1);
  });
});

describe('GEDCOM 5.5.1 (sintètic)', () => {
  const tree = arbreProva();
  const ged = exportGedcom(tree);
  it('és UTF-8, té capçalera 5.5.1 i cap línia passa dels 255 caràcters', () => {
    expect(ged).toMatch(/^0 HEAD\n1 SOUR ARBRE-GENO/);
    expect(ged).toMatch(/\n2 VERS 5\.5\.1\n/);
    expect(ged).toMatch(/\n1 CHAR UTF-8\n/);
    expect(ged.trimEnd().endsWith('0 TRLR')).toBe(true);
    for (const l of ged.split('\n')) expect(l.length).toBeLessThanOrEqual(255);
  });
  it('4.2: professions (OCCU), causa de la mort (DEAT/CAUS) i divorci (DIV amb DATE i PLAC, o «DIV Y»)', () => {
    expect(ged).toMatch(/\n1 OCCU pagès\n1 OCCU teixidor de seda\n/);
    expect(ged).toMatch(/\n1 DEAT\n2 DATE 3 FEB 2020\n2 CAUS Pulmonia\n/);
    expect(ged).toMatch(/\n1 DIV\n2 DATE 1985\n2 PLAC Osca \(Aragó\)\n/);
    expect(ged).toMatch(/\n1 DIV Y\n/);
    // Un GEDCOM d'un altre programa: diverses professions en una línia, i «DIV N» (no divorciats).
    const r = importGedcom(new TextEncoder().encode('0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME A /B/\n1 OCCU Pagès; Paleta\n1 DEAT\n2 CAUS Tifus\n0 @I2@ INDI\n1 NAME C /D/\n0 @F1@ FAM\n1 HUSB @I1@\n1 WIFE @I2@\n1 DIV N\n0 TRLR\n'), { id: 'x', nom: 'x', fitxer: 'x', layoutNom: 'G' });
    expect(r.tree.persones.I1.professions).toEqual(['Pagès', 'Paleta']);
    expect(r.tree.persones.I1.defuncio).toMatchObject({ causa: 'Tifus', isDead: true });
    expect(r.tree.unions.F1.divorci).toBeUndefined();
  });
  it('no porta etiquetes de GenoPro', () => {
    expect(ged).not.toMatch(/^\d+ (POSITION|PEDIGREELINK|ISDEAD|LAST2|_LAST2|UNIONS|Marriage|GLOBAL|GENOMAP)\b/m);
  });
  it('dates en majúscula, punters sense escapar i «@» del text escapat', () => {
    expect(ged).toMatch(/2 DATE 10 MAR 1951/);
    expect(ged).toMatch(/2 DATE \(9 Feb\)/);
    expect(ged).toMatch(/1 FAMC @U1@/);
    expect(ged).toMatch(/Correu a@@b\.cat/);
  });
  it('model → GEDCOM → model, sense diferències', () => {
    const r = importGedcom(new TextEncoder().encode(ged), { id: 'prova', nom: 'Prova', fitxer: 'x', layoutNom: 'G' });
    const d = diffTrees(tree, r.tree);
    expect(d).toEqual({ nomesA: [], nomesB: [], camps: [] });
    expect(r.tree.ordre).toEqual(tree.ordre);
    expect(r.avisos).toEqual([]);
  });
});

const APP = resolve(import.meta.dirname, '..');
describe.skipIf(!disponible(APP))('dades reals (data/, fora del repositori)', () => {
  // vitest executa el cos dels describe saltats: sense dades no s'ha de llegir res
  if (!disponible(APP)) return void it.skip('sense dades', () => {});
  const input = carregaEntrada(APP);
  it('JSON → full (.xlsx) → JSON, sense diferències ni avisos', () => {
    const fulls = readXlsx(writeXlsx(buildTabs(input)));
    expect(comparaFull(input, readFull(fulls))).toEqual([]);
  });
  it.each(['fajarnes-rosell', 'torres'])('JSON → GEDCOM → JSON, sense diferències: %s', (id) => {
    const a = input.arbres.find((x) => x.id === id)!;
    const r = importGedcom(new TextEncoder().encode(exportGedcom(a.tree)), { id, nom: a.tree.nom, fitxer: 'x', layoutNom: 'G' });
    expect(diffTrees(a.tree, r.tree)).toEqual({ nomesA: [], nomesB: [], camps: [] });
    expect(r.tree.ordre).toEqual(a.tree.ordre);
    expect(r.avisos).toEqual([]);
  });
  it('tots els llocs usats són a la pestanya Llocs', () => {
    expect(readFull(readXlsx(writeXlsx(buildTabs(input)))).avisos).toEqual([]);
  });
});
