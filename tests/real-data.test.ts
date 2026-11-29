// Proves amb els fitxers reals de GenoPro (carpeta pare de app/ o GENO_DIR). Se salten si no hi són.
import { describe, expect, it } from 'vitest';
import { findBridges } from '../src/analysis/bridges';
import { diffLayouts, diffTrees } from '../src/analysis/compare';
import { matchAcrossTrees } from '../src/analysis/crossTree';
import { computeGenerations } from '../src/analysis/generations';
import { findByName, fullName } from '../src/analysis/graph';
import { diagnoseLayout } from '../src/analysis/layoutDiagnosis';
import { casos, hiHaCasos } from '../src/node/casos';
import { hasSource, load, type SourceKey } from '../src/node/sources';

const all: SourceKey[] = ['Aged', 'Agno', 'Bgno', 'Bged', 'Tged', 'Tgno'];
const present = all.every(hasSource) && hiHaCasos();

describe.skipIf(!present)('dades reals', () => {
  // vitest executa el cos dels describe saltats: sense dades no s'ha de llegir res
  if (!present) return void it.skip('sense dades', () => {});
  const r = Object.fromEntries(all.map((k) => [k, load(k)])) as Record<SourceKey, ReturnType<typeof load>>;
  const def = r.Agno.tree;
  const C = casos();
  const P = C.proves as Record<string, string & string[]>;
  const arrelD = findByName(def, C.arrels.definitiu)[0];

  it.each(['Aged', 'Agno', 'Bgno', 'Bged'] as const)('definitiu %s: 453 persones i 159 famílies, sense avisos', (k) => {
    expect(Object.keys(r[k].tree.persones)).toHaveLength(453);
    expect(Object.keys(r[k].tree.unions)).toHaveLength(159);
    expect(r[k].avisos).toEqual([]);
  });

  it('accents correctes (cap caràcter mal descodificat)', () => {
    for (const k of ['Aged', 'Agno', 'Tged', 'Tgno'] as const) {
      const t = r[k].tree;
      const text = t.ordre.map((id) => `${fullName(t, id)} ${t.persones[id].notes} ${t.persones[id].naixement.place ?? ''}`).join('\n');
      expect(text).not.toMatch(/[�]|Ã[\u0080-¿]|Â/);
    }
    expect(Object.values(def.persones).filter((p) => p.cognom1 === P.cognomGran).length).toBeGreaterThan(30);
    expect(fullName(def, findByName(def, P.helia)[0])).toBe(P.heliaComplet);
    expect(findByName(r.Aged.tree, P.icarDefinitiu)).toHaveLength(1);
  });

  it('A: el .ged (5) i el .gno (4) tenen les mateixes dades excepte quatre primers cognoms', () => {
    const d = diffTrees(r.Aged.tree, r.Agno.tree);
    expect(d.nomesA).toEqual([]);
    expect(d.nomesB).toEqual([]);
    expect(d.camps).toEqual(['FI157', 'FI158', 'FI159', 'FI160'].map((id) => `${id}.cognom1: "" → "${P.cognomManau}"`));
  });

  it('B: el .gno i el .ged autoorganitzats són idèntics (dades i posicions)', () => {
    expect(diffTrees(r.Bgno.tree, r.Bged.tree).camps).toEqual([]);
    const l = diffLayouts(r.Bgno.layout, r.Bged.layout);
    expect(l.translacio).toEqual({ x: 0, y: 0 });
    expect(l.persones.length + l.unions.length).toBe(0);
  });

  it('definitiu: 0 conflictes de generació, 11 generacions de -9 a +1', () => {
    const g = computeGenerations(def, arrelD);
    expect(g.conflictes).toEqual([]);
    expect(g.components).toBe(1);
    const gens = new Set(Object.values(g.gen));
    expect(Math.min(...gens)).toBe(-9);
    expect(Math.max(...gens)).toBe(1);
    expect(gens.size).toBe(11);
  });

  it('25 parelles pont, totes d\'avantpassats directes de l\'arrel', () => {
    const b = findBridges(def, arrelD);
    expect(b).toHaveLength(25);
    expect(b.every((x) => x.avantpassats)).toBe(true);
  });

  it('Torres: 19 persones i 7 famílies, .ged i .gno idèntics', () => {
    for (const k of ['Tged', 'Tgno'] as const) {
      expect(Object.keys(r[k].tree.persones)).toHaveLength(19);
      expect(Object.keys(r[k].tree.unions)).toHaveLength(7);
    }
    expect(diffTrees(r.Tged.tree, r.Tgno.tree).camps).toEqual([]);
    expect(diffLayouts(r.Tged.layout, r.Tgno.layout).persones).toEqual([]);
    expect(computeGenerations(r.Tgno.tree, findByName(r.Tgno.tree, C.arrels.torres)[0]).conflictes).toEqual([]);
  });

  it('persones compartides: tres; una filla només al definitiu', () => {
    const m = matchAcrossTrees(def, r.Tgno.tree);
    expect(m.map((x) => x.nomB).sort()).toEqual(P.compartides);
    expect(findByName(r.Tgno.tree, P.helia)).toEqual([]);
  });

  it('Torres: els dos casos destacats queden lluny de la seva fila', () => {
    const t = r.Tgno.tree;
    const s = findByName(t, C.destacats.torres[0])[0];
    const c = findByName(t, C.destacats.torres[1])[0];
    const d = diagnoseLayout(t, r.Tgno.layout, computeGenerations(t, findByName(t, C.arrels.torres)[0]).gen, [s, c]);
    expect(d.destacats[s].filesPares!).toBeGreaterThan(2);
    expect(d.destacats[c].filesForaFila).toBeGreaterThanOrEqual(2);
    expect(d.parellesDesalineades[0]).toMatchObject({ b: c });
  });
});
