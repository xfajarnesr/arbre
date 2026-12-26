// Visor publicat (GitHub Pages): pantalla d'entrada amb el codi, càrrega des de l'Apps Script i visor de la 0.5.
// Al repositori i a la compilació no hi ha cap dada: tot arriba de la web app amb el codi.
//
// 3.5 — Diversos arbres amb una sola entrada: l'aparell recorda diversos codis (clauer), un selector a la
// capçalera canvia d'arbre i cada arbre obert es queda a la memòria de la pestanya (tornar-hi és instantani).
// A l'aparell es desa l'última còpia de cada arbre amb la revisió: en entrar surt a l'instant i només es torna a
// baixar si el full ha canviat. Les persones compartides porten a la fitxa canònica de l'altre arbre.
import { iniciaVisor, type Visor, type Vista } from '../viewer/main';
import { muntaEstadistiques } from '../viewer/estadistiques';
import { etiquetesGeneracions } from '../viz/generacions';
import type { MapData } from '../viz/mapData';
import type { Decisions } from '../layout/columnBlocks';
import type { Tree } from '../model/types';
import { dadesFitxa, type DadesFitxa } from '../viz/mapData';
import { mortesSegures } from '../viz/mortes';
import { apiAcceptada, arbreDeFulls, clauDecisions, decisionsPerDesar, limit, type RespostaOk, type Resposta } from './api';
import { Clauer, type Clau } from './clauer';
import { creaFitxa, type AccionsArbres, type Esborrany, type Fitxa } from './fitxa';
import { anysVida } from './fitxaGranDades';
import { creaFitxaGran, type FitxaGran } from './fitxaGran';
import { zipFotos } from './copiaFotos';
import { creaFotos, type FotosUi } from './fotos';
import { creaImporta } from './importa';
import { creaLlocs } from './llocs';
import { creaMapaGran, type PantallaMapa } from './mapa';
import { clauArbre, desaArbre, llegeixArbre, oblidaArbres } from './memoriaArbres';
import { oblidaMinis } from './memoriaFotos';
import { camins, type Linia } from './liniesEntrada';
import { MotorMapa } from './motorMapa';
import { creaPorta } from './porta';
import { Sessio, transportWeb } from './sessio';
import { capcalera, TABS, type Cell, type Tabs } from '../sheet/schema';
import { writeXlsx } from '../sheet/xlsxEscriu';
import { exportGedcom } from '../export/gedcom';
import { esc } from '../viz/theme';
import { llegeixMembres, type Membre } from '../sheet/compartides';
import { uneixArbres, type ArbreUnit, type Unio } from '../viz/arbresUnits';

declare const __API__: string;
declare global {
  interface Window {
    __FONTCSS__: string;
  }
}

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const magatzem = (m: () => Storage) => ({
  get: (k: string) => {
    try {
      return m().getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) m().removeItem(k);
      else m().setItem(k, v);
    } catch {
      /* navegació privada: no es recorda res */
    }
  },
});
const guarda = magatzem(() => localStorage);
// 4.1: aplicació instal·lable. El service worker només guarda la pàgina (mai les dades de l'arbre).
if ('serviceWorker' in navigator && isSecureContext && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
const guardaPestanya = magatzem(() => sessionStorage);

const params = new URLSearchParams(location.search);
const API = params.get('api') || __API__ || guarda.get('arbre.api') || '';
/** Els codis recordats van per implementació: provar el full de proves amb ?api= no toca els codis del full bo. */
const SUFIX = params.get('api') ? `|${params.get('api')}` : '';
const clauer = new Clauer(guarda, guardaPestanya, SUFIX);
// El codi únic d'abans de la 3.5 passa al clauer.
clauer.migra(params.get('api') ? `arbre.codi|${params.get('api')}` : 'arbre.codi');

const porta = creaPorta();

async function demana(codi: string, arbre?: string): Promise<Resposta> {
  const url = `${API}${API.includes('?') ? '&' : '?'}codi=${encodeURIComponent(codi)}${arbre ? `&arbre=${encodeURIComponent(arbre)}` : ''}`;
  const r = await fetch(url, { cache: 'no-store', redirect: 'follow', signal: limit(90_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as Resposta;
}

function calcula(resposta: RespostaOk, avis?: (t: string) => void): Promise<{ md: MapData; decisions: Decisions; origen: string; ms: Record<string, number>; avisos: string[] }> {
  return new Promise((ok, ko) => {
    const w = new Worker(new URL('./worker.js', document.baseURI));
    const clau = `arbre.decisions.${resposta.arbre}`;
    const locals = guarda.get(clau);
    w.onmessage = (e) => {
      const d = e.data;
      if (d.tipus === 'optimitzant') avis?.('És el primer cop que s’obre aquí: posem tothom al seu lloc. Pot trigar un minut…');
      else if (d.tipus === 'error') (w.terminate(), ko(new Error(d.missatge)));
      else if (d.tipus === 'fet') {
        w.terminate();
        if (d.origen === 'cap') guarda.set(clau, JSON.stringify(d.decisions));
        ok(d);
      }
    };
    w.onerror = (e) => (w.terminate(), ko(new Error(e.message || 'Error al worker')));
    w.postMessage({ resposta, decisionsLocals: locals ? JSON.parse(locals) : undefined });
  });
}

/** Error d'una resposta de l'Apps Script, amb el seu codi (codi incorrecte, sense permís…). */
class ErrorResposta extends Error {
  constructor(
    public codi: string,
    missatge: string,
  ) {
    super(missatge);
  }
}

/** Què sap el clauer d'un codi a partir d'una resposta. */
const clauDe = (codi: string, r: RespostaOk): Clau => ({
  codi,
  usuari: r.usuari,
  rol: r.rol,
  arbres: r.arbresInfo ?? (r.arbres ?? [r.arbre]).map((id) => ({ id, nom: id === r.arbre ? r.nom : id })),
});

const avui = () => new Date().toISOString().slice(0, 10);
function baixa(nom: string, dades: string | Uint8Array, tipus: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([dades as BlobPart], { type: tipus }));
  a.download = nom;
  document.body.append(a);
  a.click();
  setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
}

// ── Arbres oberts ─────────────────────────────────────────────────────────
/** Un arbre obert en aquesta pestanya: la seva còpia, el mapa calculat i la fitxa. Tornar-hi no demana res. */
interface Obert {
  id: string;
  codi: string;
  sessio: Sessio;
  md: MapData;
  fitxa: Fitxa;
  galeria: FotosUi;
  mapa: ReturnType<typeof creaMapa>;
  titol: string;
  entorn?: string;
  codiVersio?: string;
  versio: number;
  /** On mirava el mapa en sortir de l'arbre. */
  vista?: Vista;
  /** La còpia ha canviat mentre no es veia: en tornar, cal refer el mapa. */
  pendent: boolean;
  fotosMapa?: Map<string, string>;
  fotosCarregades: boolean;
  /** Fitxes tal com es van pintar (per saber quines cal refer). */
  anteriors: Map<string, string>;
  /** Última vegada que es va confirmar amb el full que la còpia era bona (ms). */
  comprovat: number;
}
const oberts = new Map<string, Obert>();
/** Respostes baixades per a «És a un altre arbre» que encara no s'han obert (així no es tornen a baixar). */
const respostes = new Map<string, { codi: string; r: RespostaOk }>();
let actiu: Obert | null = null;
let visor: Visor | null = null;
/** 4.8: fitxa gran de la persona (una per a tot el visor; mira l'arbre que es veu). */
let fitxaGran: FitxaGran | null = null;
let mapaGran: PantallaMapa | null = null;
let estad: ReturnType<typeof muntaEstadistiques>;
const nomDe = (o: Obert) => (id: string) => {
  const p = o.sessio.tree.persones[id];
  return p ? [p.noms || '?', p.cognom1].filter(Boolean).join(' ') : id;
};

/** El que cal per tornar on érem després de «Recarrega» (només dura el que dura la pestanya). */
interface Tornada {
  codi: string;
  arbre?: string;
  persona?: string;
  esborrany?: Esborrany;
}
const CLAU_TORNA = 'arbre.torna';
function llegeixTornada(): Tornada | undefined {
  try {
    const v = sessionStorage.getItem(CLAU_TORNA);
    sessionStorage.removeItem(CLAU_TORNA);
    return v ? (JSON.parse(v) as Tornada) : undefined;
  } catch {
    return undefined;
  }
}

/** Cada quant es mira si algú altre ha canviat el full (només amb la pestanya a la vista). */
const CADA_MS = 60_000;

/** La resposta d'un arbre: de la memòria de l'aparell (si el codi s'hi recorda), de la pestanya o del full. */
async function resposta(arbre: string | undefined, codi: string, fresc: boolean): Promise<{ r: RespostaOk; deCau: boolean }> {
  if (arbre && !fresc) {
    const p = respostes.get(arbre);
    if (p && p.codi === codi) return (respostes.delete(arbre), { r: p.r, deCau: false });
    if (clauer.recordat(codi)) {
      const k = await clauArbre(API, codi, arbre);
      const d = k ? await llegeixArbre(k) : null;
      if (d) return { r: d.resposta, deCau: true };
    }
  }
  const r = await demana(codi, arbre);
  if (!r.ok) throw new ErrorResposta(r.error, r.missatge);
  clauer.actualitza(clauDe(codi, r));
  desaAparell(codi, r);
  return { r, deCau: false };
}

async function desaAparell(codi: string, r: RespostaOk) {
  if (!clauer.recordat(codi)) return;
  const k = await clauArbre(API, codi, r.arbre);
  if (k) await desaArbre(k, r);
}

/** Desa la còpia d'un arbre a l'aparell una estona després de l'últim canvi. */
const desats = new Map<string, number>();
function programaDesat(o: Obert) {
  clearTimeout(desats.get(o.id));
  desats.set(o.id, window.setTimeout(() => !o.sessio.desant && desaAparell(o.codi, o.sessio.instantania()), 1500));
}

/** Crea l'arbre obert a partir d'una resposta: calcula el mapa (worker) i prepara la sessió, la fitxa i les fotos. */
async function creaObert(codi: string, r: RespostaOk, deCau: boolean, avis?: (t: string) => void): Promise<Obert> {
  const t0 = performance.now();
  const c = await calcula(r, avis);
  const temps = { ...c.ms, total: Math.round(performance.now() - t0) };
  console.info(`Arbre ${r.arbre}: temps (ms)`, temps, 'decisions:', c.origen, deCau ? '(de la memòria de l’aparell)' : '');
  if (c.avisos.length) console.warn('Avisos de lectura del full:', c.avisos);
  if (c.origen === 'cap') console.info(`Per no haver d'optimitzar a cada aparell, posa a Config la clau motor.${r.arbre}.decisions amb aquest valor:\n${decisionsPerDesar(c.decisions)}`);
  const o = { id: r.arbre, codi, md: c.md, titol: r.titol || `Família ${r.nom}`, entorn: r.entorn, codiVersio: r.codiVersio, versio: r.versio, pendent: false, fotosCarregades: false, anteriors: new Map(), comprovat: deCau ? 0 : Date.now() } as Obert;
  o.sessio = new Sessio(r, codi, transportWeb(API, codi, r.arbre), {
    canvi() {
      programaDesat(o);
      if (o !== actiu) return void (o.pendent = true);
      refresca(o);
    },
    desfasat: (usuaris) => o === actiu && bandaDesfasat(usuaris, recarrega),
    // els botons de la fitxa es tornen a activar (el missatge de la fitxa el posa la mateixa fitxa en acabar)
    // Mentre es desava no es guardava la còpia de l'aparell (i l'Apps Script triga més que l'espera): es fa ara.
    lliure() {
      programaDesat(o);
      queueMicrotask(() => o === actiu && (o.fitxa.refresca(), fitxaGran?.refresca(), mapaGran?.refresca(), estad?.refresca()));
    },
  });
  o.anteriors = fitxesDe(o);
  o.mapa = creaMapa(o, c.decisions, avisos.posa);
  o.galeria = creaFotos(o.sessio, {
    posaMapa: (m) => {
      o.fotosMapa = m;
      if (o === actiu) visor?.posaFotos(m);
    },
    repinta: () => o === actiu && (o.fitxa.refresca(), fitxaGran?.refresca()),
    avis: avisos.posa,
    nomDe: nomDe(o),
    actiu: () => o === actiu,
  });
  o.fitxa = creaFitxa(o.sessio, (id) => visor?.obre(id), nomDe(o), { avis: avisos.posa, ancora: o.mapa.ancora, fotos: o.galeria, arbres: accionsArbres(o) });
  oberts.set(o.id, o);
  return o;
}

/** 4.2: unions de divorciats de l'arbre (per al mapa). */
const divorcisDe = (o: Obert) => new Set(Object.values(o.sessio.tree.unions).filter((u) => u.divorci).map((u) => u.id));
const fitxesDe = (o: Obert) => {
  const mortes = mortesSegures(o.sessio.tree);
  return new Map(Object.values(o.sessio.tree.persones).map((p) => [p.id, JSON.stringify(dadesFitxa(p, mortes.has(p.id)))]));
};

/** La còpia local d'un arbre ha canviat: es refà el que cal (fitxes, panell, fotos, mapa). */
function refresca(o: Obert) {
  if (!visor) return;
  const nous = fitxesDe(o);
  const canviades = new Map(o.md.persones.filter((p) => !p.pr && o.sessio.tree.persones[p.id] && nous.get(p.id) !== o.anteriors.get(p.id)).map((p) => [p.id, JSON.parse(nous.get(p.id)!) as DadesFitxa]));
  o.anteriors = nous;
  visor.actualitza(canviades);
  visor.posaDivorcis(divorcisDe(o));
  o.fitxa.refresca();
  if (o === actiu) fitxaGran?.refresca(), mapaGran?.refresca(), estad?.refresca();
  o.galeria.refresca();
  o.mapa.potCanviar();
  eliminades.refresca();
  llocsUi.refresca();
}

/** Ordres de la fitxa per moure's entre arbres (3.5). */
function accionsArbres(o: Obert): AccionsArbres {
  return {
    altres: () => clauer.arbres().filter((a) => a.id !== o.id).map(({ id, nom }) => ({ id, nom })),
    pot: (a) => !!clauer.codiPer(a),
    obre: (a, p) => void canvia(a, p),
    async persones(a: string): Promise<Tree> {
      const ob = oberts.get(a);
      if (ob) return ob.sessio.tree;
      const codi = clauer.codiPer(a);
      if (!codi) throw new Error('Cap codi d’aquest aparell no obre aquest arbre.');
      const { r } = await resposta(a, codi, false);
      respostes.set(a, { codi, r });
      return arbreDeFulls(r.fulls, a).t;
    },
  };
}

/**
 * Ventall complet: l'arbre que es veu i tots els que hi estan enllaçats per persones compartides (també de rebot), si
 * algun codi d'aquest aparell els obre. Els que ja són oberts no es tornen a calcular.
 */
const mapesUnits = new Map<string, { r: RespostaOk; md: MapData }>();
async function arbresUnits(o: Obert, md: MapData): Promise<Unio> {
  const membres = new Map<string, Membre>();
  const altres = new Map<string, ArbreUnit>();
  const vistos = new Set([o.id]);
  const afegeix = (ms: Membre[]) => {
    for (const m of ms) membres.set(`${m.global}|${m.arbre}|${m.persona}`, m);
    return [...new Set(ms.map((m) => m.arbre))].filter((a) => !vistos.has(a) && (vistos.add(a), true));
  };
  let cua = afegeix(o.sessio.membres());
  while (cua.length) {
    const llegits = await Promise.all(
      cua.map(async (id) => {
        try {
          const ob = oberts.get(id);
          if (ob) return (altres.set(id, { id, nom: ob.titol, md: ob.md }), ob.sessio.membres());
          const codi = clauer.codiPer(id);
          if (!codi) return [];
          const fet = mapesUnits.get(id);
          let r = fet?.r ?? (await resposta(id, codi, false)).r;
          // La revisió és de tot el full: si la còpia és més vella que l'arbre que es veu, es torna a baixar (sense xarxa, serveix la vella).
          if ((r.revisio ?? 0) < o.sessio.revisio) r = await resposta(id, codi, true).then((x) => x.r, () => r);
          const mapa = fet?.r === r ? fet.md : (await calcula(r)).md;
          mapesUnits.set(id, { r, md: mapa });
          altres.set(id, { id, nom: r.titol || r.nom, md: mapa });
          return llegeixMembres(r.fulls.Compartides);
        } catch (e) {
          console.warn(`Ventall: no s’ha pogut llegir l’arbre ${id}`, e);
          return [];
        }
      }),
    );
    cua = afegeix(llegits.flat());
  }
  return uneixArbres({ id: o.id, nom: o.titol, md }, [...altres.values()], [...membres.values()]);
}

/** Comprova (sense molestar) si la còpia d'un arbre ha quedat vella i, si cal, la renova. */
async function verifica(o: Obert, forca = false) {
  if (o.versio !== 2 || o.sessio.desant) return;
  const maxim = Math.max(...[...oberts.values()].map((x) => x.sessio.revisio));
  if (!forca && o.comprovat && o.sessio.revisio >= maxim && Date.now() - o.comprovat < CADA_MS) return;
  try {
    const r = await o.sessio.revisioActual();
    if (!r.ok) {
      if (r.error === 'codi' || r.error === 'permis') {
        clauer.treu(o.codi);
        if (o === actiu) avisos.posa(r.error === 'codi' ? 'El codi d’aquest arbre ja no és vàlid: l’he tret d’aquest aparell.' : r.missatge, undefined, true);
        selector.pinta();
      }
      return;
    }
    if (!o.sessio.esVella(r)) {
      o.sessio.avancaRevisio(r.revisio);
      o.comprovat = Date.now();
      return;
    }
    const t0 = performance.now();
    const nova = await demana(o.codi, o.id);
    // Mentre es baixava es pot haver desat un canvi: una còpia més vella no ha de tapar la nova.
    if (!nova.ok || o.sessio.desant || (nova.revisio ?? 0) < o.sessio.revisio) return;
    clauer.actualitza(clauDe(o.codi, nova));
    o.sessio.posaResposta(nova);
    o.comprovat = Date.now();
    desaAparell(o.codi, nova);
    console.info(`Arbre ${o.id}: còpia renovada (revisió ${nova.revisio}) en ${Math.round(performance.now() - t0)} ms`);
  } catch (e) {
    console.warn('No he pogut comprovar si el full ha canviat:', e);
  }
}

/** Mostra un arbre obert al visor (el primer cop, munta el visor). */
function activa(o: Obert, persona?: string, esborrany?: Esborrany) {
  const t0 = performance.now();
  if (actiu && visor) actiu.vista = visor.vista();
  fitxaGran?.tanca();
  mapaGran?.tanca();
  estad?.tanca();
  avisos.amaga();
  document.getElementById('desfasat')?.remove();
  actiu = o;
  clauer.posaDarrer(o.id, o.codi);
  if (!visor) {
    visor = iniciaVisor(o.md, {
      fontCss: window.__FONTCSS__,
      titol: o.titol,
      // El visor és un de sol: la fitxa, i les fotos del pòster van a l'arbre que es veu.
      detall: {
        potSortir: () => actiu!.fitxa.potSortir(),
        pinta: (c, id, e) => actiu!.fitxa.pinta(c, id, e),
        tanca: () => actiu!.fitxa.tanca(),
      },
      fotosPoster: () => actiu!.galeria.perPoster(),
      fitxaGran: (id, dobleToc) => obreFitxaGran(id, dobleToc),
      ventall: {
        unio: (md) => uneixArbres({ id: actiu!.id, nom: actiu!.titol, md }, [], actiu!.sessio.membres()),
        completa: (md) => {
          const a = actiu!;
          return a.sessio.membres().some((m) => m.arbre !== a.id && clauer.codiPer(m.arbre)) ? arbresUnits(a, md) : undefined;
        },
        obre: (arbre, id) => void canvia(arbre, id),
      },
      // 4.5: còpia de les dades de l'arbre que es veu, feta al navegador amb la còpia de la pestanya.
      exportacions: [
        {
          titol: 'GEDCOM',
          desc: 'Per obrir l’arbre amb altres programes de genealogia',
          fes: () => {
            const a = actiu!;
            baixa(`${a.id}-${avui()}.ged`, exportGedcom(a.sessio.tree, { fitxer: `${a.id}.ged` }), 'text/plain;charset=utf-8');
          },
        },
        {
          titol: 'Full de càlcul (Excel)',
          desc: 'Totes les pestanyes d’aquest arbre, tal com són ara',
          fes: () => {
            const a = actiu!;
            const fulls = a.sessio.instantania().fulls as Record<string, Cell[][]>;
            const tabs = Object.fromEntries(TABS.map((t) => [t, fulls[t]?.length ? fulls[t] : [capcalera(t)]])) as Tabs & Partial<Record<'Adreces' | 'Notes', Cell[][]>>;
            // 4.7: cases on ha viscut i notes, si n'hi ha
            for (const t of ['Adreces', 'Notes'] as const) if ((fulls[t]?.length ?? 0) > 1) tabs[t] = fulls[t];
            baixa(`${a.id}-${avui()}.xlsx`, writeXlsx(tabs), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
          },
        },
        { titol: 'Fotos (ZIP)', desc: 'Totes les fotos, amb el nom de cada persona', fes: copiaFotos },
      ],
    });
    // 4.3: estadístiques de l'arbre que es veu, calculades en obrir-les.
    estad = muntaEstadistiques({
      dades: () => ({
        tree: actiu!.sessio.tree,
        gen: Object.fromEntries(actiu!.md.persones.filter((p) => !p.pr).map((p) => [p.id, p.g])),
        arrel: actiu!.md.arrel,
        ll: Object.fromEntries(actiu!.md.persones.filter((p) => !p.pr).map((p) => [p.id, p.ll])),
        llinatges: actiu!.md.llinatges.map((l) => l.nom),
        gens: etiquetesGeneracions(actiu!.md),
        llocs: actiu!.sessio.llocsMapa,
        titol: actiu!.titol,
      }),
      nom: (id) => nomDe(actiu!)(id),
      anys: (id) => (actiu!.sessio.tree.persones[id] ? anysVida(actiu!.sessio.tree.persones[id]) : ''),
      obre: (id) => visor?.obre(id),
      fitxa: (id) => obreFitxaGran(id),
    });
    // 4.9: pantalla «Mapa» de l'arbre que es veu.
    mapaGran = creaMapaGran({
      dades: () => {
        const { md, sessio, titol } = actiu!;
        const etiquetes = etiquetesGeneracions(md);
        const num = new Map(etiquetes.map((e) => [e.g, e.num]));
        return {
          tree: sessio.tree,
          llocs: sessio.llocsMapa,
          posicio: new Map(md.persones.filter((p) => !p.pr).map((p) => [p.id, { num: num.get(p.g) ?? 0, ll: p.ll }])),
          gens: etiquetes.map((e) => ({ num: e.num, g: e.g })).sort((a, b) => a.num - b.num),
          llinatges: md.llinatges.map((l) => l.nom),
          arrel: md.arrel,
          arbre: sessio.arbre,
          titol,
        };
      },
      obre: (id) => visor?.obre(id),
      fitxa: (id) => obreFitxaGran(id),
    });
    visor.llest.then(() => {
      selector.munta();
      eliminades.boto();
      llocsUi.boto();
      importa.boto();
      despres(o, persona, esborrany);
    });
    return;
  }
  visor.canviaArbre(o.md, { titol: o.titol, vista: o.vista });
  visor.posaDivorcis(divorcisDe(o));
  if (o.fotosMapa) visor.posaFotos(o.fotosMapa);
  if (o.pendent) {
    o.pendent = false;
    refresca(o);
  }
  despres(o, persona, esborrany);
  const ms = Math.round(performance.now() - t0);
  console.info(`Arbre: canvi a ${o.id} en ${ms} ms`);
  (window as unknown as { __TEMPS_CANVI__?: unknown[] }).__TEMPS_CANVI__ = [...((window as unknown as { __TEMPS_CANVI__?: unknown[] }).__TEMPS_CANVI__ ?? []), { arbre: o.id, ms }];
}
function despres(o: Obert, persona?: string, esborrany?: Esborrany) {
  eliminades.mostra(o.sessio.editor);
  eliminades.refresca();
  llocsUi.mostra(o.sessio.editor);
  importa.mostra(o.sessio.editor);
  llocsUi.refresca();
  selector.pinta();
  if (o.entorn === 'proves') marcaProves(o.codiVersio);
  // Les miniatures, després del mapa: no l'alenteixen.
  if (!o.fotosCarregades) {
    o.fotosCarregades = true;
    requestAnimationFrame(() => setTimeout(() => o.galeria.carrega(), 0));
  }
  if (persona && o.sessio.tree.persones[persona]) {
    visor!.obre(persona);
    if (esborrany) o.fitxa.recupera(esborrany);
  }
}

function obreFitxaGran(id: string, dobleToc?: boolean) {
  const alPanell = (x: string) => visor?.seleccionada() !== x && visor?.obre(x);
  fitxaGran ??= creaFitxaGran({
    sessio: () => actiu!.sessio,
    fotos: () => actiu!.galeria,
    info: (x) => visor?.info(x) ?? null,
    selecciona: (x) => visor?.obre(x),
    edita: (x, camp) => (alPanell(x), actiu!.fitxa.edita(camp)),
    editaUnio: (x, u) => (alPanell(x), actiu!.fitxa.editaUnio(u)),
    afegeix: (x, rel) => (alPanell(x), actiu!.fitxa.afegeix(rel)),
    gestionaFotos: (x) => {
      alPanell(x);
      fitxaGran?.tanca();
      document.querySelector('#panelcos .galeria')?.scrollIntoView({ block: 'start' });
    },
    obreArbre: (a, p) => void canvia(a, p),
    potArbre: (a) => !!clauer.codiPer(a),
    // 4.9: la pantalla «Mapa» amb només els llocs d'aquesta persona
    obreMapa: (x) => {
      fitxaGran?.tanca();
      estad?.tanca();
      mapaGran?.obre(x);
    },
  });
  fitxaGran.obre(id, dobleToc);
}

/** 22/12: les fotos només són al Drive; aquesta còpia permet guardar-les en un altre lloc. */
let copiant = false;
async function copiaFotos() {
  if (copiant) return;
  const a = actiu!;
  const fotos = [...a.sessio.fotos().values()].flat();
  if (!fotos.length) return avisos.posa('Aquest arbre encara no té cap foto.');
  copiant = true;
  try {
    const { zip, falten } = await zipFotos(a.sessio.tree, fotos, (id) => a.sessio.foto(id), (n, t) => indicador.mostra('fotos', `Baixant les fotos: ${n} de ${t}…`));
    const n = fotos.length - falten.length;
    if (!n) return avisos.posa('No s’ha pogut baixar cap foto. Mira la connexió i torna-ho a provar.', undefined, true);
    baixa(`${a.id}-fotos-${avui()}.zip`, zip, 'application/zip');
    if (falten.length) avisos.posa(`Còpia incompleta: ${falten.length === 1 ? 'falta 1 foto' : `falten ${falten.length} fotos`} de ${fotos.length} (${falten.slice(0, 3).map((x) => x.fitxer).join(', ')}${falten.length > 3 ? '…' : ''}). Torna-ho a provar.`, undefined, true);
    else avisos.posa(n === 1 ? 'Còpia feta: 1 foto.' : `Còpia feta: ${n} fotos.`);
  } finally {
    copiant = false;
    indicador.amaga('fotos');
  }
}

/** Canvia a un altre arbre (selector o «Obre-la allà»). Si ja és obert, és instantani. */
let canviant = 0;
async function canvia(id: string, persona?: string): Promise<void> {
  if (actiu?.id === id && oberts.get(id) === actiu) {
    if (persona && actiu.fitxa.potSortir()) visor?.obre(persona);
    return;
  }
  if (actiu && !actiu.fitxa.potSortir()) return void avisos.posa('Tens canvis sense desar a la fitxa: desa’ls o cancel·la’ls abans de canviar d’arbre.', undefined, true);
  if (actiu?.sessio.desant) return void avisos.posa('Encara s’està desant: espera un moment.', undefined, true);
  const k = ++canviant;
  let o = oberts.get(id);
  let deCau = false;
  if (!o) {
    const codi = clauer.codiPer(id);
    if (!codi) return void avisos.posa('Cap codi d’aquest aparell no obre aquest arbre.', undefined, true);
    const nom = clauer.arbres().find((a) => a.id === id)?.nom ?? id;
    indicador.mostra('arbre', `Obrint l’arbre ${nom}…`);
    try {
      const rr = await resposta(id, codi, false);
      deCau = rr.deCau;
      o = oberts.get(id) ?? (await creaObert(codi, rr.r, rr.deCau, (t) => indicador.mostra('arbre', t)));
    } catch (e) {
      console.error(e);
      if (e instanceof ErrorResposta && e.codi === 'codi') (clauer.treu(codi), selector.pinta());
      avisos.posa(e instanceof ErrorResposta ? e.message : navigator.onLine === false ? 'No hi ha connexió a internet.' : 'No s’ha pogut obrir l’arbre. Torna-ho a provar d’aquí a una estona.', undefined, true);
      return;
    } finally {
      indicador.amaga('arbre');
    }
    if (k !== canviant) return; // mentrestant se n'ha triat un altre
  }
  activa(o, persona);
  verifica(o, deCau);
}

/** «Recarrega» (algú altre ha canviat el full): es torna a baixar l'arbre que es veu, conservant la fitxa a mitges. */
let recarregant = false;
function recarrega() {
  const o = actiu!;
  const t: Tornada = { codi: o.codi, arbre: o.id, persona: visor?.seleccionada() ?? undefined, esborrany: o.fitxa.esborrany() };
  try {
    sessionStorage.setItem(CLAU_TORNA, JSON.stringify(t));
  } catch {
    /* sense memòria de pestanya: caldrà tornar a entrar el codi */
  }
  recarregant = true;
  location.reload();
}
// L'esborrany ja viatja amb la recàrrega: no cal que el navegador demani confirmació.
addEventListener('beforeunload', (e) => recarregant && e.stopImmediatePropagation(), { capture: true });

/** Primera entrada: un codi (escrit o recordat) i, si se sap, l'arbre. Mentrestant es veu la pantalla d'entrada. */
async function entra(codi: string, o: { arbre?: string; nou?: boolean; fresc?: boolean; torna?: Tornada } = {}) {
  if (!API) return porta.missatge('Aquesta còpia de l’aplicació no sap d’on ha de llegir les dades (falta ARBRE_API).', true);
  porta.ocupat(true);
  porta.missatge('Buscant la família…');
  const t0 = performance.now();
  try {
    const arbre = params.get('arbre') || o.arbre;
    let rr: { r: RespostaOk; deCau: boolean };
    try {
      rr = o.nou ? await nova(codi) : await resposta(arbre, codi, !!o.fresc);
    } catch (e) {
      // L'arbre recordat ja no és d'aquest codi: el primer del codi.
      if (e instanceof ErrorResposta && e.codi === 'permis' && arbre) rr = await resposta(undefined, codi, true);
      else throw e;
    }
    const t1 = performance.now();
    porta.missatge('Ajuntant les branques…');
    const ob = await creaObert(codi, rr.r, rr.deCau, porta.missatge);
    const temps = { xarxa: Math.round(t1 - t0), total: Math.round(performance.now() - t0), deCau: rr.deCau };
    (window as unknown as { __TEMPS__: unknown }).__TEMPS__ = temps;
    console.info('Arbre: entrada (ms)', temps);
    activa(ob, o.torna?.persona, o.torna?.esborrany);
    // 4.13: el mapa ja és a sota; les línies de l'entrada van a parar sobre els avantpassats.
    await visor!.llest;
    porta.obre(camins(ob.md).map((c) => c.map((id) => visor!.aPantalla(id)) as Linia));
    if (rr.deCau) verifica(ob, true);
    if (ob.versio === 2) vigila();
  } catch (err) {
    porta.ocupat(false);
    console.error(err);
    if (err instanceof ErrorResposta) {
      if (err.codi === 'codi') {
        clauer.treu(codi);
        // Si hi ha més codis recordats, es prova el següent.
        const seg = clauer.inici();
        if (seg && !o.nou) return entra(seg.codi, { arbre: seg.arbre });
        if (!o.nou) porta.posa('', false);
        return porta.errorCodi(o.nou ? 'Aquest codi no és correcte. Mira que no hi falti cap lletra i torna-ho a provar.' : 'El codi que recordava aquest aparell ja no serveix. Escriu-ne un de nou.');
      }
      return porta.errorCodi(err.message);
    }
    porta.missatge(navigator.onLine === false ? 'No hi ha connexió a internet.' : 'No s’ha pogut obrir l’arbre. Torna-ho a provar d’aquí a una estona.', true);
    const cs = clauer.llista();
    porta.reintents(cs.length, (i) => void entra(cs[i].codi, { arbre: cs[i].arbres[0]?.id }));
  }
}
/** Un codi escrit a mà: es baixa l'arbre (el primer del codi) i, si va bé, entra al clauer. */
async function nova(codi: string): Promise<{ r: RespostaOk; deCau: boolean }> {
  const r = await demana(codi, params.get('arbre') || undefined);
  if (!r.ok) throw new ErrorResposta(r.error, r.missatge);
  clauer.posa(clauDe(codi, r), porta.recorda());
  desaAparell(codi, r);
  return { r, deCau: false };
}

/** Mira de tant en tant si algú altre ha canviat el full (l'arbre que es veu). */
let vigilant = false;
function vigila() {
  if (vigilant) return;
  vigilant = true;
  let darrera = Date.now();
  const mira = (minim: number) => {
    if (!actiu || actiu.versio !== 2 || document.visibilityState !== 'visible' || Date.now() - darrera < minim) return;
    darrera = Date.now();
    actiu.sessio.comprova();
  };
  setInterval(() => mira(CADA_MS - 1000), CADA_MS);
  document.addEventListener('visibilitychange', () => mira(5000));
  addEventListener('focus', () => mira(5000));
  addEventListener('online', () => mira(0));
}

// ── Selector d'arbre i clauer (capçalera) ─────────────────────────────────
const selector = creaSelector();
function creaSelector() {
  let det: HTMLDetailsElement | null = null;
  let afegint = false;
  let estatCodi: { text: string; error?: boolean } | null = null;
  function munta() {
    const h1 = document.getElementById('titol');
    if (!h1 || det) return;
    det = document.createElement('details');
    det.className = 'menu arbres';
    det.id = 'triaarbre';
    const sm = document.createElement('summary');
    sm.title = 'Canvia d’arbre o afegeix un codi';
    h1.replaceWith(det);
    sm.append(h1);
    sm.insertAdjacentHTML('beforeend', '<span class="fletxa" aria-hidden="true">▾</span>');
    det.append(sm, Object.assign(document.createElement('div'), { className: 'opcions' }));
    det.addEventListener('toggle', () => det!.open && pinta());
    // es tanca tocant fora
    document.addEventListener('pointerdown', (e) => det?.open && !det.contains(e.target as Node) && (det.open = false));
    det.addEventListener('click', clic);
    det.addEventListener('submit', (e) => (e.preventDefault(), afegeixCodi()));
    pinta();
  }
  function pinta() {
    if (!det) return;
    const op = det.querySelector<HTMLDivElement>('.opcions')!;
    const arbres = clauer.arbres();
    const rol = (r?: string) => (r === 'editor' ? 'pots editar' : 'només consulta');
    op.innerHTML =
      `<p class="capopc">Arbres</p>` +
      arbres
        .map((a) => {
          const obert = oberts.has(a.id) && a.id !== actiu?.id ? ' · obert' : '';
          return `<button data-arbre="${esc(a.id)}"${a.id === actiu?.id ? ' aria-current="true"' : ''}>${esc(a.nom)}<small>${a.id === actiu?.id ? 'El que veus ara\u00a0· ' : ''}${rol(a.rol)}${obert}</small></button>`;
        })
        .join('') +
      (afegint
        ? `<form class="noucodi" novalidate><label class="camp"><span>Un altre codi d’accés</span><input data-codi type="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" enterkeyhint="go"></label>` +
          `<label class="marca"><input type="checkbox" data-recorda checked> Recorda’l en aquest aparell</label>` +
          `<div class="accions"><button type="submit" class="principal">Afegeix</button><button type="button" data-cancela>Cancel·la</button></div>` +
          `<p class="estat${estatCodi?.error ? ' error' : ''}" role="status">${esc(estatCodi?.text ?? '')}</p></form>`
        : `<button data-afegeix>+ Afegeix un altre codi…</button>${estatCodi ? `<p class="estat${estatCodi.error ? ' error' : ''}" role="status">${esc(estatCodi.text)}</p>` : ''}`);
  }
  function clic(e: Event) {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b || !det) return;
    if (b.dataset.arbre) {
      det.open = false;
      estatCodi = null;
      canvia(b.dataset.arbre);
    } else if (b.hasAttribute('data-afegeix')) {
      afegint = true;
      estatCodi = null;
      pinta();
      det.querySelector<HTMLInputElement>('[data-codi]')?.focus();
    } else if (b.hasAttribute('data-cancela')) {
      afegint = false;
      estatCodi = null;
      pinta();
    }
  }
  async function afegeixCodi() {
    const i = det!.querySelector<HTMLInputElement>('[data-codi]')!;
    const codi = i.value.trim();
    const rec = det!.querySelector<HTMLInputElement>('[data-recorda]')!.checked;
    if (!codi) return void ((estatCodi = { text: 'Escriu el codi.', error: true }), pinta());
    const abans = new Set(clauer.arbres().map((a) => a.id));
    estatCodi = { text: 'Comprovant el codi…' };
    pinta();
    det!.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button').forEach((x) => (x.disabled = true));
    try {
      const r = await demana(codi);
      if (!r.ok) {
        estatCodi = { text: r.missatge, error: true };
        pinta();
        det!.querySelector<HTMLInputElement>('[data-codi]')!.value = codi;
        return;
      }
      const c = clauDe(codi, r);
      clauer.posa(c, rec);
      desaAparell(codi, r);
      afegint = false;
      // Els arbres oberts amb un codi pitjor (de lector) es tornaran a obrir amb el nou (d'editor).
      for (const o of [...oberts.values()]) if (clauer.codiPer(o.id) !== o.codi && o !== actiu) oberts.delete(o.id);
      const nous = c.arbres.filter((a) => !abans.has(a.id));
      if (actiu && clauer.codiPer(actiu.id) !== actiu.codi) {
        estatCodi = { text: `Codi afegit. Ara pots editar «${actiu.titol}»: torna’l a obrir des d’aquí.` };
        oberts.delete(actiu.id);
      } else
        estatCodi = nous.length
          ? { text: `Codi afegit: ${nous.map((a) => `«${a.nom}»`).join(', ')}.` }
          : { text: 'Codi afegit. No obre cap arbre que no tinguessis.' };
      if (!oberts.has(r.arbre) && r.arbre !== actiu?.id) respostes.set(r.arbre, { codi, r });
      pinta();
      if (nous.length) {
        det!.open = false;
        canvia(nous[0].id);
      }
    } catch (e) {
      console.warn(e);
      estatCodi = { text: navigator.onLine === false ? 'No hi ha connexió a internet.' : 'No s’ha pogut comprovar el codi.', error: true };
      pinta();
    }
  }
  return { munta, pinta };
}

/** El que el mapa ha de dibuixar: persones visibles i parentius (si no canvia, no cal recol·locar). */
function firmaDe({ t }: ReturnType<Sessio['arbreMapa']>): string {
  return JSON.stringify([Object.keys(t.generacio).sort(), Object.values(t.unions).map((u) => [u.id, u.parella, u.fills])]);
}
/** La forma del mapa per a l'optimitzador: columna i blocs. Si canvia, les decisions s'han de tornar a calcular. */
const formaDe = (m: MapData) => JSON.stringify([m.persones.filter((p) => p.col).map((p) => p.id).sort(), m.blocs.map((b) => b.id).sort()]);

/**
 * Recol·locació del mapa quan canvia l'arbre (3.3): mode incremental al worker, animació, i, si ha canviat la
 * columna o hi ha blocs nous, optimització completa en segon pla i decisions desades a Config per a tothom.
 */
function creaMapa(o: Obert, decisions0: Decisions, avis: (t: string, op?: string, error?: boolean) => void) {
  const sessio = o.sessio;
  const visor = () => visorActual();
  const md = () => o.md;
  const posaMd = (m: MapData) => (o.md = m);
  /** 3.5: el visor és de tots els arbres; aquest mapa només el toca quan el seu arbre és el que es veu. */
  const esVeu = () => actiu === o;
  const motor = new MotorMapa(new URL('./worker.js', document.baseURI));
  let decisions = decisions0;
  let firma = firmaDe(sessio.arbreMapa());
  let ancora: string | undefined;
  let n = 0;
  let optT = 0;

  async function recolloca(reoptimitzar = true, arbre = sessio.arbreMapa()): Promise<void> {
    if (!esVeu()) return void (o.pendent = true);
    const k = ++n;
    const t00 = performance.now();
    const { t } = arbre;
    const a = ancora ?? visor().seleccionada() ?? undefined;
    const ind = setTimeout(() => indicador.mostra('mapa', 'Recol·locant el mapa…'), 250);
    const t0 = performance.now();
    try {
      const res = await motor.incremental(t, decisions, visor().disposicio(), reoptimitzar);
      if (k !== n) return;
      const t1 = performance.now();
      const forma = formaDe(md());
      decisions = res.decisions;
      posaMd(res.md);
      // Si mentrestant s'ha canviat d'arbre, el mapa nou ja sortirà en tornar-hi.
      if (!esVeu()) return;
      visor().substitueix(res.md, { ancora: a });
      const temps = { ...res.ms, preparar: Math.round(t0 - t00), worker: Math.round(t1 - t0), pintar: Math.round(performance.now() - t1), mur: Math.round(performance.now() - t00) };
      console.info('Arbre: mapa incremental (ms)', temps);
      (window as unknown as { __TEMPS_INC__: unknown[] }).__TEMPS_INC__ = [...((window as unknown as { __TEMPS_INC__?: unknown[] }).__TEMPS_INC__ ?? []), temps];
      res.plegats.then((pl) => k === n && visor().posaPlegats(pl));
      if (sessio.editor && formaDe(res.md) !== forma) programaOptimitzacio();
    } catch (e) {
      console.error(e);
      if (k === n) avis('No s’ha pogut recol·locar el mapa. Recarrega la pàgina per veure’l al dia.', undefined, true);
    } finally {
      clearTimeout(ind);
      if (k === n) indicador.amaga('mapa');
    }
  }

  function programaOptimitzacio() {
    clearTimeout(optT);
    motor.aturaOptimitzacio();
    optT = window.setTimeout(optimitza, 1500);
  }
  async function optimitza() {
    const f0 = firma;
    const { t } = sessio.arbreMapa();
    indicador.mostra('opt', 'Reordenant el mapa per als altres aparells…');
    try {
      const r = await motor.optimitza(t, decisions.fixes);
      console.info(`Arbre: optimització completa ${r.ms} ms`);
      if (f0 !== firma) return; // l'arbre ha tornat a canviar: ja se'n farà una altra
      if (JSON.stringify(r.decisions) !== JSON.stringify(decisions)) {
        decisions = r.decisions;
        if (esVeu()) await recolloca(false);
      }
      try {
        localStorage.setItem(`arbre.decisions.${sessio.arbre}`, JSON.stringify(decisions));
      } catch {
        /* sense memòria */
      }
      await desaDecisions(f0);
    } catch (e) {
      if ((e as Error).message !== 'aturada') console.warn('Optimització:', e);
    } finally {
      if (!motor.optimitzant) indicador.amaga('opt');
    }
  }
  /** Desa les decisions a Config (si són diferents de les que hi ha), quan no s'estigui desant res més. */
  async function desaDecisions(f0: string) {
    const valor = decisionsPerDesar(decisions);
    for (let i = 0; i < 60 && sessio.desant; i++) await new Promise((ok) => setTimeout(ok, 500));
    if (f0 !== firma) return;
    if (valor === sessio.config(clauDecisions(sessio.arbre))) return void console.info('Arbre: les decisions del mapa no canvien');
    const r = await sessio.desa([{ tipus: 'desaDecisions', valor }]);
    if (!r.ok) console.warn('No s’han pogut desar les decisions del mapa:', r.missatge);
    else console.info(`Arbre: decisions del mapa desades a Config (${r.op})`);
  }

  return {
    /** La còpia local ha canviat: si el mapa és diferent, es recol·loca. */
    potCanviar() {
      const arbre = sessio.arbreMapa();
      const f = firmaDe(arbre);
      if (f === firma) return;
      firma = f;
      motor.aturaOptimitzacio();
      clearTimeout(optT);
      recolloca(true, arbre).finally(() => (ancora = undefined));
    },
    ancora(id: string) {
      ancora = id;
    },
  };
}

function creaIndicador() {
  const el = document.createElement('div');
  el.id = 'indicador';
  el.setAttribute('role', 'status');
  el.hidden = true;
  document.body.append(el);
  const actius = new Map<string, string>();
  const pinta = () => {
    el.hidden = !actius.size;
    el.textContent = [...actius.values()][actius.size - 1] ?? '';
  };
  return {
    mostra(k: string, text: string) {
      actius.set(k, text);
      pinta();
    },
    amaga(k: string) {
      actius.delete(k);
      pinta();
    },
  };
}

/** Avisos a baix de tot (eliminar, recuperar…), amb «Desfés» quan es pot. */
function creaAvisos(sessioDe: () => Sessio | undefined) {
  const el = document.createElement('div');
  el.id = 'avisos';
  el.className = 'overlay';
  el.setAttribute('role', 'status');
  el.hidden = true;
  document.body.append(el);
  let t = 0;
  function posa(text: string, op?: string, error = false) {
    clearTimeout(t);
    el.className = `overlay${error ? ' error' : ''}`;
    el.innerHTML = `<p>${esc(text)}</p>${op ? `<button data-op="${esc(op)}">Desfés</button>` : ''}<button class="sec" data-x>×</button>`;
    el.hidden = false;
    t = window.setTimeout(() => (el.hidden = true), op ? 15000 : 8000);
  }
  el.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.hasAttribute('data-x')) return void (el.hidden = true);
    const op = b.dataset.op;
    const sessio = sessioDe();
    if (!op || !sessio || sessio.desant) return;
    b.disabled = true;
    const r = await sessio.desfes(op);
    if (r.ok) posa('Desfet.', undefined);
    else posa(r.missatge, undefined, true);
  });
  return {
    posa,
    /** En canviar d'arbre: el «Desfés» d'un avís és de l'arbre d'abans. */
    amaga() {
      clearTimeout(t);
      el.hidden = true;
    },
  };
}

/** Llista de persones eliminades (marca reversible), per recuperar-les desfent l'operació que les va eliminar. */
function creaEliminades(sessioDe: () => Sessio | undefined, avis: (t: string, op?: string, error?: boolean) => void, obre: (id: string) => void) {
  const el = document.createElement('div');
  el.id = 'eliminades';
  el.className = 'overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Persones eliminades');
  el.hidden = true;
  document.body.append(el);
  let boto: HTMLButtonElement | null = null;
  let detall: { id: string; op?: string; grup?: string[]; error?: string; carregant?: boolean } | null = null;
  const nom = (id: string) => {
    const sessio = sessioDe()!;
    const p = sessio.tree.persones[id];
    return p ? [p.noms || '?', p.cognom1].filter(Boolean).join(' ') : (sessio.eliminades().find((e) => e.id === id)?.nom ?? id);
  };
  function pinta() {
    const sessio = sessioDe();
    if (!sessio) return;
    const ls = sessio.eliminades();
    if (boto) boto.textContent = `Eliminades${ls.length ? ` (${ls.length})` : ''}`;
    if (el.hidden) return;
    el.innerHTML =
      `<div class="cap"><h2>Persones eliminades</h2><button data-x aria-label="Tanca">×</button></div>` +
      (ls.length
        ? `<p class="nota">No s’ha esborrat res del full: recuperar una persona desfà l’operació que la va eliminar (i torna també les que es van eliminar amb ella).</p><ul>${ls
            .map((e) => {
              const d = detall?.id === e.id ? detall : null;
              const cos = !d
                ? `<button data-r="${esc(e.id)}">Recupera…</button>`
                : d.carregant
                  ? '<small>Buscant com es va eliminar…</small>'
                  : d.error
                    ? `<p class="estat error">${esc(d.error)}</p><button data-sola="${esc(e.id)}">Recupera només aquesta persona</button>`
                    : `<p>Es recuperaran: <b>${esc(d.grup!.map(nom).join(', '))}</b>.</p><button data-op="${esc(d.op!)}" class="principal">Recupera</button><button data-cancela>Cancel·la</button>`;
              return `<li><b>${esc(e.nom)}</b> <small>${esc(e.anys)}</small><div class="accions">${cos}</div></li>`;
            })
            .join('')}</ul>`
        : '<p class="nota">No hi ha cap persona eliminada.</p>');
  }
  el.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest('button');
    const sessio = sessioDe();
    if (!b || !sessio) return;
    if (b.hasAttribute('data-x')) return void (el.hidden = true);
    if (b.hasAttribute('data-cancela')) return ((detall = null), pinta());
    if (b.dataset.r) {
      const id = b.dataset.r;
      detall = { id, carregant: true };
      pinta();
      try {
        const h = await sessio.historial(id);
        const o = h.find((x) => !x.desfeta && !x.desfer && x.canvis.some((c) => c.entitat === 'persona' && c.id_entitat === id && c.camp === 'eliminada' && /^true$/i.test(c.valor_nou)));
        detall = o
          ? { id, op: o.op, grup: o.canvis.filter((c) => c.entitat === 'persona' && c.camp === 'eliminada').map((c) => c.id_entitat) }
          : { id, error: 'No trobo l’operació que la va eliminar (potser es va fer des del full).' };
      } catch (err) {
        detall = { id, error: err instanceof Error ? err.message : 'No s’ha pogut consultar l’historial.' };
      }
      return pinta();
    }
    if (sessio.desant) return;
    if (b.dataset.op || b.dataset.sola) {
      b.disabled = true;
      const id = detall?.id ?? b.dataset.sola!;
      const r = b.dataset.op ? await sessio.desfes(b.dataset.op) : await sessio.desa([{ tipus: 'recupera', entitat: 'persona', id }]);
      if (r.ok) {
        detall = null;
        el.hidden = true;
        avis(`${nom(id)} torna a ser a l’arbre.`, r.op);
        setTimeout(() => obre(id), 600);
      } else {
        detall = { id, error: r.missatge };
        pinta();
      }
    }
  });
  return {
    boto() {
      const ref = document.getElementById('plegatots');
      if (!ref || boto) return;
      boto = document.createElement('button');
      boto.className = 'boto nomes-menu';
      boto.id = 'boteliminades';
      boto.addEventListener('click', () => {
        el.hidden = !el.hidden;
        detall = null;
        pinta();
      });
      ref.after(boto);
      pinta();
    },
    refresca: pinta,
    /** Només els editors veuen el botó (3.5: depèn del codi de l'arbre que es veu). */
    mostra(si: boolean) {
      if (boto) boto.hidden = !si;
      if (!si) el.hidden = true;
      detall = null;
    },
  };
}

function bandaDesfasat(usuaris: string[], recarrega: () => void) {
  document.getElementById('desfasat')?.remove();
  const b = document.createElement('div');
  b.id = 'desfasat';
  b.setAttribute('role', 'alert');
  const p = document.createElement('p');
  p.textContent = `${usuaris.length ? usuaris.join(' i ') : 'Algú'} ${usuaris.length > 1 ? 'han' : 'ha'} canviat el full mentre el tenies obert.`;
  const r = document.createElement('button');
  r.textContent = 'Recarrega';
  r.onclick = recarrega;
  const x = document.createElement('button');
  x.textContent = 'Ara no';
  x.className = 'sec';
  x.onclick = () => b.remove();
  b.append(p, r, x);
  document.body.append(b);
}

/** Implementació de proves (ENTORN = proves): una etiqueta fixa perquè no es confongui amb el full bo. */
function marcaProves(versio?: string) {
  if (!document.title.startsWith('[PROVES]')) document.title = `[PROVES] ${document.title}`;
  if (document.getElementById('marcaproves')) return;
  const b = document.createElement('div');
  b.id = 'marcaproves';
  b.textContent = 'PROVES';
  b.title = `Full de proves${versio ? ` · Codi.gs ${versio}` : ''}`;
  b.setAttribute('style', 'position:fixed;left:50%;top:0;transform:translateX(-50%);z-index:9999;background:#c0392b;color:#fff;font:600 12px/1 sans-serif;letter-spacing:.12em;padding:4px 12px;border-radius:0 0 6px 6px;pointer-events:none');
  document.body.append(b);
}

const visorActual = () => visor!;
const indicador = creaIndicador();
const avisos = creaAvisos(() => actiu?.sessio);
const eliminades = creaEliminades(() => actiu?.sessio, avisos.posa, (id) => visor?.obre(id));
// 4.6: pantalla «Llocs» (editors, des del menú ⋯).
const llocsUi = creaLlocs({ sessio: () => actiu?.sessio, titol: () => actiu?.titol ?? '', avis: avisos.posa, obre: (id) => visor?.obre(id), amagaAvis: () => avisos.amaga() });
// Editors, des del menú ⋯: aplicar una llista de canvis preparada.
const importa = creaImporta(() => actiu?.sessio, avisos.posa);

porta.form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (porta.form.classList.contains('ocupat')) return;
  const codi = porta.codi();
  if (codi) entra(codi, { nou: true });
  else porta.errorCodi('Escriu el codi que t’han donat.');
});

// «Surt»: oblida tots els codis d'aquest aparell i les còpies desades dels arbres i de les fotos.
$('#surt').addEventListener('click', async () => {
  if (actiu && !actiu.fitxa.potSortir()) return;
  clauer.oblida();
  await Promise.all([oblidaArbres(`${API}|`), oblidaMinis()]);
  location.reload();
});

async function comenca() {
  // Un enllaç amb «?api=» d'un altre lloc podria quedar-se el codi de qui hi entrés: només s'accepta el full de proves.
  const altra = params.get('api');
  if (altra && !(await apiAcceptada(altra, location.origin))) {
    porta.form.classList.add('ocupat');
    return porta.missatge('Aquest enllaç no és el de l’aplicació: no hi escriguis el codi. Entra des de l’adreça de sempre.', true);
  }
  const torna = llegeixTornada();
  const inici = clauer.inici();
  if (torna) {
    porta.posa(torna.codi, clauer.recordat(torna.codi));
    entra(torna.codi, { arbre: torna.arbre, fresc: true, torna });
  } else if (inici) {
    porta.posa('', clauer.recordat(inici.codi));
    entra(inici.codi, { arbre: inici.arbre });
  } else {
    porta.ocupat(false);
    porta.enfoca();
  }
}
comenca();
