// Noms de persones reals que fan servir els scripts de laboratori i les proves amb dades reals.
// Viuen a data/casos.json (ignorat per git): el repositori és públic i no ha de dur cap dada personal.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface Casos {
  /** Arrel de cada arbre: nom complet (o nom de pila si és únic). */
  arrels: { definitiu: string; torres: string };
  /** Títol del pòster i del visor local. */
  titol: string;
  /** Persones per estudiar l'estabilitat del motor (npm run bench, render). */
  estabilitat: string[];
  /** Casos destacats de cada arbre (npm run compare, render, import). */
  destacats: { definitiu: string[]; torres: string[] };
  /** Expectatives de les proves amb dades reals. */
  proves: Record<string, string | string[]>;
}

const FITXER = resolve(import.meta.dirname, '../../data/casos.json');

export const hiHaCasos = () => existsSync(FITXER);

export function casos(): Casos {
  if (!existsSync(FITXER)) throw new Error('Falta data/casos.json (noms dels casos de prova; no és al repositori)');
  return JSON.parse(readFileSync(FITXER, 'utf8')) as Casos;
}
