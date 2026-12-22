// Columna esquerra del mapa (4.8, opció F triada pel Xavi): número gros de la generació comptat des de baix
// (1 = la fila més jove), anys de naixement (percentils 10–90; l'extrem més retallat amb «~»), nombre de persones
// i, a sota, el nom relatiu a l'arrel (Pares, Avis…; per defecte) o l'època històrica, segons la configuració.
import type { MapData, VBand } from './mapData';
import { genNom } from './theme';

/** Èpoques de la història de Catalunya i l'Estat; `fins` exclòs. */
export const EPOQUES: { de: number; fins: number; nom: string }[] = [
  { de: -Infinity, fins: 1700, nom: 'Abans del 1700' },
  { de: 1700, fins: 1714, nom: 'Guerra de Successió' },
  { de: 1714, fins: 1808, nom: 'Antic Règim' },
  { de: 1808, fins: 1814, nom: 'Guerra del Francès' },
  { de: 1814, fins: 1833, nom: 'Ferran VII' },
  { de: 1833, fins: 1868, nom: 'Isabel II' },
  { de: 1868, fins: 1875, nom: 'Sexenni' },
  { de: 1875, fins: 1923, nom: 'Restauració' },
  { de: 1923, fins: 1931, nom: 'Dictadura de Primo' },
  { de: 1931, fins: 1939, nom: 'República i guerra' },
  { de: 1939, fins: 1975, nom: 'Franquisme' },
  { de: 1975, fins: Infinity, nom: 'Democràcia' },
];
export const epocaDe = (any: number) => EPOQUES.find((e) => any >= e.de && any < e.fins)!.nom;

/** Distància (anys) a partir de la qual un primer o un últim naixement es considera «llunyà». */
export const SALT_RAR = 25;
/**
 * 4.8 (revisat pel Xavi): l'interval es restringeix als percentils 10–90 (amb 5 naixements o més), i l'extrem
 * que més s'ha retallat (el que «decanta la balança») es marca amb «~».
 */
export const RETALL = 0.1;

export interface EtiquetaGen {
  g: number;
  /** 1 = la fila de sota de tot. */
  num: number;
  /** Interval d'anys de naixement (percentils 10–90) o, si la fila no en té cap, l'estimació de les veïnes. */
  de?: number;
  fins?: number;
  /** L'extrem que més s'ha retallat, que es marca amb «~». */
  aprox?: 'de' | 'fins';
  /** Primer i últim naixement exactes. */
  primer?: number;
  ultim?: number;
  est?: boolean;
  /** Any típic (mediana) per triar l'època. */
  med?: number;
  n: number;
  epoca?: string;
  relatiu: string;
  /** Primer o últim naixement que queda a més de SALT_RAR anys del següent (es mostra tal qual, amb avís). */
  rars: { id: string; any: number }[];
}

export function etiquetesGeneracions(md: Pick<MapData, 'bands' | 'persones'>): EtiquetaGen[] {
  const maxG = Math.max(...md.bands.map((b) => b.g));
  return md.bands.map((b: VBand) => {
    const ps = md.persones.filter((p) => p.g === b.g && !p.pr && p.a);
    const anys = ps.map((p) => ({ id: p.id, any: p.a! })).sort((x, y) => x.any - y.any);
    const e: EtiquetaGen = { g: b.g, num: maxG - b.g + 1, n: b.n, relatiu: genNom(b.g), rars: [] };
    if (anys.length) {
      const k = anys.length - 1;
      e.primer = anys[0].any;
      e.ultim = anys[k].any;
      e.de = e.primer;
      e.fins = e.ultim;
      if (anys.length >= 5) {
        e.de = anys[Math.round(RETALL * k)].any;
        e.fins = anys[Math.round((1 - RETALL) * k)].any;
        const dDe = e.de - e.primer, dFins = e.ultim - e.fins;
        if (dDe || dFins) e.aprox = dDe > dFins ? 'de' : 'fins';
      }
      e.med = anys[Math.floor((anys.length - 1) / 2)].any;
      if (anys.length >= 3) {
        if (anys[1].any - anys[0].any > SALT_RAR) e.rars.push(anys[0]);
        const k = anys.length - 1;
        if (anys[k].any - anys[k - 1].any > SALT_RAR) e.rars.push(anys[k]);
      }
    } else if (b.de !== undefined) {
      e.de = b.de;
      e.fins = b.fins;
      e.med = b.med;
      e.est = true;
    }
    if (e.med !== undefined) e.epoca = epocaDe(e.med);
    return e;
  });
}

/** «1862–~1904», «~1862–1904», «cap a 1700–1730» o «1934» si només n'hi ha un. */
export function anysEtiqueta(e: EtiquetaGen) {
  if (e.de === undefined) return '';
  const de = `${e.aprox === 'de' ? '~' : ''}${e.de}`, fins = `${e.aprox === 'fins' ? '~' : ''}${e.fins}`;
  return `${e.est ? 'cap a ' : ''}${e.de === e.fins ? de : `${de}–${fins}`}`;
}

/** Línia de sota: època o nom relatiu a l'arrel. */
export const peuEtiqueta = (e: EtiquetaGen, mode: 'epoca' | 'parentiu') => (mode === 'epoca' && e.epoca ? e.epoca : e.relatiu.replace('generacions', 'gen.'));
