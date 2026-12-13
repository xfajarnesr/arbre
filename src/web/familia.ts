// Afegir i eliminar parents des de la fitxa (3.3), com a dades: quines relacions es poden afegir, quines
// operacions del motor (src/edit) cal enviar i què passa si s'elimina algú. Sense DOM: es prova a Node.
import { indexTree, type Index } from '../analysis/graph';
import type { CampsPersona, Op } from '../edit/protocol';
import { parseDate } from '../import/common';
import type { Tree } from '../model/types';

export type Relacio = 'pare' | 'mare' | 'parella' | 'fill' | 'germa';
export const RELACIONS: Relacio[] = ['pare', 'mare', 'parella', 'fill', 'germa'];
export const NOM_RELACIO: Record<Relacio, string> = { pare: 'Pare', mare: 'Mare', parella: 'Parella', fill: 'Fill o filla', germa: 'Germà o germana' };

const nom = (t: Tree, id: string) => {
  const p = t.persones[id];
  return p ? [p.noms || '?', p.cognom1].filter(Boolean).join(' ') : id;
};

/** Què es pot afegir a una persona i, si no es pot, per què. */
export function relacionsPossibles(t: Tree, id: string, idx: Index = indexTree(t)): { rel: Relacio; motiu?: string }[] {
  const u = idx.origen.get(id);
  const pares = u ? t.unions[u].parella : [];
  const sexe = (s: string) => pares.some((p) => t.persones[p]?.sexe === s);
  return RELACIONS.map((rel) => {
    if (rel === 'pare' || rel === 'mare') {
      if (pares.length >= 2) return { rel, motiu: 'Ja té pare i mare.' };
      if (sexe(rel === 'pare' ? 'M' : 'F')) return { rel, motiu: `Ja té ${rel}.` };
    }
    if (rel === 'germa' && !u) return { rel, motiu: 'Primer cal afegir-li el pare o la mare.' };
    return { rel };
  });
}

/** Amb quina unió pot tenir un fill: les seves unions i, al final, una de nova amb l'altre progenitor desconegut. */
export function unionsPerFill(t: Tree, id: string, idx: Index = indexTree(t)): { id: string | null; text: string }[] {
  const us: { id: string | null; text: string }[] = (idx.unionsDe.get(id) ?? []).map((u) => {
    const altra = t.unions[u].parella.find((p) => p !== id);
    return { id: u, text: altra ? `Amb ${nom(t, altra)}` : 'Amb l’altre progenitor desconegut' };
  });
  if (!us.some((u) => u.id && t.unions[u.id].parella.length === 1)) us.push({ id: null, text: 'Amb un altre progenitor (desconegut)' });
  return us;
}

/**
 * Qui s'afegeix: una persona nova, una que ja és a l'arbre, o (3.5) una d'un altre arbre: es crea aquí amb una
 * còpia de les dades i s'enllaça amb la de l'altre arbre (que és la fitxa canònica, on s'editen les dades).
 */
export type Qui = { nova: CampsPersona } | { existent: string } | { externa: { arbre: string; id: string; camps: CampsPersona } };

export interface OpcionsAfegeix {
  /** Per a un fill: la unió (null = una de nova, amb l'altre progenitor desconegut). */
  unio?: string | null;
  /** Per a una parella: el tipus d'unió. */
  tipusUnio?: string;
  /** Ordre actual dels fills d'una unió (pestanya Fills), per posar el nou fill on li toca per naixement. */
  ordres?: (unio: string) => Map<string, number>;
}

/** L'any de naixement de qui s'afegeix (per ordenar germans). */
function anyDe(t: Tree, qui: Qui): number | undefined {
  if ('existent' in qui) return t.persones[qui.existent]?.naixement.year;
  const d = 'externa' in qui ? qui.externa.camps.naix_data : qui.nova.naix_data;
  return typeof d === 'string' && d ? parseDate(d).year : undefined;
}

/** Lloc del fill nou entre els germans: davant del primer que va néixer més tard (si no, al final). */
export function ordreFill(t: Tree, unio: string, any: number | undefined, ordres?: Map<string, number>): number | undefined {
  if (any === undefined || !ordres) return undefined;
  const fills = (t.unions[unio]?.fills ?? []).filter((f) => ordres.has(f));
  const i = fills.findIndex((f) => {
    const a = t.persones[f]?.naixement.year;
    return a !== undefined && a > any;
  });
  if (i < 0) return undefined;
  const o = (f: string) => ordres.get(f)!;
  return i === 0 ? o(fills[0]) - 1 : (o(fills[i - 1]) + o(fills[i])) / 2;
}

/**
 * Operacions per afegir `qui` com a `rel` de la persona `de`. La persona nova va com a «$p» i la unió nova com a «$u»
 * (tot en una sola petició: es desa o es desfà de cop).
 */
export function opsAfegeix(t: Tree, rel: Relacio, de: string, qui: Qui, op: OpcionsAfegeix = {}): Op[] {
  const idx = indexTree(t);
  const ops: Op[] = [];
  const P = 'existent' in qui ? qui.existent : '$p';
  if ('nova' in qui) ops.push({ tipus: 'creaPersona', nou: 'p', camps: qui.nova });
  if ('externa' in qui) ops.push({ tipus: 'creaPersona', nou: 'p', camps: qui.externa.camps });
  const sexeP = 'existent' in qui ? t.persones[qui.existent]?.sexe : String(('externa' in qui ? qui.externa.camps : qui.nova).sexe ?? 'U');
  const fill = (unio: string) => {
    const ordre = unio.startsWith('$') ? undefined : ordreFill(t, unio, anyDe(t, qui), op.ordres?.(unio));
    ops.push({ tipus: 'afegeixFill', unio, fill: P, ...(ordre !== undefined ? { ordre } : {}) });
  };
  switch (rel) {
    case 'pare':
    case 'mare': {
      const u = idx.origen.get(de);
      if (u) ops.push({ tipus: 'posaParella', unio: u, persona: P });
      else ops.push({ tipus: 'creaUnio', nou: 'u', parella: [P] }, { tipus: 'afegeixFill', unio: '$u', fill: de });
      break;
    }
    case 'parella': {
      // Primer l'home quan se sap (com a la resta de l'arbre).
      const parella = t.persones[de]?.sexe === 'F' && sexeP === 'M' ? [P, de] : [de, P];
      ops.push({ tipus: 'creaUnio', nou: 'u', parella, ...(op.tipusUnio ? { camps: { tipus: op.tipusUnio } } : {}) });
      break;
    }
    case 'fill': {
      if (op.unio) fill(op.unio);
      else {
        ops.push({ tipus: 'creaUnio', nou: 'u', parella: [de] });
        fill('$u');
      }
      break;
    }
    case 'germa': {
      const u = idx.origen.get(de);
      if (!u) throw new Error('Per afegir un germà cal que tingui pare o mare.');
      fill(u);
      break;
    }
  }
  if ('externa' in qui) ops.push({ tipus: 'comparteix', persona: '$p', arbre: qui.externa.arbre, id: qui.externa.id });
  return ops;
}

/**
 * La còpia de les dades d'una persona d'un altre arbre per crear-la aquí (3.5). Els llocs no hi van (són de la
 * pestanya Llocs de l'altre arbre); igualment, aquí es veuran les dades de la fitxa canònica.
 */
export function campsCopia(p: Tree['persones'][string]): CampsPersona {
  const c: CampsPersona = { noms: p.noms, cognom1: p.cognom1, cognom2: p.cognom2, sexe: p.sexe };
  if (p.naixement.date) c.naix_data = p.naixement.date;
  if (p.defuncio.date) c.mort_data = p.defuncio.date;
  if (p.defuncio.isDead) c.difunt = true;
  if (p.professions?.length) c.professio = p.professions.join('; ');
  if (p.defuncio.causa) c.mort_causa = p.defuncio.causa;
  for (const k of Object.keys(c) as (keyof CampsPersona)[]) if (c[k] === '' || c[k] === undefined) delete c[k];
  return c;
}

// ── Eliminar ──────────────────────────────────────────────────────────────

export interface Analisi {
  /** Persones que s'eliminen: les triades i, si s'ha demanat, les que quedarien desconnectades. */
  persones: string[];
  /** Unions que s'eliminen perquè ja no tenen sentit (sense cap progenitor, o un sol membre sense fills). */
  unionsEliminades: { id: string; motiu: string }[];
  /** Unions que es conserven amb un sol membre (i els seus fills). */
  unionsUnMembre: { id: string; membre: string; fills: string[] }[];
  /** Fills que es queden sense pares (la unió d'on venien es queda sense cap progenitor). */
  fillsSensePares: string[];
  /** Persones que ja no estarien connectades amb l'arrel: deixarien de veure's al mapa. */
  desconnectades: string[];
  /** Les desconnectades també s'eliminen (són dins de `persones`). */
  ambDesconnectades: boolean;
  /** No es pot eliminar (p. ex. l'arrel). */
  error?: string;
}

/** Què passaria si s'eliminessin aquestes persones. */
export function analitzaEliminacio(t: Tree, arrel: string, ids: string[], ambDesconnectades = true): Analisi {
  const buit: Analisi = { persones: ids, unionsEliminades: [], unionsUnMembre: [], fillsSensePares: [], desconnectades: [], ambDesconnectades };
  if (ids.includes(arrel)) return { ...buit, error: `És l'arrel de l'arbre (el mapa es dibuixa a partir de ${nom(t, arrel)}): no es pot eliminar.` };
  const fora = new Set(ids);
  const calcula = () => {
    const eliminades: Analisi['unionsEliminades'] = [];
    const unMembre: Analisi['unionsUnMembre'] = [];
    const sensePares: string[] = [];
    const veins = new Map<string, string[]>();
    const uneix = (ms: string[]) => {
      for (const a of ms) veins.set(a, [...(veins.get(a) ?? []), ...ms.filter((b) => b !== a)]);
    };
    for (const u of Object.values(t.unions)) {
      const rp = u.parella.filter((p) => !fora.has(p));
      const rf = u.fills.filter((f) => !fora.has(f));
      const tocada = rp.length < u.parella.length || rf.length < u.fills.length;
      if (!tocada) {
        uneix([...rp, ...rf]);
        continue;
      }
      if (!rp.length) {
        eliminades.push({ id: u.id, motiu: rf.length ? 'es queda sense cap progenitor' : 'es queda buida' });
        sensePares.push(...rf);
      } else if (rp.length === 1 && !rf.length) eliminades.push({ id: u.id, motiu: `només hi quedaria ${nom(t, rp[0])}` });
      else {
        if (rp.length === 1) unMembre.push({ id: u.id, membre: rp[0], fills: rf });
        uneix([...rp, ...rf]);
      }
    }
    const vist = new Set([arrel]);
    const cua = [arrel];
    while (cua.length) for (const v of veins.get(cua.pop()!) ?? []) if (!vist.has(v)) (vist.add(v), cua.push(v));
    const desconnectades = t.ordre.filter((id) => t.persones[id] && !fora.has(id) && !vist.has(id));
    return { eliminades, unMembre, sensePares, desconnectades };
  };
  let r = calcula();
  // Només les que es desconnecten per culpa d'aquesta eliminació (les que ja ho estaven abans no es toquen).
  const abans = new Set(analitzaConnexio(t, arrel));
  const noves = r.desconnectades.filter((id) => !abans.has(id));
  if (ambDesconnectades && noves.length) {
    for (const id of noves) fora.add(id);
    r = calcula();
  }
  return {
    persones: [...fora],
    unionsEliminades: r.eliminades,
    unionsUnMembre: r.unMembre,
    fillsSensePares: r.sensePares.filter((f) => !fora.has(f)),
    desconnectades: noves,
    ambDesconnectades,
  };
}

/** Persones que ara mateix no estan connectades amb l'arrel (no surten al mapa). */
export function analitzaConnexio(t: Tree, arrel: string): string[] {
  const veins = new Map<string, string[]>();
  for (const u of Object.values(t.unions)) {
    const ms = [...u.parella, ...u.fills];
    for (const a of ms) veins.set(a, [...(veins.get(a) ?? []), ...ms.filter((b) => b !== a)]);
  }
  const vist = new Set([arrel]);
  const cua = [arrel];
  while (cua.length) for (const v of veins.get(cua.pop()!) ?? []) if (!vist.has(v)) (vist.add(v), cua.push(v));
  return t.ordre.filter((id) => t.persones[id] && !vist.has(id));
}

export function opsElimina(a: Analisi): Op[] {
  return [
    ...a.persones.map((id): Op => ({ tipus: 'elimina', entitat: 'persona', id })),
    ...a.unionsEliminades.map((u): Op => ({ tipus: 'elimina', entitat: 'unio', id: u.id })),
  ];
}
