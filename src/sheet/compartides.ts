// Persones compartides entre arbres (3.5): la pestanya Compartides agrupa per `id_global` les fitxes que són
// la mateixa persona a diversos arbres. Una d'elles és la **canònica**: les dades (noms, dates, notes, fotos)
// s'editen només allà i es veuen a tots els arbres. El parentiu de cada arbre és propi de cada arbre.
// Sense DOM ni Apps Script: ho fan servir el motor, l'Apps Script, la lectura del full i el visor.
import { str } from '../import/sheet';
import type { Cell } from './schema';

export interface Membre {
  global: string;
  arbre: string;
  persona: string;
  canonica: boolean;
  notes: string;
}

const si = (s: string) => /^(true|1|sí|si|yes)$/i.test(s.trim());

/** Files vives de Compartides (amb la capçalera a la primera fila). */
export function llegeixMembres(rows: Cell[][] | undefined): Membre[] {
  if (!rows?.length) return [];
  const cap = rows[0].map((c) => str(c).trim());
  const c = (r: Cell[], k: string) => (cap.indexOf(k) < 0 ? '' : str(r[cap.indexOf(k)]).trim());
  return rows
    .slice(1)
    .filter((r) => c(r, 'id_global') && c(r, 'arbre') && c(r, 'id_persona') && !si(c(r, 'eliminada')))
    .map((r) => ({ global: c(r, 'id_global'), arbre: c(r, 'arbre'), persona: c(r, 'id_persona'), canonica: si(c(r, 'canonica')), notes: c(r, 'notes') }));
}

/** El grup (totes les fitxes) d'una persona d'un arbre, o buit si no és compartida. */
export function grupDe(ms: Membre[], arbre: string, persona: string): Membre[] {
  const m = ms.find((x) => x.arbre === arbre && x.persona === persona);
  return m ? ms.filter((x) => x.global === m.global) : [];
}

/** La fitxa canònica del grup d'una persona (pot ser ella mateixa). */
export function canonicaDe(ms: Membre[], arbre: string, persona: string): Membre | undefined {
  return grupDe(ms, arbre, persona).find((x) => x.canonica);
}

/** Les dades d'aquesta fitxa s'han d'editar en un altre arbre: retorna la canònica d'aquell arbre. */
export function canonicaForana(ms: Membre[], arbre: string, persona: string): Membre | undefined {
  const c = canonicaDe(ms, arbre, persona);
  return c && c.arbre !== arbre ? c : undefined;
}

/**
 * Per a cada persona d'`arbre` que és còpia d'una fitxa canònica d'un altre arbre: la persona local i la canònica.
 * És el que cal portar d'altres arbres perquè es vegin les dades bones (fila de Persones, llocs i fotos).
 */
export function foranes(ms: Membre[], arbre: string): { local: string; arbre: string; persona: string }[] {
  const out: { local: string; arbre: string; persona: string }[] = [];
  for (const m of ms) {
    if (m.arbre !== arbre) continue;
    const c = canonicaForana(ms, arbre, m.persona);
    if (c) out.push({ local: m.persona, arbre: c.arbre, persona: c.persona });
  }
  return out;
}

/** Id d'una foto d'un altre arbre tal com la veu el visor d'aquest: «arbre:F3». */
export const idForani = (arbre: string, id: string) => `${arbre}:${id}`;
export function partsIdFoto(id: string): { arbre?: string; id: string } {
  const i = id.indexOf(':');
  return i < 0 ? { id } : { arbre: id.slice(0, i), id: id.slice(i + 1) };
}

type Fulls = Record<string, Cell[][]>;

/**
 * Les files d'altres arbres que necessita la resposta d'un arbre (3.5), a partir del full sencer:
 * - Compartides: tots els membres dels grups on hi ha alguna persona d'aquest arbre;
 * - Persones: les fitxes canòniques d'altres arbres d'aquests grups (amb el seu arbre);
 * - Llocs: els llocs de l'altre arbre que fan servir aquestes fitxes;
 * - Fotos: les fotos d'aquestes fitxes (la resposta en treu la miniatura i el fitxer, com sempre);
 * - Adreces i Notes (4.7): les d'aquestes fitxes (i els llocs de les adreces van a Llocs).
 * Les files es retornen tal com són al full (sense capçalera).
 */
export function filesForanes(tots: Fulls, arbre: string): Partial<Record<'Compartides' | 'Persones' | 'Llocs' | 'Fotos' | 'Adreces' | 'Notes', Cell[][]>> {
  const ms = llegeixMembres(tots.Compartides);
  const grups = new Set(ms.filter((m) => m.arbre === arbre).map((m) => m.global));
  if (!grups.size) return {};
  const out: Partial<Record<'Compartides' | 'Persones' | 'Llocs' | 'Fotos' | 'Adreces' | 'Notes', Cell[][]>> = {};
  const C = tots.Compartides;
  const ic = C[0].map((c) => str(c).trim());
  // Tots els membres (vius) dels grups; les files d'aquest arbre ja hi van pel filtre normal.
  out.Compartides = C.slice(1).filter((r) => grups.has(str(r[ic.indexOf('id_global')]).trim()) && str(r[ic.indexOf('arbre')]).trim() !== arbre);
  const fs = foranes(ms, arbre);
  if (!fs.length) return out;
  const clau = new Set(fs.map((f) => `${f.arbre}\u0000${f.persona}`));
  const de = (tab: string, col: string) => {
    const T = tots[tab];
    if (!T?.length) return [];
    const cap = T[0].map((c) => str(c).trim());
    const ia = cap.indexOf('arbre'), ip = cap.indexOf(col);
    return T.slice(1).filter((r) => clau.has(`${str(r[ia]).trim()}\u0000${str(r[ip]).trim()}`));
  };
  out.Persones = de('Persones', 'id');
  out.Fotos = de('Fotos', 'persona');
  out.Adreces = de('Adreces', 'persona');
  out.Notes = de('Notes', 'persona');
  // Llocs de l'altre arbre que surten a les fitxes canòniques.
  const P = tots.Persones[0].map((c) => str(c).trim());
  const llocs = new Set<string>();
  for (const r of out.Persones) for (const k of ['naix_lloc', 'mort_lloc']) if (str(r[P.indexOf(k)]).trim()) llocs.add(`${str(r[P.indexOf('arbre')]).trim()}\u0000${str(r[P.indexOf(k)]).trim()}`);
  if (out.Adreces.length) {
    const A = tots.Adreces[0].map((c) => str(c).trim());
    for (const r of out.Adreces) if (str(r[A.indexOf('lloc')]).trim()) llocs.add(`${str(r[A.indexOf('arbre')]).trim()}\u0000${str(r[A.indexOf('lloc')]).trim()}`);
  }
  const L = tots.Llocs;
  const il = L[0].map((c) => str(c).trim());
  out.Llocs = L.slice(1).filter((r) => llocs.has(`${str(r[il.indexOf('arbre')]).trim()}\u0000${str(r[il.indexOf('nom')]).trim()}`));
  return out;
}
