// Model de dades de l'arbre. Independent de GenoPro: els importadors hi tradueixen.

export type Sex = 'M' | 'F' | 'U';

/** Data tal com ve de la font, més l'any extret (si n'hi ha) per ordenar i validar. */
export interface Event {
  /** Text original de la data (p. ex. "10 Mar 1947", "ABT 1900"). */
  date?: string;
  /** Any numèric deduït de `date`. */
  year?: number;
  /** Clau ordenable AAAAMMDD (mes/dia a 0 si no se saben). */
  sortKey?: number;
  place?: string;
}

export interface Death extends Event {
  /** Marcat com a difunt encara que no hi hagi data (GenoPro: IsDead / DEAT Y). */
  isDead?: boolean;
  /** Causa de la mort (4.2; GEDCOM DEAT/CAUS). */
  causa?: string;
}

export interface Person {
  id: string;
  /** Nom de pila (pot ser compost: "Joan Pere"). Buit si és desconegut ("?"). */
  noms: string;
  cognom1: string;
  cognom2: string;
  sexe: Sex;
  naixement: Event;
  defuncio: Death;
  notes: string;
  fonts: string[];
  /** Motius pels quals la fitxa és «per revisar» (posats per les correccions; vegeu src/corrections). */
  revisar?: string[];
  /** Professions o oficis (4.2; GEDCOM OCCU, un per professió). */
  professions?: string[];
  /** La vida de la persona en un text seguit (5.3; GEDCOM NOTE amb _BIOGRAFIA). */
  biografia?: string;
  /** Cases on ha viscut (4.7; pestanya Adreces, GEDCOM RESI), en l'ordre de la pestanya. */
  adreces?: Residencia[];
  /** Notes de la pestanya Notes (4.7; GEDCOM NOTE amb _TITOL). `notes` és la nota d'abans (columna de Persones). */
  notesLlista?: Nota[];
}

/** Una casa on ha viscut una persona (4.7). Les dates, en text GEDCOM. */
export interface Residencia {
  lloc?: string;
  carrer?: string;
  desDe?: string;
  finsA?: string;
  nota?: string;
}

/** Una nota d'una persona (4.7): text i títol opcional. */
export interface Nota {
  titol?: string;
  text: string;
}

export type UnionType = 'matrimoni' | 'parella' | 'desconegut';

export interface Union {
  id: string;
  /** Cònjuges, primer l'home quan se sap (0, 1 o 2 ids). */
  parella: string[];
  /** Fills ordenats per naixement (els que no tenen data conserven el lloc relatiu de la font). */
  fills: string[];
  tipus: UnionType;
  /** Detall de la font (p. ex. "Religious"). */
  subtipus?: string;
  data?: Event;
  /** Notes i fonts de la unió (opcionals: només venen del full o del GEDCOM). */
  notes?: string;
  fonts?: string[];
  /** Divorci (4.2; GEDCOM DIV): si hi és, la parella es va divorciar; la data i el lloc, si se saben. */
  divorci?: Event;
}

export interface Tree {
  /** Identificador curt de l'arbre: "definitiu", "torres"… */
  id: string;
  nom: string;
  /** Fitxer d'origen i format. */
  font: { fitxer: string; format: 'gedcom' | 'gno' };
  persones: Record<string, Person>;
  unions: Record<string, Union>;
  /** Ordre original de les persones a la font. */
  ordre: string[];
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Disposició d'un arbre: posicions per persona (i per unió, si la font en dona).
 * Convenció de coordenades: x cap a la dreta, **y cap avall** (com SVG).
 * GenoPro fa servir y cap amunt; els importadors en canvien el signe.
 */
export interface Layout {
  nom: string;
  arbre: string;
  font: string;
  persones: Record<string, Point>;
  unions: Record<string, Point>;
}

/** Fitxer data/<arbre>.json: l'arbre més la generació calculada respecte d'una arrel. */
export interface TreeFile extends Tree {
  arrel: string;
  /** Generació relativa a l'arrel (0); cònjuges a la mateixa fila i fills a +1. */
  generacio: Record<string, number>;
}

/** Persona que apareix en diversos arbres. */
export interface CrossLink {
  /** Identificador global estable (p. ex. "joan-vila-1990"). */
  id: string;
  /** Arbre on viu la fitxa canònica (on s'editen les dades). */
  propietari: string;
  membres: Record<string, string>;
  notes?: string;
}

/** Resultat d'un importador: arbre + disposició que porta el fitxer. */
export interface ImportResult {
  tree: Tree;
  layout: Layout;
  /** Avisos de lectura (etiquetes desconegudes, referències trencades…). */
  avisos: string[];
}
