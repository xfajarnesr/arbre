// Sessió 3.3: afegir i eliminar parents des de la fitxa, i anada i tornada contra l'Apps Script simulat.
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Peticio } from '../src/edit/protocol';
import { readFull } from '../src/import/sheet';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaGas, type GasSimulat } from '../src/node/gas';
import { readXlsx } from '../src/node/xlsx';
import { DISPOSICIO_VISOR, type Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import { mapDataDe, mapDataIncremental } from '../src/viz/dades';
import { arbreDeFulls, type RespostaOk } from '../src/web/api';
import { analitzaEliminacio, analitzaConnexio, opsAfegeix, opsElimina, relacionsPossibles, unionsPerFill } from '../src/web/familia';
import { Sessio, type Transport } from '../src/web/sessio';

const P = (id: string, noms: string, sexe: 'M' | 'F', any?: number): Person => ({
  id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: any ? { date: String(any), year: any, sortKey: any * 10000 } : {}, defuncio: {}, notes: '', fonts: [],
});
// A1+A2 → A5 (M, 1960), A7 (F, 1966); A5+A6 → A8 (arrel, 1990), A9 (1995)
function arbre(): Tree {
  const ps = [P('A1', 'Avi', 'M', 1930), P('A2', 'Àvia', 'F', 1932), P('A5', 'Pare', 'M', 1960), P('A6', 'Mare', 'F', 1962), P('A7', 'Tia', 'F', 1966), P('A8', 'Fill', 'M', 1990), P('A9', 'Filla', 'F', 1995)];
  const us: Union[] = [
    { id: 'AU1', parella: ['A1', 'A2'], fills: ['A5', 'A7'], tipus: 'matrimoni' },
    { id: 'AU3', parella: ['A5', 'A6'], fills: ['A8', 'A9'], tipus: 'matrimoni' },
  ];
  return { id: 'aa', nom: 'Arbre aa', font: { fitxer: 'aa.ged', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}
const CODIS = { x: { nom: 'Xavi', arbres: ['aa'], rol: 'editor' } };

let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
beforeEach(() => {
  fulls = buildTabs({ arbres: [{ id: 'aa', arrel: 'A8', tree: arbre() }], layouts: [], llocs: [], correccions: [], enllacos: [] }) as unknown as Record<string, Cell[][]>;
  gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'id' });
  gas.preparaFull();
});
function obre() {
  const t: Transport = {
    envia: async (pet: Peticio) => gas.post(JSON.parse(JSON.stringify(pet))),
    revisio: async (des) => gas.get({ codi: 'x', arbre: 'aa', nomes: 'revisio', des: String(des) }),
    historial: async (p) => gas.get({ codi: 'x', arbre: 'aa', historial: p }),
  };
  return new Sessio(JSON.parse(JSON.stringify(gas.get({ codi: 'x' }))) as RespostaOk, 'x', t, { canvi: () => {}, desfasat: () => {} });
}
const model = () => readFull(fulls).arbres[0].tree;
const nova = (noms: string, sexe: string, naix_data?: string) => ({ nova: { noms, cognom1: 'Nou', sexe, ...(naix_data ? { naix_data } : {}) } });
const nomsFills = (t: Tree, u: string) => t.unions[u].fills.map((f) => t.persones[f].noms);

describe('què es pot afegir', () => {
  it('pare, mare i germans segons el que ja té', () => {
    const t = arbre();
    expect(relacionsPossibles(t, 'A8').filter((r) => r.motiu).map((r) => r.rel)).toEqual(['pare', 'mare']);
    expect(relacionsPossibles(t, 'A6').filter((r) => r.motiu).map((r) => r.rel)).toEqual(['germa']);
    expect(unionsPerFill(t, 'A5').map((u) => u.id)).toEqual(['AU3', null]);
  });
});

describe('afegir', () => {
  it('pare i mare d’algú sense pares: una unió nova, i la mare va a la mateixa', async () => {
    const s = obre();
    expect((await s.desa(opsAfegeix(s.tree, 'pare', 'A6', nova('Joan', 'M', 'ABT 1935')))).ok).toBe(true);
    let t = model();
    const u = Object.values(t.unions).find((x) => x.fills.includes('A6'))!;
    expect(u.parella.map((p) => t.persones[p].noms)).toEqual(['Joan']);
    expect(t.persones[u.parella[0]].naixement.date).toBe('ABT 1935');
    expect(relacionsPossibles(s.tree, 'A6').find((r) => r.rel === 'pare')!.motiu).toBe('Ja té pare.');
    expect((await s.desa(opsAfegeix(s.tree, 'mare', 'A6', nova('Rosa', 'F')))).ok).toBe(true);
    t = model();
    expect(t.unions[u.id].parella.map((p) => t.persones[p].noms)).toEqual(['Joan', 'Rosa']);
  });
  it('parella: primer l’home; fill amb una unió nova; germà ordenat per naixement', async () => {
    const s = obre();
    await s.desa(opsAfegeix(s.tree, 'parella', 'A9', nova('Pau', 'M'), { tipusUnio: 'parella' }));
    let t = model();
    const u = Object.values(t.unions).find((x) => x.parella.includes('A9'))!;
    expect(u.parella.map((p) => t.persones[p].noms)).toEqual(['Pau', 'Filla']);
    expect(u.tipus).toBe('parella');
    await s.desa(opsAfegeix(s.tree, 'germa', 'A8', nova('Mig', 'M', '1992'), { ordres: (x) => s.ordres(x) }));
    await s.desa(opsAfegeix(s.tree, 'germa', 'A8', nova('Gran', 'F', '1985'), { ordres: (x) => s.ordres(x) }));
    await s.desa(opsAfegeix(s.tree, 'germa', 'A8', nova('Petit', 'M'), { ordres: (x) => s.ordres(x) }));
    t = model();
    expect(nomsFills(t, 'AU3')).toEqual(['Gran', 'Fill', 'Mig', 'Filla', 'Petit']);
    await s.desa(opsAfegeix(s.tree, 'fill', 'A7', nova('Cosí', 'M')));
    t = model();
    const uc = Object.values(t.unions).find((x) => x.parella.includes('A7'))!;
    expect(uc.parella).toEqual(['A7']);
    expect(nomsFills(t, uc.id)).toEqual(['Cosí']);
  });
  it('enllaçar una persona que ja hi és (sense duplicar-la) i el motor rebutja els cicles', async () => {
    const s = obre();
    const n = Object.keys(model().persones).length;
    expect((await s.desa(opsAfegeix(s.tree, 'parella', 'A7', { existent: 'A6' }))).ok).toBe(true);
    expect(Object.keys(model().persones)).toHaveLength(n);
    const r = await s.desa(opsAfegeix(s.tree, 'fill', 'A8', { existent: 'A1' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.missatge).toMatch(/descendent/);
  });
});

describe('eliminar', () => {
  it('explica què passa i no deixa eliminar l’arrel', () => {
    const t = arbre();
    expect(analitzaEliminacio(t, 'A8', ['A8']).error).toMatch(/arrel/);
    // La mare: la unió es queda amb el pare i els fills.
    const m = analitzaEliminacio(t, 'A8', ['A6']);
    expect(m).toMatchObject({ persones: ['A6'], unionsEliminades: [], unionsUnMembre: [{ id: 'AU3', membre: 'A5', fills: ['A8', 'A9'] }], desconnectades: [] });
    // El pare: l'arrel només queda unida a la mare; els avis i la tia es desconnecten.
    const p = analitzaEliminacio(t, 'A8', ['A5'], false);
    expect(p.desconnectades).toEqual(['A1', 'A2', 'A7']);
    expect(p.persones).toEqual(['A5']);
    const p2 = analitzaEliminacio(t, 'A8', ['A5'], true);
    expect(p2.persones.sort()).toEqual(['A1', 'A2', 'A5', 'A7']);
    expect(p2.unionsEliminades.map((u) => u.id)).toEqual(['AU1']);
  });
  it('fills que es queden sense pares', () => {
    const t = arbre();
    t.unions.AU1.parella = ['A1'];
    const a = analitzaEliminacio(t, 'A5', ['A1'], false);
    expect(a.unionsEliminades).toEqual([{ id: 'AU1', motiu: 'es queda sense cap progenitor' }]);
    expect(a.fillsSensePares).toEqual(['A5', 'A7']);
    expect(a.desconnectades).toEqual(['A7']);
  });
  it('les que ja estaven desconnectades abans no compten', () => {
    const t = arbre();
    t.persones.X = P('X', 'Sola', 'F');
    t.ordre.push('X');
    expect(analitzaConnexio(t, 'A8')).toEqual(['X']);
    expect(analitzaEliminacio(t, 'A8', ['A6']).desconnectades).toEqual([]);
  });
});

/** Afegeix una família de tres generacions a A9: parella, fill (amb parella) i nét. Retorna els ops desats. */
async function afegeixFamilia(s: Sessio) {
  const ops: string[] = [];
  const desa = async (o: ReturnType<typeof opsAfegeix>) => {
    const r = await s.desa(o);
    expect(r.ok, r.ok ? '' : r.missatge).toBe(true);
    if (r.ok) ops.push(r.op);
    return r.ok ? r.ids! : {};
  };
  const q = (await desa(opsAfegeix(s.tree, 'parella', 'A9', nova('Quim', 'M', '1993')))).p;
  const u = Object.values(s.tree.unions).find((x) => x.parella.includes(q))!.id;
  const c = (await desa(opsAfegeix(s.tree, 'fill', 'A9', nova('Carla', 'F', '2020'), { unio: u }))).p;
  const d = (await desa(opsAfegeix(s.tree, 'parella', c, nova('Dani', 'M', '2019')))).p;
  const ud = Object.values(s.tree.unions).find((x) => x.parella.includes(d))!.id;
  const g = (await desa(opsAfegeix(s.tree, 'fill', c, nova('Gil', 'M', '2045'), { unio: ud }))).p;
  return { ops, q, c, d, g };
}

describe('anada i tornada: una família de 3 generacions', () => {
  it('afegir-la i eliminar-la deixa l’arbre igual i les files d’abans intactes', async () => {
    const abans = JSON.stringify(model());
    const files = Object.fromEntries(['Persones', 'Unions', 'Fills'].map((t) => [t, JSON.stringify(fulls[t])]));
    const s = obre();
    const f = await afegeixFamilia(s);
    expect(Object.keys(model().persones)).toHaveLength(11);
    // Eliminar la Carla arrossega la seva parella i el nét (es desconnecten); després, el Quim.
    const a = analitzaEliminacio(s.tree, s.arrel, [f.c]);
    expect(a.desconnectades.sort()).toEqual([f.d, f.g].sort());
    expect((await s.desa(opsElimina(a))).ok).toBe(true);
    const b = analitzaEliminacio(s.tree, s.arrel, [f.q]);
    expect(b.unionsEliminades).toHaveLength(1);
    expect((await s.desa(opsElimina(b))).ok).toBe(true);
    expect(JSON.stringify(model())).toBe(abans);
    expect(JSON.stringify(s.tree)).toBe(abans);
    // Les files que ja hi eren no han canviat; les noves hi són, marcades com a eliminades.
    for (const t of ['Persones', 'Unions']) {
      const ara = fulls[t];
      const orig = JSON.parse(files[t]) as Cell[][];
      expect(JSON.stringify(ara.slice(0, orig.length))).toBe(files[t]);
      const ie = ara[0].indexOf('eliminada');
      expect(ara.slice(orig.length).every((r) => r[ie] === true)).toBe(true);
    }
    expect(s.eliminades().map((e) => e.id).sort()).toEqual([f.c, f.d, f.g, f.q].sort());
  });
  it('recuperar una eliminació (desfer-la) torna la família sencera', async () => {
    const s = obre();
    const f = await afegeixFamilia(s);
    const amb = JSON.stringify(model());
    const r = await s.desa(opsElimina(analitzaEliminacio(s.tree, s.arrel, [f.c])));
    expect(r.ok).toBe(true);
    const h = await s.historial(f.g);
    const op = h.find((o) => !o.desfeta && o.canvis.some((c) => c.id_entitat === f.g && c.camp === 'eliminada' && c.valor_nou === 'TRUE'))!.op;
    expect(op).toBe(r.ok && r.op);
    expect((await s.desfes(op)).ok).toBe(true);
    expect(JSON.stringify(model())).toBe(amb);
    expect(JSON.stringify(s.tree)).toBe(amb);
  });
  it('desfer les quatre operacions també torna on érem', async () => {
    const abans = JSON.stringify(model());
    const s = obre();
    const f = await afegeixFamilia(s);
    for (const op of [...f.ops].reverse()) expect((await s.desfes(op)).ok).toBe(true);
    expect(JSON.stringify(model())).toBe(abans);
    expect(JSON.stringify(s.tree)).toBe(abans);
  });
});

describe('fixar una fitxa', () => {
  it('Posicions «visor» arriba al visor i es pot desfixar', async () => {
    const s = obre();
    expect((await s.desa([{ tipus: 'fixaPosicio', disposicio: DISPOSICIO_VISOR, element: 'persona', id: 'A7', x: 333, y: 0 }])).ok).toBe(true);
    expect(s.fixada('A7')).toEqual({ x: 333, y: 0 });
    // una disposició de GenoPro no arriba al visor
    gas.post({ codi: 'x', arbre: 'aa', revisio: s.revisio, ops: [{ tipus: 'fixaPosicio', disposicio: 'A', element: 'persona', id: 'A6', x: 1, y: 1 }] });
    const s2 = obre();
    expect(s2.fixada('A7')).toEqual({ x: 333, y: 0 });
    expect(arbreDeFulls((s2 as unknown as { resposta: RespostaOk }).resposta.fulls, 'aa').fixades).toEqual({ A7: { x: 333 } });
    const posicions = gas.get({ codi: 'x' }).fulls.Posicions as Cell[][];
    expect(posicions.slice(1).map((r) => r[1])).toEqual([DISPOSICIO_VISOR]);
    await s2.desa([{ tipus: 'fixaPosicio', disposicio: DISPOSICIO_VISOR, element: 'persona', id: 'A7', x: 333, y: 0, fixada: false }]);
    expect(s2.fixada('A7')).toBeUndefined();
  });
});

// ── Amb les dades reals (data/full.xlsx, ignorat per git) ─────────────────
const XLSX = 'data/full.xlsx';
describe.skipIf(!existsSync(XLSX))('dades reals: mapa incremental i anada i tornada', () => {
  it('afegir una família no mou el que no hi té a veure, i eliminar-la torna el mateix mapa', async () => {
    fulls = readXlsx(readFileSync(XLSX)) as Record<string, Cell[][]>;
    const arbreId = 'fajarnes-rosell';
    const tsv = 'data/decisions-config.tsv';
    if (existsSync(tsv)) {
      const [k, v] = readFileSync(tsv, 'utf8').split('\n')[0].split('\t');
      fulls.Config.push([k, v, '']);
    }
    gas = carregaGas(fulls, { CODIS: JSON.stringify({ x: { nom: 'Xavi', arbres: [arbreId], rol: 'editor' } }), FULL_ID: 'id' });
    gas.preparaFull();
    const s = new Sessio(JSON.parse(JSON.stringify(gas.get({ codi: 'x' }))) as RespostaOk, 'x', {
      envia: async (pet) => gas.post(JSON.parse(JSON.stringify(pet))), revisio: async () => ({ ok: true, revisio: 0, usuaris: [] }), historial: async () => ({ ok: true, operacions: [] }),
    }, { canvi: () => {}, desfasat: () => {} });
    const a0 = s.arbreMapa();
    const abans = JSON.stringify(a0.t);
    const m0 = mapDataDe(a0.t, a0.decisions, false);
    const ant = { nom: 'D', arbre: arbreId, font: '', persones: Object.fromEntries(m0.md.persones.filter((p) => !p.pr).map((p) => [p.id, { x: p.x, y: p.y }])), unions: {} };
    // una persona de l'última fila sense parella
    const fulla = m0.md.persones.find((p) => !p.pr && !p.u && !p.col && p.g === Math.max(...m0.md.persones.map((q) => q.g)))!;
    const r1 = await s.desa(opsAfegeix(s.tree, 'parella', fulla.id, nova('Q', 'U')));
    expect(r1.ok).toBe(true);
    const a1 = s.arbreMapa();
    const m1 = mapDataIncremental(a1.t, m0.decisions, ant);
    // la persona de qui s'ha afegit la parella no es mou
    expect(m1.md.persones.find((p) => p.id === fulla.id)!.x).toBeCloseTo(m0.md.persones.find((p) => p.id === fulla.id)!.x, 0);
    expect(m1.md.persones).toHaveLength(m0.md.persones.length + 1);
    const q = r1.ok ? r1.ids!.p : '';
    expect((await s.desa(opsElimina(analitzaEliminacio(s.tree, s.arrel, [q])))).ok).toBe(true);
    const a2 = s.arbreMapa();
    expect(JSON.stringify(a2.t)).toBe(abans);
    const m2 = mapDataDe(a2.t, a2.decisions, false);
    expect(JSON.stringify(m2.md)).toBe(JSON.stringify(m0.md));
  }, 60_000);
});
