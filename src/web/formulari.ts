// El formulari d'una persona com a dades (3.2): valors inicials, validació i pas a operacions. Sense DOM.
import { gedcomACa, parseDataCa } from '../edit/datesCa';
import { nomLloc, type CampsPersona, type CampsUnio, type Op } from '../edit/protocol';
import { canonDate } from '../import/common';
import type { Tree } from '../model/types';
import { SEP } from '../sheet/schema';
import type { Lloc } from './sessio';

export interface ValorsUnio {
  id: string;
  tipus: string;
  data: string;
  lloc: string;
  notes: string;
  /** 4.2: divorci. */
  divorci: boolean;
  div_data: string;
  div_lloc: string;
}
export interface Valors {
  noms: string;
  cognom1: string;
  cognom2: string;
  sexe: string;
  naix_data: string;
  naix_lloc: string;
  difunt: boolean;
  mort_data: string;
  mort_lloc: string;
  /** 4.2: causa de la mort i professions (separades per «;»). */
  mort_causa: string;
  professio: string;
  notes: string;
  /** Una per línia. */
  fonts: string;
  marcaRevisar: boolean;
  /** Motius, un per línia. */
  revisar: string;
  unions: ValorsUnio[];
}

/** La data al formulari: en català si la conversió d'anada i tornada és exacta; si no, el text del full. */
export function dataPerEditar(gedcom = ''): string {
  if (!gedcom) return '';
  const ca = gedcomACa(gedcom);
  const t = parseDataCa(ca);
  return t.ok && t.gedcom === canonDate(gedcom) ? ca : gedcom;
}

const linies = (l?: string[]) => (l ?? []).join('\n');
const llista = (s: string) => s.split(/\n|;/).map((x) => x.trim()).filter(Boolean).join(SEP);

export const unionsDe = (t: Tree, id: string) => Object.values(t.unions).filter((u) => u.parella.includes(id));

export function valorsDe(t: Tree, id: string): Valors {
  const p = t.persones[id];
  return {
    noms: p.noms, cognom1: p.cognom1, cognom2: p.cognom2, sexe: p.sexe,
    naix_data: dataPerEditar(p.naixement.date), naix_lloc: p.naixement.place ?? '',
    difunt: !!p.defuncio.isDead, mort_data: dataPerEditar(p.defuncio.date), mort_lloc: p.defuncio.place ?? '', mort_causa: p.defuncio.causa ?? '',
    professio: (p.professions ?? []).join('; '),
    notes: p.notes, fonts: linies(p.fonts), marcaRevisar: !!p.revisar?.length, revisar: linies(p.revisar),
    unions: unionsDe(t, id).map((u) => ({
      id: u.id, tipus: u.tipus, data: dataPerEditar(u.data?.date), lloc: u.data?.place ?? '', notes: u.notes ?? '',
      divorci: !!u.divorci, div_data: dataPerEditar(u.divorci?.date), div_lloc: u.divorci?.place ?? '',
    })),
  };
}

export const pla = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Llocs que casen amb el que s'ha escrit: primer els que comencen així. */
export function cercaLlocs(llocs: Lloc[], q: string, maxim = 8): Lloc[] {
  const mots = pla(q).split(/[\s()]+/).filter(Boolean);
  if (!mots.length) return [];
  return llocs
    .map((l) => ({ l, t: pla(`${l.nom} ${l.nomLocal} ${l.ambit} ${l.pais ?? ''}`) }))
    .filter((x) => mots.every((m) => x.t.includes(m)))
    .sort((a, b) => Number(b.t.startsWith(mots[0])) - Number(a.t.startsWith(mots[0])) || a.l.nom.localeCompare(b.l.nom, 'ca'))
    .slice(0, maxim)
    .map((x) => x.l);
}

/** El lloc que correspon exactament al text (sense mirar accents ni majúscules), si només n'hi ha un. */
export function llocExacte(llocs: Lloc[], q: string): Lloc | undefined {
  const t = pla(q);
  if (!t) return undefined;
  const complet = llocs.filter((l) => pla(l.nom) === t);
  if (complet.length) return complet[0];
  const local = llocs.filter((l) => pla(l.nomLocal) === t);
  return local.length === 1 ? local[0] : undefined;
}

export interface LlocNou {
  nomLocal: string;
  /** 4.2: opcionals. */
  ambit: string;
  pais?: string;
}
export const nomLlocNou = (n: LlocNou) => nomLloc(n.nomLocal, n.ambit, n.pais ?? '');

/** «Lió (França)» → nom, comarca o província i país (per omplir el formulari d'un lloc nou). */
export function parteixLloc(text: string, paisos: string[] = []): LlocNou {
  const m = text.trim().match(/^(.*?)\s*\(([^()]*)\)?$/);
  if (!m) return { nomLocal: text.trim(), ambit: '' };
  const parts = m[2].split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.length >= 2) return { nomLocal: m[1].trim(), ambit: parts[0], pais: parts.slice(1).join(' ') };
  if (parts.length === 1 && paisos.some((p) => pla(p) === pla(parts[0]))) return { nomLocal: m[1].trim(), ambit: '', pais: parts[0] };
  return { nomLocal: m[1].trim(), ambit: parts[0] ?? '' };
}

/** Professions: «pagès;teixidor» o una per línia → «pagès; teixidor». */
export const professions = (s: string) => s.split(/[;\n]/).map((x) => x.trim()).filter(Boolean).join('; ');

export interface Preparat {
  ops: Op[];
  /** Errors que impedeixen desar, per camp («naix_data», «U3.lloc»…). */
  errors: Record<string, string>;
}

/** Només els camps que s'han tocat esdevenen operacions: el que no s'edita es queda exactament com era al full. */
export function operacions(id: string, inicial: Valors, ara: Valors, llocs: Lloc[], nous: LlocNou[] = []): Preparat {
  const errors: Record<string, string> = {};
  const usats = new Map<string, LlocNou>();
  const text = (s: string) => s.trim().replace(/\r\n?/g, '\n');
  const lloc = (v: string, clau: string): string => {
    const s = v.trim();
    if (!s) return '';
    const n = nous.find((x) => nomLlocNou(x) === s);
    if (llocs.some((l) => l.nom === s)) return s;
    if (n) {
      usats.set(s, n);
      return s;
    }
    const ex = llocExacte(llocs, s);
    if (ex) return ex.nom;
    errors[clau] = `«${s}» no és a la llista de llocs: tria’n un o crea’l.`;
    return s;
  };
  const data = (v: string, clau: string): string => {
    const r = parseDataCa(v);
    if (r.ok) return r.gedcom;
    errors[clau] = r.error;
    return v.trim();
  };

  const camps: CampsPersona = {};
  for (const k of ['noms', 'cognom1', 'cognom2', 'notes', 'mort_causa'] as const) if (text(ara[k] ?? '') !== text(inicial[k] ?? '')) camps[k] = text(ara[k] ?? '');
  if (professions(ara.professio ?? '') !== professions(inicial.professio ?? '')) camps.professio = professions(ara.professio ?? '');
  if (ara.sexe !== inicial.sexe) camps.sexe = ara.sexe;
  for (const k of ['naix_data', 'mort_data'] as const) if (text(ara[k]) !== text(inicial[k])) camps[k] = data(ara[k], k);
  for (const k of ['naix_lloc', 'mort_lloc'] as const) if (text(ara[k]) !== text(inicial[k])) camps[k] = lloc(ara[k], k);
  if (ara.difunt !== inicial.difunt) camps.difunt = ara.difunt;
  // Posar una data o un lloc de defunció vol dir que és difunt.
  if ((camps.mort_data || camps.mort_lloc || camps.mort_causa) && !ara.difunt) camps.difunt = true;
  if (llista(ara.fonts) !== llista(inicial.fonts)) camps.fonts = llista(ara.fonts);
  const marca = (v: Valors) => (v.marcaRevisar ? llista(v.revisar) || 'per revisar' : '');
  if (marca(ara) !== marca(inicial)) camps.revisar = marca(ara);

  const ops: Op[] = [];
  if (Object.keys(camps).length) ops.push({ tipus: 'editaPersona', id, camps });
  for (const u of ara.unions) {
    const i = inicial.unions.find((x) => x.id === u.id);
    if (!i) continue;
    const c: CampsUnio = {};
    if (u.tipus !== i.tipus) c.tipus = u.tipus;
    if (text(u.data) !== text(i.data)) c.data = data(u.data, `${u.id}.data`);
    if (text(u.lloc) !== text(i.lloc)) c.lloc = lloc(u.lloc, `${u.id}.lloc`);
    if (text(u.notes) !== text(i.notes)) c.notes = text(u.notes);
    if (!!u.divorci !== !!i.divorci) c.divorci = !!u.divorci;
    if (text(u.div_data ?? '') !== text(i.div_data ?? '')) c.div_data = data(u.div_data ?? '', `${u.id}.div_data`);
    if (text(u.div_lloc ?? '') !== text(i.div_lloc ?? '')) c.div_lloc = lloc(u.div_lloc ?? '', `${u.id}.div_lloc`);
    // Una data o un lloc de divorci vol dir que es van divorciar.
    if ((c.div_data || c.div_lloc) && !u.divorci) c.divorci = true;
    if (Object.keys(c).length) ops.push({ tipus: 'editaUnio', id: u.id, camps: c });
  }
  // Els llocs nous que es fan servir es creen a la mateixa petició (i es desfan amb ella).
  ops.unshift(
    ...[...usats.values()].map((n): Op => ({ tipus: 'creaLloc', nom_local: n.nomLocal.trim(), ...(n.ambit.trim() ? { ambit: n.ambit.trim() } : {}), ...(n.pais?.trim() ? { pais: n.pais.trim() } : {}) })),
  );
  return { ops, errors };
}
