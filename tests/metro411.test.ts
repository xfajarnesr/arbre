import { describe, expect, it } from 'vitest';
import type { Person, Tree } from '../src/model/types';
import { estadistiques } from '../src/stats/estadistiques';
import { pintaEstadistiques } from '../src/viewer/estadistiques';
import { dibuixaMetro, nomColumna, textEstacio } from '../src/web/metro';
import { camins, camiTram, metro, type Metro } from '../src/web/metroDades';

// Camí → [lloc, any]: «» la persona, «p» el pare, «pm» la mare del pare…
type Dades = Record<string, [string?, number?]>;
const fes = (d: Dades): Tree => {
  const id = (c: string) => `I${c}`;
  const ps = Object.entries(d).map(([c, [lloc, any]]): Person => ({
    id: id(c), noms: c || 'arrel', cognom1: c.toUpperCase() || 'X', cognom2: '', sexe: c.endsWith('m') ? 'F' : 'M', notes: '', fonts: [], defuncio: {},
    naixement: { ...(lloc ? { place: lloc } : {}), ...(any ? { year: any, date: String(any), sortKey: any * 10000 } : {}) },
  }));
  const unions = Object.keys(d).flatMap((c) => {
    const parella = [`${c}m`, `${c}p`].filter((x) => x in d).map(id); // la mare primer: l'ordre l'ha de posar el plànol
    return parella.length ? [[`U${c}`, { id: `U${c}`, parella, fills: [id(c)], tipus: 'matrimoni' }] as [string, Tree['unions'][string]]] : [];
  });
  return { id: 't', nom: 't', font: { fitxer: '', format: 'gedcom' }, ordre: ps.map((p) => p.id), persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(unions) };
};
const LLOCS = [
  { nom: 'Vic (Osona)', nomLocal: 'Vic', ambit: 'Osona', lat: 41.93, lon: 2.25 },
  { nom: 'Caldes', ambit: 'Vallès Oriental', lat: 41.63, lon: 2.17 },
  { nom: 'Sabadell', ambit: 'Vallès Occidental', lat: 41.55, lon: 2.11 },
  { nom: 'Lleida', ambit: 'Segrià', lat: 41.62, lon: 0.62 },
  { nom: 'Alcarràs', ambit: 'Segrià', lat: 41.56, lon: 0.52 },
  { nom: 'Perdut', ambit: 'Segrià' },
];
// Pare: línia ppp (amb dues branques amunt), ppm sense res; mare: mmm amb un forat a «mm»
const BASE: Dades = {
  '': ['Caldes', 1990], p: ['Caldes', 1960], m: ['Sabadell', 1962],
  pp: ['Caldes', 1930], pm: [undefined, 1932], mm: [undefined, 1935], mp: ['Sabadell'],
  ppp: ['Vic (Osona)', 1900], ppm: [], mmm: ['Lleida', 1905], mmp: ['Alcarràs', 1903],
  pppp: ['Lleida', 1870], pppm: ['Perdut'], pppmm: [], mmmp: [], mmmpp: ['Alcarràs', 1850],
};
const M = (d: Dades = BASE, f?: number[], quina = 'I') => metro(fes(d), LLOCS, quina, new Set(f));
const est = (m: Metro, col: number, lloc?: string) => m.estacions.filter((e) => e.col === col && e.lloc === lloc);

describe('4.11: línies del plànol', () => {
  it('una per besavi amb algun lloc conegut, amb el color pel seu lloc a l’arbre; la resta, a «sense»', () => {
    const m = M();
    expect(m.linies.map((l) => [l.ll, l.nom])).toEqual([[0, 'PPP'], [4, 'MP'], [6, 'MMP'], [7, 'MMM']]);
    expect(m.sense).toEqual(['PPM', 'PM']);
    expect(m.besavisFora).toBe(4);
  });
  it('hi surten totes les branques conegudes, i no els extrems sense lloc', () => {
    const m = M();
    expect(m.columnes).toBe(6); // mmmpp, cinc generacions amunt
    expect(est(m, 4, 'Lleida').length).toBe(1);
    expect(est(m, 4, 'Perdut').length).toBe(1); // sense coordenades també hi surt
    expect(m.estacions.some((e) => e.ids.includes('Ipppmm'))).toBe(false);
    expect(m.coneguts).toBe(10);
  });
  it('estació buida on falta el lloc, amb el tram a ratlles i fora de les franges dels pobles', () => {
    const m = M();
    const b = m.estacions.find((e) => e.ids.includes('Immmp'))!;
    expect(b.lloc).toBeUndefined();
    expect(m.trams.filter((t) => t.a === b.clau || t.b === b.clau).every((t) => t.dubte)).toBe(true);
    for (const e of m.estacions.filter((x) => !x.lloc)) for (const f of m.files) expect(Math.abs((e.y0 + e.y1) / 2 - f.c)).toBeGreaterThan(f.linies.length * 3);
  });
  it('un poble en una generació és una sola estació, i les línies que hi passen van en paral·lel', () => {
    const m = M();
    const arrel = est(m, 0, 'Caldes')[0];
    expect(arrel.linies).toEqual([0, 4, 6, 7]);
    expect(arrel.y1 - arrel.y0).toBe(18);
    const ys = m.trams.filter((t) => t.col === 1).map((t) => t.yb);
    expect(new Set(ys).size).toBe(4);
  });
  it('files: zones d’oest a est, cada una amb un sol títol i sense encavalcar-se', () => {
    const m = M();
    expect(m.files.filter((f) => f.primera).map((f) => f.zona)).toEqual(['Segrià', 'Vallès Occidental', 'Vallès Oriental', 'Osona']);
    expect(m.files.find((f) => f.lloc === 'Vic (Osona)')!.nom).toBe('Vic');
    for (let i = 1; i < m.files.length; i++) expect(m.files[i].y).toBeGreaterThanOrEqual(m.files[i - 1].y + m.files[i - 1].h);
    expect(m.alt).toBeGreaterThan(Math.max(...m.files.map((f) => f.y + f.h)));
  });
  it('filtre de llinatge: només aquella línia i els seus pobles, però els xips hi són tots', () => {
    const m = M(BASE, [4]);
    expect(m.linies.map((l) => l.ll)).toEqual([4]);
    expect(m.totes.length).toBe(4);
    expect(m.files.map((f) => f.lloc).sort()).toEqual(['Caldes', 'Sabadell']);
  });
  it('per a l’arrel, el color és el del llinatge del mapa', () => {
    const m = metro(fes(BASE), LLOCS, 'I', new Set(), (id) => ({ Ippp: 3, Imp: 2, Immp: 1, Immm: 0 })[id]);
    expect(m.linies.map((l) => [l.ll, l.cap])).toEqual([[0, 'Immm'], [1, 'Immp'], [2, 'Imp'], [3, 'Ippp']]);
  });
});

describe('4.11: persones amb pocs avantpassats coneguts', () => {
  it('només el pare té lloc: una sola línia des d’ell, sense repetir-la per cada besavi', () => {
    const m = M({ '': ['Caldes'], p: ['Vic (Osona)', 1950], pp: [], pm: [], ppp: [], ppm: [] });
    expect(m.linies.map((l) => l.nom)).toEqual(['P']);
    expect(m.estacions.length).toBe(2);
  });
  it('la persona mateixa no té lloc: estació buida a la dreta', () => {
    const m = M({ '': [], p: ['Vic (Osona)', 1950] });
    expect(m.estacions.find((e) => !e.col)!.lloc).toBeUndefined();
    expect(Number.isFinite(m.alt)).toBe(true);
  });
  it('ningú amb lloc, sense pares o persona desconeguda: cap línia', () => {
    expect(M({ '': ['Caldes'], p: [] }).linies).toEqual([]);
    expect(M({ '': ['Caldes'] }).linies).toEqual([]);
    expect(M(BASE, [], 'ningú').linies).toEqual([]);
  });
  it('un cicle a les dades no el penja, i un avantpassat repetit (cosins casats) es compta un cop', () => {
    const t = fes(BASE);
    t.unions.z = { id: 'z', parella: ['I'], fills: ['Impp', 'Ipppp'], tipus: 'matrimoni' } as never;
    expect(metro(t, LLOCS, 'I').linies.length).toBe(4);
    const c = fes({ '': ['Caldes'], p: ['Caldes'], m: ['Caldes'], pp: ['Vic (Osona)'] });
    c.unions.m = { id: 'm', parella: ['Ipp'], fills: ['Im'], tipus: 'matrimoni' } as never;
    expect(metro(c, LLOCS, 'I').coneguts).toBe(3);
  });
});

describe('4.11: ressaltat i dibuix', () => {
  it('camins: amunt fins als orígens i avall fins a la persona', () => {
    const m = M();
    const e = est(m, 3, 'Vic (Osona)')[0];
    const c = camins(m, e.clau);
    expect([...c.estacions].some((k) => k.startsWith('0|'))).toBe(true);
    expect(c.estacions.has(est(m, 4, 'Lleida')[0].clau)).toBe(true);
    expect(c.estacions.has(est(m, 1, 'Sabadell')[0].clau)).toBe(false);
  });
  it('camins: només els de la gent de l’estació, no els d’altres línies que comparteixen poble més avall', () => {
    const m = M();
    const c = camins(m, est(m, 3, 'Lleida')[0].clau); // mmm
    expect(new Set([...c.trams].map((t) => t.ll))).toEqual(new Set([7]));
  });
  it('dues línies que comparteixen una persona sense lloc hi van en paral·lel', () => {
    const m = M({ '': ['Caldes'], m: [], mp: ['Lleida'], mm: ['Sabadell'] });
    const e = m.estacions.find((x) => x.ids.includes('Im'))!;
    expect(e.linies.length).toBe(2);
    expect(e.y1 - e.y0).toBe(6);
  });
  it('trams rectes o en diagonal, columnes i textos', () => {
    expect(camiTram(0, 10, 50, 10)).toBe('M0 10H50');
    expect(camiTram(0, 10, 50, 90)).toMatch(/^M0 10H.*L.*H50$/);
    const o = { tree: fes(BASE), persona: 'I', num: 2 };
    expect([0, 1, 4, 5].map((c) => nomColumna(o, c))).toEqual([['arrel', 'gen. 2'], ['Pares', 'gen. 3'], ['Rebesavis', 'gen. 6'], ['Gen. 7', '']]);
    const m = M();
    expect(textEstacio(o.tree, est(m, 3, 'Vic (Osona)')[0])).toBe('1900');
    expect(textEstacio(o.tree, est(m, 2, 'Sabadell')[0])).toBe('s. d.');
    const h = dibuixaMetro(m, { ...o, ample: 900, color: () => '#123456', viu: null });
    expect((h.match(/data-estacio/g) ?? []).length).toBe(m.estacions.length);
    expect((h.match(/data-linia/g) ?? []).length).toBe(4);
    expect(h).not.toMatch(/NaN|undefined/);
  });
});

describe('4.11: distància per generació', () => {
  const t = fes(BASE);
  const gen = Object.fromEntries(Object.keys(t.persones).map((id) => [id, 1 - id.length]));
  const s = estadistiques({ tree: t, gen, arrel: 'I', llocs: LLOCS });
  it('només enllaços directes amb els dos llocs i coordenades (ni ponts ni «Perdut»)', () => {
    expect(s.distancies.map((d) => [d.g, d.n])).toEqual([[-3, 1], [-2, 1], [-1, 2], [0, 2]]);
  });
  it('mitjana i mediana en km', () => {
    const d = s.distancies.at(-1)!; // Caldes ← Caldes (0 km) i Sabadell (~10 km)
    expect(d.m).toBeGreaterThan(4.5);
    expect(d.m).toBeLessThan(5.5);
    expect(d.mediana).toBeCloseTo(d.m, 6);
    expect(pintaEstadistiques(s, (x) => x)).toContain('Distància per generació');
  });
  it('sense coordenades, la targeta ho diu', () => {
    const b = estadistiques({ tree: t, gen, arrel: 'I' });
    expect(b.distancies).toEqual([]);
    expect(pintaEstadistiques(b, (x) => x)).toContain('amb coordenades');
  });
});
