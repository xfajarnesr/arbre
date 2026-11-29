// Sistema de correccions: cada canvi sobre les dades és una entrada de data/correccions.json.
// El fitxer d'origen (definitiu.json) no es toca mai: definitiu-net.json = definitiu.json + correccions.

/**
 * aplicada     → el script la fa.
 * proposada    → feta per deducció i pendent de vistiplau: el script la salta
 *                (excepte amb --incloure <categoria>).
 * per_revisar  → no es pot deduir: només posa una marca `revisar` a la persona, no canvia cap dada.
 */
export type EstatCorreccio = 'aplicada' | 'proposada' | 'per_revisar';

export interface Correccio {
  /** Identificador estable ("C0001"). L'ordre dels ids és l'ordre d'aplicació. */
  id: string;
  tipus: 'persona' | 'unio';
  /** Id de la persona o de la unió. */
  objecte: string;
  /** Camp amb punts: "cognom2", "naixement.place", "naixement.date", "notes", "revisar"… */
  camp: string;
  /** Valor abans del canvi (null = el camp no hi era). Serveix per detectar conflictes i per revertir. */
  antic: string | null;
  /** Valor després del canvi (null = esborrar el camp). Per a camp "revisar": el motiu de la marca. */
  nou: string | null;
  motiu: string;
  /** D'on surt el canvi: "regla:filiacio", "nota de la persona", "taula de llocs"… */
  font: string;
  /** Grup de canvis del mateix tipus, per aprovar-los junts. */
  categoria: string;
  estat: EstatCorreccio;
  /** Informació addicional (rang d'anys suggerit, context…). Lliure. */
  context?: Record<string, unknown>;
}

export interface FitxerCorreccions {
  versio: 1;
  correccions: Correccio[];
}

export type ResultatCorreccio = 'aplicada' | 'ja-aplicada' | 'conflicte' | 'saltada' | 'inexistent';

export interface InformeCorreccions {
  resultats: { id: string; resultat: ResultatCorreccio; detall?: string }[];
  recompte: Record<ResultatCorreccio, number>;
}
