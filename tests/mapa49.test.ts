import { describe, expect, it } from 'vitest';
import { agrupa, ascendents, colorGeneracio, dadesMapa, filtresInicials, projecta, radi, talls, type PosicioPersona } from '../src/web/mapaDades';
import { arbreProva } from './e2e/arbreProva';

const t = arbreProva();
const maxG = Math.max(...Object.values(t.generacio));
const posicio = new Map<string, PosicioPersona>(Object.keys(t.persones).map((id) => [id, { num: maxG - t.generacio[id] + 1, ll: id.length % 3 }]));
const LLOCS = [
  { nom: 'Caldes de Montbui', lat: 41.6326, lon: 2.1673, perRevisar: true },
  { nom: 'Sabadell', lat: 41.5486, lon: 2.1074 },
  { nom: 'Vic' },
];
const id = (noms: string) => Object.keys(t.persones).find((k) => t.persones[k].noms === noms)!;
const mapa = (f = filtresInicials()) => dadesMapa(t, LLOCS, posicio, f);
const ids = (d: ReturnType<typeof mapa>) => new Set(d.punts.flatMap((p) => p.persones.map((x) => x.id)));

describe('4.9: dades de la pantalla Mapa', () => {
  it('un punt per lloc amb coordenades; els altres, a la llista', () => {
    const d = mapa();
    expect(d.punts.map((p) => p.nom).sort()).toEqual(['Caldes de Montbui', 'Sabadell']);
    expect(d.sense.map((s) => s.nom)).toEqual(['Vic']);
    expect(d.persones).toBe(ids(d).size);
    expect(d.punts.find((p) => p.nom === 'Caldes de Montbui')!.perRevisar).toBe(true);
  });

  it('cada persona surt un sol cop per lloc amb tot el que hi va fer', () => {
    for (const p of mapa().punts) expect(new Set(p.persones.map((x) => x.id)).size).toBe(p.persones.length);
  });

  it('filtres de tipus, generació i llinatge', () => {
    const f = filtresInicials();
    f.tipus = new Set(['unio']);
    expect(mapa(f).punts.flatMap((p) => p.persones.flatMap((x) => x.fets)).every((x) => x.tipus === 'unio')).toBe(true);
    const g = filtresInicials();
    g.gens.add(posicio.get(id('Xavier'))!.num);
    expect(mapa(g).punts.flatMap((p) => p.persones).every((x) => x.num === posicio.get(id('Xavier'))!.num)).toBe(true);
    const l = filtresInicials();
    l.llinatges.add(1);
    expect(mapa(l).punts.flatMap((p) => p.persones).every((x) => x.ll === 1)).toBe(true);
    const cap = filtresInicials();
    cap.tipus.clear();
    expect(mapa(cap)).toEqual({ punts: [], sense: [], persones: 0 });
  });

  it('només els avantpassats (amb la persona)', () => {
    const a = ascendents(t, id('Xavier'));
    expect(a.has(id('Xavier'))).toBe(true);
    expect(a.has(id('Jordi'))).toBe(true);
    expect(a.has(id('Enric'))).toBe(false);
    expect(a.has(id('Pau'))).toBe(false);
    const f = filtresInicials();
    f.avantpassatsDe = id('Xavier');
    for (const x of ids(mapa(f))) expect(a.has(x)).toBe(true);
  });

  it('«Obre al mapa»: només els llocs d’una persona, encara que els filtres diguin una altra cosa', () => {
    const f = filtresInicials();
    f.persona = id('Xavier');
    f.tipus.clear();
    f.gens.add(99);
    const d = mapa(f);
    expect(d.persones).toBe(1);
    expect([...ids(d)]).toEqual([id('Xavier')]);
  });

  it('grups: junts de lluny, separats de prop, sense comptar ningú dos cops', () => {
    const { punts } = mapa();
    const lluny = agrupa(punts, 5);
    expect(lluny).toHaveLength(1);
    expect(lluny[0].persones.length).toBe(ids(mapa()).size);
    expect(lluny[0].perRevisar).toBe(true);
    expect(agrupa(punts, 13)).toHaveLength(2);
  });

  it('mides, projecció i colors', () => {
    expect(radi(1)).toBe(8);
    expect(radi(13)).toBeGreaterThan(radi(4));
    expect(radi(500)).toBe(24);
    expect(projecta(0, 0, 0)).toEqual([128, 128]);
    expect(colorGeneracio(1, 11)).toBe('#d3c4f7');
    expect(colorGeneracio(11, 11)).toBe('#24104f');
    const ps = mapa().punts[0].persones;
    const ts = talls(ps, 'llinatge', ['#000001', '#000002', '#000003'], 5);
    expect(ts.reduce((a, x) => a + x.n, 0)).toBe(ps.length);
    expect(ts.map((x) => x.color)).toEqual([...ts.map((x) => x.color)].sort());
    expect(talls(ps, 'generacio', [], 11).length).toBeGreaterThan(0);
  });
});
