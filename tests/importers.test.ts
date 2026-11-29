// Proves petites amb fitxers sintètics: no depenen de les dades reals.
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { importGedcom } from '../src/import/gedcom';
import { importGno } from '../src/import/gno';
import { parseDate, sortByBirth } from '../src/import/common';
import { computeGenerations } from '../src/analysis/generations';
import { diffTrees, diffLayouts } from '../src/analysis/compare';
import type { Person } from '../src/model/types';

const meta = { id: 'prova', nom: 'Prova', fitxer: 'prova', layoutNom: 'P' };

const latin1 = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));

const GED = `0 HEAD
1 CHAR ANSI
0 @I1@ INDI
1 NAME Josep /Bonés/
2 GIVN Josep
2 SURN Bonés
2 LAST2 Serra
1 POSITION 100,200
1 SEX M
1 BIRT
2 DATE 19 Jan 1950
2 PLAC
3 _XREF @place1@
1 NOTE Nascut a
2 CONC  Albelda.
0 @I2@ INDI
1 NAME Eulàlia /Vila/
2 GIVN Eulàlia
2 SURN Vila
2 LAST2 Mas
1 POSITION 185,200
1 SEX F
1 DEAT Y
1 ISDEAD Y
0 @I3@ INDI
1 NAME Èric /Bonés/
2 GIVN Èric
2 SURN Bonés
2 LAST2 Vila
1 POSITION 120,50
1 SEX M
1 BIRT
2 DATE 16 Mar 2015
0 @I4@ INDI
1 NAME ?
1 POSITION 200,50
1 SEX F
0 @F1@ FAM
1 POSITION 140,130
1 RELATION Marriage
1 UNIONS @marr1@
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I4@
1 CHIL @I3@
0 PEDIGREELINK
1 PEDIGREELINK Parent
1 FAMILY @F1@
1 INDIVIDUAL @I1@
0 PEDIGREELINK
1 PEDIGREELINK Parent
1 FAMILY @F1@
1 INDIVIDUAL @I2@
0 PEDIGREELINK
1 PEDIGREELINK Biological
1 FAMILY @F1@
1 INDIVIDUAL @I4@
0 PEDIGREELINK
1 PEDIGREELINK Biological
1 FAMILY @F1@
1 INDIVIDUAL @I3@
0 @marr1@ Marriage
1 TYPE Religious
1 DATE 9 Nov 1974
0 @place1@ PLAC
1 NAME Albelda (Osca)
0 TRLR
`;

const XML = `<?xml version='1.0' encoding='UTF-8'?>
<GenoPro>
<Individuals>
<Individual ID="I1"><Name>Josep Bonés (Serra)<Display>Josep Bonés Serra</Display><First>Josep</First><Last>Bonés</Last><Last2>Serra</Last2></Name>
  <Position BoundaryRect="0,0,0,0">100,200</Position><Gender>M</Gender><Birth><Date>19 Jan 1950</Date><Place>place1</Place></Birth><Comment>Nascut a&#32;Albelda.</Comment></Individual>
<Individual ID="I2"><Name>Eulàlia Vila (Mas)<Display>Eulàlia Vila Mas</Display><First>Eulàlia</First><Last>Vila</Last><Last2>Mas</Last2></Name>
  <Position>185,200</Position><Gender>F</Gender><IsDead>Y</IsDead></Individual>
<Individual ID="I3"><Name>Èric Bonés (Vila)<Display>Èric</Display><First>Èric</First><Last>Bonés</Last><Last2>Vila</Last2></Name>
  <Position>120,50</Position><Gender>M</Gender><Birth><Date>16 Mar 2015</Date></Birth></Individual>
<Individual ID="I4"><Position>200,50</Position><Gender>F</Gender></Individual>
</Individuals>
<Families><Family ID="F1"><Position>140,130<Top><Left>100,130</Left><Right>185,130</Right></Top></Position><Relation>Marriage</Relation><Unions>marr1</Unions></Family></Families>
<Marriages><Marriage ID="marr1"><Date>9 Nov 1974</Date><Type>Religious</Type></Marriage></Marriages>
<PedigreeLinks>
<PedigreeLink PedigreeLink="Parent" Family="F1" Individual="I1"/>
<PedigreeLink PedigreeLink="Parent" Family="F1" Individual="I2"/>
<PedigreeLink PedigreeLink="Biological" Family="F1" Individual="I4"/>
<PedigreeLink PedigreeLink="Biological" Family="F1" Individual="I3"/>
</PedigreeLinks>
<Places><Place ID="place1"><Name>Albelda (Osca)</Name></Place></Places>
</GenoPro>`;

describe('GEDCOM', () => {
  const r = importGedcom(latin1(GED), meta);
  it('llegeix ANSI amb accents i el segon cognom de LAST2', () => {
    expect(r.tree.persones.I2).toMatchObject({ noms: 'Eulàlia', cognom1: 'Vila', cognom2: 'Mas', sexe: 'F' });
    expect(r.tree.persones.I3.noms).toBe('Èric');
  });
  it('resol PLAC per _XREF, CONC i Marriage', () => {
    expect(r.tree.persones.I1.naixement).toMatchObject({ year: 1950, place: 'Albelda (Osca)' });
    expect(r.tree.persones.I1.notes).toBe('Nascut a Albelda.');
    expect(r.tree.unions.F1).toMatchObject({ tipus: 'matrimoni', subtipus: 'Religious', data: { year: 1974 } });
    expect(r.tree.persones.I2.defuncio.isDead).toBe(true);
  });
  it('persona sense nom i fills ordenats per naixement', () => {
    expect(r.tree.persones.I4.noms).toBe('');
    // I4 no té data: conserva el seu lloc (primer) perquè no hi ha cap germà amb data abans
    expect(r.tree.unions.F1.fills).toEqual(['I4', 'I3']);
    expect(r.tree.unions.F1.parella).toEqual(['I1', 'I2']);
  });
  it('POSITION amb y invertida (y cap avall)', () => {
    expect(r.layout.persones.I3).toEqual({ x: 120, y: -50 });
    expect(r.layout.unions.F1).toEqual({ x: 140, y: -130 });
  });
});

describe('.gno', () => {
  const g = importGno(zipSync({ 'Data.xml': strToU8(XML) }), meta);
  const e = importGedcom(latin1(GED), meta);
  it('produeix el mateix model i les mateixes posicions que el GEDCOM', () => {
    expect(diffTrees(e.tree, g.tree).camps).toEqual([]);
    const d = diffLayouts(e.layout, g.layout);
    expect(d.persones.length + d.unions.length).toBe(0);
  });
  it('descodifica &#32;', () => expect(g.tree.persones.I1.notes).toBe('Nascut a Albelda.'));
  it('rebutja el format antic OLE amb un missatge clar', () => {
    expect(() => importGno(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), meta)).toThrow(/format antic/);
  });
  it('cognoms entrats com Middle + Last (com en un dels arbres)', () => {
    const xml = `<GenoPro><Individuals><Individual ID="i1"><Name><First>Maria</First><Middle>Puig</Middle><Last>Roca</Last></Name></Individual></Individuals></GenoPro>`;
    const t = importGno(zipSync({ 'Data.xml': strToU8(xml) }), meta);
    expect(t.tree.persones.i1).toMatchObject({ noms: 'Maria', cognom1: 'Puig', cognom2: 'Roca' });
  });
});

describe('dates i ordre', () => {
  it('parseDate', () => {
    expect(parseDate('10 Mar 1947')).toMatchObject({ year: 1947, sortKey: 19470310 });
    expect(parseDate('Aug 1971')).toMatchObject({ year: 1971, sortKey: 19710800 });
    expect(parseDate('ABT 1900').year).toBe(1900);
    expect(parseDate('?').year).toBeUndefined();
  });
  it('sortByBirth manté els desconeguts darrere del germà anterior', () => {
    const p = (id: string, k?: number) => ({ id, naixement: k ? { sortKey: k } : {} }) as Person;
    const ps = { a: p('a', 1990), b: p('b'), c: p('c', 1980), d: p('d', 2000) };
    expect(sortByBirth(['a', 'b', 'c', 'd'], ps)).toEqual(['c', 'a', 'b', 'd']);
  });
});

describe('generacions', () => {
  it('detecta un conflicte (cònjuge que també és fill)', () => {
    const r = importGedcom(latin1(GED), meta);
    const t = structuredClone(r.tree);
    // I3 fill de F1 i alhora casat amb I1: impossible sense conflicte
    t.unions.F2 = { id: 'F2', parella: ['I1', 'I3'], fills: [], tipus: 'parella' };
    const g = computeGenerations(t, 'I1');
    expect(g.conflictes.length).toBe(1);
  });
  it('cònjuges a la mateixa fila i fills a +1', () => {
    const g = computeGenerations(importGedcom(latin1(GED), meta).tree, 'I3');
    expect(g.gen).toEqual({ I3: 0, I1: -1, I2: -1, I4: 0 });
  });
});
