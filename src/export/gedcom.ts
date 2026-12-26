// Model → GEDCOM 5.5.1, UTF-8, per a visors web. Professions (OCCU), causa de la mort (DEAT/CAUS) i divorci (DIV): 4.2.
// Cases on ha viscut (RESI amb DATE «FROM … TO …», PLAC, ADDR i NOTE) i notes múltiples (NOTE): 4.7.
// Cap etiqueta de GenoPro; només cinc etiquetes d'usuari (amb guió baix, com permet l'estàndard):
//   _SURN2   segon cognom (l'estàndard només en té un camp)
//   _TIPUS   matrimoni | parella (el GEDCOM no distingeix una parella sense matrimoni)
//   _REVISAR motiu de revisió de la fitxa (una línia per motiu)
//   _TITOL   (4.7) títol d'una nota de la pestanya Notes, sempre present (buit si no en té): distingeix aquestes
//            notes de la nota d'abans (la columna «notes» de Persones), que va sense
//   _BIOGRAFIA (5.3) marca la nota que és la biografia de la persona
// Una data d'una adreça amb qualificador («FROM ABT 1950») no és estàndard estricte, però els lectors la toleren i torna igual.
// Les posicions del mapa no hi viatgen: van i tornen pel full.
import { parseDate } from '../import/common';
import type { Event, Person, Residencia, Tree, Union } from '../model/types';

const MESOS = new Set(['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']);
const QUALIFICADORS = new Set(['ABT', 'BEF', 'AFT', 'BET', 'AND', 'EST', 'CAL', 'FROM', 'TO', 'INT']);
const MAX = 150;

/** «10 Mar 1947» → «10 MAR 1947». Una data sense any no és vàlida a l'estàndard i va com a frase entre parèntesis. */
export function dataGedcom(date: string): string {
  if (parseDate(date).year === undefined) return `(${date.trim()})`;
  return date.trim().replace(/\b[A-Za-z]{2,4}\b/g, (w) => (MESOS.has(w.toUpperCase()) || QUALIFICADORS.has(w.toUpperCase()) ? w.toUpperCase() : w));
}

class Escriptor {
  readonly linies: string[] = [];

  /** Una línia amb valor: parteix els salts de línia (CONT) i les línies llargues (CONC), i escapa «@». */
  l(nivell: number, tag: string, valor = '', xref?: string) {
    const pre = (lv: number, t: string) => `${lv} ${xref && lv === nivell && t === tag ? `@${xref}@ ` : ''}${t}`;
    const parts = valor.split(/\r\n|\r|\n/);
    parts.forEach((part, i) => {
      const cp = [...part];
      const trossos: string[] = [];
      for (let k = 0; k < Math.max(cp.length, 1); k += MAX) trossos.push(cp.slice(k, k + MAX).join(''));
      trossos.forEach((tros, j) => {
        const esc = /^@[^@\s]+@$/.test(tros) ? tros : tros.replace(/@/g, '@@'); // els punters (@id@) no s'escapen
        const lv = i === 0 && j === 0 ? nivell : nivell + 1;
        const t = i === 0 && j === 0 ? tag : j === 0 ? 'CONT' : 'CONC';
        this.linies.push(`${pre(lv, t)}${esc ? ' ' + esc : ''}`);
      });
    });
  }
}

/** Una data d'una adreça: mesos i qualificadors en majúscula, sense parèntesis (va dins «FROM … TO …»). */
const pesa = (d: string) => d.trim().replace(/\b[A-Za-z]{2,4}\b/g, (w) => (MESOS.has(w.toUpperCase()) || QUALIFICADORS.has(w.toUpperCase()) ? w.toUpperCase() : w));

/** «FROM 1950 TO 1972», «FROM 1950», «TO 1972» o res. */
export function periodeGedcom(des?: string, fins?: string): string {
  return [des ? `FROM ${pesa(des)}` : '', fins ? `TO ${pesa(fins)}` : ''].filter(Boolean).join(' ');
}

function residencia(w: Escriptor, a: Residencia) {
  w.l(1, 'RESI');
  const d = periodeGedcom(a.desDe, a.finsA);
  if (d) w.l(2, 'DATE', d);
  if (a.lloc) w.l(2, 'PLAC', a.lloc);
  if (a.carrer) w.l(2, 'ADDR', a.carrer);
  if (a.nota) w.l(2, 'NOTE', a.nota);
}

function esdeveniment(w: Escriptor, nivell: number, tag: string, e: Event | undefined, forcar = false, causa?: string) {
  if (!e?.date && !e?.place && !causa) {
    if (forcar) w.l(nivell, tag, 'Y');
    return;
  }
  w.l(nivell, tag);
  if (e?.date) w.l(nivell + 1, 'DATE', dataGedcom(e.date));
  if (e?.place) w.l(nivell + 1, 'PLAC', e.place);
  if (causa) w.l(nivell + 1, 'CAUS', causa);
}

export function exportGedcom(tree: Tree, opcions: { fitxer?: string } = {}): string {
  const w = new Escriptor();
  w.l(0, 'HEAD');
  w.l(1, 'SOUR', 'ARBRE-GENO');
  w.l(2, 'NAME', 'Arbre Geno');
  w.l(1, 'GEDC');
  w.l(2, 'VERS', '5.5.1');
  w.l(2, 'FORM', 'LINEAGE-LINKED');
  w.l(1, 'CHAR', 'UTF-8');
  w.l(1, 'SUBM', '@SUBM@');
  if (opcions.fitxer) w.l(1, 'FILE', opcions.fitxer);
  w.l(0, 'SUBM', '', 'SUBM');
  w.l(1, 'NAME', 'Arbre Geno');

  // FAMC/FAMS de cada persona, en l'ordre de les unions.
  const comAFill = new Map<string, string[]>();
  const comAParella = new Map<string, string[]>();
  for (const u of Object.values(tree.unions)) {
    for (const f of u.fills) comAFill.set(f, [...(comAFill.get(f) ?? []), u.id]);
    for (const p of u.parella) comAParella.set(p, [...(comAParella.get(p) ?? []), u.id]);
  }

  for (const id of tree.ordre) {
    const p: Person = tree.persones[id];
    w.l(0, 'INDI', '', p.id);
    const nom = p.noms || '?';
    const cog = p.cognom1 || '?';
    w.l(1, 'NAME', `${nom} /${[p.cognom1, p.cognom2].filter(Boolean).join(' ') || '?'}/`);
    w.l(2, 'GIVN', nom);
    w.l(2, 'SURN', cog);
    if (p.cognom2) w.l(2, '_SURN2', p.cognom2);
    w.l(1, 'SEX', p.sexe);
    esdeveniment(w, 1, 'BIRT', p.naixement);
    esdeveniment(w, 1, 'DEAT', p.defuncio, !!p.defuncio.isDead, p.defuncio.causa);
    for (const o of p.professions ?? []) w.l(1, 'OCCU', o);
    for (const a of p.adreces ?? []) residencia(w, a);
    if (p.biografia) {
      w.l(1, 'NOTE', p.biografia);
      w.l(2, '_BIOGRAFIA', 'Y');
    }
    if (p.notes) w.l(1, 'NOTE', p.notes);
    for (const n of p.notesLlista ?? []) {
      w.l(1, 'NOTE', n.text);
      w.l(2, '_TITOL', n.titol ?? '');
    }
    for (const f of p.fonts) w.l(1, 'SOUR', f);
    for (const r of p.revisar ?? []) w.l(1, '_REVISAR', r);
    for (const f of comAFill.get(p.id) ?? []) w.l(1, 'FAMC', `@${f}@`);
    for (const f of comAParella.get(p.id) ?? []) w.l(1, 'FAMS', `@${f}@`);
  }

  for (const u of Object.values(tree.unions) as Union[]) {
    w.l(0, 'FAM', '', u.id);
    const [a, b] = u.parella;
    if (u.parella.length === 1) w.l(1, tree.persones[a]?.sexe === 'F' ? 'WIFE' : 'HUSB', `@${a}@`);
    else {
      if (a) w.l(1, 'HUSB', `@${a}@`);
      if (b) w.l(1, 'WIFE', `@${b}@`);
    }
    for (const f of u.fills) w.l(1, 'CHIL', `@${f}@`);
    if (u.tipus !== 'desconegut') w.l(1, '_TIPUS', u.tipus);
    if (u.tipus === 'matrimoni' || u.subtipus || u.data) {
      const hiHaDades = !!(u.subtipus || u.data?.date || u.data?.place);
      if (!hiHaDades) w.l(1, 'MARR', 'Y');
      else {
        w.l(1, 'MARR');
        if (u.subtipus) w.l(2, 'TYPE', u.subtipus);
        if (u.data?.date) w.l(2, 'DATE', dataGedcom(u.data.date));
        if (u.data?.place) w.l(2, 'PLAC', u.data.place);
      }
    }
    if (u.divorci) esdeveniment(w, 1, 'DIV', u.divorci, true);
    if (u.notes) w.l(1, 'NOTE', u.notes);
    for (const f of u.fonts ?? []) w.l(1, 'SOUR', f);
  }
  w.l(0, 'TRLR');
  return w.linies.join('\n') + '\n';
}
