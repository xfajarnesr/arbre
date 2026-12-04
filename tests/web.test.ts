// Sessió 2.1: web app d'Apps Script (simulada) → resposta → model → MapData, igual que el visor publicat.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaDefinitiu } from '../src/node/dades';
import { carregaGas } from '../src/node/gas';
import { readXlsx } from '../src/node/xlsx';
import { buildTabs, type FullInput } from '../src/sheet/toSheet';
import { mapDataDe } from '../src/viz/dades';
import { arbreDeResposta, clauDecisions, decisionsDeConfig, decisionsPerDesar, type Resposta, type RespostaOk } from '../src/web/api';

const P = (id: string, noms: string, sexe: 'M' | 'F', any?: number): Person => ({
  id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: any ? { date: String(any), year: any, sortKey: any * 10000 } : {}, defuncio: {}, notes: 'nota privada', fonts: [],
});
/** Arbre sintètic de tres generacions: avis (2 parelles), pares, fills. */
function arbre(id: string, prefix: string): Tree {
  const ps = [
    P(`${prefix}1`, 'Avi', 'M', 1930), P(`${prefix}2`, 'Àvia', 'F', 1932), P(`${prefix}3`, 'Avi', 'M', 1931), P(`${prefix}4`, 'Àvia', 'F', 1933),
    P(`${prefix}5`, 'Pare', 'M', 1960), P(`${prefix}6`, 'Mare', 'F', 1962), P(`${prefix}7`, 'Tia', 'F', 1958),
    P(`${prefix}8`, 'Fill', 'M', 1990), P(`${prefix}9`, 'Filla', 'F', 1993),
  ];
  const U = (n: number, parella: string[], fills: string[]): Union => ({ id: `${prefix}U${n}`, parella, fills, tipus: 'matrimoni' });
  const us = [U(1, [`${prefix}1`, `${prefix}2`], [`${prefix}7`, `${prefix}5`]), U(2, [`${prefix}3`, `${prefix}4`], [`${prefix}6`]), U(3, [`${prefix}5`, `${prefix}6`], [`${prefix}8`, `${prefix}9`])];
  return { id, nom: `Arbre ${id}`, font: { fitxer: `${id}.ged`, format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}
const entrada: FullInput = {
  arbres: [{ id: 'aa', arrel: 'A8', tree: arbre('aa', 'A') }, { id: 'bb', arrel: 'B8', tree: arbre('bb', 'B') }],
  layouts: [{ disposicio: 'X', arbre: 'aa', layout: { nom: 'X', arbre: 'aa', font: 'x', persones: { A1: { x: 1, y: 2 } }, unions: {} } }],
  llocs: [],
  correccions: [{ arbre: 'aa', c: { id: 'C1', tipus: 'persona', objecte: 'A1', camp: 'noms', antic: 'a', nou: 'b', motiu: 'm', font: 'f', categoria: 'c', estat: 'aplicada' } }],
  enllacos: [{ id: 'g-1', propietari: 'aa', membres: { aa: 'A8', bb: 'B8' } }],
};
const CODIS = { 'lector-aa-123': { arbre: 'aa', rol: 'lector' }, 'lector-bb-456': { arbre: 'bb', rol: 'lector' } };
const crida = (gas: ReturnType<typeof carregaGas>, codi?: string) => JSON.parse(gas.doGet({ parameter: codi === undefined ? {} : { codi } }).getContent()) as Resposta;

describe('Apps Script (simulat)', () => {
  const fulls = buildTabs(entrada);
  it('codi incorrecte o absent: error, sense dades, i una espera', () => {
    const gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS) });
    for (const c of [undefined, '', 'res', 'LECTOR-AA-123', 'constructor', '__proto__']) {
      const r = crida(gas, c);
      expect(r).toMatchObject({ ok: false, error: 'codi' });
      expect(JSON.stringify(r)).not.toContain('Prat');
    }
    expect(gas.esperes).toHaveLength(6);
  });
  it('després de 30 intents fallits, bloqueja fins i tot el codi bo', () => {
    const gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS) });
    for (let i = 0; i < 30; i++) crida(gas, `x${i}`);
    expect(crida(gas, 'lector-aa-123')).toMatchObject({ ok: false, error: 'massa-intents' });
  });
  it('sense CODIS: error de configuració', () => {
    expect(crida(carregaGas(fulls, {}), 'lector-aa-123')).toMatchObject({ ok: false, error: 'config' });
  });
  it('codi bo: només les files del seu arbre, i Canvis, Fonts i Posicions només amb la capçalera', () => {
    const gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS) });
    const r = crida(gas, ' lector-bb-456 ') as RespostaOk;
    expect(r).toMatchObject({ ok: true, versio: 2, arbre: 'bb', arbres: ['bb'], rol: 'lector', nom: 'Arbre bb', revisio: 0, entorn: '' });
    const ia = r.fulls.Persones[0].indexOf('arbre');
    // 3.5: més la fitxa canònica (de l'arbre aa) de la persona compartida B8, que és la que es veu a bb.
    expect(r.fulls.Persones.slice(1).map((f) => f[ia])).toEqual([...Array(9).fill('bb'), 'aa']);
    expect(r.fulls.Persones.at(-1)![1]).toBe('A8');
    expect(r.fulls.Unions).toHaveLength(4);
    for (const t of ['Canvis', 'Fonts', 'Posicions']) expect(r.fulls[t]).toHaveLength(1);
    expect(r.fulls.Config.some((f) => String(f[0]).startsWith('arbre.aa.'))).toBe(false);
    expect(r.fulls.Config.some((f) => String(f[0]) === 'arbre.bb.arrel')).toBe(true);
  });
  it('resposta → model → MapData; les decisions desades a Config fan servir el camí ràpid', () => {
    const gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS) });
    const r = crida(gas, 'lector-aa-123') as RespostaOk;
    const { t, decisions, avisos } = arbreDeResposta(r);
    expect(avisos).toEqual([]);
    expect(decisions).toBeUndefined();
    expect(Object.keys(t.persones)).toHaveLength(9);
    expect(t.generacio).toMatchObject({ A8: 0, A5: -1, A1: -2 });
    const complet = mapDataDe(t);
    expect(complet.optimitzat).toBe(true);
    // les decisions viatgen per Config
    const config = { [clauDecisions('aa')]: decisionsPerDesar(complet.decisions) };
    const d = decisionsDeConfig(config, 'aa')!;
    expect(d).toEqual(complet.decisions);
    const rapid = mapDataDe(t, d);
    expect(rapid.optimitzat).toBe(false);
    expect(rapid.md).toEqual(complet.md);
    expect(decisionsDeConfig({ [clauDecisions('aa')]: '{"versio":"una-altra","girades":[],"costats":{}}' }, 'aa')).toBeUndefined();
    expect(decisionsDeConfig({ [clauDecisions('aa')]: 'no és json' }, 'aa')).toBeUndefined();
  });
  it('provaLector escriu un resum al registre', () => {
    const gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS) });
    gas.provaLector();
    expect(gas.logs[0]).toMatch(/^arbre aa · revisió 0 · Persones 9, Unions 3, Fills 5/);
  });
});

const XLSX = resolve(import.meta.dirname, '../data/full.xlsx');
describe.skipIf(!existsSync(XLSX))('amb el full real (data/full.xlsx)', () => {
  it('el visor publicat dibuixa exactament el mateix mapa que el visor local de la 0.5', { timeout: 150_000 }, () => {
    const fulls = readXlsx(readFileSync(XLSX));
    const gas = carregaGas(fulls, { CODIS: JSON.stringify({ k: { arbre: 'fajarnes-rosell', rol: 'lector' } }) });
    const r = crida(gas, 'k') as RespostaOk;
    expect(r.ok).toBe(true);
    const { t, avisos } = arbreDeResposta(r);
    // «versio_esquema» és un número a l'.xlsx: és inofensiu (la lectura el passa a text)
    expect(avisos.filter((a) => !a.startsWith('Config!valor'))).toEqual([]);
    const local = mapDataDe(carregaDefinitiu(resolve(import.meta.dirname, '..')));
    const web = mapDataDe(t, local.decisions);
    expect(web.ms.motor).toBeLessThan(1000);
    expect({ ...web.md, arbre: '', nom: '' }).toEqual({ ...local.md, arbre: '', nom: '' });
    // i l'optimitzador, a partir del full, arriba a les mateixes decisions
    expect(mapDataDe(t, undefined, false).decisions).toEqual(local.decisions);
  });
});
