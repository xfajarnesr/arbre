// Apps Script de l'arbre (3.1). `npm run gas` l'empaqueta amb el motor d'edició a apps-script/Codi.gs,
// que és el fitxer que s'enganxa a script.google.com (a la implementació bona i a la de proves).
//
// GET  ?codi=XXXX[&arbre=id]  → { ok, versio: 2, arbre, arbres, rol, nom, titol, revisio, entorn, codiVersio, generat, fulls }
// POST cos text/plain amb JSON { codi, arbre, revisio, ops: [...], motiu? }  → RespostaEscriptura (src/edit/protocol.ts)
//
// Propietats de l'script (Configuració del projecte → Propietats de l'script):
//   FULL_ID          id del full de Google (el bo o el de proves)
//   CODIS            {"<codi>": {"nom": "Xavi", "arbres": ["fajarnes-rosell", "torres"], "rol": "editor"}, …}
//                    (el format de la 2.1, {"arbre": "...", "rol": "lector"}, encara val)
//   ENTORN           «proves» a la implementació de proves (el visor ho mostra); buit a la bona
//   CARPETA_COPIES   (la crea copiaDiaria) id de la carpeta de Drive amb les còpies de seguretat
//   CARPETA_FOTOS    (la crea preparaFull o la primera foto) id de la carpeta privada de Drive amb les fotos (3.4)
//   UBICA_OPS        (la crea ubicaLlocs, 4.6) operacions de l'última execució, per a desfesUbicacio
//   NOTES_OPS        (la crea migraNotes, 4.7) operacions de l'última migració de notes, per a desfesMigracioNotes
//
// Fotos (3.4):
// GET  ?codi=…&nomes=miniatures[&ids=F1,F2]  → { ok, miniatures: { F1: { v, src } } }   (la resposta principal no les porta)
// GET  ?codi=…&foto=F1                        → { ok, id, mime, dades }                 (JPEG en base64, sota demanda)
// POST operació pujaFoto amb el JPEG reduït en base64 → fitxer a la carpeta privada; mai cap enllaç públic.
import { historialDe, respon, revisioDe, type Serveis } from '../edit/motor';
import { consultesLloc } from '../edit/llocs';
import { normalitzaAcces, type Acces, type Op, type Peticio, type RespostaEscriptura } from '../edit/protocol';
import { ErrorEdicio, type Magatzem } from '../edit/taula';
import { COLUMNS, DISPOSICIO_VISOR, TABS, TABS_OPCIONALS, type Cell, type Kind, type TabName } from '../sheet/schema';
import { canonicaForana, filesForanes, foranes, llegeixMembres, idForani } from '../sheet/compartides';

declare const __VERSIO__: string;
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const SpreadsheetApp: any;
declare const PropertiesService: any;
declare const CacheService: any;
declare const ContentService: any;
declare const Utilities: any;
declare const LockService: any;
declare const DriveApp: any;
declare const ScriptApp: any;
declare const Maps: any;

export const VERSIO_API = 2;
/** Pestanyes que el visor necessita senceres (filtrades per arbre). La resta només hi va amb la capçalera. */
const AMB_FILES: Partial<Record<TabName, true>> = { Persones: true, Unions: true, Fills: true, Llocs: true, Fonts: true, Config: true, Compartides: true, Posicions: true, Fotos: true, Adreces: true, Notes: true };
/** Intents fallits permesos per finestra de 10 minuts (per a tothom): frena qui provi codis a l'atzar. */
const MAX_FALLITS = 30;
const COPIES_A_CONSERVAR = 30;
const NOM_CARPETA = 'Arbre — còpies de seguretat';
const NOM_CARPETA_FOTOS = 'Arbre — fotos (privada)';
/** Ids de miniatures per petició (l'adreça no pot ser gaire llarga). */
const MAX_IDS_MINIATURES = 300;

const prop = (k: string): string | null => PropertiesService.getScriptProperties().getProperty(k);
const json = (obj: unknown) => ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
const ERROR_INTERN = { ok: false, error: 'intern', missatge: "Error intern de l'Apps Script. Torna-ho a provar d'aquí a una estona." };

// ── Accés ─────────────────────────────────────────────────────────────────
function codis(): Record<string, Acces> {
  const raw = prop('CODIS');
  if (!raw) throw new ErrorEdicio('config', "Falta la propietat CODIS a l'Apps Script.");
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(raw);
  } catch {
    throw new ErrorEdicio('config', 'La propietat CODIS no és un JSON vàlid.');
  }
  const out: Record<string, Acces> = {};
  for (const k of Object.keys(obj)) {
    const a = normalitzaAcces(obj[k]);
    if (a) out[k] = a;
  }
  return out;
}

/** Comprova el codi; si falla, compta l'intent i espera 0,7 s. */
function autentica(codiRaw: unknown): Acces {
  const cache = CacheService.getScriptCache();
  const fallits = Number(cache.get('fallits') || 0);
  if (fallits >= MAX_FALLITS) throw new ErrorEdicio('massa-intents', 'Massa intents fallits. Espera deu minuts i torna-ho a provar.');
  const cs = codis();
  const codi = String(codiRaw ?? '').trim();
  const acces = codi && Object.prototype.hasOwnProperty.call(cs, codi) ? cs[codi] : null;
  if (!acces) {
    cache.put('fallits', String(fallits + 1), 600);
    Utilities.sleep(700);
    throw new ErrorEdicio('codi', 'El codi no és correcte.');
  }
  return acces;
}

function obreFull() {
  const id = prop('FULL_ID');
  const full = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!full) throw new Error("No hi ha full: posa FULL_ID a les propietats de l'script");
  return full;
}

/** Valors d'una pestanya (o només la capçalera). Les dates es tornen text, perquè la lectura espera text. */
function valors(sh: any, nomesCapcalera = false): Cell[][] {
  const files = nomesCapcalera ? 1 : sh.getLastRow();
  const cols = sh.getLastColumn();
  if (files < 1 || cols < 1) return [[]];
  const v = sh.getRange(1, 1, files, cols).getValues();
  for (const r of v) for (let c = 0; c < r.length; c++) if (r[c] instanceof Date) r[c] = Utilities.formatDate(r[c], 'UTC', 'yyyy-MM-dd');
  return v;
}

/**
 * Només les files de l'arbre (columna «arbre»); Config va sencera, menys les claus d'altres arbres (excepte el nom
 * dels arbres als quals dona accés el codi, per al selector d'arbre).
 */
function filtra(nom: TabName, v: Cell[][], arbre: string, arbres: string[] = [arbre]): Cell[][] {
  if (v.length <= 1) return v;
  const cap = v[0];
  if (nom === 'Config')
    return [cap, ...v.slice(1).filter((r) => {
      const m = String(r[0]).match(/^(arbre|motor)\.([^.]+)\.(.*)$/);
      return !m || m[2] === arbre || (m[1] === 'arbre' && m[3] === 'nom' && arbres.includes(m[2]));
    })];
  const ia = cap.indexOf('arbre');
  if (ia < 0) return [cap];
  // De Fotos, sense la miniatura (va en una petició a part, després del mapa) ni l'id del fitxer de Drive.
  if (nom === 'Fotos') return [cap, ...senseFitxer(cap, v.slice(1).filter((r) => String(r[ia]) === arbre))];
  // De Posicions només interessen les fitxes que el visor ha fixat (les disposicions de GenoPro no hi van).
  const id = nom === 'Posicions' ? cap.indexOf('disposicio') : -1;
  return [cap, ...v.slice(1).filter((r) => String(r[ia]) === arbre && (id < 0 || String(r[id]) === DISPOSICIO_VISOR))];
}

function senseFitxer(cap: Cell[], files: Cell[][]): Cell[][] {
  const treu = ['miniatura', 'fitxer'].map((c) => cap.indexOf(c)).filter((i) => i >= 0);
  return files.map((r) => r.map((c, i) => (treu.includes(i) ? '' : c)));
}

// ── Lectura (doGet) ───────────────────────────────────────────────────────
export function doGet(e: { parameter?: Record<string, string> }) {
  try {
    return json(llegeix(e?.parameter ?? {}));
  } catch (err) {
    if (err instanceof ErrorEdicio) return json({ ok: false, error: err.codi, missatge: err.message });
    console.error((err as Error)?.stack ?? err);
    return json(ERROR_INTERN);
  }
}

function arbreDe(acces: Acces, params: Record<string, string>): string {
  const arbre = params.arbre ? String(params.arbre) : acces.arbres[0];
  if (!acces.arbres.includes(arbre)) throw new ErrorEdicio('permis', `Aquest codi no dona accés a l'arbre «${arbre}».`);
  return arbre;
}

/** «?nomes=revisio&des=N»: consulta lleugera perquè el visor sàpiga si algú ha canviat el full. */
export function consultaRevisio(params: Record<string, string>) {
  const arbre = arbreDe(autentica(params.codi), params);
  return { ok: true, ...revisioDe(magatzemFull(obreFull()), arbre, Number(params.des || 0)) };
}

/** «?historial=<persona>»: les darreres operacions sobre una persona (només editors, per poder desfer-les). */
export function consultaHistorial(params: Record<string, string>) {
  const acces = autentica(params.codi);
  if (acces.rol !== 'editor') throw new ErrorEdicio('permis', "L'historial només el veuen els editors.");
  const arbre = arbreDe(acces, params);
  return { ok: true, operacions: historialDe(magatzemFull(obreFull()), arbre, String(params.historial)) };
}

export function llegeix(params: Record<string, string>) {
  if (params.nomes === 'revisio') return consultaRevisio(params);
  if (params.nomes === 'miniatures') return consultaMiniatures(params);
  if (params.foto) return consultaFoto(params);
  if (params.historial) return consultaHistorial(params);
  return llegeixArbre(params);
}

// ── Fotos (3.4) ───────────────────────────────────────────────────────────
/**
 * Files de Fotos que es veuen des de l'arbre (amb capçalera), o null si el full encara no té la pestanya. Cada fila
 * porta l'id amb què la coneix el visor: el seu a les de l'arbre i «arbre:F3» a les de les fitxes canòniques
 * d'altres arbres de persones compartides (3.5).
 */
function filesFotos(arbre: string): { cap: string[]; files: { id: string; r: Cell[] }[] } | null {
  const full = obreFull();
  const sh = full.getSheetByName('Fotos');
  if (!sh) return null;
  const v = valors(sh);
  const cap = (v[0] ?? []).map((c) => String(c ?? '').trim());
  const [ia, ii, ip] = ['arbre', 'id', 'persona'].map((c) => cap.indexOf(c));
  const files = v.slice(1).filter((r) => String(r[ia]) === arbre).map((r) => ({ id: String(r[ii]), r }));
  const co = full.getSheetByName('Compartides');
  const fs = co ? foranes(llegeixMembres(valors(co)), arbre) : [];
  if (fs.length) {
    const clau = new Set(fs.map((f) => `${f.arbre}\u0000${f.persona}`));
    for (const r of v.slice(1)) if (String(r[ia]) !== arbre && clau.has(`${String(r[ia])}\u0000${String(r[ip])}`)) files.push({ id: idForani(String(r[ia]), String(r[ii])), r });
  }
  return { cap, files };
}
const viu = (x: Cell) => !/^(true|1|sí|si|yes)$/i.test(String(x ?? '').trim());

/** «?nomes=miniatures[&ids=F1,F2]»: les miniatures (data URL) de les fotos actives, amb la versió. */
export function consultaMiniatures(params: Record<string, string>) {
  const arbre = arbreDe(autentica(params.codi), params);
  const f = filesFotos(arbre);
  const out: Record<string, { v: string; src: string }> = {};
  if (!f) return { ok: true, miniatures: out };
  const ids = params.ids ? new Set(String(params.ids).split(',').slice(0, MAX_IDS_MINIATURES)) : null;
  const [im, iv, ie] = ['miniatura', 'mini_v', 'eliminada'].map((c) => f.cap.indexOf(c));
  for (const { id, r } of f.files) {
    if ((ids && !ids.has(id)) || !viu(r[ie]) || !r[im]) continue;
    out[id] = { v: String(r[iv] ?? ''), src: String(r[im]) };
  }
  return { ok: true, miniatures: out };
}

/** «?foto=F1»: la foto gran, llegida de la carpeta privada (mai d'un altre lloc del Drive). */
export function consultaFoto(params: Record<string, string>) {
  const arbre = arbreDe(autentica(params.codi), params);
  const f = filesFotos(arbre);
  const [ifx, ie] = ['fitxer', 'eliminada'].map((c) => f?.cap.indexOf(c) ?? -1);
  const r = f?.files.find((x) => x.id === String(params.foto))?.r;
  if (!r || !viu(r[ie])) throw new ErrorEdicio('validacio', 'Aquesta foto no existeix o s’ha eliminat.');
  const id = String(r[ifx] ?? '');
  if (!id) throw new ErrorEdicio('validacio', 'Aquesta foto no té fitxer a Drive.');
  const carpeta = prop('CARPETA_FOTOS');
  let fitxer: any;
  try {
    fitxer = DriveApp.getFileById(id);
  } catch {
    throw new ErrorEdicio('validacio', 'El fitxer de la foto ja no és a Drive.');
  }
  // Només es serveixen fitxers de la carpeta de fotos: una cel·la «fitxer» tocada a mà no pot obrir altres documents.
  let dins = false;
  const pares = fitxer.getParents();
  while (pares.hasNext()) if (pares.next().getId() === carpeta) dins = true;
  if (!dins) throw new ErrorEdicio('permis', 'Aquest fitxer no és a la carpeta de fotos de l’arbre.');
  const blob = fitxer.getBlob();
  const mime = String(blob.getContentType() || '');
  if (!/^image\//.test(mime)) throw new ErrorEdicio('validacio', 'El fitxer de la foto no és una imatge.');
  return { ok: true, id: String(params.foto), mime, dades: Utilities.base64Encode(blob.getBytes()) };
}

/** La carpeta privada de les fotos (la crea si cal). Si algú l'ha compartida amb enllaç, es torna privada. */
function carpetaFotos() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_FOTOS');
  let c: any = null;
  if (id) {
    try {
      c = DriveApp.getFolderById(id);
      if (c.isTrashed()) c = null;
    } catch {
      c = null;
    }
  }
  if (!c) {
    c = DriveApp.createFolder(NOM_CARPETA_FOTOS);
    c.setDescription("Fotos de l'arbre genealògic. Privada: només l'Apps Script hi accedeix. No la comparteixis amb enllaç.");
    props.setProperty('CARPETA_FOTOS', c.getId());
  }
  if (c.getSharingAccess() !== DriveApp.Access.PRIVATE) c.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  return c;
}

/** Desa el JPEG a la carpeta privada. Retorna l'id del fitxer. */
function desaImatge(base64: string, nom: string, creats: any[]): string {
  const bytes = Utilities.base64Decode(base64);
  const f = carpetaFotos().createFile(Utilities.newBlob(bytes, 'image/jpeg', nom));
  if (f.getSharingAccess() !== DriveApp.Access.PRIVATE) f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  creats.push(f);
  return f.getId();
}

function llegeixArbre(params: Record<string, string>) {
  const acces = autentica(params.codi);
  const arbre = arbreDe(acces, params);
  const full = obreFull();
  const tots: Record<string, Cell[][]> = {};
  const fulls: Record<string, Cell[][]> = {};
  for (const nom of TABS) {
    const sh = full.getSheetByName(nom);
    if (!sh) throw new ErrorEdicio('config', `Al full li falta la pestanya «${nom}».`);
    tots[nom] = valors(sh, !AMB_FILES[nom]);
    fulls[nom] = filtra(nom, tots[nom], arbre, acces.arbres);
  }
  // Pestanyes de després (Fotos): si el full encara no les té, no hi van.
  for (const nom of TABS_OPCIONALS) {
    const sh = full.getSheetByName(nom);
    if (sh) fulls[nom] = filtra(nom, (tots[nom] = valors(sh, !AMB_FILES[nom])), arbre);
  }
  // Persones compartides (3.5): els altres membres dels grups i les fitxes canòniques d'altres arbres (amb els
  // seus llocs i fotos), perquè es vegin les dades bones. Les fotos, com sempre, sense miniatura ni fitxer.
  const extra = filesForanes(tots, arbre);
  for (const [tab, files] of Object.entries(extra) as [TabName, Cell[][]][])
    if (fulls[tab] && files.length) fulls[tab] = [...fulls[tab], ...(tab === 'Fotos' ? senseFitxer(fulls[tab][0], files) : files)];
  const config: Record<string, Cell> = {};
  for (const r of tots.Config.slice(1)) config[String(r[0])] = r[1];
  if (!config[`arbre.${arbre}.arrel`]) throw new ErrorEdicio('config', `L'arbre «${arbre}» no és a la pestanya Config.`);
  return {
    ok: true,
    versio: VERSIO_API,
    arbre,
    arbres: acces.arbres,
    /** 3.5: el nom de cada arbre del codi (per al selector), en l'ordre del codi; només els que existeixen. */
    arbresInfo: acces.arbres.filter((a) => config[`arbre.${a}.arrel`]).map((a) => ({ id: a, nom: String(config[`arbre.${a}.nom`] || a) })),
    rol: acces.rol,
    nom: String(config[`arbre.${arbre}.nom`] || arbre),
    titol: String(config[`arbre.${arbre}.titol`] || ''),
    usuari: acces.nom,
    revisio: Number(config.revisio || 0),
    entorn: prop('ENTORN') || '',
    codiVersio: __VERSIO__,
    generat: new Date().toISOString(),
    fulls,
  };
}

// ── Escriptura (doPost) ───────────────────────────────────────────────────
/** El full de Google com a Magatzem: el text va amb format «text sense format» perquè «1900» no es converteixi en número. */
export function magatzemFull(full: any): Magatzem {
  const sh = (tab: TabName) => {
    const s = full.getSheetByName(tab);
    if (!s) throw new ErrorEdicio('config', `Al full li falta la pestanya «${tab}».`);
    return s;
  };
  const format = (k: Kind) => (k === 'text' ? '@' : k === 'num' ? '0.######' : 'General');
  return {
    llegeix: (tab) => valors(sh(tab)),
    escriu: (tab, fila, col, valor, kind) => {
      const r = sh(tab).getRange(fila, col);
      if (kind === 'text') r.setNumberFormat('@');
      r.setValue(valor === null ? '' : valor);
    },
    afegeix: (tab, fila, kinds) => {
      const s = sh(tab);
      const r = s.getRange(s.getLastRow() + 1, 1, 1, fila.length);
      r.setNumberFormats([kinds.map(format)]);
      r.setValues([fila.map((v) => (v === null ? '' : v))]);
    },
  };
}

export function doPost(e: { postData?: { contents?: string } }) {
  try {
    return json(escriu(e?.postData?.contents ?? ''));
  } catch (err) {
    console.error((err as Error)?.stack ?? err);
    return json(ERROR_INTERN);
  }
}

export function escriu(cos: string): RespostaEscriptura {
  let pet: Peticio & { codi?: string };
  try {
    pet = JSON.parse(cos);
  } catch {
    return { ok: false, error: 'peticio', missatge: 'El cos de la petició no és JSON.' };
  }
  let acces: Acces;
  try {
    acces = autentica(pet?.codi);
  } catch (err) {
    if (err instanceof ErrorEdicio) return { ok: false, error: err.codi, missatge: err.message };
    throw err;
  }
  // Un lector no arriba ni a obrir el full.
  if (acces.rol !== 'editor') return { ok: false, error: 'permis', missatge: "Aquest codi només pot consultar l'arbre, no modificar-lo." };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch {
    return { ok: false, error: 'ocupat', missatge: 'Algú altre està desant ara mateix. Torna-ho a provar d’aquí a uns segons.' };
  }
  // Fitxers de fotos creats en aquesta petició: si al final no es desa res, van a la paperera.
  const creats: any[] = [];
  const serveis: Serveis = { desaImatge: (b64, nom) => desaImatge(b64, nom, creats) };
  let r: RespostaEscriptura | undefined;
  try {
    r = respon(magatzemFull(obreFull()), pet, acces, undefined, serveis);
    SpreadsheetApp.flush();
    return r;
  } finally {
    if (!r?.ok) for (const f of creats) f.setTrashed(true);
    lock.releaseLock();
  }
}

// ── Manteniment (s'executen des de l'editor d'Apps Script) ───────────────
/**
 * Prepara el full per a l'escriptura (idempotent): afegeix la columna «eliminada» on falti i la clau «revisio» a Config.
 * No toca cap dada.
 */
export function preparaFull(): string[] {
  const full = obreFull();
  const fet: string[] = [];
  for (const tab of TABS_OPCIONALS) {
    if (full.getSheetByName(tab)) continue;
    const s = full.insertSheet(tab);
    const cols = COLUMNS[tab];
    const cap = s.getRange(1, 1, 1, cols.length);
    cap.setNumberFormat('@');
    cap.setValues([cols.map((c) => c.nom)]);
    s.setFrozenRows(1);
    cols.forEach((c, i) => s.setColumnWidth(i + 1, c.ample));
    fet.push(`Pestanya «${tab}» creada`);
  }
  if (!prop('CARPETA_FOTOS')) {
    carpetaFotos();
    fet.push(`Carpeta privada «${NOM_CARPETA_FOTOS}» creada a Drive`);
  }
  for (const tab of [...TABS, ...TABS_OPCIONALS]) {
    const s = full.getSheetByName(tab);
    if (!s) throw new Error(`Falta la pestanya «${tab}»`);
    const cap = (s.getRange(1, 1, 1, Math.max(1, s.getLastColumn())).getValues()[0] as Cell[]).map((c) => String(c ?? '').trim());
    for (const col of COLUMNS[tab]) {
      if (!col.opcional || cap.includes(col.nom)) continue;
      const c = cap.filter(Boolean).length + 1;
      s.getRange(1, c).setValue(col.nom);
      cap[c - 1] = col.nom;
      fet.push(`${tab}: columna «${col.nom}» afegida (columna ${c})`);
    }
  }
  const C = full.getSheetByName('Config');
  const claus = (valors(C) as Cell[][]).slice(1).map((r) => String(r[0]));
  if (!claus.includes('revisio')) {
    const r = C.getRange(C.getLastRow() + 1, 1, 1, 3);
    r.setNumberFormat('@');
    r.setValues([['revisio', '0', "Revisió del full: puja a cada operació d'escriptura (no la toquis a mà)"]]);
    fet.push('Config: clau «revisio» afegida (0)');
  }
  SpreadsheetApp.flush();
  console.log(fet.length ? fet.join('\n') : 'El full ja estava preparat: no he canviat res.');
  return fet;
}

function carpetaCopies() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_COPIES');
  if (id) {
    try {
      return DriveApp.getFolderById(id);
    } catch {
      /* esborrada: se'n crea una altra */
    }
  }
  const f = DriveApp.createFolder(NOM_CARPETA);
  props.setProperty('CARPETA_COPIES', f.getId());
  return f;
}

function copia(etiqueta: 'diària' | 'manual') {
  const id = prop('FULL_ID');
  if (!id) throw new Error("Falta FULL_ID a les propietats de l'script");
  const original = DriveApp.getFileById(id);
  const carpeta = carpetaCopies();
  const quan = Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd HH.mm');
  const nom = `${original.getName()} — còpia ${quan} (${etiqueta})`;
  const nova = original.makeCopy(nom, carpeta);
  // Només es roten les diàries; les manuals es queden fins que algú les esborri.
  const diaries: any[] = [];
  const it = carpeta.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (/\(diària\)$/.test(f.getName())) diaries.push(f);
  }
  diaries.sort((a, b) => b.getDateCreated().getTime() - a.getDateCreated().getTime());
  const sobren = diaries.slice(COPIES_A_CONSERVAR);
  for (const f of sobren) f.setTrashed(true);
  console.log(`Còpia «${nom}» feta a la carpeta «${carpeta.getName()}». ${sobren.length ? `${sobren.length} còpies diàries antigues a la paperera.` : ''}`);
  return nova;
}
/** L'executa l'activador cada dia (instalaCopiaDiaria). */
export function copiaDiaria() {
  return copia('diària');
}
/** Executa-la a mà abans de la primera escriptura real (i quan vulguis). */
export function copiaManual() {
  return copia('manual');
}
/** Crea (o recrea) l'activador diari de les còpies, cap a les 3 de la matinada. */
export function instalaCopiaDiaria() {
  for (const t of ScriptApp.getProjectTriggers()) if (t.getHandlerFunction() === 'copiaDiaria') ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('copiaDiaria').timeBased().everyDays(1).atHour(3).create();
  console.log("Activador instal·lat: copiaDiaria cada dia entre les 3 i les 4. Mira'l a «Activadors» (icona del rellotge).");
}

/** Prova de lectura des de l'editor: resum del que retornaria la web app amb el primer codi de lector. */
export function provaLector() {
  const cs = codis();
  const codi = Object.keys(cs).find((k) => cs[k].rol !== 'editor') ?? Object.keys(cs)[0];
  if (!codi) throw new Error('No hi ha cap codi a CODIS');
  const t0 = Date.now();
  const r = llegeixArbre({ codi });
  const mida = JSON.stringify(r).length;
  const resum = [...TABS, ...TABS_OPCIONALS].filter((p) => r.fulls[p]).map((p) => `${p} ${r.fulls[p].length - 1}`).join(', ');
  console.log(`arbre ${r.arbre} · revisió ${r.revisio} · ${resum} · ${Math.round(mida / 1024)} kB · ${Date.now() - t0} ms · codi ${__VERSIO__}`);
}

/**
 * Prova d'escriptura des de l'editor, NOMÉS a la implementació de proves (ENTORN = proves):
 * amb el primer codi d'editor, canvia les notes de l'arrel, ho desfà i comprova que tot torna a ser igual.
 */
export function provaEscriptura() {
  if (prop('ENTORN') !== 'proves') throw new Error('provaEscriptura només funciona amb ENTORN = proves (mai amb el full bo).');
  const cs = codis();
  const codi = Object.keys(cs).find((k) => cs[k].rol === 'editor');
  if (!codi) throw new Error('No hi ha cap codi d\'editor a CODIS');
  const g = llegeixArbre({ codi });
  const config: Record<string, Cell> = {};
  for (const r of g.fulls.Config.slice(1)) config[String(r[0])] = r[1];
  const arrel = String(config[`arbre.${g.arbre}.arrel`]);
  const P = g.fulls.Persones;
  const fila = P.find((r) => String(r[P[0].indexOf('id')]) === arrel)!;
  const notes = String(fila[P[0].indexOf('notes')] ?? '');
  const marca = `${notes}${notes ? '\n' : ''}[prova ${new Date().toISOString()}]`;
  const r1 = escriu(JSON.stringify({ codi, arbre: g.arbre, revisio: g.revisio, ops: [{ tipus: 'editaPersona', id: arrel, camps: { notes: marca } }], motiu: 'provaEscriptura' }));
  console.log('1. editar notes:', JSON.stringify(r1).slice(0, 300));
  if (!r1.ok) throw new Error('La primera escriptura ha fallat');
  const r2 = escriu(JSON.stringify({ codi, arbre: g.arbre, ops: [{ tipus: 'desfes', op: r1.op }] }));
  console.log('2. desfer:', JSON.stringify(r2).slice(0, 300));
  const r3 = escriu(JSON.stringify({ codi, arbre: g.arbre, revisio: g.revisio, ops: [{ tipus: 'afegeixFill', unio: 'no-existeix', fill: arrel }] }));
  console.log('3. operació impossible (ha de fallar):', JSON.stringify(r3).slice(0, 200));
  const g2 = llegeixArbre({ codi });
  const fila2 = g2.fulls.Persones.find((r) => String(r[P[0].indexOf('id')]) === arrel)!;
  const iguals = String(fila2[P[0].indexOf('notes')] ?? '') === notes;
  console.log(`${iguals && r2.ok && !r3.ok ? '✓ Tot correcte' : '✗ ALGUNA COSA NO QUADRA'}: revisió ${g.revisio} → ${g2.revisio}; notes ${iguals ? 'restaurades' : 'NO restaurades'}.`);
}

const JPEG_PROVA =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwA0uwN9MwLFY0ALEdfp/OpdV0wWQWSN2aNjj5sZU4/XvVewvZLGYugDKwwyk8H/AOv/AI0/UdSkvioKhI1OQoOfz/z3rqaq+1uvhN9LH//Z';

/**
 * Prova de fotos des de l'editor, NOMÉS a la implementació de proves: puja una foto minúscula a l'arrel, la torna a
 * llegir (gran i miniatura), comprova que el fitxer és privat, i desfà la pujada.
 */
export function provaFotos() {
  if (prop('ENTORN') !== 'proves') throw new Error('provaFotos només funciona amb ENTORN = proves (mai amb el full bo).');
  const cs = codis();
  const codi = Object.keys(cs).find((k) => cs[k].rol === 'editor');
  if (!codi) throw new Error("No hi ha cap codi d'editor a CODIS");
  const g = llegeixArbre({ codi });
  if (!g.fulls.Fotos) throw new Error('Al full li falta la pestanya Fotos: executa preparaFull.');
  const config: Record<string, Cell> = {};
  for (const r of g.fulls.Config.slice(1)) config[String(r[0])] = r[1];
  const arrel = String(config[`arbre.${g.arbre}.arrel`]);
  const mini = `data:image/jpeg;base64,${JPEG_PROVA}`;
  const r1 = escriu(JSON.stringify({ codi, arbre: g.arbre, revisio: g.revisio, ops: [{ tipus: 'pujaFoto', persona: arrel, imatge: JPEG_PROVA, miniatura: mini, mini_v: 'prova', amplada: 16, alcada: 16, peu: 'Foto de prova', principal: false }], motiu: 'provaFotos' }));
  console.log('1. pujar:', JSON.stringify(r1).slice(0, 300));
  if (!r1.ok) throw new Error('La pujada ha fallat');
  const id = r1.ids[Object.keys(r1.ids)[0]];
  const gran = consultaFoto({ codi, arbre: g.arbre, foto: id });
  const minis = consultaMiniatures({ codi, arbre: g.arbre, ids: id });
  const fitxer = filesFotos(g.arbre)!;
  const fila = fitxer.files.find((x) => x.id === id)!.r;
  const f = DriveApp.getFileById(String(fila[fitxer.cap.indexOf('fitxer')]));
  const privat = f.getSharingAccess() === DriveApp.Access.PRIVATE && carpetaFotos().getSharingAccess() === DriveApp.Access.PRIVATE;
  console.log(`2. foto gran ${gran.dades === JPEG_PROVA ? 'idèntica' : 'DIFERENT'} · miniatura ${minis.miniatures[id]?.src === mini ? 'correcta' : 'INCORRECTA'} · fitxer ${privat ? 'privat' : 'NO PRIVAT'}`);
  const r2 = escriu(JSON.stringify({ codi, arbre: g.arbre, ops: [{ tipus: 'desfes', op: r1.op }] }));
  console.log('3. desfer:', JSON.stringify(r2).slice(0, 200));
  const ok = gran.dades === JPEG_PROVA && minis.miniatures[id]?.src === mini && privat && r2.ok;
  console.log(`${ok ? '✓ Tot correcte' : '✗ ALGUNA COSA NO QUADRA'}. El fitxer de prova queda a la carpeta de fotos (la foto, marcada com a eliminada).`);
}

/** Comprova que la carpeta de fotos i tots els fitxers que conté són privats (i els hi torna si no ho són). */
export function revisaFotos() {
  const c = carpetaFotos();
  let n = 0, arreglats = 0;
  const it = c.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    n++;
    if (f.getSharingAccess() !== DriveApp.Access.PRIVATE) {
      f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
      arreglats++;
    }
  }
  console.log(`Carpeta «${c.getName()}»: ${n} fitxers, ${arreglats ? `${arreglats} tornats a privats` : 'tots privats'}.`);
}

// ── Coordenades dels llocs (4.6) ──────────────────────────────────────────
/** Operacions per petició (el motor n'accepta 50) i nom amb què queden a Canvis. */
const UBICA_PER_PETICIO = 40;
const UBICA_USUARI = 'ubicaLlocs';

/**
 * Posa coordenades als llocs que no en tenen, amb el geocodificador de Google (Maps, sense clau). Per a cada lloc
 * actiu sense lat/lon: «nom local, comarca o província, país» (i, si no es troba, sense la comarca), regió ES.
 * Escriu lat, lon i «per_revisar» = TRUE amb l'operació editaLloc del motor: queda a Canvis com qualsevol canvi i
 * es pot desfer (desfesUbicacio, o una per una des del visor). No toca cap lloc que ja tingui coordenades.
 * S'executa a mà des de l'editor (com preparaFull), després de preparaFull.
 */
export function ubicaLlocs(): string[] {
  const full = obreFull();
  const m = magatzemFull(full);
  const v = m.llegeix('Llocs');
  const cap = (v[0] ?? []).map((c) => String(c ?? '').trim());
  if (!cap.includes('per_revisar')) throw new Error('A Llocs li falta la columna «per_revisar»: executa primer preparaFull.');
  const col = (r: Cell[], c: string) => String(r[cap.indexOf(c)] ?? '').trim();
  const pendents = new Map<string, { nom: string; local: string; ambit: string; pais: string }[]>();
  for (const r of v.slice(1)) {
    const arbre = col(r, 'arbre');
    const nom = col(r, 'nom');
    if (!arbre || !nom || !viu(r[cap.indexOf('eliminada')]) || (col(r, 'lat') !== '' && col(r, 'lon') !== '')) continue;
    pendents.set(arbre, [...(pendents.get(arbre) ?? []), { nom, local: col(r, 'nom_local') || nom, ambit: col(r, 'comarca_o_provincia'), pais: col(r, 'pais') }]);
  }
  const geo = Maps.newGeocoder().setRegion('es').setLanguage('ca');
  const memoria = new Map<string, { lat: number; lon: number; adreca: string } | null>();
  const cerca = (q: string) => {
    if (memoria.has(q)) return memoria.get(q)!;
    let r: { lat: number; lon: number; adreca: string } | null = null;
    try {
      const res = geo.geocode(q);
      const x = res && res.status === 'OK' && res.results && res.results[0];
      if (x) r = { lat: x.geometry.location.lat, lon: x.geometry.location.lng, adreca: String(x.formatted_address ?? '') };
    } catch (e) {
      console.log(`Geocodificador: error amb «${q}»: ${(e as Error)?.message ?? e}`);
    }
    memoria.set(q, r);
    Utilities.sleep(120);
    return r;
  };
  const fet: string[] = [];
  const ops: string[] = [];
  for (const [arbre, llocs] of pendents) {
    const trobats: Op[] = [];
    const sense: string[] = [];
    for (const l of llocs) {
      const r = consultesLloc(l.local, l.ambit, l.pais).reduce<ReturnType<typeof cerca>>((a, q) => a ?? cerca(q), null);
      if (!r) {
        sense.push(l.nom);
        continue;
      }
      trobats.push({ tipus: 'editaLloc', nom: l.nom, camps: { lat: r.lat, lon: r.lon, per_revisar: true } });
      console.log(`${arbre} · ${l.nom} → ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} (${r.adreca})`);
    }
    for (let k = 0; k < trobats.length; k += UBICA_PER_PETICIO) {
      const lot = trobats.slice(k, k + UBICA_PER_PETICIO);
      const lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        const rev = revisioDe(m, arbre, 0).revisio;
        const acces: Acces = { nom: UBICA_USUARI, arbres: [arbre], rol: 'editor' };
        const r = respon(m, { codi: '', arbre, revisio: rev, ops: lot, motiu: 'ubicaLlocs: coordenades automàtiques (Google), per revisar' }, acces);
        SpreadsheetApp.flush();
        if (!r.ok) throw new Error(`${arbre}: no s'han pogut desar les coordenades: ${r.missatge}`);
        if (r.op) ops.push(`${arbre}:${r.op}`);
        fet.push(`${arbre}: ${lot.length} llocs ubicats (operació ${r.op})`);
      } finally {
        lock.releaseLock();
      }
    }
    if (sense.length) fet.push(`${arbre}: ${sense.length} sense resultat (posa'ls a mà des del visor): ${sense.join(' · ')}`);
  }
  if (ops.length) PropertiesService.getScriptProperties().setProperty('UBICA_OPS', JSON.stringify(ops));
  console.log(fet.length ? fet.join('\n') : 'Tots els llocs ja tenien coordenades: no he canviat res.');
  return fet;
}

/** Desfà l'última execució d'ubicaLlocs (les operacions desades a la propietat UBICA_OPS), de la més nova a la més vella. */
export function desfesUbicacio(): string[] {
  const raw = prop('UBICA_OPS');
  if (!raw) throw new Error('No hi ha cap execució d\'ubicaLlocs per desfer.');
  const ops = (JSON.parse(raw) as string[]).reverse();
  const m = magatzemFull(obreFull());
  const fet: string[] = [];
  for (const x of ops) {
    const [arbre, op] = x.split(':');
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const r = respon(m, { codi: '', arbre, ops: [{ tipus: 'desfes', op }] }, { nom: UBICA_USUARI, arbres: [arbre], rol: 'editor' });
      SpreadsheetApp.flush();
      fet.push(`${arbre} ${op}: ${r.ok ? 'desfeta' : `no s'ha pogut desfer (${r.missatge})`}`);
    } finally {
      lock.releaseLock();
    }
  }
  PropertiesService.getScriptProperties().deleteProperty('UBICA_OPS');
  console.log(fet.join('\n'));
  return fet;
}

// ── Notes múltiples (4.7) ─────────────────────────────────────────────────
const MIGRA_USUARI = 'migraNotes';
/** Persones per petició: dues operacions cadascuna (creaNota + buidar la columna), i el motor n'accepta 50. */
const MIGRA_PER_PETICIO = 25;
/** L'Apps Script talla les execucions als 6 minuts: no es comença cap lot nou passats els 4 (es torna a executar i continua). */
const MIGRA_TEMPS_MS = 4 * 60 * 1000;

/**
 * Passa la nota d'abans de cada persona (columna «notes» de Persones) a la pestanya Notes, com una nota sense títol,
 * i buida la columna: tot amb el motor (creaNota + editaPersona), de manera que queda a Canvis i es desfà
 * (desfesMigracioNotes, o una per una des del visor). No toca les persones eliminades ni les còpies de persones
 * compartides d'un altre arbre (les dades són a la fitxa canònica): el visor les continua llegint com una nota més.
 * S'executa a mà des de l'editor, després de preparaFull.
 */
export function migraNotes(): string[] {
  const full = obreFull();
  if (!full.getSheetByName('Notes')) throw new Error('Al full li falta la pestanya «Notes»: executa primer preparaFull.');
  const m = magatzemFull(full);
  const v = m.llegeix('Persones');
  const cap = (v[0] ?? []).map((c) => String(c ?? '').trim());
  const col = (r: Cell[], c: string) => String(r[cap.indexOf(c)] ?? '').trim();
  const ms = llegeixMembres(m.llegeix('Compartides'));
  const perArbre = new Map<string, string[]>();
  let copies = 0;
  for (const r of v.slice(1)) {
    const arbre = col(r, 'arbre'), id = col(r, 'id');
    if (!arbre || !id || !col(r, 'notes') || !viu(r[cap.indexOf('eliminada')])) continue;
    if (canonicaForana(ms, arbre, id)) {
      copies++;
      continue;
    }
    perArbre.set(arbre, [...(perArbre.get(arbre) ?? []), id]);
  }
  const fet: string[] = [];
  const ops: string[] = [];
  const inici = Date.now();
  let tallat = false;
  for (const [arbre, ids] of perArbre) {
    for (let k = 0; k < ids.length; k += MIGRA_PER_PETICIO) {
      if (Date.now() - inici > MIGRA_TEMPS_MS) {
        tallat = true;
        break;
      }
      const lot = ids.slice(k, k + MIGRA_PER_PETICIO);
      const lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        // Es torna a llegir a cada lot: el text ha de ser el que hi ha ara.
        const P = m.llegeix('Persones');
        const text = new Map(P.slice(1).filter((r) => col(r, 'arbre') === arbre).map((r) => [col(r, 'id'), String(r[cap.indexOf('notes')] ?? '').trim()]));
        const lotOps: Op[] = lot.filter((id) => text.get(id)).flatMap((id): Op[] => [
          { tipus: 'creaNota', persona: id, camps: { text: text.get(id)! } },
          { tipus: 'editaPersona', id, camps: { notes: null } },
        ]);
        if (!lotOps.length) continue;
        const rev = revisioDe(m, arbre, 0).revisio;
        const r = respon(m, { codi: '', arbre, revisio: rev, ops: lotOps, motiu: 'migraNotes: la nota de la fitxa passa a la pestanya Notes' }, { nom: MIGRA_USUARI, arbres: [arbre], rol: 'editor' });
        SpreadsheetApp.flush();
        if (!r.ok) throw new Error(`${arbre}: no s'han pogut migrar les notes (lot ${k / MIGRA_PER_PETICIO + 1}): ${r.missatge}`);
        if (r.op) ops.push(`${arbre}:${r.op}`);
        fet.push(`${arbre}: ${lotOps.length / 2} notes passades a la pestanya Notes (operació ${r.op})`);
        console.log(fet[fet.length - 1]);
      } finally {
        lock.releaseLock();
      }
    }
  }
  if (tallat) fet.push('Temps esgotat: torna a executar migraNotes per acabar (continua on s’ha quedat).');
  if (copies) fet.push(`${copies} notes de còpies de persones compartides es queden on són (les dades són a la fitxa canònica).`);
  if (ops.length) {
    const anteriors = prop('NOTES_OPS');
    PropertiesService.getScriptProperties().setProperty('NOTES_OPS', JSON.stringify([...(anteriors ? (JSON.parse(anteriors) as string[]) : []), ...ops]));
  }
  console.log(fet.length ? fet.join('\n') : 'Cap persona no tenia nota a la columna «notes»: no he canviat res.');
  return fet;
}

/** Desfà les migracions de notes (les operacions de NOTES_OPS), de la més nova a la més vella. */
export function desfesMigracioNotes(): string[] {
  const raw = prop('NOTES_OPS');
  if (!raw) throw new Error('No hi ha cap migració de notes per desfer.');
  const ops = (JSON.parse(raw) as string[]).reverse();
  const m = magatzemFull(obreFull());
  const fet: string[] = [];
  const queden: string[] = [];
  for (const x of ops) {
    const [arbre, op] = x.split(':');
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const r = respon(m, { codi: '', arbre, ops: [{ tipus: 'desfes', op }] }, { nom: MIGRA_USUARI, arbres: [arbre], rol: 'editor' });
      SpreadsheetApp.flush();
      fet.push(`${arbre} ${op}: ${r.ok ? 'desfeta' : `no s'ha pogut desfer (${r.missatge})`}`);
      if (!r.ok) queden.unshift(x);
    } finally {
      lock.releaseLock();
    }
  }
  if (queden.length) PropertiesService.getScriptProperties().setProperty('NOTES_OPS', JSON.stringify(queden));
  else PropertiesService.getScriptProperties().deleteProperty('NOTES_OPS');
  console.log(fet.join('\n'));
  return fet;
}
