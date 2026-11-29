// Fitxers d'origen (GenoPro) i càrrega des del disc. Només per a Node (script d'importació i proves).
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { importGedcom } from '../import/gedcom';
import { importGno } from '../import/gno';
import type { ImportResult } from '../model/types';

/** Carpeta amb els fitxers de GenoPro. Per defecte, la carpeta pare de app/ (Escriptori\Arbre Geno). */
export const GENO_DIR = resolve(process.env.GENO_DIR ?? resolve(import.meta.dirname, '../../..'));

export const SOURCES = {
  Aged: { fitxer: 'Arbre_Definitiu_2025 (5).ged', arbre: 'definitiu', layout: 'A' },
  Agno: { fitxer: 'Arbre_Definitiu_2025 (4).gno', arbre: 'definitiu', layout: 'A' },
  Bgno: { fitxer: 'Arbre_Definitiu_2025_rearrenjat.gno', arbre: 'definitiu', layout: 'B' },
  Bged: { fitxer: 'Arbre_Definitiu_2025 rearrenjat_1mod.ged', arbre: 'definitiu', layout: 'B' },
  Tged: { fitxer: 'Arbre_Torres.ged', arbre: 'torres', layout: 'T' },
  Tgno: { fitxer: 'TorresTorres.gno', arbre: 'torres', layout: 'T' },
} as const;

export type SourceKey = keyof typeof SOURCES;

const NOMS: Record<string, string> = { definitiu: 'Fajarnés · Rosell (definitiu)', torres: 'Torres' };

export const sourcePath = (k: SourceKey) => resolve(GENO_DIR, SOURCES[k].fitxer);
export const hasSource = (k: SourceKey) => existsSync(sourcePath(k));

export function load(k: SourceKey): ImportResult {
  const s = SOURCES[k];
  const bytes = new Uint8Array(readFileSync(sourcePath(k)));
  const meta = { id: s.arbre, nom: NOMS[s.arbre], fitxer: s.fitxer, layoutNom: s.layout };
  return s.fitxer.endsWith('.gno') ? importGno(bytes, meta) : importGedcom(bytes, meta);
}
