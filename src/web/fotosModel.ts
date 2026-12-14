// Fotos de les persones (3.4): lectura de la pestanya Fotos de la còpia local. Sense DOM: es prova a Node.
import { str, type Fulls } from '../import/sheet';
import { foranes, idForani, llegeixMembres } from '../sheet/compartides';
import { tipusFoto, type TipusFoto } from '../edit/protocol';

export interface Foto {
  id: string;
  persona: string;
  principal: boolean;
  peu: string;
  /** Text GEDCOM, com les altres dates. */
  data: string;
  pujadaPer: string;
  pujadaEl: string;
  amplada: number;
  alcada: number;
  /** «x,y,costat» en fraccions (o buit: el centre). */
  retall: string;
  /** Versió de la miniatura: clau de la memòria cau. */
  mini_v: string;
  /** 4.7: carnet o cos sencer (les d'abans, per la proporció). */
  tipus: TipusFoto;
  /** 4.7: edat o any de la foto, tal com s'ha escrit («12 anys», «1955»). */
  quan: string;
  /**
   * 3.5: la foto és d'una fitxa canònica d'un altre arbre (persona compartida). L'id és llavors «arbre:F3», la
   * persona és la d'aquest arbre, i només es pot veure: es canvia a l'altre arbre.
   */
  forana?: { arbre: string; id: string };
}

const si = (s: string) => /^(true|1|sí|si|yes)$/i.test(s.trim());

/** Totes les fotos actives de l'arbre, per persona: la principal primer i després per ordre de pujada. */
export function fotosPerPersona(fulls: Fulls, arbre: string): Map<string, Foto[]> {
  const T = fulls.Fotos;
  const out = new Map<string, Foto[]>();
  if (!T?.length) return out;
  const cap = T[0].map((c) => str(c).trim());
  const c = (r: unknown[], k: string) => (cap.indexOf(k) < 0 ? '' : str(r[cap.indexOf(k)] as never).trim());
  // Fotos de les fitxes canòniques d'altres arbres (persones compartides): fitxa canònica → persona d'aquí.
  const local = new Map(foranes(llegeixMembres(fulls.Compartides), arbre).map((f) => [`${f.arbre}\u0000${f.persona}`, f.local]));
  for (const r of T.slice(1)) {
    if (si(c(r, 'eliminada')) || !c(r, 'id') || !c(r, 'persona')) continue;
    const propia = c(r, 'arbre') === arbre;
    const persona = propia ? c(r, 'persona') : local.get(`${c(r, 'arbre')}\u0000${c(r, 'persona')}`);
    if (!persona) continue;
    const f: Foto = {
      id: propia ? c(r, 'id') : idForani(c(r, 'arbre'), c(r, 'id')),
      persona, principal: si(c(r, 'principal')), peu: c(r, 'peu'), data: c(r, 'data'),
      pujadaPer: c(r, 'pujada_per'), pujadaEl: c(r, 'pujada_el'), amplada: Number(c(r, 'amplada')) || 0, alcada: Number(c(r, 'alcada')) || 0,
      retall: c(r, 'retall'), mini_v: c(r, 'mini_v'),
      tipus: tipusFoto(c(r, 'tipus'), Number(c(r, 'amplada')) || 0, Number(c(r, 'alcada')) || 0), quan: c(r, 'quan'),
      ...(propia ? {} : { forana: { arbre: c(r, 'arbre'), id: c(r, 'id') } }),
    };
    out.set(f.persona, [...(out.get(f.persona) ?? []), f]);
  }
  for (const fs of out.values()) fs.sort((a, b) => Number(b.principal) - Number(a.principal) || a.pujadaEl.localeCompare(b.pujadaEl) || a.id.localeCompare(b.id, 'ca', { numeric: true }));
  return out;
}

export const fotosDe = (fulls: Fulls, arbre: string, persona: string): Foto[] => fotosPerPersona(fulls, arbre).get(persona) ?? [];

/** La foto de la miniatura del mapa: la principal, o si no n'hi ha cap de marcada, la primera de carnet (o la primera). */
export const miniaturaDe = (fs: Foto[]): Foto | undefined => fs.find((f) => f.principal) ?? fs.find((f) => f.tipus === 'carnet') ?? fs[0];

/** 4.7: les fotos d'una persona per tipus, cadascun amb la principal primer i després per ordre de pujada. */
export function perTipus(fs: Foto[]): Record<TipusFoto, Foto[]> {
  return { carnet: fs.filter((f) => f.tipus === 'carnet'), cos: fs.filter((f) => f.tipus === 'cos') };
}
/** L'ordre de la galeria i de la pantalla sencera: primer les de carnet, després les de cos sencer. */
export const ordreGaleria = (fs: Foto[]): Foto[] => {
  const t = perTipus(fs);
  return [...t.carnet, ...t.cos];
};

/** Clau de la memòria cau d'una miniatura. */
export const clauMini = (arbre: string, f: Pick<Foto, 'id' | 'mini_v'>) => `${arbre}/${f.id}/${f.mini_v}`;

/**
 * Miniatures que encara no són a la memòria cau, en grups que caben en una adreça. Si no n'hi ha cap (primer cop en
 * aquest aparell), una sola petició sense llista: `[null]`. Cada petició a l'Apps Script costa ~1 s fix.
 */
export function quinesFalten(fs: Foto[], te: (f: Foto) => boolean, perPeticio = 250): (string[] | null)[] {
  const amb = fs.filter((f) => f.mini_v);
  const ids = amb.filter((f) => !te(f)).map((f) => f.id);
  if (!ids.length) return [];
  if (ids.length > perPeticio && ids.length >= amb.length * 0.6) return [null];
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += perPeticio) out.push(ids.slice(i, i + perPeticio));
  return out;
}
