// «Importa canvis»: lots d'operacions amb referències d'un lot a l'altre, contra l'Apps Script simulat.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Op, Peticio } from '../src/edit/protocol';
import { readFull } from '../src/import/sheet';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaGas, type GasSimulat } from '../src/node/gas';
import type { Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import type { RespostaOk } from '../src/web/api';
import { aplicaLots, comprovaLots, identificadors, llegeixLots } from '../src/web/importa';
import { Sessio, type Transport } from '../src/web/sessio';

const P = (id: string, noms: string, sexe: 'M' | 'F', any?: number): Person => ({
  id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: any ? { date: String(any), year: any, sortKey: any * 10000 } : {}, defuncio: {}, notes: '', fonts: [],
});
const CALDES = 'Caldes de Montbui (Vallès Oriental)';
function arbre(): Tree {
  const ps = [P('A5', 'Pare', 'M', 1960), P('A6', 'Mare', 'F', 1962), P('A8', 'Fill', 'M', 1990)];
  const us: Union[] = [{ id: 'AU3', parella: ['A5', 'A6'], fills: ['A8'], tipus: 'matrimoni' }];
  return { id: 'aa', nom: 'Arbre aa', font: { fitxer: 'aa.ged', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}
const CODIS = { x: { nom: 'Xavi', arbres: ['aa'], rol: 'editor' }, m: { nom: 'Maria', arbres: ['aa'], rol: 'editor' }, l: { nom: 'Lectora', arbres: ['aa'], rol: 'lector' } };

let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
beforeEach(() => {
  fulls = buildTabs({ arbres: [{ id: 'aa', arrel: 'A8', tree: arbre() }], layouts: [], llocs: [{ arbre: 'aa', nom: CALDES, nomLocal: 'Caldes de Montbui', ambit: 'Vallès Oriental' }], correccions: [], enllacos: [] }) as unknown as Record<string, Cell[][]>;
  gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'id' });
  gas.preparaFull();
});

/** Un navegador: sessió oberta amb la resposta del doGet i el transport contra l'Apps Script simulat. */
function obre(codi: 'x' | 'm', xarxa: { talla?: 'abans' | 'despres' } = {}) {
  const esdeveniments = { canvis: 0, desfasat: [] as string[][] };
  const t: Transport = {
    envia: async (pet: Peticio) => {
      if (xarxa.talla === 'abans') throw new Error('sense xarxa');
      const r = gas.post(JSON.parse(JSON.stringify(pet)));
      if (xarxa.talla === 'despres') throw new Error('resposta perduda');
      return r;
    },
    revisio: async (des) => gas.get({ codi, arbre: 'aa', nomes: 'revisio', des: String(des) }),
    historial: async (p) => gas.get({ codi, arbre: 'aa', historial: p }),
  };
  const resposta = JSON.parse(JSON.stringify(gas.get({ codi }))) as RespostaOk;
  const s = new Sessio(resposta, codi, t, { canvi: () => esdeveniments.canvis++, desfasat: (u) => esdeveniments.desfasat.push(u) });
  s.esperes = [0, 0];
  return { s, esdeveniments, xarxa };
}
const model = () => readFull(fulls).arbres[0].tree;

describe('Importa canvis', () => {
  const lots: Op[][] = [
    [
      { tipus: 'creaPersona', nou: 'avi', camps: { noms: 'Avi', cognom1: 'Prat', sexe: 'M', difunt: true } },
      { tipus: 'creaPersona', nou: 'avia', camps: { noms: 'Àvia', cognom1: 'Roca', sexe: 'F', difunt: true } },
      { tipus: 'creaUnio', nou: 'u1', parella: ['$avi', '$avia'], camps: { tipus: 'matrimoni' } },
      { tipus: 'afegeixFill', unio: '$u1', fill: 'A5' },
    ],
    [
      { tipus: 'creaPersona', nou: 'tia', camps: { noms: 'Tia', cognom1: 'Prat', sexe: 'F' } },
      { tipus: 'afegeixFill', unio: '$u1', fill: '$tia' },
      { tipus: 'creaNota', persona: '$avi', camps: { text: '$avi no es toca al text' } },
    ],
  ];
  it('comprova sense desar res i aplica els lots amb referències de l’un a l’altre', async () => {
    const { s } = obre('x');
    expect(comprovaLots(s, lots)).toMatchObject({ persones: 3 });
    expect(comprovaLots(s, lots).error).toBeUndefined();
    expect(Object.keys(model().persones)).toHaveLength(3);
    const r = await aplicaLots(s, lots, () => {}, 0);
    expect(r).toMatchObject({ fets: 2 });
    expect(r.error).toBeUndefined();
    const u = Object.values(model().unions).find((x) => x.fills.includes('A5'))!;
    expect(u.fills).toHaveLength(2);
    expect(u.parella).toHaveLength(2);
    expect(identificadors(s)).toContain('A5 Pare Prat Vila');
    for (const op of [...r.ops].reverse()) expect(await s.desfes(op)).toMatchObject({ ok: true });
    expect(Object.keys(model().persones)).toHaveLength(3);
  });
  it('un error no deixa el lot a mitges', async () => {
    const { s } = obre('x');
    const dolent: Op[][] = [lots[0], [{ tipus: 'afegeixFill', unio: '$noHiEs', fill: 'A6' }]];
    expect(comprovaLots(s, dolent).error).toMatch(/^Lot 2/);
    expect(await aplicaLots(s, dolent, () => {}, 0)).toMatchObject({ fets: 1 });
  });
  it('text que no serveix', () => {
    for (const t of ['', '{}', '[]', '[1]', '[[]]', '[{"tipus":"desfes","op":"o1"}]']) expect(() => llegeixLots(t)).toThrow();
  });
});
