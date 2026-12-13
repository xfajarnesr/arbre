// Sessió 4.6: coordenades dels llocs. Motor (editaLloc, fusionaLlocs), Apps Script (preparaFull, ubicaLlocs,
// desfesUbicacio) amb el Codi.gs de debò i Google simulat, lectura (lat/lon) i detecció de llocs repetits.
import { beforeEach, describe, expect, it } from 'vitest';
import { clauParella, consultesLloc, distanciaKm, duplicatsProbables, nomsSemblants, normalitzaNom } from '../src/edit/llocs';
import { readFull } from '../src/import/sheet';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaGas, type GasSimulat } from '../src/node/gas';
import type { Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import { Sessio, type Transport } from '../src/web/sessio';
import type { RespostaOk } from '../src/web/api';

const CALDES = 'Caldes de Montbui (Vallès Oriental)';
const CALDES2 = 'Caldas de Montbuy';
const VIC = 'Vic (Osona)';
const LIO = 'Lió (França)';
const COORDS: Record<string, { lat: number; lon: number }> = {
  'Caldes de Montbui, Vallès Oriental': { lat: 41.6326, lon: 2.1673 },
  'Caldas de Montbuy': { lat: 41.6331, lon: 2.1662 },
  'Lió, França': { lat: 45.764, lon: 4.8357 },
};

const P = (id: string, noms: string, sexe: 'M' | 'F', naix?: string, mort?: string): Person => ({
  id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: naix ? { place: naix } : {}, defuncio: mort ? { place: mort } : {}, notes: '', fonts: [],
});
function arbre(): Tree {
  const ps = [P('A1', 'Enric', 'M', CALDES, CALDES2), P('A2', 'Glòria', 'F', CALDES2), P('A3', 'Marc', 'M', VIC, LIO), P('A4', 'Pilar', 'F')];
  const us: Union[] = [{ id: 'AU1', parella: ['A1', 'A2'], fills: ['A3'], tipus: 'matrimoni', data: { place: CALDES2 } }];
  return { id: 'aa', nom: 'Arbre aa', font: { fitxer: 'aa.ged', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}
/** Full d'abans de la 4.6 (sense «per_revisar»). Vic ja té coordenades; Lió és de fora; Massanes no es troba. */
function fullAntic(): Record<string, Cell[][]> {
  const t = buildTabs({
    arbres: [{ id: 'aa', arrel: 'A3', tree: arbre() }],
    layouts: [],
    llocs: [
      { arbre: 'aa', nom: CALDES, nomLocal: 'Caldes de Montbui', ambit: 'Vallès Oriental' },
      { arbre: 'aa', nom: CALDES2, nomLocal: 'Caldas de Montbuy' },
      { arbre: 'aa', nom: VIC, nomLocal: 'Vic', ambit: 'Osona', lat: 41.93, lon: 2.254 },
      { arbre: 'aa', nom: LIO, nomLocal: 'Lió', pais: 'França' },
      { arbre: 'aa', nom: 'Massanes', nomLocal: 'Massanes' },
    ],
    correccions: [],
    enllacos: [],
  }) as unknown as Record<string, Cell[][]>;
  const k = t.Llocs[0].indexOf('per_revisar');
  for (const r of t.Llocs) r.splice(k, 1);
  return t;
}

let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
const CODIS = { ed: { nom: 'Xavi', arbres: ['aa'], rol: 'editor' } };
const rev = () => Number(fulls.Config.find((r) => r[0] === 'revisio')![1]);
type R = { ok: boolean; op: string; avisos: string[]; error?: string; missatge?: string; canvis: { entitat: string; camp: string }[] };
const ed = (...ops: unknown[]) => gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops }) as R;
const desfes = (op: string) => gas.post({ codi: 'ed', arbre: 'aa', ops: [{ tipus: 'desfes', op }] }) as R;
const fila = (tab: string, id: string, clau = 'id') => {
  const t = fulls[tab];
  const k = t[0].indexOf(clau);
  const r = t.find((x) => x[0] === 'aa' && x[k] === id);
  return r ? Object.fromEntries(t[0].map((c, i) => [String(c), r[i] ?? null])) : undefined;
};
const lloc = (nom: string) => fila('Llocs', nom, 'nom');
/** Les tres pestanyes, sense les cel·les buides del final de cada fila (escriure-hi allarga la fila). */
const instantania = () =>
  JSON.stringify([fulls.Persones, fulls.Unions, fulls.Llocs].map((t) => t.map((r) => {
    const x = r.map((c) => (c === '' || c === undefined ? null : c));
    while (x.length && x[x.length - 1] === null) x.pop();
    return x;
  })));

beforeEach(() => {
  fulls = fullAntic();
  gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'x' }, { geocodifica: (q) => COORDS[q] ?? null });
});

describe('4.6 al full: preparaFull i ubicaLlocs', () => {
  it('preparaFull afegeix «per_revisar» al final de Llocs; ubicaLlocs ho demana si falta', () => {
    expect(() => gas.ubicaLlocs()).toThrow(/preparaFull/);
    const fet = gas.preparaFull() as string[];
    expect(fet).toEqual(expect.arrayContaining([expect.stringMatching(/Llocs: columna «per_revisar»/)]));
    expect(fulls.Llocs[0].slice(-2)).toEqual(['eliminada', 'per_revisar']);
    expect(gas.preparaFull()).toEqual([]);
  });

  it('ubicaLlocs: només els llocs sense coordenades; marca «per revisar»; queda a Canvis; desfesUbicacio ho torna enrere', () => {
    gas.preparaFull();
    const abans = instantania();
    const fet = gas.ubicaLlocs() as string[];
    expect(fet[0]).toMatch(/aa: 3 llocs ubicats \(operació o1\)/);
    expect(fet[1]).toMatch(/1 sense resultat.*Massanes/);
    // consultes: nom, comarca o província, país; i sense la comarca si no es troba
    expect(gas.geocodificades).toEqual(['Caldes de Montbui, Vallès Oriental', 'Caldas de Montbuy', 'Lió, França', 'Massanes']);
    expect(lloc(CALDES)).toMatchObject({ lat: 41.6326, lon: 2.1673, per_revisar: true });
    expect(lloc(LIO)).toMatchObject({ lat: 45.764, lon: 4.8357, per_revisar: true });
    expect(lloc(VIC)).toMatchObject({ lat: 41.93, lon: 2.254 }); // ja en tenia: intacte
    expect(lloc(VIC)!.per_revisar).not.toBe(true);
    expect(lloc('Massanes')!.lat).toBeNull();
    const canvis = fulls.Canvis.filter((r) => r[2] === 'ubicaLlocs');
    expect(canvis.length).toBe(9); // 3 llocs × (lat, lon, per_revisar)
    expect(gas.propietats.UBICA_OPS).toBe('["aa:o1"]');
    // el visor ho llegeix
    const l = readFull(fulls).llocs.find((x) => x.nom === CALDES)!;
    expect(l).toMatchObject({ lat: 41.6326, lon: 2.1673, perRevisar: true });
    // tornar-la a executar no fa res (ja tenen coordenades)
    gas.geocodificades.length = 0;
    expect((gas.ubicaLlocs() as string[]).join()).not.toMatch(/ubicats/);
    expect(gas.geocodificades).toEqual(['Massanes']);
    // desfer
    expect((gas.desfesUbicacio() as string[])[0]).toMatch(/o1: desfeta/);
    expect(instantania()).toBe(abans);
    expect(gas.propietats.UBICA_OPS).toBeUndefined();
  });
});

describe('4.6 al motor: editaLloc i fusionaLlocs', () => {
  beforeEach(() => void gas.preparaFull());

  it('editaLloc: coordenades i «revisat»; validacions; desfer', () => {
    const r = ed({ tipus: 'editaLloc', nom: CALDES, camps: { lat: 41.63261234567, lon: '2,1673', per_revisar: true } });
    expect(r).toMatchObject({ ok: true });
    expect(lloc(CALDES)).toMatchObject({ lat: 41.632612, lon: 2.1673, per_revisar: true });
    expect(ed({ tipus: 'editaLloc', nom: CALDES, camps: { per_revisar: false } })).toMatchObject({ ok: true });
    expect(lloc(CALDES)!.per_revisar).toBe(false);
    for (const camps of [{ lat: 91, lon: 2 }, { lat: 41 }, { lat: 41, lon: null }, { lat: 'nord', lon: 2 }, { per_revisar: 'sí' }, { altre: 1 }])
      expect(ed({ tipus: 'editaLloc', nom: CALDES, camps }).ok).toBe(false);
    expect(ed({ tipus: 'editaLloc', nom: 'No existeix', camps: { lat: 1, lon: 1 } })).toMatchObject({ ok: false, error: 'validacio' });
    // treure les coordenades
    expect(ed({ tipus: 'editaLloc', nom: VIC, camps: { lat: null, lon: null } })).toMatchObject({ ok: true });
    expect(lloc(VIC)).toMatchObject({ lat: null, lon: null });
    expect(desfes('o2')).toMatchObject({ ok: true });
    expect(lloc(CALDES)!.per_revisar).toBe(true);
  });

  it('editaLloc: canviar el nom canvia totes les fitxes que el fan servir, i es desfà', () => {
    const abans = instantania();
    const r = ed({ tipus: 'editaLloc', nom: CALDES2, camps: { nom_local: 'Caldes de Montbui', comarca_o_provincia: 'Vallès Or.', lat: 41.6, lon: 2.1 } });
    expect(r).toMatchObject({ ok: true });
    const nou = 'Caldes de Montbui (Vallès Or.)';
    expect(lloc(CALDES2)).toBeUndefined();
    expect(lloc(nou)).toMatchObject({ nom_local: 'Caldes de Montbui', comarca_o_provincia: 'Vallès Or.', lat: 41.6 });
    expect(fila('Persones', 'A1')).toMatchObject({ naix_lloc: CALDES, mort_lloc: nou });
    expect(fila('Persones', 'A2')).toMatchObject({ naix_lloc: nou });
    expect(fila('Unions', 'AU1')).toMatchObject({ lloc: nou });
    expect(readFull(fulls).arbres[0].tree.persones.A2.naixement.place).toBe(nou);
    // amb un nom que ja existeix: s'han de fusionar
    expect(ed({ tipus: 'editaLloc', nom: nou, camps: { comarca_o_provincia: 'Vallès Oriental' } })).toMatchObject({ ok: false, error: 'validacio', missatge: expect.stringMatching(/fusiona/) });
    expect(ed({ tipus: 'editaLloc', nom: nou, camps: { nom_local: 'Caldes, de Montbui' } })).toMatchObject({ ok: false, error: 'validacio' });
    expect(ed({ tipus: 'editaLloc', nom: nou, camps: { nom_local: '' } })).toMatchObject({ ok: false, error: 'validacio' });
    expect(desfes(r.op)).toMatchObject({ ok: true });
    expect(instantania()).toBe(abans);
  });

  it('fusionaLlocs: les referències passen al que queda, l’altre s’elimina i dona les coordenades; es desfà', () => {
    ed({ tipus: 'editaLloc', nom: CALDES2, camps: { lat: 41.6331, lon: 2.1662, per_revisar: true } });
    const abans = instantania();
    const r = ed({ tipus: 'fusionaLlocs', queda: CALDES, elimina: CALDES2 });
    expect(r).toMatchObject({ ok: true });
    expect(fila('Persones', 'A1')).toMatchObject({ naix_lloc: CALDES, mort_lloc: CALDES });
    expect(fila('Persones', 'A2')).toMatchObject({ naix_lloc: CALDES });
    expect(fila('Unions', 'AU1')).toMatchObject({ lloc: CALDES });
    expect(lloc(CALDES2)).toMatchObject({ eliminada: true });
    expect(lloc(CALDES)).toMatchObject({ lat: 41.6331, lon: 2.1662, per_revisar: true });
    expect(readFull(fulls).llocs.map((l) => l.nom)).not.toContain(CALDES2);
    expect(r.canvis.filter((c) => c.entitat === 'persona').length).toBe(2);
    expect(r.canvis.filter((c) => c.entitat === 'unio').length).toBe(1);
    expect(ed({ tipus: 'fusionaLlocs', queda: CALDES, elimina: CALDES })).toMatchObject({ ok: false });
    expect(ed({ tipus: 'fusionaLlocs', queda: CALDES, elimina: CALDES2 })).toMatchObject({ ok: false, error: 'validacio' }); // ja eliminat
    expect(desfes(r.op)).toMatchObject({ ok: true });
    expect(instantania()).toBe(abans);
  });

  it('desfer una fusió no es pot si després algú ha tocat la mateixa fitxa', () => {
    const r = ed({ tipus: 'fusionaLlocs', queda: CALDES, elimina: CALDES2 });
    ed({ tipus: 'editaPersona', id: 'A2', camps: { naix_lloc: VIC } });
    expect(desfes(r.op)).toMatchObject({ ok: false, error: 'conflicte' });
  });
});

describe('4.6 al visor (sense DOM)', () => {
  const transport: Transport = { envia: async () => ({ ok: false, error: 'intern', missatge: '' }), revisio: async () => ({ ok: false, error: 'intern', missatge: '' }) as never, historial: async () => ({ ok: true, operacions: [] }) };
  const sessio = () => {
    gas.preparaFull();
    gas.ubicaLlocs();
    const r = gas.get({ codi: 'ed', arbre: 'aa' }) as RespostaOk;
    return new Sessio(r, 'ed', transport, { canvi: () => undefined, desfasat: () => undefined });
  };

  it('Sessio.llocs porta lat/lon i la marca; usos per lloc; previsió d’una fusió sense desar', () => {
    const s = sessio();
    expect(s.llocs.find((l) => l.nom === CALDES)).toMatchObject({ lat: 41.6326, lon: 2.1673, perRevisar: true });
    expect(s.llocs.find((l) => l.nom === VIC)).toMatchObject({ lat: 41.93, lon: 2.254 });
    expect(s.llocs.find((l) => l.nom === VIC)!.perRevisar).toBeUndefined();
    expect(s.llocs.find((l) => l.nom === 'Massanes')!.lat).toBeUndefined();
    const u = s.usosLlocs();
    expect([...u.get(CALDES2)!.persones].sort()).toEqual(['A1', 'A2']);
    expect(u.get(CALDES2)).toMatchObject({ naixements: 1, defuncions: 1, unions: 1 });
    expect(u.get('Massanes')).toBeUndefined();
    const p = s.previsio([{ tipus: 'fusionaLlocs', queda: CALDES, elimina: CALDES2 }]);
    expect(p.error).toBeUndefined();
    expect(p.canvis.map((c) => `${c.entitat} ${c.id_entitat} ${c.camp}`)).toEqual(expect.arrayContaining(['persona A1 mort_lloc', 'persona A2 naix_lloc', 'unio AU1 lloc', `lloc ${CALDES2} eliminada`]));
    expect(s.llocs.find((l) => l.nom === CALDES2)).toBeDefined(); // no s'ha desat res
    expect(s.previsio([{ tipus: 'fusionaLlocs', queda: CALDES, elimina: 'No hi és' }]).error).toMatch(/No hi ha cap lloc/);
  });
});

describe('4.6: llocs repetits i consultes', () => {
  it('consultes al geocodificador', () => {
    expect(consultesLloc('Caldes de Montbui', 'Vallès Oriental')).toEqual(['Caldes de Montbui, Vallès Oriental', 'Caldes de Montbui']);
    expect(consultesLloc('Tolosa', 'Alta Garona', 'França')).toEqual(['Tolosa, Alta Garona, França', 'Tolosa, França']);
    expect(consultesLloc('Massanes')).toEqual(['Massanes']);
  });
  it('noms semblants', () => {
    expect(normalitzaNom("Sant Feliu de Codines")).toBe('st feliu codines');
    expect(nomsSemblants('Caldes de Montbui', 'Caldas de Montbuy')).toBe(true);
    expect(nomsSemblants("L'Ametlla del Vallès", 'Ametlla de Vallès')).toBe(true);
    expect(nomsSemblants('San Feliu de Codinas', 'Sant Feliu de Codines')).toBe(true);
    expect(nomsSemblants('Vic', 'Vich')).toBe(false); // massa curts per decidir només pel nom
    expect(nomsSemblants('Sabadell', 'Terrassa')).toBe(false);
    expect(nomsSemblants('Montmeló', 'Montornès')).toBe(false);
  });
  it('duplicats probables: noms semblants o pins a menys de 2 km; els descartats no surten', () => {
    expect(distanciaKm({ lat: 41.6326, lon: 2.1673 }, { lat: 41.93, lon: 2.254 })).toBeCloseTo(33.7, 0);
    const llocs = [
      { nom: CALDES, nomLocal: 'Caldes de Montbui', lat: 41.6326, lon: 2.1673 },
      { nom: CALDES2, nomLocal: 'Caldas de Montbuy' },
      { nom: 'Vich', nomLocal: 'Vich', lat: 41.931, lon: 2.255 },
      { nom: VIC, nomLocal: 'Vic', lat: 41.93, lon: 2.254 },
      { nom: 'Sabadell', nomLocal: 'Sabadell', lat: 41.548, lon: 2.107 },
    ];
    const d = duplicatsProbables(llocs);
    expect(d).toEqual([
      { a: CALDES, b: CALDES2, semblants: true },
      { a: 'Vich', b: VIC, semblants: false, km: 0.1 },
    ]);
    expect(duplicatsProbables(llocs, new Set([clauParella(CALDES2, CALDES)]))).toHaveLength(1);
    // noms semblants però lluny (amb tots dos pins): no
    expect(duplicatsProbables([{ nom: 'El Tormillo (Osca)', nomLocal: 'El Tormillo', lat: 41.87, lon: -0.03 }, { nom: 'Portillo (Valladolid)', nomLocal: 'Portillo', lat: 41.48, lon: -4.59 }])).toEqual([]);
    expect(duplicatsProbables([{ nom: 'El Tormillo (Osca)', nomLocal: 'El Tormillo', lat: 41.87, lon: -0.03 }, { nom: 'Portillo (Valladolid)', nomLocal: 'Portillo' }])).toHaveLength(1);
  });
});
