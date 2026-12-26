// Pestanyes del full → model. Llegeix per nom de columna (no per posició) i ignora les columnes derivades i les afegides a mà.
// L'origen de les pestanyes és indiferent: l'API de Google Sheets, un .xlsx exportat o un CSV per pestanya.
import type { Correccio, EstatCorreccio } from '../corrections/types';
import type { CrossLink, Event, Layout, Person, Point, Sex, Tree, Union, UnionType } from '../model/types';
import { COLUMNS, COLUMNES_LLOC, SEP, TABS, type Cell, type TabName } from '../sheet/schema';
import { parseDate } from './common';
import { foranes as foranesDe, llegeixMembres } from '../sheet/compartides';
import { adrecesPerPersona, notesPerPersona } from '../sheet/llistes';

export type Fulls = Record<string, Cell[][]>;

export interface FullData {
  arbres: { id: string; arrel: string; tree: Tree }[];
  layouts: { disposicio: string; layout: Layout }[];
  /** Posicions fixades a mà (columna «fixada»), per arbre i disposició. */
  fixades: { arbre: string; disposicio: string; element: 'persona' | 'unio'; id: string; x: number; y: number }[];
  llocs: { arbre: string; nom: string; nomLocal: string; ambit: string; pais: string; nota: string; lat?: number; lon?: number; perRevisar?: boolean }[];
  fonts: { arbre: string; id: string; titol: string }[];
  canvis: { arbre: string; c: Correccio }[];
  /** Enllaços entre arbres, amb els identificadors d'arbre del full. */
  enllacos: CrossLink[];
  config: Record<string, string>;
  /** Problemes no fatals: tipus de cel·la inesperat, referències que no existeixen, llocs fora de la taula… */
  avisos: string[];
}

type Fila = Record<string, string> & { _fila: number };

export const str = (c: Cell | undefined): string => (c == null ? '' : typeof c === 'boolean' ? (c ? 'TRUE' : 'FALSE') : String(c));
const bool = (s: string) => /^(true|1|sí|si|yes)$/i.test(s.trim());
const num = (s: string): number | undefined => (s.trim() === '' ? undefined : Number(s));
const llista = (s: string) => s.split(SEP).map((x) => x.trim()).filter(Boolean);

function taula(fulls: Fulls, tab: TabName, avisos: string[]): Fila[] {
  const rows = fulls[tab];
  if (!rows?.length) throw new Error(`Falta la pestanya «${tab}» o no té capçalera`);
  const idx = new Map(rows[0].map((c, i) => [str(c).trim(), i]));
  for (const col of COLUMNS[tab]) if (!col.opcional && !idx.has(col.nom)) throw new Error(`${tab}: falta la columna «${col.nom}»`);
  const out: Fila[] = [];
  let tipusDolents = 0;
  rows.slice(1).forEach((r, i) => {
    if (r.every((c) => str(c) === '')) return;
    const f = { _fila: i + 2 } as Fila;
    for (const col of COLUMNS[tab]) {
      const raw = idx.has(col.nom) ? r[idx.get(col.nom)!] : null;
      f[col.nom] = str(raw);
      const mal =
        (col.kind === 'text' && typeof raw === 'number') ||
        (col.kind === 'num' && raw != null && raw !== '' && (typeof raw !== 'number' && Number.isNaN(Number(raw)))) ||
        (col.kind === 'bool' && raw != null && raw !== '' && typeof raw !== 'boolean' && !/^(true|false)$/i.test(str(raw)));
      if (mal && tipusDolents++ < 15) avisos.push(`${tab}!${col.nom} fila ${f._fila}: tipus inesperat (${typeof raw}: «${str(raw)}»)`);
    }
    out.push(f);
  });
  if (tipusDolents > 15) avisos.push(`${tab}: ${tipusDolents - 15} cel·les més amb tipus inesperat`);
  return out;
}

/** 4.7: una pestanya opcional (Adreces), sense les files eliminades; buida si el full no la té. */
function opcional(fulls: Fulls, tab: TabName, avisos: string[]): Fila[] {
  if (!fulls[tab]?.length) return [];
  return taula(fulls, tab, avisos).filter((r) => !bool(r.eliminada));
}

function persona(r: Fila): Person {
  const revisar = llista(r.revisar);
  const professions = llista(r.professio ?? '');
  const causa = (r.mort_causa ?? '').trim();
  const biografia = (r.biografia ?? '').trim();
  return {
    id: r.id,
    noms: r.noms,
    cognom1: r.cognom1,
    cognom2: r.cognom2,
    sexe: (['M', 'F'].includes(r.sexe.toUpperCase()) ? r.sexe.toUpperCase() : 'U') as Sex,
    naixement: event(r.naix_data, r.naix_lloc),
    defuncio: { ...event(r.mort_data, r.mort_lloc), ...(bool(r.difunt) ? { isDead: true } : {}), ...(causa ? { causa } : {}) },
    notes: r.notes,
    fonts: llista(r.fonts),
    ...(revisar.length ? { revisar } : {}),
    ...(professions.length ? { professions } : {}),
    ...(biografia ? { biografia } : {}),
  };
}

function event(date: string, place: string): Event {
  const e: Event = { ...parseDate(date) };
  if (place) e.place = place;
  return e;
}

export interface OpcionsLectura {
  /**
   * 3.5: les persones compartides que són còpia d'una fitxa canònica d'un altre arbre prenen les dades de la canònica
   * (si la fila hi és). El visor ho demana; l'anada i tornada amb el GEDCOM, no (cada arbre té les seves files).
   */
  canoniques?: boolean;
}

export function readFull(fulls: Fulls, opcions: OpcionsLectura = {}): FullData {
  for (const tab of TABS) if (!fulls[tab]) throw new Error(`Falta la pestanya «${tab}»`);
  const avisos: string[] = [];
  const T = Object.fromEntries(TABS.map((tab) => [tab, taula(fulls, tab, avisos)])) as Record<TabName, Fila[]>;
  // Files eliminades (marca de la 3.1): no formen part de l'arbre. Les referències a persones eliminades es treuen sense avís.
  const eliminades = new Set(T.Persones.filter((r) => bool(r.eliminada)).map((r) => `${r.arbre}\u0000${r.id}`));
  const unionsEliminades = new Set(T.Unions.filter((r) => bool(r.eliminada)).map((r) => `${r.arbre}\u0000${r.id}`));
  for (const tab of ['Persones', 'Unions', 'Fills', 'Posicions', 'Llocs', 'Compartides'] as const) T[tab] = T[tab].filter((r) => !bool(r.eliminada));
  const viva = (arbre: string, id: string) => !eliminades.has(`${arbre}\u0000${id}`);
  T.Fills = T.Fills.filter((r) => viva(r.arbre, r.fill) && !unionsEliminades.has(`${r.arbre}\u0000${r.unio}`));

  const config: Record<string, string> = {};
  for (const r of T.Config) config[r.clau] = r.valor;
  if (config.versio_esquema !== '1') throw new Error(`Versió d'esquema no suportada: «${config.versio_esquema}»`);

  // Arbres, en l'ordre de Config.
  // (Només els que tenen arrel: la resposta d'un arbre porta també el nom dels altres, per al selector.)
  const ids = [...new Set(Object.keys(config).map((k) => k.match(/^arbre\.([^.]+)\.arrel$/)?.[1]).filter((x): x is string => !!x))];
  const arbres = ids.map((id) => {
    const persones: Record<string, Person> = {};
    const ordre: string[] = [];
    for (const r of T.Persones.filter((x) => x.arbre === id)) {
      if (persones[r.id]) throw new Error(`Persones fila ${r._fila}: l'id ${r.id} ja existeix a l'arbre ${id}`);
      persones[r.id] = persona(r);
      ordre.push(r.id);
    }
    const fills = new Map<string, { ordre: number; fill: string }[]>();
    for (const r of T.Fills.filter((x) => x.arbre === id)) {
      const l = fills.get(r.unio) ?? [];
      l.push({ ordre: num(r.ordre) ?? Infinity, fill: r.fill });
      fills.set(r.unio, l);
    }
    const unions: Record<string, Union> = {};
    for (const r of T.Unions.filter((x) => x.arbre === id)) {
      if (unions[r.id]) throw new Error(`Unions fila ${r._fila}: l'id ${r.id} ja existeix a l'arbre ${id}`);
      const d = event(r.data, r.lloc);
      const fonts = llista(r.fonts);
      // 4.2: una data o un lloc de divorci també vol dir que es van divorciar.
      const div = bool(r.divorci ?? '') || !!r.div_data || !!r.div_lloc ? event(r.div_data ?? '', r.div_lloc ?? '') : undefined;
      unions[r.id] = {
        id: r.id,
        parella: [r.parella1, r.parella2].filter((x) => x && viva(id, x)),
        fills: (fills.get(r.id) ?? []).sort((a, b) => a.ordre - b.ordre).map((x) => x.fill),
        tipus: (['matrimoni', 'parella'].includes(r.tipus) ? r.tipus : 'desconegut') as UnionType,
        ...(r.subtipus ? { subtipus: r.subtipus } : {}),
        ...(d.date || d.place ? { data: d } : {}),
        ...(r.notes ? { notes: r.notes } : {}),
        ...(fonts.length ? { fonts } : {}),
        ...(div ? { divorci: div } : {}),
      };
      fills.delete(r.id);
    }
    for (const u of fills.keys()) avisos.push(`Fills: la unió ${u} (arbre ${id}) no existeix a Unions`);
    for (const u of Object.values(unions))
      for (const p of [...u.parella, ...u.fills]) if (!persones[p]) avisos.push(`${id}: la unió ${u.id} fa referència a ${p}, que no és a Persones`);

    const tree: Tree = {
      id,
      nom: config[`arbre.${id}.nom`] ?? id,
      font: { fitxer: config[`arbre.${id}.fitxer`] ?? '', format: config[`arbre.${id}.format`] === 'gno' ? 'gno' : 'gedcom' },
      persones,
      unions,
      ordre,
    };
    return { id, arrel: config[`arbre.${id}.arrel`] ?? '', tree };
  });
  // Files d'altres arbres que la resposta d'un arbre porta a propòsit (fitxes canòniques de persones compartides).
  const foranes = new Set(T.Compartides.filter((r) => bool(r.canonica)).map((r) => `${r.arbre}\u0000${r.id_persona}`));
  for (const r of T.Persones) if (!ids.includes(r.arbre) && !foranes.has(`${r.arbre}\u0000${r.id}`)) avisos.push(`Persones fila ${r._fila}: l'arbre «${r.arbre}» no és a Config`);
  if (opcions.canoniques) {
    const fila = new Map(T.Persones.map((r) => [`${r.arbre}\u0000${r.id}`, r]));
    const ms = llegeixMembres(fulls.Compartides);
    for (const a of arbres)
      for (const f of foranesDe(ms, a.id)) {
        const r = fila.get(`${f.arbre}\u0000${f.persona}`);
        if (r && a.tree.persones[f.local]) a.tree.persones[f.local] = { ...persona(r), id: f.local };
      }
  }

  // 4.7: cases on ha viscut i notes (pestanyes opcionals), sense ids: és el que viatja al GEDCOM.
  for (const a of arbres) {
    const ad = adrecesPerPersona(fulls, a.id, !!opcions.canoniques);
    const no = notesPerPersona(fulls, a.id, !!opcions.canoniques);
    for (const [id, p] of Object.entries(a.tree.persones)) {
      const as = (ad.get(id) ?? []).map((x) => ({
        ...(x.lloc ? { lloc: x.lloc } : {}), ...(x.carrer ? { carrer: x.carrer } : {}), ...(x.desDe ? { desDe: x.desDe } : {}),
        ...(x.finsA ? { finsA: x.finsA } : {}), ...(x.nota ? { nota: x.nota } : {}),
      }));
      const ns = (no.get(id) ?? []).map((x) => ({ ...(x.titol ? { titol: x.titol } : {}), text: x.text }));
      if (as.length) p.adreces = as;
      if (ns.length) p.notesLlista = ns;
    }
  }

  // Disposicions.
  const grups = new Map<string, Layout>();
  for (const r of T.Posicions) {
    let l = grups.get(r.disposicio);
    if (!l) {
      l = { nom: config[`disposicio.${r.disposicio}.nom`] ?? r.disposicio, arbre: r.arbre, font: config[`disposicio.${r.disposicio}.font`] ?? '', persones: {}, unions: {} };
      grups.set(r.disposicio, l);
    }
    const p: Point = { x: Number(r.x), y: Number(r.y) };
    if (Number.isNaN(p.x) || Number.isNaN(p.y)) avisos.push(`Posicions fila ${r._fila}: coordenades no numèriques`);
    (r.element === 'unio' ? l.unions : l.persones)[r.id] = p;
  }

  const fixades: FullData['fixades'] = T.Posicions.filter((r) => bool(r.fixada) && r.x !== '' && !Number.isNaN(Number(r.x))).map((r) => ({
    arbre: r.arbre, disposicio: r.disposicio, element: r.element === 'unio' ? 'unio' : 'persona', id: r.id, x: Number(r.x), y: Number(r.y),
  }));

  // Llocs: tot lloc usat ha de ser a la taula del seu arbre.
  const taulaLlocs = new Set(T.Llocs.map((l) => `${l.arbre}\u0000${l.nom}`));
  for (const [tab, cols] of Object.entries(COLUMNES_LLOC) as [TabName, string[]][])
    for (const r of T[tab] ?? opcional(fulls, tab, avisos))
      for (const c of cols) if (r[c] && !taulaLlocs.has(`${r.arbre}\u0000${r[c]}`)) avisos.push(`${tab} fila ${r._fila}: el lloc «${r[c]}» no és a Llocs`);

  const canvis = T.Canvis.map((r) => ({
    arbre: r.arbre,
    c: {
      id: r.id,
      tipus: r.entitat as Correccio['tipus'],
      objecte: r.id_entitat,
      camp: r.camp,
      antic: r.valor_antic === '' ? null : r.valor_antic,
      nou: r.valor_nou === '' ? null : r.valor_nou,
      motiu: r.motiu,
      font: r.font,
      categoria: r.categoria,
      estat: r.estat as EstatCorreccio,
      ...(r.context ? { context: JSON.parse(r.context) as Record<string, unknown> } : {}),
    },
  }));

  const enllacos: CrossLink[] = [];
  for (const r of T.Compartides) {
    let e = enllacos.find((x) => x.id === r.id_global);
    if (!e) enllacos.push((e = { id: r.id_global, propietari: '', membres: {} }));
    e.membres[r.arbre] = r.id_persona;
    if (bool(r.canonica)) {
      e.propietari = r.arbre;
      if (r.notes) e.notes = r.notes;
    }
  }
  for (const e of enllacos) {
    if (!e.propietari) avisos.push(`Compartides: ${e.id} no té cap fila canònica`);
    for (const [arbre, p] of Object.entries(e.membres)) {
      const a = arbres.find((x) => x.id === arbre);
      if (!a?.tree.persones[p]) avisos.push(`Compartides: ${e.id} apunta a ${p} (${arbre}), que no existeix`);
    }
  }

  return {
    arbres,
    layouts: [...grups.entries()].map(([disposicio, layout]) => ({ disposicio, layout })),
    fixades,
    llocs: T.Llocs.map((l) => {
      // 4.6: coordenades (només si hi són totes dues i són números) i la marca «per revisar».
      const lat = num(l.lat), lon = num(l.lon);
      const coords = lat !== undefined && lon !== undefined && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : {};
      return { arbre: l.arbre, nom: l.nom, nomLocal: l.nom_local, ambit: l.comarca_o_provincia, pais: l.pais, nota: l.notes, ...coords, ...(bool(l.per_revisar ?? '') ? { perRevisar: true } : {}) };
    }),
    fonts: T.Fonts.map((f) => ({ arbre: f.arbre, id: f.id, titol: f.titol })),
    canvis,
    enllacos,
    config,
    avisos,
  };
}
