// Llocs (4.6): què es pregunta al geocodificador i com es detecten els llocs repetits. Funcions pures, compartides
// per l'Apps Script (ubicaLlocs) i el visor (pantalla Llocs).

/** Les consultes al geocodificador, de la més precisa a la més general: «nom, comarca o província, país» i sense la comarca. */
export function consultesLloc(local: string, ambit = '', pais = ''): string[] {
  const p = pais.trim();
  const qs = [[local, ambit, p], [local, p]].map((xs) => xs.map((x) => x.trim()).filter(Boolean).join(', '));
  return [...new Set(qs.filter(Boolean))];
}

/** Distància en km entre dos punts (fórmula de l'haversinus). */
export function distanciaKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Forma per comparar noms: sense accents, majúscules, apòstrofs, guions ni articles i preposicions solts. */
export function normalitzaNom(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[’'`·.\-_/]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !['de', 'del', 'dels', 'la', 'el', 'les', 'els', 'l', 'd', 'i', 'y', 'les', 'los', 'las', 'sa', 'es', 'ses'].includes(w))
    .join(' ')
    .replace(/\bsant\b|\bsan\b|\bsta\b|\bst\b/g, 'st');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Noms semblants: iguals un cop normalitzats, o amb poques lletres de diferència (1 fins a 6 lletres, 2 si són més llargs). */
export function nomsSemblants(a: string, b: string): boolean {
  const x = normalitzaNom(a);
  const y = normalitzaNom(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const curt = Math.min(x.length, y.length);
  if (curt < 4) return false;
  return levenshtein(x, y) <= (curt <= 6 ? 1 : 2);
}

export interface LlocComparable {
  nom: string;
  nomLocal: string;
  lat?: number;
  lon?: number;
}
export interface Duplicat {
  a: string;
  b: string;
  /** Per què es proposa: noms semblants, pins a prop (amb la distància) o totes dues coses. */
  semblants: boolean;
  km?: number;
}
/** Distància màxima perquè dos pins es proposin com a possible mateix lloc. */
export const KM_DUPLICAT = 2;
/** Amb tots dos pins, dos noms semblants a més d'aquesta distància són llocs diferents (El Tormillo i Portillo). */
export const KM_NOMS_SEMBLANTS = 30;

/** Parelles de llocs que podrien ser el mateix: noms semblants o pins a menys de 2 km. Els més probables primer. */
export function duplicatsProbables(llocs: LlocComparable[], descartats: Set<string> = new Set()): Duplicat[] {
  const out: Duplicat[] = [];
  for (let i = 0; i < llocs.length; i++)
    for (let j = i + 1; j < llocs.length; j++) {
      const a = llocs[i];
      const b = llocs[j];
      if (descartats.has(clauParella(a.nom, b.nom))) continue;
      const km = a.lat !== undefined && a.lon !== undefined && b.lat !== undefined && b.lon !== undefined ? distanciaKm(a as Required<LlocComparable>, b as Required<LlocComparable>) : undefined;
      const semblants = nomsSemblants(a.nomLocal || a.nom, b.nomLocal || b.nom) && (km === undefined || km < KM_NOMS_SEMBLANTS);
      if (semblants || (km !== undefined && km < KM_DUPLICAT)) out.push({ a: a.nom, b: b.nom, semblants, ...(km !== undefined ? { km: Math.round(km * 10) / 10 } : {}) });
    }
  return out.sort((x, y) => Number(y.semblants) - Number(x.semblants) || (x.km ?? 99) - (y.km ?? 99) || x.a.localeCompare(y.a, 'ca'));
}
/** Clau d'una parella de llocs, en qualsevol ordre (per recordar les que no són el mateix). */
export const clauParella = (a: string, b: string) => [a, b].sort().join('\u0000');
