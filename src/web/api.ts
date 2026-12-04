// Protocol de la web app d'Apps Script (apps-script/Codi.gs) i pas de la resposta al model.
import { computeGenerations } from '../analysis/generations';
import { readFull, type Fulls } from '../import/sheet';
import type { Decisions, Fixades } from '../layout/columnBlocks';
import { DISPOSICIO_VISOR } from '../sheet/schema';
import type { TreeFile } from '../model/types';
import { VERSIO_MOTOR } from '../viz/dades';
import { aplicaCanvis, respon } from '../edit/motor';
import type { Acces, Canvi, Peticio, RespostaEscriptura, RespostaFoto, RespostaHistorial, RespostaMiniatures, RespostaRevisio } from '../edit/protocol';
import { MagatzemMemoria } from '../edit/taula';

export interface RespostaOk {
  ok: true;
  /** 1: Apps Script de la 2.1 (només lectura). 2: 3.1 (arbres, revisió, entorn). */
  versio: 1 | 2;
  arbre: string;
  rol: 'lector' | 'editor';
  nom: string;
  titol: string;
  generat: string;
  fulls: Fulls;
  /** Arbres als quals dona accés el codi (versió 2). */
  arbres?: string[];
  /** 3.5: id i nom de cada arbre del codi que existeix al full (per al selector d'arbre). */
  arbresInfo?: { id: string; nom: string }[];
  /** Nom de la persona del codi (el que surt a Canvis). */
  usuari?: string;
  /** Revisió del full en el moment de la lectura: s'envia amb cada escriptura. */
  revisio?: number;
  /** «proves» a la implementació de proves. */
  entorn?: string;
  /** Versió del Codi.gs desplegat. */
  codiVersio?: string;
}
export interface RespostaError {
  ok: false;
  error: 'codi' | 'massa-intents' | 'config' | 'intern' | 'permis';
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

/** Resposta de l'Apps Script → arbre amb generacions (TreeFile), les decisions desades i les fitxes fixades a mà. */
export function arbreDeResposta(r: RespostaOk): { t: TreeFile; decisions?: Decisions; fixades: Fixades; avisos: string[] } {
  return arbreDeFulls(r.fulls, r.arbre);
}

export function arbreDeFulls(fulls: Fulls, arbre: string): { t: TreeFile; decisions?: Decisions; fixades: Fixades; avisos: string[] } {
  const full = readFull(fulls, { canoniques: true });
  const a = full.arbres.find((x) => x.id === arbre);
  if (!a) throw new Error(`La resposta no conté l'arbre «${arbre}»`);
  if (!a.tree.persones[a.arrel]) throw new Error(`L'arrel «${a.arrel}» no és a Persones`);
  const g = computeGenerations(a.tree, a.arrel);
  const t: TreeFile = { ...a.tree, arrel: a.arrel, generacio: g.gen };
  // Avisos esperats del filtratge per arbre: les persones compartides apunten a altres arbres.
  const avisos = full.avisos.filter((x) => !x.startsWith('Compartides:'));
  return { t, decisions: decisionsDeConfig(full.config, arbre), fixades: fixadesDe(full.fixades, arbre, t), avisos };
}

/** Fitxes fixades a mà al visor (només persones de l'arbre que es veuen al mapa; la y és la de la fila). */
export function fixadesDe(fs: ReturnType<typeof readFull>['fixades'], arbre: string, t: TreeFile): Fixades {
  const out: Fixades = {};
  for (const f of fs) if (f.arbre === arbre && f.disposicio === DISPOSICIO_VISOR && f.element === 'persona' && t.generacio[f.id] !== undefined) out[f.id] = { x: f.x };
  return out;
}

/**
 * Envia una petició d'escriptura a l'Apps Script. El cos va com a text/plain perquè el navegador no faci
 * la consulta prèvia de CORS (preflight), que les web apps d'Apps Script no contesten.
 */
export async function envia(api: string, pet: Peticio): Promise<RespostaEscriptura> {
  const r = await fetch(api, { method: 'POST', body: JSON.stringify(pet), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as RespostaEscriptura;
}

/**
 * Aplica la petició a la còpia local de les pestanyes (canvi optimista), amb el mateix motor que l'Apps Script.
 * Les pestanyes es modifiquen in situ. Sense Canvis complets al navegador, no es detecten conflictes: ho fa el servidor.
 */
export function aplicaLocal(fulls: Fulls, pet: Peticio, acces: Acces, ara?: Date): RespostaEscriptura {
  return respon(new MagatzemMemoria(fulls), pet, acces, ara);
}

export function aplicaCanvisLocals(fulls: Fulls, canvis: Canvi[]): void {
  aplicaCanvis(new MagatzemMemoria(fulls), canvis);
}

async function consulta<T>(api: string, params: Record<string, string>): Promise<T | RespostaError> {
  const q = new URLSearchParams(params).toString();
  const r = await fetch(`${api}${api.includes('?') ? '&' : '?'}${q}`, { cache: 'no-store', redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T | RespostaError;
}
export const demanaRevisio = (api: string, codi: string, arbre: string, des: number) =>
  consulta<RespostaRevisio>(api, { codi, arbre, nomes: 'revisio', des: String(des) });
export const demanaHistorial = (api: string, codi: string, arbre: string, persona: string) =>
  consulta<RespostaHistorial>(api, { codi, arbre, historial: persona });
/** Miniatures de les fotos (3.4): totes, o només les dels ids (les que no són a la memòria cau). */
export const demanaMiniatures = (api: string, codi: string, arbre: string, ids?: string[]) =>
  consulta<RespostaMiniatures>(api, { codi, arbre, nomes: 'miniatures', ...(ids ? { ids: ids.join(',') } : {}) });
/** La foto gran, sota demanda. */
export const demanaFoto = (api: string, codi: string, arbre: string, id: string) => consulta<RespostaFoto>(api, { codi, arbre, foto: id });
