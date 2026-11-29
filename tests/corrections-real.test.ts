import { casos, hiHaCasos } from '../src/node/casos';
// Proves amb les dades reals (data/ és local i ignorat per git): s'ometen si no hi són.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { aplicarCorreccions, revertirCorreccions, validarCorreccions } from '../src/corrections/apply';
import { LLOCS } from '../src/corrections/llocs';
import type { FitxerCorreccions } from '../src/corrections/types';
import type { TreeFile } from '../src/model/types';

const DATA = resolve(import.meta.dirname, '../data');
const hi = existsSync(resolve(DATA, 'definitiu.json')) && existsSync(resolve(DATA, 'correccions.json'));
const llegir = <T>(f: string) => JSON.parse(readFileSync(resolve(DATA, f), 'utf8')) as T;

describe.skipIf(!hi)('correccions sobre el definitiu real', () => {
  const brut = hi ? llegir<TreeFile>('definitiu.json') : (undefined as never);
  const cs = hi ? llegir<FitxerCorreccions>('correccions.json').correccions : [];
  const net = hi ? aplicarCorreccions(brut, cs) : (undefined as never);

  it('el fitxer de correccions és vàlid i totes s\'apliquen sense conflictes', () => {
    expect(validarCorreccions(cs)).toEqual([]);
    expect(net.informe.recompte.conflicte).toBe(0);
    expect(net.informe.recompte.inexistent).toBe(0);
  });
  it('no es perd ni s\'inventa cap persona ni unió', () => {
    expect(Object.keys(net.arbre.persones)).toEqual(Object.keys(brut.persones));
    expect(net.arbre.unions).toEqual(brut.unions);
  });
  it('és idempotent', () => {
    expect(aplicarCorreccions(net.arbre, cs).arbre).toEqual(net.arbre);
  });
  it('és reversible: revertir el net dóna exactament el definitiu', () => {
    expect(revertirCorreccions(net.arbre, cs).arbre).toEqual(brut);
  });
  it.skipIf(!hiHaCasos())('els fills de l\'arrel duen els cognoms corregits', () => {
    const c = casos().proves;
    for (const noms of c.fills as string[]) {
      const p = Object.values(net.arbre.persones).find((x) => x.noms === noms)!;
      expect([p.cognom1, p.cognom2]).toEqual(c.cognomsFills);
    }
  });
  it('tots els llocs són de la llista normalitzada', () => {
    const formes = new Set(LLOCS.map((l) => l.forma));
    for (const p of Object.values(net.arbre.persones)) for (const l of [p.naixement.place, p.defuncio.place]) if (l) expect(formes.has(l), `${p.id}: ${l}`).toBe(true);
  });
  it('cap lloc porta text de nota i les notes que hi havia es conserven', () => {
    for (const p of Object.values(net.arbre.persones)) expect(p.naixement.place ?? '').not.toMatch(/Càncer|Casada/);
    expect(Object.values(net.arbre.persones).some((p) => /Saragossa\. Càncer/.test(p.notes))).toBe(true);
  });
  it('les 33 persones sense nom queden marcades i cap persona nova rep un nom inventat', () => {
    const sense = Object.values(brut.persones).filter((p) => !p.noms.trim()).map((p) => p.id);
    expect(sense).toHaveLength(33);
    for (const id of sense) {
      expect(net.arbre.persones[id].revisar).toContain('sense nom de pila');
      expect(net.arbre.persones[id].noms).toBe('');
    }
  });
});
