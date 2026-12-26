// El formulari d'una persona com a dades (3.2): valors inicials, validació i pas a operacions. Sense DOM.
import { gedcomACa, parseDataCa } from '../edit/datesCa';
import { nomLloc, type CampsPersona, type CampsUnio, type Op } from '../edit/protocol';
import { canonDate } from '../import/common';
import type { Tree } from '../model/types';
import { SEP } from '../sheet/schema';
import type { Lloc } from './sessio';
import type { FilaAdreca, FilaNota } from '../sheet/llistes';

/** 4.7: una casa on ha viscut, al formulari. `id` buit = nova; `treta` = s'eliminarà en desar. */
export interface ValorsAdreca {
  id: string;
  lloc: string;
  carrer: string;
  des_de: string;
  fins_a: string;
  nota: string;
  treta?: boolean;
}
/** 4.7: una nota, al formulari. `id` = «@antiga» per a la nota d'abans (columna «notes» de Persones). */
export interface ValorsNota {
  id: string;
  titol: string;
  text: string;
  treta?: boolean;
}
export const NOTA_ANTIGA = '@antiga';
export const adrecaBuida = (): ValorsAdreca => ({ id: '', lloc: '', carrer: '', des_de: '', fins_a: '', nota: '' });
export const notaBuida = (): ValorsNota => ({ id: '', titol: '', text: '' });
export const adrecaPlena = (a: ValorsAdreca) => [a.lloc, a.carrer, a.des_de, a.fins_a, a.nota].some((x) => x.trim());
export const notaPlena = (n: ValorsNota) => !!(n.titol.trim() || n.text.trim());
/**
 * 4.7: sempre hi ha d'haver un bloc buit al final per afegir-ne un altre. Retorna si n'ha afegit un.
 */
export function completaBuides(v: Pick<Valors, 'adreces' | 'notesLl'>): { adreca: boolean; nota: boolean } {
  const vives = <T extends { treta?: boolean }>(xs: T[]) => xs.filter((x) => !x.treta);
  const ad = vives(v.adreces), no = vives(v.notesLl);
  const adreca = !ad.length || adrecaPlena(ad[ad.length - 1]);
  const nota = !no.length || notaPlena(no[no.length - 1]);
  if (adreca) v.adreces.push(adrecaBuida());
  if (nota) v.notesLl.push(notaBuida());
  return { adreca, nota };
}
/** Per saber si hi ha canvis: sense els blocs nous buits. */
export const senseBuides = (v: Valors): Valors => ({
  ...v,
  adreces: v.adreces.filter((a) => a.id || (!a.treta && adrecaPlena(a))),
  notesLl: v.notesLl.filter((n) => n.id || (!n.treta && notaPlena(n))),
});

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
  /** 5.3: la vida en un text seguit. */
  biografia: string;
  notes: string;
  /** Una per línia. */
  fonts: string;
  marcaRevisar: boolean;
  /** Motius, un per línia. */
  revisar: string;
  unions: ValorsUnio[];
  /** 4.7: cases on ha viscut i notes (la d'abans, si n'hi ha, primer), amb un bloc buit al final. */
  adreces: ValorsAdreca[];
  notesLl: ValorsNota[];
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

export function valorsDe(t: Tree, id: string, llistes: { adreces?: FilaAdreca[]; notes?: FilaNota[] } = {}): Valors {
  const p = t.persones[id];
  const v: Valors = {
    noms: p.noms, cognom1: p.cognom1, cognom2: p.cognom2, sexe: p.sexe,
    naix_data: dataPerEditar(p.naixement.date), naix_lloc: p.naixement.place ?? '',
    difunt: !!p.defuncio.isDead, mort_data: dataPerEditar(p.defuncio.date), mort_lloc: p.defuncio.place ?? '', mort_causa: p.defuncio.causa ?? '',
    professio: (p.professions ?? []).join('; '), biografia: p.biografia ?? '',
    notes: p.notes, fonts: linies(p.fonts), marcaRevisar: !!p.revisar?.length, revisar: linies(p.revisar),
    unions: unionsDe(t, id).map((u) => ({
      id: u.id, tipus: u.tipus, data: dataPerEditar(u.data?.date), lloc: u.data?.place ?? '', notes: u.notes ?? '',
      divorci: !!u.divorci, div_data: dataPerEditar(u.divorci?.date), div_lloc: u.divorci?.place ?? '',
    })),
    adreces: (llistes.adreces ?? []).filter((a) => !a.forana).map((a) => ({ id: a.id, lloc: a.lloc, carrer: a.carrer, des_de: dataPerEditar(a.desDe), fins_a: dataPerEditar(a.finsA), nota: a.nota })),
    notesLl: [
      ...(p.notes ? [{ id: NOTA_ANTIGA, titol: '', text: p.notes }] : []),
      ...(llistes.notes ?? []).filter((n) => !n.forana).map((n) => ({ id: n.id, titol: n.titol, text: n.text })),
    ],
  };
  completaBuides(v);
  return v;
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
  for (const k of ['noms', 'cognom1', 'cognom2', 'notes', 'mort_causa', 'biografia'] as const) if (text(ara[k] ?? '') !== text(inicial[k] ?? '')) camps[k] = text(ara[k] ?? '');
  if (professions(ara.professio ?? '') !== professions(inicial.professio ?? '')) camps.professio = professions(ara.professio ?? '');
  if (ara.sexe !== inicial.sexe) camps.sexe = ara.sexe;
  for (const k of ['naix_data', 'mort_data'] as const) if (text(ara[k]) !== text(inicial[k])) camps[k] = data(ara[k], k);
  for (const k of ['naix_lloc', 'mort_lloc'] as const) if (text(ara[k]) !== text(inicial[k])) camps[k] = lloc(ara[k], k);
  if (ara.difunt !== inicial.difunt) camps.difunt = ara.difunt;
  // Posar una data o un lloc de defunció vol dir que és difunt.
  if ((camps.mort_data || camps.mort_lloc || camps.mort_causa) && !ara.difunt) camps.difunt = true;
  if (llista(ara.fonts) !== llista(inicial.fonts)) camps.fonts = llista(ara.fonts);
  // 4.7: la nota d'abans. Si es toca, passa a la pestanya Notes (i la columna es buida); si es treu, es buida.
  const antiga = (ara.notesLl ?? []).find((n) => n.id === NOTA_ANTIGA);
  const antigaIni = (inicial.notesLl ?? []).find((n) => n.id === NOTA_ANTIGA);
  const notesOps: Op[] = [];
  if (antiga && antigaIni && (antiga.treta || !notaPlena(antiga) || text(antiga.text) !== text(antigaIni.text) || text(antiga.titol))) {
    camps.notes = '';
    if (!antiga.treta && notaPlena(antiga)) notesOps.push({ tipus: 'creaNota', persona: id, camps: { ...(text(antiga.titol) ? { titol: text(antiga.titol) } : {}), text: text(antiga.text) } });
  }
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
  // 4.7: cases on ha viscut.
  (ara.adreces ?? []).forEach((a, i) => {
    const k = (c: string) => `adr.${i}.${c}`;
    const ini = a.id ? (inicial.adreces ?? []).find((x) => x.id === a.id) : undefined;
    const valor = (c: 'lloc' | 'carrer' | 'des_de' | 'fins_a' | 'nota'): string | null => {
      const v = text(a[c]);
      if (!v) return null;
      return c === 'lloc' ? lloc(v, k(c)) : c === 'des_de' || c === 'fins_a' ? data(v, k(c)) : v;
    };
    const cs = ['lloc', 'carrer', 'des_de', 'fins_a', 'nota'] as const;
    if (!a.id) {
      if (a.treta || !adrecaPlena(a)) return;
      const c = Object.fromEntries(cs.map((x) => [x, valor(x)]).filter(([, v]) => v));
      ops.push({ tipus: 'creaAdreca', persona: id, camps: c });
    } else if (ini) {
      if (a.treta || !adrecaPlena(a)) return void ops.push({ tipus: 'elimina', entitat: 'adreca', id: a.id });
      const c: Record<string, string | null> = {};
      for (const x of cs) if (text(a[x]) !== text(ini[x])) c[x] = valor(x);
      if (Object.keys(c).length) ops.push({ tipus: 'editaAdreca', id: a.id, camps: c });
    }
  });
  // 4.7: notes de la pestanya Notes.
  for (const n of ara.notesLl ?? []) {
    if (n.id === NOTA_ANTIGA) continue;
    const net = { titol: text(n.titol), text: text(n.text) };
    if (!n.id) {
      if (!n.treta && notaPlena(n)) notesOps.push({ tipus: 'creaNota', persona: id, camps: { ...(net.titol ? { titol: net.titol } : {}), text: net.text } });
      continue;
    }
    const ini = (inicial.notesLl ?? []).find((x) => x.id === n.id);
    if (!ini) continue;
    if (n.treta || !notaPlena(n)) notesOps.push({ tipus: 'elimina', entitat: 'nota', id: n.id });
    else {
      const c: Record<string, string | null> = {};
      if (net.titol !== text(ini.titol)) c.titol = net.titol || null;
      if (net.text !== text(ini.text)) c.text = net.text || null;
      if (Object.keys(c).length) notesOps.push({ tipus: 'editaNota', id: n.id, camps: c });
    }
  }
  if (Object.keys(camps).length && !ops.some((o) => o.tipus === 'editaPersona')) ops.unshift({ tipus: 'editaPersona', id, camps });
  ops.push(...notesOps);
  // Els llocs nous que es fan servir es creen a la mateixa petició (i es desfan amb ella).
  ops.unshift(
    ...[...usats.values()].map((n): Op => ({ tipus: 'creaLloc', nom_local: n.nomLocal.trim(), ...(n.ambit.trim() ? { ambit: n.ambit.trim() } : {}), ...(n.pais?.trim() ? { pais: n.pais.trim() } : {}) })),
  );
  return { ops, errors };
}
