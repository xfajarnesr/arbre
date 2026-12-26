// Protocol d'escriptura (3.1): què envia el visor a doPost i què rep. Compartit pel navegador i l'Apps Script.

/** Camps editables d'una persona (noms de columna de Persones). Les columnes derivades de les dates les escriu el motor. */
export const CAMPS_PERSONA = ['noms', 'cognom1', 'cognom2', 'sexe', 'naix_data', 'naix_lloc', 'mort_data', 'mort_lloc', 'difunt', 'notes', 'fonts', 'revisar', 'professio', 'mort_causa', 'biografia'] as const;
/** 4.2: «divorci» (cert o fals), «div_data» (text GEDCOM) i «div_lloc». */
export const CAMPS_UNIO = ['tipus', 'subtipus', 'data', 'lloc', 'notes', 'fonts', 'divorci', 'div_data', 'div_lloc'] as const;
export type CampPersona = (typeof CAMPS_PERSONA)[number];
export type CampUnio = (typeof CAMPS_UNIO)[number];
export type CampsPersona = Partial<Record<CampPersona, string | boolean | null>>;
export type CampsUnio = Partial<Record<CampUnio, string | boolean>>;
/**
 * 4.6: camps editables d'un lloc. Canviar el nom local, la comarca o província o el país canvia el nom del lloc
 * (`nomLloc`) i, amb ell, totes les fitxes que el fan servir. «lat» i «lon» van juntes (números o buides);
 * «per_revisar» és la marca de les coordenades automàtiques que encara no ha mirat ningú.
 */
export const CAMPS_LLOC = ['nom_local', 'comarca_o_provincia', 'pais', 'lat', 'lon', 'per_revisar', 'notes'] as const;
export type CampLloc = (typeof CAMPS_LLOC)[number];
export type CampsLloc = Partial<Record<CampLloc, string | number | boolean | null>>;
/** 4.6: columnes que guarden el nom d'un lloc (les referències que canvien en reanomenar o fusionar). */
export const REFERENCIES_LLOC = { Persones: ['naix_lloc', 'mort_lloc'], Unions: ['lloc', 'div_lloc'], Adreces: ['lloc'] } as const;
/** 4.7: camps d'una adreça (casa on ha viscut). «des_de» i «fins_a», text GEDCOM. */
export const CAMPS_ADRECA = ['lloc', 'carrer', 'des_de', 'fins_a', 'nota'] as const;
export type CampAdreca = (typeof CAMPS_ADRECA)[number];
export type CampsAdreca = Partial<Record<CampAdreca, string | null>>;
/** 4.7: camps d'una nota. */
export const CAMPS_NOTA = ['titol', 'text'] as const;
export type CampNota = (typeof CAMPS_NOTA)[number];
export type CampsNota = Partial<Record<CampNota, string | null>>;
/** Camps editables d'una foto (3.4). Canviar `miniatura` (un altre retall) demana també `mini_v` i `retall`. */
export const CAMPS_FOTO = ['peu', 'data', 'principal', 'miniatura', 'mini_v', 'retall', 'tipus', 'quan'] as const;
export type CampFoto = (typeof CAMPS_FOTO)[number];
export type CampsFoto = Partial<Record<CampFoto, string | boolean>>;
/** Límits de les fotos: el navegador les redueix abans d'enviar-les. */
export const FOTO_COSTAT = 1600;
export const MINI_COSTAT = 96;
export const MAX_FOTO_B64 = 6_000_000;
export const MAX_MINI = 40_000;
/** 4.7: fotos actives per persona i tipus: fins a 3 de carnet i 3 de cos sencer (abans, 4.2: 2 en total). */
export const MAX_FOTOS_TIPUS = 3;
export const TIPUS_FOTO = ['carnet', 'cos'] as const;
export type TipusFoto = (typeof TIPUS_FOTO)[number];
/** Les fotos d'abans de la 4.7 no tenen tipus: una més alta que 0,7 d'amplada per 1 d'alçada és de cos sencer. */
export const tipusFoto = (tipus: string, amplada: number, alcada: number): TipusFoto =>
  tipus === 'cos' || tipus === 'carnet' ? tipus : alcada > 0 && amplada / alcada < 0.7 ? 'cos' : 'carnet';

/**
 * Operacions. Els ids poden ser «$nom» per referir-se a una persona o unió creada abans dins la mateixa petició
 * (creaPersona/creaUnio amb `nou: "nom"`).
 */
export type Op =
  | { tipus: 'editaPersona'; id: string; camps: CampsPersona }
  | { tipus: 'editaUnio'; id: string; camps: CampsUnio }
  | { tipus: 'creaPersona'; id?: string; nou?: string; camps: CampsPersona }
  | { tipus: 'creaUnio'; id?: string; nou?: string; parella?: string[]; camps?: CampsUnio }
  | { tipus: 'afegeixFill'; unio: string; fill: string; ordre?: number }
  | { tipus: 'treuFill'; unio: string; fill: string }
  | { tipus: 'posaParella'; unio: string; persona: string }
  | { tipus: 'treuParella'; unio: string; persona: string }
  | { tipus: 'elimina'; entitat: 'persona' | 'unio' | 'foto' | 'adreca' | 'nota'; id: string }
  | { tipus: 'recupera'; entitat: 'persona' | 'unio' | 'foto' | 'adreca' | 'nota'; id: string }
  /** 4.7: una casa on ha viscut la persona (pestanya Adreces). Cal alguna dada. */
  | { tipus: 'creaAdreca'; id?: string; nou?: string; persona: string; camps: CampsAdreca }
  | { tipus: 'editaAdreca'; id: string; camps: CampsAdreca }
  /** 4.7: una nota de la persona (pestanya Notes): text i títol opcional. */
  | { tipus: 'creaNota'; id?: string; nou?: string; persona: string; camps: CampsNota }
  | { tipus: 'editaNota'; id: string; camps: CampsNota }
  | { tipus: 'fixaPosicio'; disposicio: string; element: 'persona' | 'unio'; id: string; x: number; y: number; fixada?: boolean }
  | { tipus: 'desaDecisions'; valor: string }
  /**
   * Lloc nou a la pestanya Llocs. 4.2: només el nom és obligatori; la comarca o província i el país, opcionals.
   * El nom que es desa a les dades és el de `nomLloc`. Si ja hi és, no fa res.
   */
  | { tipus: 'creaLloc'; nom_local: string; ambit?: string; pais?: string }
  /** 4.6: canvia un lloc (pel seu nom actual). Si canvia el nom, canvien també totes les fitxes que el fan servir. */
  | { tipus: 'editaLloc'; nom: string; camps: CampsLloc }
  /**
   * 4.6: dos llocs que són el mateix (grafies diferents): totes les referències a `elimina` (naixement, defunció,
   * unió, divorci) passen a `queda`, i `elimina` es marca com a eliminat. Si `queda` no té coordenades, pren les de l'altre.
   */
  | { tipus: 'fusionaLlocs'; queda: string; elimina: string }
  /**
   * Foto nova d'una persona (3.4). `imatge`: el JPEG ja reduït, en base64 (sense «data:»). L'Apps Script el desa a la
   * carpeta privada de Drive i a la pestanya Fotos només hi queden l'id del fitxer, la miniatura i les dades.
   * 4.7: `format` (carnet o cos sencer, columna «tipus») i `quan` (edat o any).
   */
  | { tipus: 'pujaFoto'; id?: string; nou?: string; persona: string; imatge: string; miniatura: string; mini_v: string; retall?: string; amplada: number; alcada: number; peu?: string; data?: string; principal?: boolean; nom?: string; format?: TipusFoto; quan?: string }
  | { tipus: 'editaFoto'; id: string; camps: CampsFoto }
  /**
   * 3.5: la persona `persona` d'aquest arbre és la mateixa que `id` de l'arbre `arbre` (pestanya Compartides).
   * Si `id` ja és compartida, s'afegeix al seu grup; si no, es crea un grup amb `id` com a fitxa canònica.
   * Les dades de la persona s'editen a partir d'ara només a la fitxa canònica.
   */
  | { tipus: 'comparteix'; persona: string; arbre: string; id: string }
  /** Desfà una operació anterior: el seu id («o123») o «darrera» (l'última de qui la demana que encara no s'ha desfet). */
  | { tipus: 'desfes'; op: string };
export type TipusOp = Op['tipus'];

export interface Peticio {
  codi: string;
  arbre: string;
  /** Revisió del full amb què treballa el client (la de l'última càrrega). Obligatòria excepte per desfer. */
  revisio?: number;
  /** Una operació o diverses: s'apliquen totes o cap, amb un sol id d'operació. `desfes` va sola. */
  ops: Op[];
  /** Per què es fa (opcional): va a la columna «motiu» de Canvis. */
  motiu?: string;
  /**
   * 3.5: identificador de la pestanya del navegador que escriu. Dos aparells (o pestanyes) del mateix usuari
   * es tracten com dos usuaris per als conflictes.
   */
  aparell?: string;
}

/** Un canvi tal com queda a la pestanya Canvis. */
export interface Canvi {
  id: string;
  op: string;
  rev: number;
  data_hora: string;
  usuari: string;
  arbre: string;
  entitat: Entitat;
  id_entitat: string;
  /** Columna canviada, o «(fila)» quan es crea la fila. */
  camp: string;
  valor_antic: string;
  valor_nou: string;
  estat: string;
  tipus: string;
  /** Aparell (pestanya) que va fer el canvi (3.5), si se sap. */
  aparell?: string;
}
export type Entitat = 'persona' | 'unio' | 'fill' | 'posicio' | 'config' | 'lloc' | 'foto' | 'compartida' | 'adreca' | 'nota';

/**
 * La forma d'un lloc tal com es desa a les dades: «Caldes de Montbui (Vallès Oriental)», «Lió (França)»,
 * «Tolosa (Alta Garona, França)» o només el nom si no se sap res més (4.2).
 */
export const nomLloc = (nomLocal: string, ambit = '', pais = '') => {
  const extra = [ambit.trim(), pais.trim()].filter(Boolean).join(', ');
  return extra ? `${nomLocal.trim()} (${extra})` : nomLocal.trim();
};

/** Resposta de «?nomes=revisio&des=N»: la revisió actual i qui ha escrit des de la N. */
export interface RespostaRevisio {
  ok: true;
  revisio: number;
  usuaris: string[];
  /** 3.5: arbres tocats des de la revisió demanada (de tot el full). */
  arbres?: string[];
  /** 3.5: persones tocades («arbre/id»; una foto, una adreça o una nota compten com la seva persona), per saber si una còpia d'un arbre ha quedat vella. */
  persones?: string[];
}

/** Una operació tal com surt a l'historial d'una persona. */
export interface OperacioHistorial {
  op: string;
  rev: number;
  data_hora: string;
  usuari: string;
  /** «desfes» si és una operació de desfer. */
  desfer: boolean;
  /** Ja s'ha desfet. */
  desfeta: boolean;
  canvis: Pick<Canvi, 'entitat' | 'id_entitat' | 'camp' | 'valor_antic' | 'valor_nou'>[];
}
/** «?nomes=miniatures[&ids=F1,F2]»: miniatures per id de foto, amb la versió. */
export interface RespostaMiniatures {
  ok: true;
  miniatures: Record<string, { v: string; src: string }>;
}
/** «?foto=<id>»: la foto gran (JPEG en base64). */
export interface RespostaFoto {
  ok: true;
  id: string;
  mime: string;
  dades: string;
}

export interface RespostaHistorial {
  ok: true;
  operacions: OperacioHistorial[];
}

export interface RespostaEscripturaOk {
  ok: true;
  /** Id de l'operació («o124»): serveix per desfer-la. */
  op: string;
  /** Revisió nova del full. */
  revisio: number;
  /** Ids assignats a les persones i unions creades: per id demanat o per `nou`. */
  ids: Record<string, string>;
  canvis: Canvi[];
  /** Coses estranyes però permeses (dates impossibles, edats, llocs que no són a Llocs…). */
  avisos: string[];
  /**
   * Canvis d'altres usuaris entre la revisió del client i aquesta, en files que aquesta operació no tocava.
   * Si n'hi ha, el client no està al dia: ha de recarregar abans de posar `revisio` a la nova.
   */
  altres: Canvi[];
}
export interface RespostaEscripturaError {
  ok: false;
  error: 'peticio' | 'permis' | 'validacio' | 'conflicte' | 'config' | 'ocupat' | 'codi' | 'massa-intents' | 'intern';
  missatge: string;
  /** En un conflicte: els canvis que ho impedeixen. */
  canvis?: Canvi[];
  revisio?: number;
}
export type RespostaEscriptura = RespostaEscripturaOk | RespostaEscripturaError;

export type Rol = 'lector' | 'editor';
export interface Acces {
  nom: string;
  arbres: string[];
  rol: Rol;
}

/**
 * CODIS de l'Apps Script → accés normalitzat. Format nou: {"<codi>": {"nom", "arbres": [...], "rol"}};
 * el de la 2.1 ({"arbre": "...", "rol"}) continua valent. Retorna null si l'entrada no serveix.
 */
export function normalitzaAcces(v: unknown): Acces | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const arbres = Array.isArray(o.arbres) ? o.arbres.map(String).filter(Boolean) : typeof o.arbre === 'string' && o.arbre ? [o.arbre] : [];
  if (!arbres.length) return null;
  return { nom: typeof o.nom === 'string' ? o.nom.trim() : '', arbres, rol: o.rol === 'editor' ? 'editor' : 'lector' };
}
