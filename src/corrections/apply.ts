// Aplica (i desfà) correccions sobre un arbre. Pura: no llegeix ni escriu fitxers.
// Idempotent: tornar-la a executar sobre el resultat no canvia res.
import { parseDate } from '../import/common';
import type { Person, TreeFile, Union } from '../model/types';
import type { Correccio, InformeCorreccions, ResultatCorreccio } from './types';

type Obj = Record<string, unknown>;

export interface OpcionsAplicar {
  /** Categories de correccions «proposada» que s'apliquen igualment. */
  incloure?: string[];
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const buit = (v: unknown) => v === undefined || v === null || v === '';

function objecte(t: TreeFile, c: Correccio): Obj | undefined {
  return (c.tipus === 'persona' ? t.persones[c.objecte] : t.unions[c.objecte]) as unknown as Obj | undefined;
}

/** Llegeix un camp amb punts. Els camps buits compten com a `null`. */
export function llegir(o: Obj, camp: string): string | null {
  let cur: unknown = o;
  for (const k of camp.split('.')) {
    if (cur === null || typeof cur !== 'object') return null;
    cur = (cur as Obj)[k];
  }
  return buit(cur) ? null : String(cur);
}

function escriure(o: Obj, camp: string, valor: string | null) {
  const parts = camp.split('.');
  const last = parts.pop()!;
  let cur = o;
  for (const k of parts) {
    if (typeof cur[k] !== 'object' || cur[k] === null) cur[k] = {};
    cur = cur[k] as Obj;
  }
  // Camps obligatoris de text: es queden com a ''. La resta s'esborren si el valor és null.
  const obligatori = ['noms', 'cognom1', 'cognom2', 'notes'].includes(camp);
  if (valor === null) {
    if (obligatori) cur[last] = '';
    else delete cur[last];
  } else cur[last] = valor;
  // Les dates porten any i clau d'ordenació derivats: es recalculen.
  if (last === 'date') {
    delete cur.year;
    delete cur.sortKey;
    if (valor !== null) Object.assign(cur, parseDate(valor));
  }
}

/** Marca «per revisar»: una llista de motius a la persona (conjunt, sense repeticions). */
function marcar(o: Obj, motiu: string) {
  const l = (Array.isArray(o.revisar) ? (o.revisar as string[]) : []).slice();
  if (!l.includes(motiu)) l.push(motiu);
  o.revisar = l;
}
const marcat = (o: Obj, motiu: string) => Array.isArray(o.revisar) && (o.revisar as string[]).includes(motiu);

function ordenades(cs: Correccio[]) {
  return [...cs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Aplica les correccions a una còpia de l'arbre. */
export function aplicarCorreccions(arbre: TreeFile, cs: Correccio[], opc: OpcionsAplicar = {}): { arbre: TreeFile; informe: InformeCorreccions } {
  const t = clone(arbre);
  const resultats: InformeCorreccions['resultats'] = [];
  for (const c of ordenades(cs)) {
    const push = (resultat: ResultatCorreccio, detall?: string) => resultats.push({ id: c.id, resultat, ...(detall ? { detall } : {}) });
    const incloure = c.estat === 'aplicada' || c.estat === 'per_revisar' || (c.estat === 'proposada' && opc.incloure?.includes(c.categoria));
    if (!incloure) { push('saltada', c.estat); continue; }
    const o = objecte(t, c);
    if (!o) { push('inexistent', `${c.tipus} ${c.objecte}`); continue; }
    if (c.camp === 'revisar') {
      if (marcat(o, c.nou ?? c.motiu)) push('ja-aplicada');
      else { marcar(o, c.nou ?? c.motiu); push('aplicada'); }
      continue;
    }
    const actual = llegir(o, c.camp);
    if (actual === c.nou) push('ja-aplicada');
    else if (actual === c.antic) { escriure(o, c.camp, c.nou); push('aplicada'); }
    else push('conflicte', `esperava «${c.antic ?? ''}» i hi ha «${actual ?? ''}»`);
  }
  return { arbre: t, informe: { resultats, recompte: recompte(resultats) } };
}

/** Desfà les correccions (en ordre invers) sobre una còpia: el camí de tornada cap a definitiu.json. */
export function revertirCorreccions(arbre: TreeFile, cs: Correccio[], opc: OpcionsAplicar = {}): { arbre: TreeFile; informe: InformeCorreccions } {
  const t = clone(arbre);
  const resultats: InformeCorreccions['resultats'] = [];
  for (const c of ordenades(cs).reverse()) {
    const push = (resultat: ResultatCorreccio, detall?: string) => resultats.push({ id: c.id, resultat, ...(detall ? { detall } : {}) });
    const incloure = c.estat === 'aplicada' || c.estat === 'per_revisar' || (c.estat === 'proposada' && opc.incloure?.includes(c.categoria));
    if (!incloure) { push('saltada', c.estat); continue; }
    const o = objecte(t, c);
    if (!o) { push('inexistent', `${c.tipus} ${c.objecte}`); continue; }
    if (c.camp === 'revisar') {
      const m = c.nou ?? c.motiu;
      if (marcat(o, m)) {
        const l = (o.revisar as string[]).filter((x) => x !== m);
        if (l.length) o.revisar = l; else delete o.revisar;
        push('aplicada');
      } else push('ja-aplicada');
      continue;
    }
    const actual = llegir(o, c.camp);
    if (actual === c.antic) push('ja-aplicada');
    else if (actual === c.nou) { escriure(o, c.camp, c.antic); push('aplicada'); }
    else push('conflicte', `esperava «${c.nou ?? ''}» i hi ha «${actual ?? ''}»`);
  }
  return { arbre: t, informe: { resultats, recompte: recompte(resultats) } };
}

function recompte(r: InformeCorreccions['resultats']): InformeCorreccions['recompte'] {
  const o: InformeCorreccions['recompte'] = { aplicada: 0, 'ja-aplicada': 0, conflicte: 0, saltada: 0, inexistent: 0 };
  for (const x of r) o[x.resultat]++;
  return o;
}

/** Comprovacions de forma del fitxer de correccions (ids únics, camps coneguts…). Retorna els errors. */
export function validarCorreccions(cs: Correccio[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const c of cs) {
    if (ids.has(c.id)) errs.push(`${c.id}: id repetit`);
    ids.add(c.id);
    if (!['persona', 'unio'].includes(c.tipus)) errs.push(`${c.id}: tipus «${c.tipus}»`);
    if (!['aplicada', 'proposada', 'per_revisar'].includes(c.estat)) errs.push(`${c.id}: estat «${c.estat}»`);
    if (!c.motiu?.trim()) errs.push(`${c.id}: falta el motiu`);
    if (!c.font?.trim()) errs.push(`${c.id}: falta la font`);
    if (c.camp !== 'revisar' && c.antic === c.nou) errs.push(`${c.id}: el valor nou és igual a l'antic`);
    if (c.estat === 'per_revisar' && c.camp !== 'revisar') errs.push(`${c.id}: «per_revisar» només marca (camp «revisar»)`);
  }
  return errs;
}

export type { Person, Union };
