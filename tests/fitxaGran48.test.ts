// Sessió 4.8: dades de la fitxa gran (pures) i columna de generacions (número des de baix, anys exactes, època).
import { describe, expect, it } from 'vitest';
import { parseDate } from '../src/import/common';
import type { Person, Tree, Union } from '../src/model/types';
import { anysEtiqueta, epocaDe, etiquetesGeneracions, peuEtiqueta } from '../src/viz/generacions';
import type { MapData, VPerson } from '../src/viz/mapData';
import { anysVida, dadesFitxaGran, textEdatGran } from '../src/web/fitxaGranDades';

const ev = (d?: string, place?: string) => ({ ...parseDate(d), ...(place ? { place } : {}) });
function persona(id: string, noms: string, s: 'M' | 'F', naix?: string, lloc?: string, mort?: string, mlloc?: string, extra: Partial<Person> = {}): Person {
  return { id, noms, cognom1: 'Prova', cognom2: '', sexe: s, naixement: ev(naix, lloc), defuncio: { ...ev(mort, mlloc), ...(mort ? { isDead: true } : {}) }, notes: '', fonts: [], ...extra };
}
const unio = (id: string, parella: string[], fills: string[], extra: Partial<Union> = {}): Union => ({ id, parella, fills, tipus: 'matrimoni', ...extra });

function arbre(): Tree {
  const ps = [
    persona('AV', 'Avi', 'M', '1880', 'Vic'),
    persona('AA', 'Àvia', 'F', '1885'),
    persona('P', 'Pare', 'M', '12 Mar 1910', 'Vic', '1980', 'Caldes'),
    persona('M', 'Mare', 'F', '1912'),
    persona('M2', 'Segona', 'F', '1915'),
    persona('X', 'Xavier', 'M', '3 Mar 1940', 'Sentmenat', '5 Jan 2010', 'Caldes', {
      professions: ['pagès', 'paleta'],
      notes: 'nota d’abans',
      notesLlista: [{ titol: 'La guerra', text: 'Va anar al front.' }],
      adreces: [
        { lloc: 'Caldes', desDe: '1965', nota: 'casa nova' },
        { lloc: 'Sentmenat', carrer: 'c/ Major 4', desDe: '1940', finsA: '1965' },
        { lloc: 'Lloc perdut' },
      ],
      defuncio: { ...ev('5 Jan 2010', 'Caldes'), isDead: true, causa: 'vellesa' },
    }),
    persona('G', 'Germana', 'F', '1938'),
    persona('MG', 'Mig', 'M', '1950'),
    persona('E', 'Esposa', 'F', '1942'),
    persona('E2', 'Segona esposa', 'F', '1945'),
    persona('F1', 'Fill', 'M', '1966'),
    persona('F2', 'Filla', 'F', '1963'),
    persona('N1', 'Nét', 'M', '1990'),
  ];
  const unions = [
    unio('U0', ['AV', 'AA'], ['P']),
    unio('U1', ['P', 'M'], ['G', 'X']),
    unio('U2', ['P', 'M2'], ['MG'], { tipus: 'parella' }),
    unio('U3', ['X', 'E'], ['F1', 'F2'], { data: ev('1962', 'Caldes'), divorci: ev('1975', 'Vic') }),
    unio('U4', ['E2', 'X'], [], { data: ev('1980') }),
    unio('U5', ['F1'], ['N1']),
  ];
  return { id: 't', nom: 'T', font: { fitxer: 'x', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(unions.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}
const LLOCS = [{ nom: 'Vic', lat: 41.93, lon: 2.25 }, { nom: 'Caldes', lat: 41.63, lon: 2.16 }, { nom: 'Sentmenat', lat: 41.6, lon: 2.13 }, { nom: 'Sense' }];
const AVUI = new Date(2026, 11, 14);

describe('fitxa gran: dades', () => {
  const d = dadesFitxaGran(arbre(), 'X', LLOCS, AVUI)!;
  it('capçalera: anys, edat de la mort i professions', () => {
    expect(d.anys).toBe('1940 – 2010');
    expect(d.edat).toBe('va morir als 69 anys');
    expect(d.edatAnys).toBe(69);
    expect(d.viva).toBe(false);
    expect(d.professions).toEqual(['pagès', 'paleta']);
    expect(d.defuncio.causa).toBe('vellesa');
    expect(d.naixement).toEqual({ data: '3 de març de 1940', lloc: 'Sentmenat' });
  });
  it('relacions: pares, germans (i mig germans), parelles per data amb divorci, fills, avis i néts', () => {
    expect(d.pares).toEqual(['P', 'M']);
    expect(d.germans).toEqual([{ id: 'G', mig: false }, { id: 'MG', mig: true }]);
    expect(d.parelles.map((p) => p.id)).toEqual(['E', 'E2']);
    expect(d.parelles[0]).toMatchObject({ tipus: 'Matrimoni', lloc: 'Caldes', any: 1962, divorci: 'Divorciats el 1975 · Vic', fills: ['F2', 'F1'] });
    expect(d.parelles[1].divorci).toBeUndefined();
    expect(d.fills).toEqual(['F2', 'F1']);
    expect(d.avis).toEqual(['AV', 'AA']);
    expect(d.nets).toEqual(['N1']);
    expect(d.besnets).toEqual([]);
  });
  it('cases en ordre cronològic (les que no tenen dates, al final) i notes amb la d’abans primer', () => {
    expect(d.cases.map((c) => c.lloc)).toEqual(['Sentmenat', 'Caldes', 'Lloc perdut']);
    expect(d.cases[0]).toEqual({ lloc: 'Sentmenat', carrer: 'c/ Major 4', periode: '1940 – 1965' });
    expect(d.cases[1].periode).toBe('des de 1965');
    expect(d.notes).toEqual([{ text: 'nota d’abans' }, { titol: 'La guerra', text: 'Va anar al front.' }]);
  });
  it('llocs del minimapa agrupats, amb què hi va passar, i els que no tenen coordenades a part', () => {
    const caldes = d.llocs.find((l) => l.nom === 'Caldes')!;
    expect(caldes.fets.map((f) => f.tipus)).toEqual(['unio', 'casa', 'defuncio']);
    expect(caldes.fets[0].text).toBe('Matrimoni amb Esposa Prova (1962)');
    expect(d.llocs.find((l) => l.nom === 'Sentmenat')!.fets.map((f) => f.tipus)).toEqual(['naixement', 'casa']);
    expect(d.senseCoordenades).toEqual(['Lloc perdut']);
  });
  it('persona viva, sense dates i desconeguda', () => {
    const t = arbre();
    expect(textEdatGran(t.persones.N1, AVUI)).toEqual({ text: '36 anys', anys: 36, viva: true });
    expect(anysVida(t.persones.N1)).toBe('n. 1990');
    t.persones.N1.naixement = {};
    expect(textEdatGran(t.persones.N1, AVUI).text).toBe('');
    t.persones.G.naixement = ev('ABT 1938');
    t.persones.G.defuncio = { ...ev('2000'), isDead: true };
    expect(textEdatGran(t.persones.G, AVUI).text).toBe('va morir als c. 62 anys');
    expect(dadesFitxaGran(t, 'NO', LLOCS)).toBeNull();
  });
});

describe('columna de generacions (opció F)', () => {
  const vp = (id: string, g: number, a?: number, pr?: string): VPerson => ({ id, n: id, c1: '', c2: '', s: 'M', g, x: 0, y: 0, ll: 0, bl: id, ...(a ? { a } : {}), ...(pr ? { pr } : {}) }) as VPerson;
  const md = {
    bands: [
      { g: -2, y0: 0, y1: 150, n: 3 },
      { g: -1, y0: 150, y1: 300, n: 4 },
      { g: 0, y0: 300, y1: 450, n: 1, de: 1960, fins: 1980, med: 1970, est: 1 as const },
    ],
    persones: [vp('a', -2, 1880), vp('b', -2, 1884), vp('c', -2, 1890), vp('d', -1, 1830), vp('e', -1, 1915), vp('f', -1, 1918), vp('g', -1, 1922), vp('h', -1, 1700, 'a'), vp('i', 0)],
  } as unknown as MapData;
  const e = etiquetesGeneracions(md);
  it('numera des de baix: la fila més jove és la 1', () => {
    expect(e.map((x) => [x.g, x.num])).toEqual([[-2, 3], [-1, 2], [0, 1]]);
  });
  it('anys: tots si n’hi ha pocs; amb 5 o més, percentils 10–90 i l’extrem més retallat amb «~»', () => {
    expect(anysEtiqueta(e[0])).toBe('1880–1890');
    expect(e[1].rars).toEqual([{ id: 'd', any: 1830 }]);
    expect(anysEtiqueta(e[1])).toBe('1830–1922');
    expect(anysEtiqueta(e[2])).toBe('cap a 1960–1980');
    const md2 = { bands: [{ g: 0, y0: 0, y1: 150, n: 11 }], persones: [1870, 1880, 1881, 1883, 1885, 1886, 1888, 1890, 1892, 1900, 1963].map((a, i) => vp(`p${i}`, 0, a)) } as unknown as MapData;
    const [x] = etiquetesGeneracions(md2);
    expect([x.primer, x.ultim, x.de, x.fins, x.aprox]).toEqual([1870, 1963, 1880, 1900, 'fins']);
    expect(anysEtiqueta(x)).toBe('1880–~1900');
    const md3 = { bands: [{ g: 0, y0: 0, y1: 150, n: 11 }], persones: [1700, 1880, 1881, 1882, 1884, 1885, 1886, 1887, 1888, 1889, 1890].map((a, i) => vp(`q${i}`, 0, a)) } as unknown as MapData;
    expect(anysEtiqueta(etiquetesGeneracions(md3)[0])).toBe('~1880–1889');
  });
  it('època o parentiu a sota', () => {
    expect(e[0].epoca).toBe('Restauració');
    expect(peuEtiqueta(e[1], 'epoca')).toBe('Restauració');
    expect(peuEtiqueta(e[1], 'parentiu')).toBe('Pares');
    expect(peuEtiqueta(e[2], 'parentiu')).toBe("L'arrel i cosins");
    expect([1650, 1710, 1800, 1810, 1820, 1850, 1870, 1900, 1925, 1936, 1950, 1990].map(epocaDe)).toEqual([
      'Abans del 1700', 'Guerra de Successió', 'Antic Règim', 'Guerra del Francès', 'Ferran VII', 'Isabel II', 'Sexenni', 'Restauració', 'Dictadura de Primo', 'República i guerra', 'Franquisme', 'Democràcia',
    ]);
  });
});
