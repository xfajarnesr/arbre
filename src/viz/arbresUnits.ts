// Ventall complet (26/12): els avantpassats d'una persona compartida poden ser en diversos arbres (la branca del pare en
// un, la de la mare en un altre). Aquí s'ajunten a través de Compartides, sense tocar cap dada: cada persona
// continua sent del seu arbre. Sense DOM.
import { grupDe, idForani, partsIdFoto, type Membre } from '../sheet/compartides';
import { KinshipIndex } from './kinship';
import type { MapData, VPerson } from './mapData';

export interface ArbreUnit {
  id: string;
  nom: string;
  md: MapData;
}

/** Persones i pares d'un arbre i, quan s'hi acaben, dels altres. Les claus: «P3» (arbre obert) o «arbre:P3». */
export interface Unio {
  persona(clau: string): VPerson | undefined;
  pares(clau: string): string[];
  /** L'arbre i la persona d'una clau. */
  on(clau: string): { arbre: string; nom: string; persona: string; local: boolean };
  /** Arbres on aquesta persona també és i que no s'han pogut obrir, si li falta algun dels pares. */
  falten(clau: string): string[];
}

export function uneixArbres(local: ArbreUnit, altres: ArbreUnit[] = [], membres: Membre[] = []): Unio {
  const tots = new Map([local, ...altres.filter((a) => a.id !== local.id)].map((a) => [a.id, { ...a, kin: new KinshipIndex(a.md), gent: new Map(a.md.persones.filter((p) => !p.pr).map((p) => [p.id, p])) }]));
  const parts = (clau: string) => {
    // Un id local no es parteix mai, encara que portés «:».
    if (tots.get(local.id)!.gent.has(clau)) return { arbre: local.id, persona: clau };
    const x = partsIdFoto(clau);
    return { arbre: x.arbre ?? local.id, persona: x.id };
  };
  /** Clau d'una persona: la fitxa de l'arbre obert, si hi és; si no, la de l'altre arbre. */
  const clauDe = (arbre: string, persona: string) => {
    if (arbre === local.id) return persona;
    const aqui = grupDe(membres, arbre, persona).find((m) => m.arbre === local.id && tots.get(local.id)!.gent.has(m.persona));
    return aqui ? aqui.persona : idForani(arbre, persona);
  };
  const persona = (clau: string) => {
    const { arbre, persona: id } = parts(clau);
    return tots.get(arbre)?.gent.get(id);
  };
  const paresA = (arbre: string, id: string) => {
    const a = tots.get(arbre);
    return a ? a.kin.pares(id).filter((p) => a.gent.has(p)).map((p) => clauDe(arbre, p)) : [];
  };
  const pares = (clau: string) => {
    const { arbre, persona: id } = parts(clau);
    const out = [...new Set(paresA(arbre, id))];
    // Els que falten, dels altres arbres on també és: mai dos pares ni dues mares.
    for (const m of grupDe(membres, arbre, id)) {
      if (out.length >= 2) break;
      if (m.arbre === arbre) continue;
      for (const p of paresA(m.arbre, m.persona)) {
        const s = persona(p)?.s;
        if (out.length < 2 && !out.includes(p) && !(s && s !== 'U' && out.some((q) => persona(q)?.s === s))) out.push(p);
      }
    }
    return out;
  };
  return {
    persona,
    pares,
    on(clau) {
      const p = parts(clau);
      return { ...p, nom: tots.get(p.arbre)?.nom ?? p.arbre, local: p.arbre === local.id };
    },
    falten(clau) {
      const { arbre, persona: id } = parts(clau);
      return pares(clau).length >= 2 ? [] : [...new Set(grupDe(membres, arbre, id).map((m) => m.arbre).filter((a) => !tots.has(a)))];
    },
  };
}
