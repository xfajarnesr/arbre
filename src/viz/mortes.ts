// Persones que han de ser mortes encara que el full no ho digui (22/12). És la regla dels 100 anys de la 4.1, també per
// a qui no té any de naixement: si se'n sap el d'un fill, un nét… o l'any en què es va casar, se sap l'any més tard
// que podia haver nascut. Només és per ensenyar-ho: no s'escriu al full ni surt a les còpies de les dades.
import type { Event, Tree } from '../model/types';
import { EDAT_MAXIMA } from './theme';

/** Edat mínima per tenir un fill o casar-se (com l'avís de l'editor, amb marge). */
const EDAT_MINIMA = 12;

/** L'any més tard que pot voler dir una data; res si és oberta cap endavant («després de 1900») o no té any. */
function topall(e?: Event): number {
  if (!e?.year || /^\s*(AFT|FROM)\b/i.test(e.date ?? '')) return Infinity;
  return Math.max(e.year, ...[...(e.date ?? '').matchAll(/\b\d{4}\b/g)].map((m) => Number(m[0])));
}

export function mortesSegures(t: Tree, avui = new Date()): Set<string> {
  const unions = new Map<string, Tree['unions'][string][]>();
  for (const u of Object.values(t.unions)) for (const p of u.parella) unions.set(p, [...(unions.get(p) ?? []), u]);
  const fet = new Map<string, number>();
  const nascut = (id: string): number => {
    const ja = fet.get(id);
    if (ja !== undefined) return ja;
    fet.set(id, Infinity); // per si hi hagués un cicle
    let any = topall(t.persones[id]?.naixement);
    for (const u of unions.get(id) ?? []) for (const x of [topall(u.data), ...u.fills.map(nascut)]) any = Math.min(any, x - EDAT_MINIMA);
    fet.set(id, any);
    return any;
  };
  const out = new Set<string>();
  for (const p of Object.values(t.persones))
    if (p.defuncio.isDead || p.defuncio.year || avui.getFullYear() - nascut(p.id) > EDAT_MAXIMA) out.add(p.id);
  return out;
}
