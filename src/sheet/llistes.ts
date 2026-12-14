// 4.7: adreces (cases on ha viscut) i notes de les persones, de les pestanyes Adreces i Notes. Sense DOM: ho fan servir
// la lectura del full (model, GEDCOM) i la sessió del visor (amb els ids, per editar-les). Les persones compartides
// prenen les de la seva fitxa canònica, com les fotos (3.5).
import type { Cell } from './schema';
import { foranes, idForani, llegeixMembres } from './compartides';

type Fulls = Record<string, Cell[][]>;
const str = (c: Cell | undefined): string => (c == null ? '' : typeof c === 'boolean' ? (c ? 'TRUE' : 'FALSE') : String(c));
const si = (s: string) => /^(true|1|sí|si|yes)$/i.test(s.trim());

export interface FilaAdreca {
  /** Id de la fila («A3»), o «arbre:A3» si és d'una fitxa canònica d'un altre arbre (llavors només es veu). */
  id: string;
  persona: string;
  ordre: number;
  lloc: string;
  carrer: string;
  desDe: string;
  finsA: string;
  nota: string;
  forana?: { arbre: string; id: string };
}
export interface FilaNota {
  id: string;
  persona: string;
  ordre: number;
  titol: string;
  text: string;
  forana?: { arbre: string; id: string };
}

function perPersona<T extends { persona: string; ordre: number; id: string }>(
  fulls: Fulls,
  tab: 'Adreces' | 'Notes',
  arbre: string,
  fes: (c: (k: string) => string, id: string, persona: string, forana?: { arbre: string; id: string }) => T,
  ambForanes = true,
): Map<string, T[]> {
  const T = fulls[tab];
  const out = new Map<string, T[]>();
  if (!T?.length) return out;
  const cap = T[0].map((c) => str(c).trim());
  const local = new Map(!ambForanes ? [] : foranes(llegeixMembres(fulls.Compartides), arbre).map((f) => [`${f.arbre}\u0000${f.persona}`, f.local]));
  for (const r of T.slice(1)) {
    const c = (k: string) => (cap.indexOf(k) < 0 ? '' : str(r[cap.indexOf(k)]).trim());
    if (si(c('eliminada')) || !c('id') || !c('persona')) continue;
    const propia = c('arbre') === arbre;
    const persona = propia ? c('persona') : local.get(`${c('arbre')}\u0000${c('persona')}`);
    if (!persona) continue;
    const x = propia ? fes(c, c('id'), persona) : fes(c, idForani(c('arbre'), c('id')), persona, { arbre: c('arbre'), id: c('id') });
    out.set(persona, [...(out.get(persona) ?? []), x]);
  }
  const num = (id: string) => Number(id.match(/(\d+)$/)?.[1] ?? 0);
  for (const xs of out.values()) xs.sort((a, b) => a.ordre - b.ordre || num(a.id) - num(b.id));
  return out;
}

const ordre = (s: string) => (s === '' || !Number.isFinite(Number(s)) ? Infinity : Number(s));

/** Adreces actives de l'arbre, per persona, en l'ordre de la columna «ordre». */
export const adrecesPerPersona = (fulls: Fulls, arbre: string, ambForanes = true): Map<string, FilaAdreca[]> =>
  perPersona(fulls, 'Adreces', arbre, (c, id, persona, forana) => ({
    id, persona, ordre: ordre(c('ordre')), lloc: c('lloc'), carrer: c('carrer'), desDe: c('des_de'), finsA: c('fins_a'), nota: c('nota'), ...(forana ? { forana } : {}),
  }), ambForanes);

/** Notes actives de l'arbre (pestanya Notes), per persona. La nota d'abans (columna de Persones) no hi és. */
export const notesPerPersona = (fulls: Fulls, arbre: string, ambForanes = true): Map<string, FilaNota[]> =>
  perPersona(fulls, 'Notes', arbre, (c, id, persona, forana) => ({ id, persona, ordre: ordre(c('ordre')), titol: c('titol'), text: c('text'), ...(forana ? { forana } : {}) }), ambForanes);

/** «des de 1950 fins al 1972», «des del 1950», «fins al 1972»: per a la fitxa (les dates ja en català). */
export function periode(des: string, fins: string): string {
  if (des && fins) return `${des} – ${fins}`;
  if (des) return `des de ${des}`;
  if (fins) return `fins a ${fins}`;
  return '';
}

/**
 * 4.7: edat o any d'una foto («12 anys», «1955», «c. 1955», «uns 30 anys»). Si és un any i se sap el naixement,
 * també l'edat; si és una edat, també l'any. `null` si el text no és cap de les dues coses (es mostra tal qual).
 */
export function llegeixQuan(text: string, anyNaix?: number): { any?: number; edat?: number; aprox: boolean } | null {
  const s = text.trim().toLowerCase();
  if (!s) return null;
  const aprox = /\b(c\.|cap a|uns?|unes?|aprox|~|ca\.|circa)/.test(s) || s.includes('~');
  const m4 = s.match(/\b(\d{4})\b/);
  if (m4) {
    const any = Number(m4[1]);
    return { any, ...(anyNaix !== undefined && any >= anyNaix ? { edat: any - anyNaix } : {}), aprox };
  }
  const m = s.match(/\b(\d{1,3})\b/);
  if (m && (/any|anys|a\b|años|edat/.test(s) || /^\D*\d{1,3}\D*$/.test(s))) {
    const edat = Number(m[1]);
    if (edat > 120) return null;
    return { edat, ...(anyNaix !== undefined ? { any: anyNaix + edat } : {}), aprox };
  }
  return null;
}

/** Text curt per al peu d'una foto: «12 anys · 1962», «1955 · ~23 anys». */
export function textQuan(text: string, anyNaix?: number): string {
  const q = llegeixQuan(text, anyNaix);
  if (!q) return text.trim();
  const c = q.aprox ? 'c. ' : '';
  const edat = q.edat !== undefined ? `${q.edat} ${q.edat === 1 ? 'any' : 'anys'}` : '';
  if (/\b\d{4}\b/.test(text)) return [`${c}${q.any}`, edat && `~${edat}`].filter(Boolean).join(' · ');
  return [`${c}${edat}`, q.any !== undefined ? `~${q.any}` : ''].filter(Boolean).join(' · ');
}
