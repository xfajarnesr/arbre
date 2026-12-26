// Peces compartides pels dos importadors: tots dos omplen un RawDoc i buildTree en fa el model.
import type { Event, ImportResult, Person, Point, Sex, Tree, Union, UnionType } from '../model/types';

export interface RawIndividual {
  id: string;
  first?: string;
  middle?: string;
  last?: string;
  last2?: string;
  display?: string;
  sex?: string;
  birth?: { date?: string; place?: string };
  death?: { date?: string; place?: string; isDead?: boolean; cause?: string };
  /** Professions (GEDCOM: OCCU). */
  occupations?: string[];
  /** 5.3: biografia (GEDCOM: NOTE amb _BIOGRAFIA). */
  biography?: string;
  notes?: string;
  sources?: string[];
  /** Motius de revisió (GEDCOM: _REVISAR). */
  revisar?: string[];
  /** 4.7: cases on ha viscut (GEDCOM: RESI). */
  residences?: { place?: string; street?: string; from?: string; to?: string; note?: string }[];
  /** 4.7: notes amb títol (GEDCOM: NOTE amb _TITOL). */
  notesList?: { title: string; text: string }[];
  pos?: Point; // coordenades GenoPro (y amunt)
}

export interface RawFamily {
  id: string;
  /** Pares segons PedigreeLink=Parent (ordre del fitxer). */
  parentLinks: string[];
  /** Fills segons PedigreeLink=Biological/Adopted… (ordre del fitxer). */
  childLinks: string[];
  /** Només GEDCOM: HUSB/WIFE/CHIL estàndard, per contrastar. */
  husb?: string;
  wife?: string;
  chil?: string[];
  relation?: string;
  marriage?: { type?: string; date?: string; place?: string };
  /** Divorci (GEDCOM: DIV). */
  divorce?: { date?: string; place?: string };
  notes?: string;
  sources?: string[];
  pos?: Point;
}

export interface RawDoc {
  individuals: RawIndividual[];
  families: RawFamily[];
  avisos: string[];
}

const MONTHS: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

const QUALIFICADORS = new Set(['ABT', 'BEF', 'AFT', 'BET', 'AND', 'EST', 'CAL', 'FROM', 'TO', 'INT']);

/** Forma del model: espais nets, sense parèntesis de frase, mesos en "Mar" i qualificadors en majúscula ("ABT"). */
export function canonDate(text: string): string {
  return text
    .trim()
    .replace(/^\((.*)\)$/s, '$1')
    .replace(/\s+/g, ' ')
    .replace(/\b[A-Za-z]{2,4}\b/g, (w) => {
      const u = w.toUpperCase();
      if (MONTHS[u]) return u[0] + u.slice(1).toLowerCase();
      return QUALIFICADORS.has(u) ? u : w;
    });
}

/** Interpreta una data GEDCOM/GenoPro ("10 Mar 1947", "Aug 1971", "ABT 1900", "1959"). */
export function parseDate(text?: string): Pick<Event, 'date' | 'year' | 'sortKey'> {
  const date = text ? canonDate(text) : undefined;
  if (!date) return {};
  const m = date.match(/(?:(\d{1,2})\s+)?(?:([A-Za-z]{3})[a-z]*\.?\s+)?(\d{3,4})\b/);
  if (!m) return { date };
  const year = Number(m[3]);
  const month = m[2] ? MONTHS[m[2].toUpperCase()] ?? 0 : 0;
  const day = m[1] && month ? Number(m[1]) : 0;
  return { date, year, sortKey: year * 10000 + month * 100 + day };
}

const clean = (s?: string) => (s ?? '').replace(/\s+/g, ' ').trim();
const isUnknown = (s: string) => s === '' || /^\?+$/.test(s);

/**
 * Noms i cognoms. Format habitual de GenoPro al definitiu: First / Last / Last2.
 * Al Torres els cognoms es van entrar com Middle (1r) + Last (2n), sense Last2.
 */
export function splitName(r: RawIndividual): { noms: string; cognom1: string; cognom2: string; quirk?: string } {
  let noms = clean(r.first);
  let cognom1 = clean(r.last);
  let cognom2 = clean(r.last2);
  let quirk: string | undefined;
  const middle = clean(r.middle);
  if (middle) {
    if (!cognom2) {
      cognom2 = cognom1;
      cognom1 = middle;
      quirk = 'cognoms-a-middle';
    } else {
      noms = `${noms} ${middle}`.trim();
    }
  }
  return { noms: isUnknown(noms) ? '' : noms, cognom1: isUnknown(cognom1) ? '' : cognom1, cognom2: isUnknown(cognom2) ? '' : cognom2, quirk };
}

function sexOf(s?: string): Sex {
  const v = (s ?? '').trim().toUpperCase();
  return v === 'M' ? 'M' : v === 'F' ? 'F' : 'U';
}

/** Ordena per data de naixement; un fill sense data queda just després del germà que el precedia a la font. */
export function sortByBirth(ids: string[], persones: Record<string, Person>): string[] {
  let last = -Infinity;
  const keyed = ids.map((id, i) => {
    const k = persones[id]?.naixement.sortKey;
    if (k !== undefined) last = k;
    return { id, i, k: k ?? last, known: k !== undefined };
  });
  return keyed
    .sort((a, b) => a.k - b.k || Number(b.known) - Number(a.known) || a.i - b.i)
    .map((e) => e.id);
}

function unionType(rel?: string, mtype?: string): UnionType {
  if (rel && /marri|matrim/i.test(rel)) return 'matrimoni';
  if (mtype) return 'matrimoni';
  if (rel) return 'parella';
  return 'desconegut';
}

export function buildResult(raw: RawDoc, meta: { id: string; nom: string; fitxer: string; format: 'gedcom' | 'gno'; layoutNom: string }): ImportResult {
  const avisos = [...raw.avisos];
  const persones: Record<string, Person> = {};
  const ordre: string[] = [];
  const posP: Record<string, Point> = {};
  for (const r of raw.individuals) {
    const { noms, cognom1, cognom2, quirk } = splitName(r);
    if (quirk) avisos.push(`${r.id}: cognoms llegits de Middle+Last (${cognom1} ${cognom2})`);
    const b = parseDate(r.birth?.date);
    const d = parseDate(r.death?.date);
    persones[r.id] = {
      id: r.id,
      noms,
      cognom1,
      cognom2,
      sexe: sexOf(r.sex),
      naixement: { ...b, ...(clean(r.birth?.place) ? { place: clean(r.birth?.place) } : {}) },
      defuncio: {
        ...d,
        ...(clean(r.death?.place) ? { place: clean(r.death?.place) } : {}),
        ...(r.death?.isDead || d.date ? { isDead: true } : {}),
        ...(clean(r.death?.cause) ? { causa: clean(r.death?.cause), isDead: true } : {}),
      },
      notes: (r.notes ?? '').trim(),
      fonts: r.sources ?? [],
      ...(r.revisar?.length ? { revisar: r.revisar } : {}),
      ...(r.occupations?.map(clean).filter(Boolean).length ? { professions: r.occupations.map(clean).filter(Boolean) } : {}),
      ...(r.biography?.trim() ? { biografia: r.biography.trim() } : {}),
      ...(r.residences?.length
        ? {
            adreces: r.residences.map((a) => ({
              ...(clean(a.place) ? { lloc: clean(a.place) } : {}), ...(a.street?.trim() ? { carrer: a.street.trim() } : {}),
              ...(a.from ? { desDe: a.from } : {}), ...(a.to ? { finsA: a.to } : {}), ...(a.note?.trim() ? { nota: a.note.trim() } : {}),
            })),
          }
        : {}),
      ...(r.notesList?.length ? { notesLlista: r.notesList.map((n) => ({ ...(n.title ? { titol: n.title } : {}), text: n.text })) } : {}),
    };
    ordre.push(r.id);
    if (r.pos) posP[r.id] = { x: r.pos.x, y: -r.pos.y };
  }

  const unions: Record<string, Union> = {};
  const posU: Record<string, Point> = {};
  for (const f of raw.families) {
    let parents = f.parentLinks.length ? [...f.parentLinks] : [f.husb, f.wife].filter((x): x is string => !!x);
    let children = f.childLinks.length ? [...f.childLinks] : [...(f.chil ?? [])];
    // Contrast GEDCOM estàndard vs PedigreeLink (només si tots dos hi són).
    if (f.chil && f.childLinks.length && [...f.chil].sort().join() !== [...f.childLinks].sort().join())
      avisos.push(`${f.id}: CHIL i PEDIGREELINK no coincideixen`);
    const std = [f.husb, f.wife].filter(Boolean) as string[];
    if (std.length && f.parentLinks.length && [...std].sort().join() !== [...f.parentLinks].sort().join())
      avisos.push(`${f.id}: HUSB/WIFE i PEDIGREELINK no coincideixen`);
    const missing = [...parents, ...children].filter((id) => !persones[id]);
    if (missing.length) avisos.push(`${f.id}: referències a persones inexistents ${missing.join(', ')}`);
    parents = parents.filter((id) => persones[id]);
    children = children.filter((id) => persones[id]);
    // Home primer, com a convenció.
    parents.sort((a, b) => (persones[a].sexe === 'M' ? 0 : 1) - (persones[b].sexe === 'M' ? 0 : 1));
    const md = parseDate(f.marriage?.date);
    unions[f.id] = {
      id: f.id,
      parella: parents,
      fills: sortByBirth(children, persones),
      tipus: unionType(f.relation, f.marriage?.type),
      ...(f.marriage?.type ? { subtipus: f.marriage.type } : {}),
      ...(md.date || f.marriage?.place ? { data: { ...md, ...(f.marriage?.place ? { place: f.marriage.place } : {}) } } : {}),
      ...(f.notes ? { notes: f.notes } : {}),
      ...(f.sources?.length ? { fonts: f.sources } : {}),
      ...(f.divorce ? { divorci: { ...parseDate(f.divorce.date), ...(clean(f.divorce.place) ? { place: clean(f.divorce.place) } : {}) } } : {}),
    };
    if (f.pos) posU[f.id] = { x: f.pos.x, y: -f.pos.y };
  }

  const tree: Tree = { id: meta.id, nom: meta.nom, font: { fitxer: meta.fitxer, format: meta.format }, persones, unions, ordre };
  return {
    tree,
    layout: { nom: meta.layoutNom, arbre: meta.id, font: meta.fitxer, persones: posP, unions: posU },
    avisos,
  };
}

/** "x,y" → Point. */
export function parsePoint(s?: string): Point | undefined {
  const m = s?.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : undefined;
}
