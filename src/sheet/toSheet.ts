// Model → pestanyes del full. Només construeix files; escriure-les al full (o a un .xlsx) és cosa d'una altra capa.
import type { Correccio } from '../corrections/types';
import type { CrossLink, Layout, Tree } from '../model/types';
import { dateCells } from './dates';
import { capcalera, SEP, tabsBuits, type Cell, type Tabs } from './schema';

export interface LlocInfo {
  arbre: string;
  /** Forma normalitzada: «Zaragoza (Saragossa)». */
  nom: string;
  nomLocal?: string;
  ambit?: string;
  pais?: string;
  nota?: string;
  /** 4.6: coordenades i si encara s'han de revisar. */
  lat?: number;
  lon?: number;
  perRevisar?: boolean;
}
export interface EntradaArbre {
  id: string;
  arrel: string;
  tree: Tree;
}
export interface EntradaLayout {
  disposicio: string;
  arbre: string;
  layout: Layout;
}
export interface FullInput {
  arbres: EntradaArbre[];
  layouts: EntradaLayout[];
  llocs: LlocInfo[];
  correccions: { arbre: string; c: Correccio }[];
  /** Enllaços entre arbres, amb els identificadors d'arbre del full. */
  enllacos: CrossLink[];
}

const buit = (v: string | undefined | null): Cell => (v ? v : null);

function llista(items: string[] | undefined, que: string): Cell {
  if (!items?.length) return null;
  const dolent = items.find((x) => x.includes(SEP));
  if (dolent !== undefined) throw new Error(`${que}: «${dolent}» conté el separador «${SEP}»`);
  return items.join(SEP);
}

export function buildTabs(input: FullInput): Tabs {
  const tabs = tabsBuits();
  const config = tabs.Config;
  const cfg = (clau: string, valor: string | number, descripcio = '') => config.push([clau, valor, buit(descripcio)]);
  cfg('versio_esquema', '1', 'Versió de l\'esquema de les pestanyes');

  const fontsVistes = new Set<string>();
  for (const { id, arrel, tree } of input.arbres) {
    cfg(`arbre.${id}.nom`, tree.nom, 'Nom de l\'arbre');
    cfg(`arbre.${id}.arrel`, arrel, 'Persona arrel (generació 0)');
    cfg(`arbre.${id}.fitxer`, tree.font.fitxer, 'Fitxer d\'origen');
    cfg(`arbre.${id}.format`, tree.font.format, 'Format del fitxer d\'origen');

    const usats = new Set<string>();
    const lloc = (v?: string) => {
      if (v) usats.add(v);
      return buit(v);
    };
    for (const pid of tree.ordre) {
      const p = tree.persones[pid];
      p.fonts.forEach((f) => fontsVistes.add(`${id}\u0000${f}`));
      tabs.Persones.push([
        id, p.id, buit(p.noms), buit(p.cognom1), buit(p.cognom2), p.sexe,
        ...dateCells(p.naixement.date), lloc(p.naixement.place),
        ...dateCells(p.defuncio.date), lloc(p.defuncio.place),
        !!p.defuncio.isDead, buit(p.notes), llista(p.fonts, `${p.id}.fonts`), llista(p.revisar, `${p.id}.revisar`), false,
        llista(p.professions, `${p.id}.professio`), buit(p.defuncio.causa), buit(p.biografia),
      ]);
    }
    for (const u of Object.values(tree.unions)) {
      u.fonts?.forEach((f) => fontsVistes.add(`${id}\u0000${f}`));
      tabs.Unions.push([
        id, u.id, buit(u.parella[0]), buit(u.parella[1]), u.tipus, buit(u.subtipus),
        ...dateCells(u.data?.date), lloc(u.data?.place), buit(u.notes), llista(u.fonts, `${u.id}.fonts`), false,
        !!u.divorci, buit(u.divorci?.date), lloc(u.divorci?.place),
      ]);
      u.fills.forEach((f, i) => tabs.Fills.push([id, u.id, i + 1, f, 'biològic', false]));
    }

    // Llocs: la taula normalitzada de l'arbre i, després, els que s'usen sense fila pròpia (p. ex. el Torres, que no s'ha netejat).
    const propis = input.llocs.filter((l) => l.arbre === id);
    const vists = new Set<string>();
    for (const l of propis) {
      vists.add(l.nom);
      tabs.Llocs.push([id, l.nom, buit(l.nomLocal), buit(l.ambit), buit(l.pais), l.lat ?? null, l.lon ?? null, buit(l.nota), false, !!l.perRevisar]);
    }
    for (const nom of [...usats].sort((a, b) => a.localeCompare(b, 'ca'))) {
      if (!vists.has(nom)) tabs.Llocs.push([id, nom, null, null, null, null, null, null, false, false]);
    }
  }

  for (const key of fontsVistes) {
    const [arbre, text] = key.split('\u0000');
    tabs.Fonts.push([arbre, text, null, text, null, null]);
  }

  for (const { disposicio, arbre, layout } of input.layouts) {
    cfg(`disposicio.${disposicio}.nom`, layout.nom, 'Nom de la disposició');
    cfg(`disposicio.${disposicio}.font`, layout.font, 'Fitxer d\'on surten les posicions');
    for (const [pid, p] of Object.entries(layout.persones)) tabs.Posicions.push([arbre, disposicio, 'persona', pid, p.x, p.y, false, false]);
    for (const [uid, p] of Object.entries(layout.unions)) tabs.Posicions.push([arbre, disposicio, 'unio', uid, p.x, p.y, false, false]);
  }

  for (const { arbre, c } of input.correccions) {
    tabs.Canvis.push([
      c.id, null, null, arbre, c.tipus, c.objecte, c.camp, buit(c.antic), buit(c.nou), buit(c.motiu), buit(c.font), buit(c.categoria), c.estat,
      c.context ? JSON.stringify(c.context) : null,
    ]);
  }

  for (const e of input.enllacos) {
    for (const [arbre, idPersona] of Object.entries(e.membres)) {
      const canonica = arbre === e.propietari;
      tabs.Compartides.push([e.id, arbre, idPersona, canonica, canonica ? buit(e.notes) : null, false]);
    }
  }

  // Seguretat: cap fila amb més cel·les que la capçalera.
  for (const [tab, rows] of Object.entries(tabs)) {
    const w = capcalera(tab as keyof Tabs).length;
    rows.forEach((r, i) => {
      if (r.length !== w) throw new Error(`${tab}: la fila ${i + 1} té ${r.length} cel·les i s'esperaven ${w}`);
    });
  }
  return tabs;
}
