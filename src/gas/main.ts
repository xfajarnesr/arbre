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
import { historialDe, respon, revisioDe } from '../edit/motor';
import { normalitzaAcces, type Acces, type Peticio, type RespostaEscriptura } from '../edit/protocol';
import { ErrorEdicio, type Magatzem } from '../edit/taula';
import { COLUMNS, DISPOSICIO_VISOR, TABS, type Cell, type Kind, type TabName } from '../sheet/schema';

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

export const VERSIO_API = 2;
/** Pestanyes que el visor necessita senceres (filtrades per arbre). La resta només hi va amb la capçalera. */
const AMB_FILES: Partial<Record<TabName, true>> = { Persones: true, Unions: true, Fills: true, Llocs: true, Fonts: true, Config: true, Compartides: true, Posicions: true };
/** Intents fallits permesos per finestra de 10 minuts (per a tothom): frena qui provi codis a l'atzar. */
const MAX_FALLITS = 30;
const COPIES_A_CONSERVAR = 30;
const NOM_CARPETA = 'Arbre — còpies de seguretat';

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

/** Només les files de l'arbre (columna «arbre»); Config va sencera, menys les claus d'altres arbres. */
function filtra(nom: TabName, v: Cell[][], arbre: string): Cell[][] {
  if (v.length <= 1) return v;
  const cap = v[0];
  if (nom === 'Config') return [cap, ...v.slice(1).filter((r) => { const m = String(r[0]).match(/^(arbre|motor)\.([^.]+)\./); return !m || m[2] === arbre; })];
  const ia = cap.indexOf('arbre');
  if (ia < 0) return [cap];
  // De Posicions només interessen les fitxes que el visor ha fixat (les disposicions de GenoPro no hi van).
  const id = nom === 'Posicions' ? cap.indexOf('disposicio') : -1;
  return [cap, ...v.slice(1).filter((r) => String(r[ia]) === arbre && (id < 0 || String(r[id]) === DISPOSICIO_VISOR))];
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
  if (params.historial) return consultaHistorial(params);
  return llegeixArbre(params);
}

function llegeixArbre(params: Record<string, string>) {
  const acces = autentica(params.codi);
  const arbre = arbreDe(acces, params);
  const full = obreFull();
  const fulls: Record<string, Cell[][]> = {};
  for (const nom of TABS) {
    const sh = full.getSheetByName(nom);
    if (!sh) throw new ErrorEdicio('config', `Al full li falta la pestanya «${nom}».`);
    fulls[nom] = filtra(nom, valors(sh, !AMB_FILES[nom]), arbre);
  }
  const config: Record<string, Cell> = {};
  for (const r of fulls.Config.slice(1)) config[String(r[0])] = r[1];
  if (!config[`arbre.${arbre}.arrel`]) throw new ErrorEdicio('config', `L'arbre «${arbre}» no és a la pestanya Config.`);
  return {
    ok: true,
    versio: VERSIO_API,
    arbre,
    arbres: acces.arbres,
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
  try {
    const r = respon(magatzemFull(obreFull()), pet, acces);
    SpreadsheetApp.flush();
    return r;
  } finally {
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
  for (const tab of TABS) {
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
  const resum = TABS.map((p) => `${p} ${r.fulls[p].length - 1}`).join(', ');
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
