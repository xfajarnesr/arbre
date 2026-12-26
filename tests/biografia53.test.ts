// 5.3: la biografia (columna nova de Persones) al full, al motor, al GEDCOM i al formulari. Dades inventades.
import { beforeEach, describe, expect, it } from 'vitest';
import { exportGedcom } from '../src/export/gedcom';
import { importGedcom } from '../src/import/gedcom';
import { readFull } from '../src/import/sheet';
import type { Tree } from '../src/model/types';
import { carregaGas, type GasSimulat } from '../src/node/gas';
import type { Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import { operacions, valorsDe } from '../src/web/formulari';
import { dadesFitxaGran } from '../src/web/fitxaGranDades';

const TEXT = `Va néixer a Vic i va fer de moliner.\n\nEls diumenges tocava l'acordió. ${'Una frase llarga per partir la línia. '.repeat(6).trim()}`;
const arbre = (biografia?: string): Tree => ({
  id: 'aa', nom: 'Arbre aa', font: { fitxer: 'aa.ged', format: 'gedcom' }, unions: {}, ordre: ['A1'],
  persones: { A1: { id: 'A1', noms: 'Pere', cognom1: 'Prova', cognom2: '', sexe: 'M', naixement: {}, defuncio: {}, notes: 'Nota d’abans', fonts: [], notesLlista: [{ titol: 'Pista', text: 'Mirar el padró' }], ...(biografia ? { biografia } : {}) } },
});
let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
const ed = (camps: unknown) => gas.post({ codi: 'ed', arbre: 'aa', revisio: Number(fulls.Config.find((r) => r[0] === 'revisio')![1]), ops: [{ tipus: 'editaPersona', id: 'A1', camps }] }) as { ok: boolean; op: string; error?: string };
const bio = () => readFull(fulls).arbres[0].tree.persones.A1.biografia;

beforeEach(() => {
  fulls = buildTabs({ arbres: [{ id: 'aa', arrel: 'A1', tree: arbre() }], layouts: [], llocs: [], correccions: [], enllacos: [] }) as unknown as Record<string, Cell[][]>;
  for (const r of fulls.Persones) r.pop(); // un full d'abans: sense la columna
  gas = carregaGas(fulls, { CODIS: JSON.stringify({ ed: { nom: 'Ed', arbres: ['aa'], rol: 'editor' } }), FULL_ID: 'x' });
});

describe('5.3 biografia', () => {
  it('preparaFull crea la columna al final i no toca res més', () => {
    const abans = fulls.Persones.map((r) => r.slice());
    expect(bio()).toBeUndefined();
    gas.preparaFull();
    expect(fulls.Persones[0].at(-1)).toBe('biografia');
    abans.forEach((r, i) => expect(fulls.Persones[i].slice(0, r.length)).toEqual(r));
  });
  it('es desa amb paràgrafs, queda a Canvis i es desfà', () => {
    gas.preparaFull();
    const r = ed({ biografia: TEXT });
    expect(r.ok).toBe(true);
    expect(bio()).toBe(TEXT);
    expect(fulls.Canvis.some((c) => c[6] === 'biografia')).toBe(true);
    gas.post({ codi: 'ed', arbre: 'aa', ops: [{ tipus: 'desfes', op: r.op }] });
    expect(bio()).toBeUndefined();
    expect(ed({ biografia: '=A1' }).ok).toBe(false);
  });
  it('sense la columna, el motor avisa en lloc de perdre el text', () => {
    gas.preparaFull();
    for (const r of fulls.Persones) r.pop();
    expect(ed({ biografia: TEXT })).toMatchObject({ ok: false, error: 'config' });
  });
  it('GEDCOM: anada i tornada, sense barrejar-se amb les notes', () => {
    const ged = exportGedcom(arbre(TEXT));
    expect(ged).toContain('2 _BIOGRAFIA Y');
    const p = importGedcom(new TextEncoder().encode(ged), { id: 'aa', nom: '', fitxer: '', layoutNom: '' }).tree.persones.A1;
    expect(p).toMatchObject({ biografia: TEXT, notes: 'Nota d’abans', notesLlista: [{ titol: 'Pista', text: 'Mirar el padró' }] });
  });
  it('formulari i fitxa gran', () => {
    const t = arbre('Vell'), ini = valorsDe(t, 'A1'), ara = structuredClone(ini);
    expect(ini.biografia).toBe('Vell');
    expect(operacions('A1', ini, ara, []).ops).toEqual([]);
    ara.biografia = ' Nou ';
    expect(operacions('A1', ini, ara, []).ops).toEqual([{ tipus: 'editaPersona', id: 'A1', camps: { biografia: 'Nou' } }]);
    expect(dadesFitxaGran(t, 'A1', [])!.biografia).toBe('Vell');
  });
});
