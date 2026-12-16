import { describe, expect, it } from 'vitest';
import type { Person, Tree } from '../src/model/types';
import { agrupa, filtresInicials, projecta, radiMigracions, type PosicioPersona } from '../src/web/mapaDades';
import { anysNaixement, arc, decades, fletxes, gruix, migracions, opacitat, parts, visibles, type Moviment } from '../src/web/migracionsDades';

// Arbre inventat: besavi (Vic) → avi (sense lloc ni any) → pare (Sabadell 1900) + mare (sense lloc, sense avantpassats)
// → filla (Caldes 1930), fill (Sabadell 1935) i net de la filla (Caldes, sense any).
const p = (id: string, any?: number, lloc?: string, extra: Partial<Person> = {}): Person => ({
  id, noms: id, cognom1: 'X', cognom2: '', sexe: 'U', notes: '', fonts: [], defuncio: {},
  naixement: { ...(any ? { date: String(any), year: any, sortKey: any * 10000 } : {}), ...(lloc ? { place: lloc } : {}) }, ...extra,
});
const u = (id: string, parella: string[], fills: string[]) => ({ id, parella, fills, tipus: 'matrimoni' as const });
const arbre = (): Tree => {
  const ps = [
    p('besavi', 1840, 'Vic'), p('avi'), p('pare', 1900, 'Sabadell'), p('mare', 1902),
    p('filla', 1930, 'Caldes', {
      adreces: [{ lloc: 'Vic' }, { lloc: 'Sabadell', desDe: '1955' }, { lloc: 'Sabadell', desDe: '1960' }],
      defuncio: { date: '2000', year: 2000, sortKey: 20000000, place: 'Caldes' },
    }),
    p('fill', 1935, 'Sabadell'), p('net', undefined, 'Caldes'), p('lluny', 1990, 'Perdut'),
  ];
  return {
    id: 't', nom: 't', font: { fitxer: '', format: 'gedcom' }, ordre: ps.map((x) => x.id), persones: Object.fromEntries(ps.map((x) => [x.id, x])),
    unions: { a: u('a', ['besavi'], ['avi']), b: u('b', ['avi'], ['pare']), c: u('c', ['pare', 'mare'], ['filla', 'fill']), d: u('d', ['filla'], ['net', 'lluny']) },
  };
};
const LLOCS = [{ nom: 'Vic', lat: 41.93, lon: 2.25 }, { nom: 'Sabadell', lat: 41.55, lon: 2.11 }, { nom: 'Caldes', lat: 41.63, lon: 2.17 }, { nom: 'Perdut' }];
const G: Record<string, number> = { besavi: 5, avi: 4, pare: 3, mare: 3, filla: 2, fill: 2, net: 1, lluny: 1 };
const posicio = new Map<string, PosicioPersona>(Object.entries(G).map(([id, num]) => [id, { num, ll: id === 'mare' ? 1 : 0 }]));
const mig = (mov: Moviment[] = ['pares'], f = filtresInicials()) => migracions(arbre(), LLOCS, posicio, f, new Set(mov));
const curt = (m: ReturnType<typeof mig>) => m.enllacos.map((e) => `${e.pare ?? e.id}>${e.id} ${e.de}>${e.a} ${e.salt}`).sort();

describe('4.10: enllaços pare/mare → fill', () => {
  it('amb lloc als dos, i pont fins a l’avantpassat conegut si en falta un', () => {
    expect(curt(mig())).toEqual(['besavi>pare Vic>Sabadell 1', 'filla>net Caldes>Caldes 0', 'pare>fill Sabadell>Sabadell 0', 'pare>filla Sabadell>Caldes 0']);
  });
  it('compta els que no tenen origen i els llocs sense coordenades', () => {
    expect(mig().senseOrigen).toBe(2); // la mare de la filla i del fill
    expect(mig().sense).toEqual([{ nom: 'Perdut', persones: 1 }]);
  });
  it('filtres: generació del fill, llinatge d’on ve, avantpassats i persona', () => {
    const g = filtresInicials(); g.gens.add(2);
    expect(curt(mig(['pares'], g))).toEqual(['pare>fill Sabadell>Sabadell 0', 'pare>filla Sabadell>Caldes 0']);
    const l = filtresInicials(); l.llinatges.add(1);
    expect(mig(['pares'], l).enllacos).toEqual([]);
    expect(mig(['pares'], { ...filtresInicials(), avantpassatsDe: 'filla' }).enllacos.map((e) => e.id).sort()).toEqual(['filla', 'pare']);
    expect(mig(['pares'], { ...filtresInicials(), persona: 'filla' }).enllacos.map((e) => e.id).sort()).toEqual(['filla', 'net']);
  });
  it('un cicle a les dades no el penja', () => {
    const t = arbre();
    t.unions.z = u('z', ['avi'], ['avi']);
    expect(migracions(t, LLOCS, posicio, filtresInicials(), new Set(['pares'])).enllacos.length).toBe(4);
  });
});

describe('4.10: trasllats dins d’una vida', () => {
  it('naixement → cases per «des de» (sense dates, al final) → defunció, sense repetir el mateix poble', () => {
    const v = mig(['vida']).enllacos;
    expect(v.map((e) => `${e.de}>${e.a}`)).toEqual(['Caldes>Sabadell', 'Sabadell>Vic', 'Vic>Caldes']);
    expect(v.map((e) => [e.any, !!e.est])).toEqual([[1955, false], [1965, true], [2000, false]]);
  });
});

describe('4.10: línia del temps', () => {
  it('estima els anys que falten i els marca', () => {
    const a = anysNaixement(arbre(), posicio);
    expect(a.get('pare')).toEqual({ any: 1900, est: false });
    expect(a.get('avi')).toEqual({ any: 1870, est: true });
    expect(a.get('net')).toEqual({ any: 1958, est: true });
  });
  it('a cada dècada, només el que ja ha passat; «Tot» ho porta tot', () => {
    const m = mig();
    expect(decades(m)).toEqual([1840, 1950]);
    const v = (d: number | null) => visibles(arbre(), m, LLOCS, posicio, d);
    expect(v(1840).punts.map((x) => x.nom)).toEqual(['Vic']);
    expect(v(1890).enllacos).toEqual([]);
    expect(v(1900).enllacos.map((e) => e.id)).toEqual(['pare']);
    expect(v(null).enllacos.length).toBe(4);
    expect(v(1950).enllacos.length).toBe(4);
  });
  it('el passat s’esvaeix però no desapareix', () => {
    const e = mig().enllacos.filter((x) => x.id === 'pare');
    expect(opacitat(e, 1900)).toBe(0.95);
    expect(opacitat(e, 1920)).toBeLessThan(0.6);
    expect(opacitat(e, 2020)).toBe(0.16);
    expect(opacitat(e, null)).toBe(0.82);
  });
});

describe('4.10: fletxes', () => {
  const m = mig(['pares', 'vida']);
  const punts = visibles(arbre(), m, LLOCS, posicio, null).punts;
  it('una per parella de llocs, sentit i tipus; ponts a ratlles', () => {
    const { fletxes: fs } = fletxes(m.enllacos, agrupa(punts, 13, radiMigracions, 11));
    expect(fs.length).toBe(5);
    expect(fs.filter((x) => x.pont).map((x) => x.enllacos[0].id)).toEqual(['pare']);
  });
  it('de lluny, els pobles s’agrupen i els trasllats es compten a dins', () => {
    const gs = agrupa(punts, 3, radiMigracions, 11);
    expect(gs.length).toBe(1);
    expect(fletxes(m.enllacos, gs)).toEqual({ fletxes: [], interns: [2] }); // pare i filla
  });
  it('cap grup no en tapa un altre, a cap zoom', () => {
    const xy = Array.from({ length: 40 }, (_, i) => ({ ...punts[i % punts.length], nom: `l${i}`, lat: 42.4 + ((i * 7) % 13) / 60, lon: -3 + ((i * 11) % 17) / 40 }));
    for (let z = 4; z < 13; z++) {
      const gs = agrupa(xy, z, radiMigracions, 11, true);
      expect(gs.flatMap((g) => g.punts).length).toBe(40);
      const p = gs.map((g) => projecta(g.lat, g.lon, z));
      for (let i = 0; i < gs.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1])).toBeGreaterThanOrEqual(gs[i].r + gs[j].r);
    }
  });
  it('el gruix compta persones, no enllaços (pare i mare del mateix poble = 1)', () => {
    const t = arbre();
    t.persones.mare.naixement.place = 'Sabadell';
    const x = migracions(t, LLOCS, posicio, filtresInicials(), new Set(['pares']));
    const f = fletxes(x.enllacos, agrupa(visibles(t, x, LLOCS, posicio, null).punts, 13)).fletxes.find((y) => y.enllacos[0].id === 'filla')!;
    expect([f.enllacos.length, f.n]).toEqual([2, 1]);
    expect(parts(f.enllacos, 'llinatge')).toEqual([{ k: 0, n: 1 }, { k: 1, n: 1 }]);
    expect(gruix(8)).toBeGreaterThan(gruix(1));
  });
  it('anada i tornada es corben cap a bandes diferents, i la punta toca el cercle', () => {
    const A = { x: 0, y: 0, r: 5 }, B = { x: 100, y: 0, r: 5 };
    const y = (d: string) => +d.split('Q')[1].split(' ')[1];
    expect(y(arc(A, B, 3).cami) * y(arc(B, A, 3).cami)).toBeLessThan(0);
    const [px, py] = arc(A, B, 3).punta.slice(1).split('L')[0].split(' ').map(Number);
    expect(Math.hypot(px - 100, py)).toBeCloseTo(7, 0);
  });
});
