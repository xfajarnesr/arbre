// Dades locals (data/*.json, ignorades per git) → entrada del full. Cap dada no passa pel repositori.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Correccio } from '../corrections/types';
import type { CrossLink, Layout, Tree, TreeFile } from '../model/types';
import { ARBRE_ALIES, ARBRE_FAJARNES_ROSELL } from '../sheet/schema';
import type { FullInput } from '../sheet/toSheet';
import { carregaDefinitiu } from './dades';

const NOM_FAJARNES_ROSELL = 'Fajarnés Rosell';
const DISPOSICIONS = ['A', 'A-gno', 'B', 'T'];

export const disponible = (app: string) => existsSync(resolve(app, 'data/torres.json')) && (existsSync(resolve(app, 'data/definitiu-net.json')) || existsSync(resolve(app, 'data/definitiu.json')));

export function carregaEntrada(app: string): FullInput {
  const json = <T>(f: string) => JSON.parse(readFileSync(resolve(app, 'data', f), 'utf8')) as T;
  const gran: TreeFile = carregaDefinitiu(app);
  const torres = json<TreeFile>('torres.json');
  const arbre = (f: TreeFile, id: string, nom: string): { id: string; arrel: string; tree: Tree } => ({
    id,
    arrel: f.arrel,
    tree: { id, nom, font: f.font, persones: f.persones, unions: f.unions, ordre: f.ordre },
  });
  const layouts = DISPOSICIONS.map((d) => {
    const layout = json<Layout>(`layouts/${d}.json`);
    return { disposicio: d, arbre: ARBRE_ALIES[layout.arbre] ?? layout.arbre, layout };
  });
  const llocs = json<{ forma: string; nom: string; ambit: string; nota?: string }[]>('llocs.json').map((l) => ({
    arbre: ARBRE_FAJARNES_ROSELL,
    nom: l.forma,
    nomLocal: l.nom,
    ambit: l.ambit,
    nota: l.nota,
  }));
  const correccions = json<{ correccions: Correccio[] }>('correccions.json').correccions.map((c) => ({ arbre: ARBRE_FAJARNES_ROSELL, c }));
  const enllacos = json<CrossLink[]>('enllacos.json').map((e) => ({
    ...e,
    propietari: ARBRE_ALIES[e.propietari] ?? e.propietari,
    membres: Object.fromEntries(Object.entries(e.membres).map(([a, id]) => [ARBRE_ALIES[a] ?? a, id])),
  }));
  return {
    arbres: [arbre(gran, ARBRE_FAJARNES_ROSELL, NOM_FAJARNES_ROSELL), arbre(torres, ARBRE_ALIES.torres, torres.nom)],
    layouts,
    llocs,
    correccions,
    enllacos,
  };
}
