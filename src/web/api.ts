// Protocol de la web app d'Apps Script (apps-script/Codi.gs) i pas de la resposta al model.
import { computeGenerations } from '../analysis/generations';
import { readFull, type Fulls } from '../import/sheet';
import type { Decisions } from '../layout/columnBlocks';
import type { TreeFile } from '../model/types';
import { VERSIO_MOTOR } from '../viz/dades';

export interface RespostaOk {
  ok: true;
  versio: 1;
  arbre: string;
  rol: 'lector' | 'editor';
  nom: string;
  titol: string;
  generat: string;
  fulls: Fulls;
}
export interface RespostaError {
  ok: false;
  error: 'codi' | 'massa-intents' | 'config' | 'intern';
  missatge: string;
}
export type Resposta = RespostaOk | RespostaError;

/** Clau de Config on es desen les decisions de l'optimitzador d'un arbre. */
export const clauDecisions = (arbre: string) => `motor.${arbre}.decisions`;

export interface DecisionsDesades extends Decisions {
  versio: string;
}

export function decisionsDeConfig(config: Record<string, string>, arbre: string): Decisions | undefined {
  const raw = config[clauDecisions(arbre)];
  if (!raw) return undefined;
  try {
    const d = JSON.parse(raw) as DecisionsDesades;
    if (d.versio !== VERSIO_MOTOR || !Array.isArray(d.girades) || typeof d.costats !== 'object') return undefined;
    return { girades: d.girades, costats: d.costats };
  } catch {
    return undefined;
  }
}

export const decisionsPerDesar = (d: Decisions): string => JSON.stringify({ versio: VERSIO_MOTOR, girades: d.girades, costats: d.costats });

/** Resposta de l'Apps Script → arbre amb generacions (TreeFile) i, si n'hi ha, les decisions desades. */
export function arbreDeResposta(r: RespostaOk): { t: TreeFile; decisions?: Decisions; avisos: string[] } {
  const full = readFull(r.fulls);
  const a = full.arbres.find((x) => x.id === r.arbre);
  if (!a) throw new Error(`La resposta no conté l'arbre «${r.arbre}»`);
  if (!a.tree.persones[a.arrel]) throw new Error(`L'arrel «${a.arrel}» no és a Persones`);
  const g = computeGenerations(a.tree, a.arrel);
  const t: TreeFile = { ...a.tree, arrel: a.arrel, generacio: g.gen };
  // Avisos esperats del filtratge per arbre: les persones compartides apunten a altres arbres.
  const avisos = full.avisos.filter((x) => !x.startsWith('Compartides:'));
  return { t, decisions: decisionsDeConfig(full.config, r.arbre), avisos };
}
