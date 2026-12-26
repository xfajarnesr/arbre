// 4.8: les dades de la fitxa gran d'una persona (pàgina desplegable de lectura). Sense DOM: es prova a Node.
// Tot surt de l'arbre (Tree) de la sessió, que per a les persones compartides ja porta les dades de la canònica.
import { gedcomACa } from '../edit/datesCa';
import { parseDate } from '../import/common';
import type { Event, Person, Tree, Union } from '../model/types';
import { periode } from '../sheet/llistes';
import { mortesSegures } from '../viz/mortes';
import { edat } from '../viz/theme';

export const TIPUS_UNIO: Record<string, string> = { matrimoni: 'Matrimoni', parella: 'Parella', desconegut: 'Unió' };

export interface ParellaFG {
  unio: string;
  /** L'altra persona (pot faltar: parella desconeguda). */
  id?: string;
  tipus: string;
  data?: string;
  lloc?: string;
  any?: number;
  /** «Divorciats el 1975 · Vic» si es van divorciar. */
  divorci?: string;
  fills: string[];
}

export interface CasaFG {
  lloc?: string;
  carrer?: string;
  periode: string;
  nota?: string;
}

export type TipusLloc = 'naixement' | 'defuncio' | 'unio' | 'casa';
export interface LlocFG {
  nom: string;
  lat: number;
  lon: number;
  /** Què hi va passar, en ordre: el primer tipus dona el color del punt. */
  fets: { tipus: TipusLloc; text: string }[];
}

export interface DadesFG {
  id: string;
  noms: string;
  cognoms: string;
  sexe: Person['sexe'];
  /** «1921 – 1998», «n. 1950», «† 1998» o ''. */
  anys: string;
  /** «77 anys», «va morir als 77 anys», «c. 77 anys», «†» o ''. */
  edat: string;
  edatAnys?: number;
  viva: boolean;
  naixement: { data?: string; lloc?: string };
  defuncio: { data?: string; lloc?: string; causa?: string; difunta: boolean };
  professions: string[];
  biografia: string;
  parelles: ParellaFG[];
  pares: string[];
  /** Germans i mig germans (`mig`: només comparteixen un dels pares). */
  germans: { id: string; mig: boolean }[];
  fills: string[];
  avis: string[];
  nets: string[];
  besnets: string[];
  cases: CasaFG[];
  notes: { titol?: string; text: string }[];
  llocs: LlocFG[];
  /** Llocs que surten a la fitxa però no tenen coordenades (o no són a la pestanya Llocs d'aquest arbre). */
  senseCoordenades: string[];
}

const APROX = /^(ABT|EST|CAL|BEF|AFT|BET|FROM|TO|INT)\b/i;
const dataCa = (e?: Event) => (e?.date ? gedcomACa(e.date) : undefined);
const unic = (xs: string[]) => [...new Set(xs)];

/** Unions on la persona és de la parella, per data (les que no en tenen, al final). */
function unionsDe(t: Tree, id: string): Union[] {
  return Object.values(t.unions)
    .filter((u) => u.parella.includes(id))
    .sort((a, b) => (a.data?.sortKey ?? 9e8) - (b.data?.sortKey ?? 9e8));
}
const paresDe = (t: Tree, id: string) => unic(Object.values(t.unions).filter((u) => u.fills.includes(id)).flatMap((u) => u.parella));
const fillsDe = (t: Tree, id: string) => unic(unionsDe(t, id).flatMap((u) => u.fills)).filter((f) => t.persones[f]);
/** Ordena persones per naixement (les que no en tenen, al final, en l'ordre d'entrada). */
function perNaixement(t: Tree, ids: string[]) {
  return ids.map((id, i) => ({ id, i, k: t.persones[id]?.naixement.sortKey ?? 9e8 })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.id);
}

export function textDivorci(d: Event): string {
  const data = d.date ? gedcomACa(d.date) : '';
  const quan = !data ? '' : /^(cap a|abans|després|entre)/.test(data) ? ` ${data}` : ` el ${data}`;
  return `Divorciats${quan}${d.place ? ` · ${d.place}` : ''}`;
}

/** Edat a la capçalera: viva → «45 anys»; morta → «va morir als 77 anys»; «†» sol si no se'n sap l'edat. */
export function textEdatGran(p: Person, avui = new Date()): { text: string; anys?: number; viva: boolean } {
  const n = p.naixement, m = p.defuncio;
  const ap = APROX.test(n.date ?? '') || APROX.test(m.date ?? '');
  const e = edat({ a: n.year, ka: n.sortKey, b: m.year, kb: m.sortKey, d: m.isDead && !m.year ? 1 : undefined, ap: ap ? 1 : undefined } as never, avui);
  if (!e) return { text: '', viva: !m.isDead && !m.year };
  const c = e.aprox ? 'c. ' : '';
  if (!e.mort) return { text: `${c}${e.anys} ${e.anys === 1 ? 'any' : 'anys'}`, anys: e.anys, viva: true };
  if (e.anys === undefined) return { text: '†', viva: false };
  return { text: `va morir als ${c}${e.anys} ${e.anys === 1 ? 'any' : 'anys'}`, anys: e.anys, viva: false };
}

export function anysVida(p: Person): string {
  const a = p.naixement.year, b = p.defuncio.year;
  if (a && b) return `${a} – ${b}`;
  if (a) return p.defuncio.isDead ? `${a} – †` : `n. ${a}`;
  if (b) return `† ${b}`;
  return '';
}

/**
 * Totes les dades de la fitxa gran. `llocs`: els de la sessió (amb les coordenades). `avui`, per a l'edat
 * (les proves en fixen un).
 */
export function dadesFitxaGran(t: Tree, id: string, llocs: { nom: string; lat?: number; lon?: number }[], avui = new Date()): DadesFG | null {
  const p = t.persones[id];
  if (!p) return null;
  let e = textEdatGran(p, avui);
  if (e.viva && mortesSegures(t, avui).has(id)) e = { text: '†', viva: false };
  const pares = perNaixement(t, paresDe(t, id));
  const unionsOrigen = Object.values(t.unions).filter((u) => u.fills.includes(id));
  const germansPle = new Set(unionsOrigen.flatMap((u) => u.fills));
  const germans = perNaixement(
    t,
    unic(pares.flatMap((x) => fillsDe(t, x))).filter((g) => g !== id && t.persones[g]),
  ).map((g) => ({ id: g, mig: !germansPle.has(g) }));
  const fills = perNaixement(t, fillsDe(t, id));
  const nets = perNaixement(t, unic(fills.flatMap((f) => fillsDe(t, f))));
  const besnets = unic(nets.flatMap((n) => fillsDe(t, n)));
  const avis = unic(pares.flatMap((x) => paresDe(t, x))).filter((x) => t.persones[x]);

  const parelles: ParellaFG[] = unionsDe(t, id).map((u) => {
    const altra = u.parella.find((x) => x !== id);
    return {
      unio: u.id, ...(altra && t.persones[altra] ? { id: altra } : {}), tipus: TIPUS_UNIO[u.tipus] ?? 'Unió',
      ...(u.data?.date ? { data: dataCa(u.data) } : {}), ...(u.data?.place ? { lloc: u.data.place } : {}), ...(u.data?.year ? { any: u.data.year } : {}),
      ...(u.divorci ? { divorci: textDivorci(u.divorci) } : {}), fills: perNaixement(t, u.fills.filter((f) => t.persones[f])),
    };
  });

  // Cases en ordre cronològic (per «des de», si no per «fins a»; les que no tenen dates, al final i en l'ordre de la pestanya).
  const cases = (p.adreces ?? [])
    .map((a, i) => ({ a, i, k: parseDate(a.desDe).sortKey ?? parseDate(a.finsA).sortKey ?? 9e8 }))
    .sort((x, y) => x.k - y.k || x.i - y.i)
    .map(({ a }) => ({
      ...(a.lloc ? { lloc: a.lloc } : {}), ...(a.carrer ? { carrer: a.carrer } : {}),
      periode: periode(a.desDe ? gedcomACa(a.desDe) : '', a.finsA ? gedcomACa(a.finsA) : ''), ...(a.nota ? { nota: a.nota } : {}),
    }));

  const notes = [...(p.notes ? [{ text: p.notes }] : []), ...(p.notesLlista ?? []).map((n) => ({ ...(n.titol ? { titol: n.titol } : {}), text: n.text }))];

  // Llocs del minimapa: naixement, defunció, unions i cases, agrupats per lloc.
  const coords = new Map(llocs.filter((l) => l.lat !== undefined && l.lon !== undefined).map((l) => [l.nom, l]));
  const perLloc = new Map<string, LlocFG>();
  const sense: string[] = [];
  const posa = (nom: string | undefined, tipus: TipusLloc, text: string) => {
    if (!nom) return;
    const c = coords.get(nom);
    if (!c) return void (sense.includes(nom) || sense.push(nom));
    const l = perLloc.get(nom) ?? { nom, lat: c.lat!, lon: c.lon!, fets: [] };
    l.fets.push({ tipus, text });
    perLloc.set(nom, l);
  };
  const nomCurt = (x?: string) => (x && t.persones[x] ? [t.persones[x].noms || '?', t.persones[x].cognom1].filter(Boolean).join(' ') : '');
  posa(p.naixement.place, 'naixement', `Naixement${p.naixement.year ? ` (${p.naixement.year})` : ''}`);
  for (const pa of parelles) posa(pa.lloc, 'unio', `${pa.tipus}${pa.id ? ` amb ${nomCurt(pa.id)}` : ''}${pa.any ? ` (${pa.any})` : ''}`);
  cases.forEach((c, i) => posa(c.lloc, 'casa', `Casa ${i + 1}${c.periode ? ` · ${c.periode}` : ''}${c.carrer ? ` · ${c.carrer}` : ''}`));
  posa(p.defuncio.place, 'defuncio', `Defunció${p.defuncio.year ? ` (${p.defuncio.year})` : ''}`);

  return {
    id, noms: p.noms, cognoms: [p.cognom1, p.cognom2].filter(Boolean).join(' '), sexe: p.sexe,
    anys: anysVida(p), edat: e.text, ...(e.anys !== undefined ? { edatAnys: e.anys } : {}), viva: e.viva,
    naixement: { ...(p.naixement.date ? { data: dataCa(p.naixement) } : {}), ...(p.naixement.place ? { lloc: p.naixement.place } : {}) },
    defuncio: {
      ...(p.defuncio.date ? { data: dataCa(p.defuncio) } : {}), ...(p.defuncio.place ? { lloc: p.defuncio.place } : {}),
      ...(p.defuncio.causa ? { causa: p.defuncio.causa } : {}), difunta: !e.viva,
    },
    professions: p.professions ?? [], biografia: p.biografia ?? '', parelles, pares, germans, fills, avis: perNaixement(t, avis), nets, besnets, cases, notes,
    llocs: [...perLloc.values()], senseCoordenades: sense,
  };
}
