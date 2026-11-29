/**
 * Arbre genealògic — web app de només lectura (fase 2, sessió 2.1).
 *
 * GET  <url de la web app>?codi=XXXX
 *   → { ok: true, versio: 1, arbre, rol, nom, generat, fulls: { Persones: [[capçalera], …], … } }
 *   → { ok: false, error: 'codi' | 'massa-intents' | 'config' | 'intern', missatge }
 *
 * Retorna les pestanyes del full filtrades per l'arbre del codi (només les files d'aquest arbre).
 * El visor (GitHub Pages) les llegeix amb el mateix codi que el laboratori (src/import/sheet.ts),
 * calcula la disposició i pinta el mapa. Aquest script no escriu res al full.
 *
 * Configuració (Configuració del projecte → Propietats de l'script):
 *   CODIS     JSON: { "<codi>": { "arbre": "<id de l'arbre>", "rol": "lector" }, … }
 *   FULL_ID   (opcional) id del full; si no hi és, el full al qual està lligat l'script.
 *
 * Els codis no són al repositori: només a les propietats de l'script.
 * Abast: spreadsheets (openById no funciona amb spreadsheets.readonly), però el codi no escriu mai al full.
 */

var VERSIO_API = 1;
var PESTANYES = ['Persones', 'Unions', 'Fills', 'Llocs', 'Fonts', 'Posicions', 'Canvis', 'Config', 'Compartides'];
/** Pestanyes que el visor necessita senceres (filtrades per arbre). La resta només hi va amb la capçalera. */
var AMB_FILES = { Persones: true, Unions: true, Fills: true, Llocs: true, Config: true, Compartides: true };
/** Intents fallits permesos per finestra de 10 minuts (per a tothom): frena qui provi codis a l'atzar. */
var MAX_FALLITS = 30;

function doGet(e) {
  var params = (e && e.parameter) || {};
  try {
    return json_(respon_(params));
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: 'intern', missatge: "Error intern de l'Apps Script. Torna-ho a provar d'aquí a una estona." });
  }
}

function respon_(params) {
  var cache = CacheService.getScriptCache();
  var fallits = Number(cache.get('fallits') || 0);
  if (fallits >= MAX_FALLITS) {
    return { ok: false, error: 'massa-intents', missatge: "Massa intents fallits. Espera deu minuts i torna-ho a provar." };
  }

  var codis = llegeixCodis_();
  if (!codis) return { ok: false, error: 'config', missatge: "Falta la propietat CODIS a l'Apps Script." };

  var codi = String(params.codi || '').trim();
  var acces = codi && Object.prototype.hasOwnProperty.call(codis, codi) ? codis[codi] : null;
  if (!acces || !acces.arbre) {
    cache.put('fallits', String(fallits + 1), 600);
    Utilities.sleep(700);
    return { ok: false, error: 'codi', missatge: 'El codi no és correcte.' };
  }

  var full = obreFull_();
  var fulls = {};
  for (var i = 0; i < PESTANYES.length; i++) {
    var nom = PESTANYES[i];
    var sh = full.getSheetByName(nom);
    if (!sh) return { ok: false, error: 'config', missatge: 'Al full li falta la pestanya «' + nom + '».' };
    fulls[nom] = filtra_(nom, valors_(sh, !AMB_FILES[nom]), acces.arbre);
  }

  var config = {};
  var cfg = fulls.Config;
  for (var r = 1; r < cfg.length; r++) config[String(cfg[r][0])] = cfg[r][1];
  if (!config['arbre.' + acces.arbre + '.arrel']) {
    return { ok: false, error: 'config', missatge: "L'arbre «" + acces.arbre + "» no és a la pestanya Config." };
  }

  return {
    ok: true,
    versio: VERSIO_API,
    arbre: acces.arbre,
    rol: acces.rol || 'lector',
    nom: String(config['arbre.' + acces.arbre + '.nom'] || acces.arbre),
    titol: String(config['arbre.' + acces.arbre + '.titol'] || ''),
    generat: new Date().toISOString(),
    fulls: fulls,
  };
}

function llegeixCodis_() {
  var raw = PropertiesService.getScriptProperties().getProperty('CODIS');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error('La propietat CODIS no és un JSON vàlid');
  }
}

function obreFull_() {
  var id = PropertiesService.getScriptProperties().getProperty('FULL_ID');
  var full = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!full) throw new Error("No hi ha full: posa FULL_ID a les propietats de l'script");
  return full;
}

/** Valors de la pestanya (o només la capçalera). Les dates es tornen text, perquè la lectura espera text. */
function valors_(sh, nomesCapcalera) {
  var files = nomesCapcalera ? 1 : sh.getLastRow();
  var cols = sh.getLastColumn();
  if (files < 1 || cols < 1) return [[]];
  var v = sh.getRange(1, 1, files, cols).getValues();
  for (var r = 0; r < v.length; r++)
    for (var c = 0; c < v[r].length; c++)
      if (v[r][c] instanceof Date) v[r][c] = Utilities.formatDate(v[r][c], 'UTC', 'yyyy-MM-dd');
  return v;
}

/** Només les files de l'arbre (columna «arbre»); Config no en té i va sencera, menys les claus d'altres arbres. */
function filtra_(nom, v, arbre) {
  if (v.length <= 1) return v;
  var cap = v[0];
  var out = [cap];
  if (nom === 'Config') {
    for (var r = 1; r < v.length; r++) {
      var clau = String(v[r][0]);
      var m = clau.match(/^(arbre|motor)\.([^.]+)\./);
      if (!m || m[2] === arbre) out.push(v[r]);
    }
    return out;
  }
  var ia = cap.indexOf('arbre');
  if (ia < 0) return [cap];
  for (var i = 1; i < v.length; i++) if (String(v[i][ia]) === arbre) out.push(v[i]);
  return out;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Per provar-ho des de l'editor (Executa → provaLector): escriu al registre el que retornaria la web app
 * amb el primer codi de lector de CODIS, sense publicar res.
 */
function provaLector() {
  var codis = llegeixCodis_() || {};
  var codi = Object.keys(codis).filter(function (k) { return codis[k].rol !== 'editor'; })[0];
  if (!codi) throw new Error('No hi ha cap codi de lector a CODIS');
  var t0 = Date.now();
  var r = respon_({ codi: codi });
  var mida = JSON.stringify(r).length;
  var resum = r.ok
    ? PESTANYES.map(function (p) { return p + ' ' + (r.fulls[p].length - 1); }).join(', ')
    : r.error + ': ' + r.missatge;
  console.log('arbre ' + r.arbre + ' · ' + resum + ' · ' + Math.round(mida / 1024) + ' kB · ' + (Date.now() - t0) + ' ms');
}
