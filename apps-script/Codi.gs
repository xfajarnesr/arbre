/**
 * Arbre genealògic — Apps Script (sessions 3.1–4.6: lectura, escriptura segura, fotos i coordenades dels llocs).
 * FITXER GENERAT amb `npm run gas` a partir de src/gas/main.ts i src/edit/: NO L'EDITIS A MÀ.
 * Versió del codi: db9e7791. Enganxa'l sencer a Codi.gs de cada projecte i fes «Gestiona les implementacions → Versió nova».
 */
"use strict";
var Arbre = (() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b2) => {
    for (var prop2 in b2 || (b2 = {}))
      if (__hasOwnProp.call(b2, prop2))
        __defNormalProp(a, prop2, b2[prop2]);
    if (__getOwnPropSymbols)
      for (var prop2 of __getOwnPropSymbols(b2)) {
        if (__propIsEnum.call(b2, prop2))
          __defNormalProp(a, prop2, b2[prop2]);
      }
    return a;
  };
  var __spreadProps = (a, b2) => __defProps(a, __getOwnPropDescs(b2));
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // src/gas/main.ts
  var main_exports = {};
  __export(main_exports, {
    VERSIO_API: () => VERSIO_API,
    consultaFoto: () => consultaFoto,
    consultaHistorial: () => consultaHistorial,
    consultaMiniatures: () => consultaMiniatures,
    consultaRevisio: () => consultaRevisio,
    copiaDiaria: () => copiaDiaria,
    copiaManual: () => copiaManual,
    desfesMigracioNotes: () => desfesMigracioNotes,
    desfesUbicacio: () => desfesUbicacio,
    doGet: () => doGet,
    doPost: () => doPost,
    escriu: () => escriu,
    instalaCopiaDiaria: () => instalaCopiaDiaria,
    llegeix: () => llegeix,
    magatzemFull: () => magatzemFull,
    migraNotes: () => migraNotes,
    preparaFull: () => preparaFull,
    provaEscriptura: () => provaEscriptura,
    provaFotos: () => provaFotos,
    provaLector: () => provaLector,
    revisaFotos: () => revisaFotos,
    ubicaLlocs: () => ubicaLlocs
  });

  // src/import/common.ts
  var MONTHS = {
    JAN: 1,
    FEB: 2,
    MAR: 3,
    APR: 4,
    MAY: 5,
    JUN: 6,
    JUL: 7,
    AUG: 8,
    SEP: 9,
    OCT: 10,
    NOV: 11,
    DEC: 12
  };
  var QUALIFICADORS = /* @__PURE__ */ new Set(["ABT", "BEF", "AFT", "BET", "AND", "EST", "CAL", "FROM", "TO", "INT"]);
  function canonDate(text) {
    return text.trim().replace(new RegExp("^\\((.*)\\)$", "s"), "$1").replace(/\s+/g, " ").replace(/\b[A-Za-z]{2,4}\b/g, (w) => {
      const u = w.toUpperCase();
      if (MONTHS[u]) return u[0] + u.slice(1).toLowerCase();
      return QUALIFICADORS.has(u) ? u : w;
    });
  }
  function parseDate(text) {
    var _a;
    const date = text ? canonDate(text) : void 0;
    if (!date) return {};
    const m = date.match(/(?:(\d{1,2})\s+)?(?:([A-Za-z]{3})[a-z]*\.?\s+)?(\d{3,4})\b/);
    if (!m) return { date };
    const year = Number(m[3]);
    const month = m[2] ? (_a = MONTHS[m[2].toUpperCase()]) != null ? _a : 0 : 0;
    const day = m[1] && month ? Number(m[1]) : 0;
    return { date, year, sortKey: year * 1e4 + month * 100 + day };
  }

  // src/sheet/schema.ts
  var TABS = ["Persones", "Unions", "Fills", "Llocs", "Fonts", "Posicions", "Canvis", "Config", "Compartides"];
  var TABS_OPCIONALS = ["Fotos", "Adreces", "Notes"];
  var DISPOSICIO_VISOR = "visor";
  var t = (nom, ample = 110) => ({ nom, kind: "text", ample });
  var n = (nom, ample = 80) => ({ nom, kind: "num", ample });
  var b = (nom, ample = 70) => ({ nom, kind: "bool", ample });
  var eliminada = { nom: "eliminada", kind: "bool", ample: 80, opcional: true };
  var op = (c) => __spreadProps(__spreadValues({}, c), { opcional: true });
  var data = (p) => [
    t(p === "data" ? "data" : `${p}_data`, 120),
    n(`${p}_any`, 70),
    n(`${p}_ordre`, 90),
    t(`${p}_precisio`, 90),
    t(`${p}_qual`, 70)
  ];
  var COLUMNS = {
    Persones: [
      t("arbre"),
      t("id", 80),
      t("noms", 150),
      t("cognom1", 130),
      t("cognom2", 130),
      t("sexe", 50),
      ...data("naix"),
      t("naix_lloc", 240),
      ...data("mort"),
      t("mort_lloc", 240),
      b("difunt"),
      t("notes", 320),
      t("fonts", 120),
      t("revisar", 160),
      eliminada,
      // 4.2: professions (diverses, separades per «;») i causa de la mort.
      op(t("professio", 200)),
      op(t("mort_causa", 200)),
      // 5.3: la vida explicada en un text seguit. Les «Notes» són les de recerca.
      op(t("biografia", 420))
    ],
    Unions: [
      t("arbre"),
      t("id", 80),
      t("parella1", 80),
      t("parella2", 80),
      t("tipus", 90),
      t("subtipus", 90),
      ...data("data"),
      t("lloc", 240),
      t("notes", 280),
      t("fonts", 120),
      eliminada,
      // 4.2: divorci (sí/no) amb la data (text GEDCOM) i el lloc.
      op(b("divorci")),
      op(t("div_data", 120)),
      op(t("div_lloc", 240))
    ],
    Fills: [t("arbre"), t("unio", 80), n("ordre", 60), t("fill", 80), t("relacio", 90), eliminada],
    // 4.6: «per_revisar» = coordenades posades automàticament (ubicaLlocs) que encara no ha mirat ningú.
    Llocs: [t("arbre"), t("nom", 260), t("nom_local", 200), t("comarca_o_provincia", 180), t("pais", 100), n("lat"), n("lon"), t("notes", 260), eliminada, op(b("per_revisar", 90))],
    Fonts: [t("arbre"), t("id", 80), t("tipus", 100), t("titol", 260), t("cita_o_url", 300), t("notes", 260)],
    Posicions: [t("arbre"), t("disposicio", 90), t("element", 80), t("id", 80), n("x"), n("y"), b("fixada"), eliminada],
    Canvis: [
      t("id", 70),
      t("data_hora", 130),
      t("usuari", 90),
      t("arbre"),
      t("entitat", 80),
      t("id_entitat", 90),
      t("camp", 140),
      t("valor_antic", 200),
      t("valor_nou", 200),
      t("motiu", 300),
      t("font", 220),
      t("categoria", 130),
      t("estat", 90),
      t("context", 260)
    ],
    Config: [t("clau", 260), t("valor", 300), t("descripcio", 380)],
    Compartides: [t("id_global", 200), t("arbre"), t("id_persona", 90), b("canonica", 80), t("notes", 260), eliminada],
    // 3.4. «fitxer»: id del fitxer de Drive (carpeta privada de l'Apps Script). «miniatura»: data URL JPEG de 96 px
    // (la cara retallada), «mini_v»: la seva versió (canvia quan es torna a retallar; serveix per a la memòria cau),
    // «retall»: el quadrat de la miniatura dins de la foto, «x,y,costat» en fraccions de l'amplada i l'alçada.
    Fotos: [
      t("arbre"),
      t("id", 80),
      t("persona", 80),
      t("fitxer", 260),
      b("principal", 80),
      t("peu", 260),
      t("data", 120),
      t("pujada_per", 100),
      t("pujada_el", 150),
      n("amplada", 70),
      n("alcada", 70),
      t("retall", 150),
      t("mini_v", 80),
      t("miniatura", 300),
      eliminada,
      // 4.7: «tipus» carnet | cos (les d'abans es dedueixen de la proporció) i «quan»: l'edat («12 anys») o l'any («1955»).
      op(t("tipus", 80)),
      op(t("quan", 100))
    ],
    // 4.7: cases on ha viscut una persona (diverses; GEDCOM RESI). «des_de» i «fins_a» en text GEDCOM, com les altres dates.
    Adreces: [t("arbre"), t("id", 80), t("persona", 80), n("ordre", 60), t("lloc", 240), t("carrer", 220), t("des_de", 120), t("fins_a", 120), t("nota", 300), eliminada],
    // 4.7: notes d'una persona (diverses, amb títol opcional; GEDCOM NOTE amb _TITOL). La columna «notes» de Persones
    // és la forma d'abans: es llegeix com una nota més fins que migraNotes (o el visor, en editar-la) la passa aquí.
    Notes: [t("arbre"), t("id", 80), t("persona", 80), n("ordre", 60), t("titol", 200), t("text", 420), eliminada]
  };

  // src/sheet/compartides.ts
  var si = (s) => /^(true|1|sí|si|yes)$/i.test(s.trim());
  function llegeixMembres(rows) {
    if (!(rows == null ? void 0 : rows.length)) return [];
    const cap = rows[0].map((c2) => str(c2).trim());
    const c = (r, k) => cap.indexOf(k) < 0 ? "" : str(r[cap.indexOf(k)]).trim();
    return rows.slice(1).filter((r) => c(r, "id_global") && c(r, "arbre") && c(r, "id_persona") && !si(c(r, "eliminada"))).map((r) => ({ global: c(r, "id_global"), arbre: c(r, "arbre"), persona: c(r, "id_persona"), canonica: si(c(r, "canonica")), notes: c(r, "notes") }));
  }
  function grupDe(ms, arbre, persona) {
    const m = ms.find((x) => x.arbre === arbre && x.persona === persona);
    return m ? ms.filter((x) => x.global === m.global) : [];
  }
  function canonicaDe(ms, arbre, persona) {
    return grupDe(ms, arbre, persona).find((x) => x.canonica);
  }
  function canonicaForana(ms, arbre, persona) {
    const c = canonicaDe(ms, arbre, persona);
    return c && c.arbre !== arbre ? c : void 0;
  }
  function foranes(ms, arbre) {
    const out = [];
    for (const m of ms) {
      if (m.arbre !== arbre) continue;
      const c = canonicaForana(ms, arbre, m.persona);
      if (c) out.push({ local: m.persona, arbre: c.arbre, persona: c.persona });
    }
    return out;
  }
  var idForani = (arbre, id) => `${arbre}:${id}`;
  function filesForanes(tots, arbre) {
    const ms = llegeixMembres(tots.Compartides);
    const grups = new Set(ms.filter((m) => m.arbre === arbre).map((m) => m.global));
    if (!grups.size) return {};
    const out = {};
    const C = tots.Compartides;
    const ic = C[0].map((c) => str(c).trim());
    out.Compartides = C.slice(1).filter((r) => grups.has(str(r[ic.indexOf("id_global")]).trim()) && str(r[ic.indexOf("arbre")]).trim() !== arbre);
    const fs = foranes(ms, arbre);
    if (!fs.length) return out;
    const clau2 = new Set(fs.map((f) => `${f.arbre}\0${f.persona}`));
    const de = (tab, col) => {
      const T = tots[tab];
      if (!(T == null ? void 0 : T.length)) return [];
      const cap = T[0].map((c) => str(c).trim());
      const ia = cap.indexOf("arbre"), ip = cap.indexOf(col);
      return T.slice(1).filter((r) => clau2.has(`${str(r[ia]).trim()}\0${str(r[ip]).trim()}`));
    };
    out.Persones = de("Persones", "id");
    out.Fotos = de("Fotos", "persona");
    out.Adreces = de("Adreces", "persona");
    out.Notes = de("Notes", "persona");
    const P = tots.Persones[0].map((c) => str(c).trim());
    const llocs = /* @__PURE__ */ new Set();
    for (const r of out.Persones) for (const k of ["naix_lloc", "mort_lloc"]) if (str(r[P.indexOf(k)]).trim()) llocs.add(`${str(r[P.indexOf("arbre")]).trim()}\0${str(r[P.indexOf(k)]).trim()}`);
    if (out.Adreces.length) {
      const A = tots.Adreces[0].map((c) => str(c).trim());
      for (const r of out.Adreces) if (str(r[A.indexOf("lloc")]).trim()) llocs.add(`${str(r[A.indexOf("arbre")]).trim()}\0${str(r[A.indexOf("lloc")]).trim()}`);
    }
    const L = tots.Llocs;
    const il = L[0].map((c) => str(c).trim());
    out.Llocs = L.slice(1).filter((r) => llocs.has(`${str(r[il.indexOf("arbre")]).trim()}\0${str(r[il.indexOf("nom")]).trim()}`));
    return out;
  }

  // src/import/sheet.ts
  var str = (c) => c == null ? "" : typeof c === "boolean" ? c ? "TRUE" : "FALSE" : String(c);

  // src/sheet/dates.ts
  function dateCells(date) {
    var _a;
    if (!date) return [null, null, null, null, null];
    const p = parseDate(date);
    const sk = p.sortKey;
    const precisio = p.year === void 0 || sk === void 0 ? "sense_any" : sk % 100 ? "dia" : Math.floor(sk / 100) % 100 ? "mes" : "any";
    const q = date.trim().match(/^\(?\s*(ABT|BEF|AFT|BET|EST|CAL)\b/i);
    return [date, (_a = p.year) != null ? _a : null, sk != null ? sk : null, precisio, q ? q[1].toUpperCase() : "exacta"];
  }

  // src/edit/protocol.ts
  var CAMPS_PERSONA = ["noms", "cognom1", "cognom2", "sexe", "naix_data", "naix_lloc", "mort_data", "mort_lloc", "difunt", "notes", "fonts", "revisar", "professio", "mort_causa", "biografia"];
  var CAMPS_UNIO = ["tipus", "subtipus", "data", "lloc", "notes", "fonts", "divorci", "div_data", "div_lloc"];
  var CAMPS_LLOC = ["nom_local", "comarca_o_provincia", "pais", "lat", "lon", "per_revisar", "notes"];
  var REFERENCIES_LLOC = { Persones: ["naix_lloc", "mort_lloc"], Unions: ["lloc", "div_lloc"], Adreces: ["lloc"] };
  var CAMPS_ADRECA = ["lloc", "carrer", "des_de", "fins_a", "nota"];
  var CAMPS_NOTA = ["titol", "text"];
  var CAMPS_FOTO = ["peu", "data", "principal", "miniatura", "mini_v", "retall", "tipus", "quan"];
  var MAX_FOTO_B64 = 6e6;
  var MAX_MINI = 4e4;
  var MAX_FOTOS_TIPUS = 3;
  var TIPUS_FOTO = ["carnet", "cos"];
  var tipusFoto = (tipus, amplada, alcada) => tipus === "cos" || tipus === "carnet" ? tipus : alcada > 0 && amplada / alcada < 0.7 ? "cos" : "carnet";
  var nomLloc = (nomLocal, ambit = "", pais = "") => {
    const extra = [ambit.trim(), pais.trim()].filter(Boolean).join(", ");
    return extra ? `${nomLocal.trim()} (${extra})` : nomLocal.trim();
  };
  function normalitzaAcces(v) {
    if (!v || typeof v !== "object") return null;
    const o = v;
    const arbres = Array.isArray(o.arbres) ? o.arbres.map(String).filter(Boolean) : typeof o.arbre === "string" && o.arbre ? [o.arbre] : [];
    if (!arbres.length) return null;
    return { nom: typeof o.nom === "string" ? o.nom.trim() : "", arbres, rol: o.rol === "editor" ? "editor" : "lector" };
  }

  // src/edit/taula.ts
  var ErrorEdicio = class extends Error {
    constructor(codi, missatge, extra = {}) {
      super(missatge);
      __publicField(this, "codi", codi);
      __publicField(this, "extra", extra);
    }
  };
  var kindDe = (tab, nom) => {
    var _a, _b;
    return (_b = (_a = COLUMNS[tab].find((c) => c.nom === nom)) == null ? void 0 : _a.kind) != null ? _b : "text";
  };
  var Taula = class {
    constructor(tab, valors2) {
      __publicField(this, "tab", tab);
      __publicField(this, "cap");
      __publicField(this, "files");
      __publicField(this, "idx", /* @__PURE__ */ new Map());
      __publicField(this, "originals");
      __publicField(this, "tocades", /* @__PURE__ */ new Map());
      var _a;
      this.cap = ((_a = valors2[0]) != null ? _a : []).map((c) => str(c).trim());
      this.cap.forEach((c, i) => c && !this.idx.has(c) && this.idx.set(c, i));
      this.files = valors2.slice(1).map((r) => {
        const f = [...r];
        while (f.length < this.cap.length) f.push(null);
        return f;
      });
      this.originals = this.files.length;
    }
    te(nom) {
      return this.idx.has(nom);
    }
    col(nom) {
      const i = this.idx.get(nom);
      if (i === void 0) throw new ErrorEdicio("config", `${this.tab}: falta la columna «${nom}». Executa preparaFull a l'Apps Script.`);
      return i;
    }
    /** Valor en text (com el llegeix el visor). */
    txt(i, nom) {
      return this.te(nom) ? str(this.files[i][this.col(nom)]).trim() : "";
    }
    bool(i, nom) {
      return /^(true|1|sí|si|yes)$/i.test(this.txt(i, nom));
    }
    posa(i, nom, valor) {
      var _a;
      const c = this.col(nom);
      this.files[i][c] = valor;
      if (i < this.originals) {
        const s = (_a = this.tocades.get(i)) != null ? _a : /* @__PURE__ */ new Set();
        s.add(c);
        this.tocades.set(i, s);
      }
    }
    afegeix(valors2) {
      const f = this.cap.map(() => null);
      for (const [k, v] of Object.entries(valors2)) f[this.col(k)] = v;
      this.files.push(f);
      return this.files.length - 1;
    }
    troba(pred) {
      for (let i = 0; i < this.files.length; i++) if (pred(i)) return i;
      return -1;
    }
    get canviada() {
      return this.tocades.size > 0 || this.files.length > this.originals;
    }
    /** Escriu al magatzem les cel·les canviades i les files noves. */
    bolca(m) {
      const kinds = this.cap.map((c) => kindDe(this.tab, c));
      for (const [i, cols] of [...this.tocades.entries()].sort((a, b2) => a[0] - b2[0]))
        for (const c of [...cols].sort((a, b2) => a - b2)) m.escriu(this.tab, i + 2, c + 1, this.files[i][c], kinds[c]);
      for (let i = this.originals; i < this.files.length; i++) m.afegeix(this.tab, this.files[i], kinds);
    }
  };

  // src/edit/motor.ts
  var CLAU_REVISIO = "revisio";
  var CAMP_FILA = "(fila)";
  var MAX_OPS = 50;
  var MAX_TEXT = 5e3;
  var MAX_DECISIONS = 45e3;
  var TIPUS_UNIO = ["matrimoni", "parella", "desconegut"];
  var OPS = ["editaPersona", "editaUnio", "creaPersona", "creaUnio", "afegeixFill", "treuFill", "posaParella", "treuParella", "elimina", "recupera", "fixaPosicio", "desaDecisions", "creaLloc", "editaLloc", "fusionaLlocs", "pujaFoto", "editaFoto", "creaAdreca", "editaAdreca", "creaNota", "editaNota", "comparteix", "desfes"];
  var err = (codi, m, extra) => new ErrorEdicio(codi, m, extra);
  var vbool = (s) => /^(true|1|sí|si|yes)$/i.test(s.trim());
  var Estat = class {
    constructor(m) {
      __publicField(this, "m", m);
      __publicField(this, "t", {});
    }
    taula(tab) {
      var _a, _b;
      return (_b = (_a = this.t)[tab]) != null ? _b : _a[tab] = new Taula(tab, this.m.llegeix(tab));
    }
    bolca() {
      for (const tab of ["Llocs", "Persones", "Unions", "Fills", "Posicions", "Fotos", "Adreces", "Notes", "Compartides", "Canvis", "Config"]) {
        const t2 = this.t[tab];
        if (t2 == null ? void 0 : t2.canviada) t2.bolca(this.m);
      }
    }
  };
  function llegeixCanvis(T) {
    var _a;
    const out = [];
    for (let i = 0; i < T.files.length; i++) {
      let ctx = {};
      try {
        ctx = JSON.parse(T.txt(i, "context") || "{}");
      } catch (e) {
        continue;
      }
      if (!ctx || typeof ctx.rev !== "number" || !ctx.op) continue;
      out.push({
        i,
        c: __spreadValues({
          id: T.txt(i, "id"),
          op: ctx.op,
          rev: ctx.rev,
          tipus: (_a = ctx.tipus) != null ? _a : "",
          data_hora: T.txt(i, "data_hora"),
          usuari: T.txt(i, "usuari"),
          arbre: T.txt(i, "arbre"),
          entitat: T.txt(i, "entitat"),
          id_entitat: T.txt(i, "id_entitat"),
          camp: T.txt(i, "camp"),
          valor_antic: T.txt(i, "valor_antic"),
          valor_nou: T.txt(i, "valor_nou"),
          estat: T.txt(i, "estat")
        }, ctx.ap ? { aparell: ctx.ap } : {})
      });
    }
    return out;
  }
  var clau = (c) => `${c.arbre}|${c.entitat}|${c.id_entitat}`;
  function executa(m, pet, acces, ara = /* @__PURE__ */ new Date(), serveis = {}) {
    comprovaPeticio(pet);
    if (acces.rol !== "editor") throw err("permis", "Aquest codi només pot consultar l'arbre, no modificar-lo.");
    if (!acces.arbres.includes(pet.arbre)) throw err("permis", `Aquest codi no dona accés a l'arbre «${pet.arbre}».`);
    if (!acces.nom) throw err("config", "Aquest codi d'editor no té «nom» a CODIS: cal per al registre de canvis.");
    const E = new Estat(m);
    const C = E.taula("Config");
    const fr = C.troba((i) => C.txt(i, "clau") === CLAU_REVISIO);
    if (fr < 0) throw err("config", "Falta la clau «revisio» a Config. Executa preparaFull a l'Apps Script.");
    const rev = Number(C.txt(fr, "valor") || 0);
    if (!Number.isInteger(rev)) throw err("config", "La clau «revisio» de Config no és un número.");
    if (pet.revisio !== void 0 && pet.revisio > rev) throw err("peticio", `La revisió ${pet.revisio} encara no existeix (el full és a la ${rev}).`);
    for (const tab of ["Persones", "Unions", "Fills"]) E.taula(tab).col("eliminada");
    const ctx = new Ctx(E, pet, acces, ara, rev + 1, serveis);
    const desfer = pet.ops[0].tipus === "desfes";
    if (desfer) ctx.desfes(pet.ops[0].op);
    else for (const op2 of pet.ops) ctx.aplica(op2);
    ctx.comprovaFotos();
    const canvis = ctx.canvis;
    const unAltre = (c) => c.usuari !== acces.nom || !!pet.aparell && !!c.aparell && c.aparell !== pet.aparell;
    const altres = pet.revisio !== void 0 && pet.revisio < rev ? llegeixCanvis(E.taula("Canvis")).map((f) => f.c).filter((c) => c.arbre === pet.arbre && c.rev > pet.revisio && unAltre(c)) : [];
    if (!canvis.length) return { ok: true, op: "", revisio: rev, ids: ctx.ids, canvis: [], avisos: ctx.avisos, altres };
    if (!desfer) {
      const nostres = new Set(canvis.map(clau));
      const xoquen = altres.filter((c) => nostres.has(clau(c)));
      if (xoquen.length)
        throw err("conflicte", `Mentrestant algú ha canviat el mateix: ${resumCanvis(xoquen)}. Recarrega l'arbre i torna-ho a provar.`, { canvis: xoquen, revisio: rev });
    }
    const K = E.taula("Canvis");
    canvis.forEach((c, n2) => {
      var _a;
      c.id = `${ctx.opId}.${n2 + 1}`;
      if (pet.aparell) c.aparell = pet.aparell;
      K.afegeix({
        id: c.id,
        data_hora: c.data_hora,
        usuari: c.usuari,
        arbre: c.arbre,
        entitat: c.entitat,
        id_entitat: c.id_entitat,
        camp: c.camp,
        valor_antic: c.valor_antic || null,
        valor_nou: c.valor_nou || null,
        motiu: ((_a = pet.motiu) == null ? void 0 : _a.trim()) || null,
        font: "visor",
        categoria: desfer ? "desfer" : "edicio",
        estat: "aplicada",
        context: JSON.stringify(__spreadValues(__spreadValues({ op: ctx.opId, rev: ctx.rev, tipus: c.tipus }, ctx.desfa ? { desfa: ctx.desfa } : {}), pet.aparell ? { ap: pet.aparell } : {}))
      });
    });
    C.posa(fr, "valor", String(ctx.rev));
    ctx.avisos.push(...avisosCoherencia(E, pet.arbre, ctx.afectats, ara));
    E.bolca();
    return { ok: true, op: ctx.opId, revisio: ctx.rev, ids: ctx.ids, canvis, avisos: [...new Set(ctx.avisos)], altres };
  }
  function respon(m, pet, acces, ara, serveis) {
    try {
      return executa(m, pet, acces, ara, serveis);
    } catch (e) {
      if (e instanceof ErrorEdicio) return __spreadValues({ ok: false, error: e.codi, missatge: e.message }, e.extra);
      throw e;
    }
  }
  function revisioDe(m, arbre, des) {
    const E = new Estat(m);
    const C = E.taula("Config");
    const fr = C.troba((i) => C.txt(i, "clau") === CLAU_REVISIO);
    const revisio = fr < 0 ? 0 : Number(C.txt(fr, "valor") || 0);
    if (!(revisio > des)) return { revisio, usuaris: [], arbres: [], persones: [] };
    const nous = llegeixCanvis(E.taula("Canvis")).filter((f) => f.c.rev > des).map((f) => f.c);
    const usuaris = nous.filter((c) => c.arbre === arbre).map((c) => c.usuari);
    const arbres = new Set(nous.map((c) => c.arbre));
    const persones = /* @__PURE__ */ new Set();
    let fotos = null;
    const llistes = {};
    for (const c of nous) {
      if (c.entitat === "adreca" || c.entitat === "nota") {
        if (llistes[c.entitat] === void 0) {
          try {
            llistes[c.entitat] = E.taula(c.entitat === "adreca" ? "Adreces" : "Notes");
          } catch (e) {
            llistes[c.entitat] = null;
          }
        }
        const T = llistes[c.entitat];
        const i = T ? T.troba((k) => T.txt(k, "arbre") === c.arbre && T.txt(k, "id") === c.id_entitat) : -1;
        if (T && i >= 0) persones.add(`${c.arbre}/${T.txt(i, "persona")}`);
      }
      if (c.entitat === "persona") persones.add(`${c.arbre}/${c.id_entitat}`);
      if (c.entitat === "compartida") {
        const [, a, p] = c.id_entitat.split("/");
        arbres.add(a);
        persones.add(`${a}/${p}`);
      }
      if (c.entitat === "foto") {
        try {
          fotos != null ? fotos : fotos = E.taula("Fotos");
          const F = fotos;
          const i = F.troba((k) => F.txt(k, "arbre") === c.arbre && F.txt(k, "id") === c.id_entitat);
          if (i >= 0) persones.add(`${c.arbre}/${F.txt(i, "persona")}`);
        } catch (e) {
        }
      }
    }
    return { revisio, usuaris: [...new Set(usuaris)], arbres: [...arbres], persones: [...persones] };
  }
  function historialDe(m, arbre, persona, maxim = 15) {
    const E = new Estat(m);
    const U = E.taula("Unions");
    const unions = /* @__PURE__ */ new Set();
    for (let i = 0; i < U.files.length; i++) if (U.txt(i, "arbre") === arbre && [U.txt(i, "parella1"), U.txt(i, "parella2")].includes(persona)) unions.add(U.txt(i, "id"));
    const tots = llegeixCanvis(E.taula("Canvis")).filter((f) => f.c.arbre === arbre);
    const fotos = /* @__PURE__ */ new Set();
    try {
      const Fo = E.taula("Fotos");
      for (let i = 0; i < Fo.files.length; i++) if (Fo.txt(i, "arbre") === arbre && Fo.txt(i, "persona") === persona) fotos.add(Fo.txt(i, "id"));
    } catch (e) {
    }
    const llistes = { adreca: /* @__PURE__ */ new Set(), nota: /* @__PURE__ */ new Set() };
    for (const [ent, tab] of [["adreca", "Adreces"], ["nota", "Notes"]]) {
      try {
        const T = E.taula(tab);
        for (let i = 0; i < T.files.length; i++) if (T.txt(i, "arbre") === arbre && T.txt(i, "persona") === persona) llistes[ent].add(T.txt(i, "id"));
      } catch (e) {
      }
    }
    const toca = (c) => (c.entitat === "adreca" || c.entitat === "nota") && llistes[c.entitat].has(c.id_entitat) || c.entitat === "compartida" && c.id_entitat.endsWith(`/${arbre}/${persona}`) || c.entitat === "foto" && fotos.has(c.id_entitat) || c.entitat === "persona" && c.id_entitat === persona || c.entitat === "unio" && unions.has(c.id_entitat) || c.entitat === "fill" && (c.id_entitat.split(">")[1] === persona || unions.has(c.id_entitat.split(">")[0]));
    const ops = [...new Set(tots.filter((f) => toca(f.c)).sort((a, b2) => b2.c.rev - a.c.rev).map((f) => f.c.op))].slice(0, maxim);
    return ops.map((op2) => {
      const fs = tots.filter((f) => f.c.op === op2).map((f) => f.c);
      const c = fs[0];
      return {
        op: op2,
        rev: c.rev,
        data_hora: c.data_hora,
        usuari: c.usuari,
        desfer: c.tipus === "desfes",
        desfeta: fs.some((x) => x.estat === "desfeta"),
        canvis: fs.map(({ entitat, id_entitat, camp, valor_antic, valor_nou }) => ({ entitat, id_entitat, camp, valor_antic, valor_nou }))
      };
    });
  }
  function resumCanvis(cs) {
    const vistos = [...new Set(cs.map((c) => `${c.usuari} (${c.op}, ${c.entitat} ${c.id_entitat}${c.camp === CAMP_FILA ? "" : ` · ${c.camp}`})`))];
    return vistos.slice(0, 5).join("; ") + (vistos.length > 5 ? ` i ${vistos.length - 5} més` : "");
  }
  function comprovaPeticio(pet) {
    if (!pet || typeof pet !== "object") throw err("peticio", "Petició buida.");
    if (typeof pet.arbre !== "string" || !pet.arbre) throw err("peticio", "Falta l'arbre.");
    if (!Array.isArray(pet.ops) || !pet.ops.length) throw err("peticio", "No hi ha cap operació.");
    if (pet.ops.length > MAX_OPS) throw err("peticio", `Massa operacions en una petició (màxim ${MAX_OPS}).`);
    for (const op2 of pet.ops) if (!op2 || !OPS.includes(op2.tipus)) throw err("peticio", `Operació desconeguda: «${op2 == null ? void 0 : op2.tipus}».`);
    const desfer = pet.ops.some((o) => o.tipus === "desfes");
    if (desfer && pet.ops.length > 1) throw err("peticio", "Desfer ha d'anar sol a la petició.");
    if (!desfer && (typeof pet.revisio !== "number" || !Number.isInteger(pet.revisio) || pet.revisio < 0))
      throw err("peticio", "Falta la revisió del full amb què treballes (revisio).");
    if (pet.motiu !== void 0 && (typeof pet.motiu !== "string" || pet.motiu.length > MAX_TEXT)) throw err("peticio", "El motiu ha de ser un text curt.");
    if (pet.aparell !== void 0 && (typeof pet.aparell !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(pet.aparell))) throw err("peticio", "L'identificador de l'aparell no és vàlid.");
  }
  var kindCol = (tab, camp) => {
    var _a, _b;
    return (_b = (_a = COLUMNS[tab].find((c) => c.nom === camp)) == null ? void 0 : _a.kind) != null ? _b : "text";
  };
  function tipat(tab, camp, s) {
    const k = kindCol(tab, camp);
    if (s === "") return null;
    if (k === "num") return Number(s);
    if (k === "bool") return vbool(s);
    return s;
  }
  var ID_VALID = /^[A-Za-z0-9_-]{1,40}$/;
  var Ctx = class {
    constructor(E, pet, acces, ara, rev, serveis = {}) {
      __publicField(this, "E", E);
      __publicField(this, "pet", pet);
      __publicField(this, "acces", acces);
      __publicField(this, "ara", ara);
      __publicField(this, "rev", rev);
      __publicField(this, "serveis", serveis);
      __publicField(this, "canvis", []);
      __publicField(this, "avisos", []);
      __publicField(this, "ids", {});
      __publicField(this, "afectats", /* @__PURE__ */ new Set());
      __publicField(this, "desfa");
      __publicField(this, "opId");
      __publicField(this, "refs", {});
      __publicField(this, "P");
      __publicField(this, "U");
      __publicField(this, "F");
      __publicField(this, "tipusOp", "");
      /** 4.2 (4.7: per tipus): fotos actives de cada persona tocada abans de l'operació (per al límit de MAX_FOTOS_TIPUS). */
      __publicField(this, "fotosAbans", /* @__PURE__ */ new Map());
      this.opId = `o${rev}`;
      this.P = E.taula("Persones");
      this.U = E.taula("Unions");
      this.F = E.taula("Fills");
    }
    get arbre() {
      return this.pet.arbre;
    }
    log(entitat, id, camp, antic, nou) {
      this.canvis.push({
        id: "",
        op: this.opId,
        rev: this.rev,
        data_hora: this.ara.toISOString(),
        usuari: this.acces.nom,
        arbre: this.arbre,
        entitat,
        id_entitat: id,
        camp,
        valor_antic: antic,
        valor_nou: nou,
        estat: "aplicada",
        tipus: this.tipusOp
      });
    }
    // ── Cerca ───────────────────────────────────────────────────────────────
    resol(id, que) {
      if (typeof id !== "string" || !id) throw err("peticio", `Falta ${que}.`);
      if (id.startsWith("$")) {
        const r = this.refs[id.slice(1)];
        if (!r) throw err("peticio", `«${id}» no fa referència a res creat abans en aquesta petició.`);
        return r;
      }
      return id;
    }
    fila(T, id) {
      return T.troba((i) => T.txt(i, "arbre") === this.arbre && T.txt(i, "id") === id);
    }
    viva(T, id, que) {
      const i = this.fila(T, id);
      const nom = que === "persona" ? "persona" : "unió";
      if (i < 0) throw err("validacio", `No hi ha cap ${nom} «${id}» a l'arbre.`);
      if (T.bool(i, "eliminada")) throw err("validacio", `La ${nom} «${id}» està eliminada.`);
      return i;
    }
    nom(id) {
      const i = this.fila(this.P, id);
      if (i < 0) return id;
      const n2 = [this.P.txt(i, "noms"), this.P.txt(i, "cognom1")].filter(Boolean).join(" ");
      return n2 ? `${n2} (${id})` : id;
    }
    parella(u) {
      return [this.U.txt(u, "parella1"), this.U.txt(u, "parella2")].filter(Boolean);
    }
    filaFill(unio, fill) {
      const F = this.F;
      return F.troba((i) => F.txt(i, "arbre") === this.arbre && F.txt(i, "unio") === unio && F.txt(i, "fill") === fill);
    }
    fillsDe(unio) {
      const F = this.F;
      const out = [];
      for (let i = 0; i < F.files.length; i++) if (F.txt(i, "arbre") === this.arbre && F.txt(i, "unio") === unio && !F.bool(i, "eliminada")) out.push(F.txt(i, "fill"));
      return out;
    }
    /** Descendents (actius) d'una persona. */
    descendents(p) {
      const U = this.U;
      const vist = /* @__PURE__ */ new Set();
      const cua = [p];
      while (cua.length) {
        const x = cua.pop();
        for (let u = 0; u < U.files.length; u++) {
          if (U.txt(u, "arbre") !== this.arbre || U.bool(u, "eliminada") || !this.parella(u).includes(x)) continue;
          for (const f of this.fillsDe(U.txt(u, "id"))) if (!vist.has(f)) vist.add(f), cua.push(f);
        }
      }
      return vist;
    }
    // ── Escriptura amb registre ─────────────────────────────────────────────
    /** Posa un camp (amb les columnes derivades de les dates) i el registra si canvia. */
    posa(T, i, entitat, id, camp, valor) {
      const antic = str(T.files[i][T.col(camp)]);
      if (antic === str(valor)) return;
      T.posa(i, camp, valor);
      const pref = camp === "data" ? "data" : camp.endsWith("_data") ? camp.slice(0, -5) : null;
      if (pref && (T.tab === "Persones" || T.tab === "Unions")) {
        const [, any, ordre, precisio, qual] = dateCells(valor ? String(valor) : void 0);
        for (const [c, v] of [[`${pref}_any`, any], [`${pref}_ordre`, ordre], [`${pref}_precisio`, precisio], [`${pref}_qual`, qual]])
          if (T.te(c)) T.posa(i, c, v);
      }
      this.log(entitat, id, camp, antic, str(valor));
    }
    text(v, camp) {
      if (v === null || v === void 0) return null;
      if (typeof v !== "string") throw err("validacio", `«${camp}» ha de ser text.`);
      const s = v.trim().replace(/\r\n?/g, "\n");
      if (s.length > MAX_TEXT) throw err("validacio", `«${camp}» és massa llarg (màxim ${MAX_TEXT} caràcters).`);
      if (s.startsWith("=")) throw err("validacio", `«${camp}» no pot començar amb «=» (el full ho prendria per una fórmula).`);
      if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s)) throw err("validacio", `«${camp}» té caràcters de control.`);
      return s || null;
    }
    campsPersona(camps) {
      if (camps === void 0) return {};
      if (!camps || typeof camps !== "object") throw err("peticio", "Falten els camps.");
      const out = {};
      for (const [k, v] of Object.entries(camps)) {
        if (!CAMPS_PERSONA.includes(k)) throw err("peticio", `Persones no té el camp editable «${k}».`);
        if (k === "difunt") {
          if (typeof v !== "boolean") throw err("validacio", "«difunt» ha de ser cert o fals.");
          out[k] = v;
        } else if (k === "sexe") {
          const s = String(v != null ? v : "").trim().toUpperCase() || "U";
          if (!["M", "F", "U"].includes(s)) throw err("validacio", "El sexe ha de ser M, F o U (desconegut).");
          out[k] = s;
        } else if (k === "professio") {
          const t2 = this.text(v, "professió");
          out[k] = t2 ? t2.split(/[;\n]/).map((x) => x.trim()).filter(Boolean).join("; ") || null : null;
        } else out[k] = this.text(v, k === "mort_causa" ? "causa de la mort" : k);
        if (k.endsWith("_data") && out[k]) this.avisos.push(...avisosData(String(out[k]), k, this.ara));
        if (k.endsWith("_lloc") && out[k]) this.comprovaLloc(String(out[k]));
      }
      return out;
    }
    campsUnio(camps) {
      var _a;
      if (camps === void 0) return {};
      if (!camps || typeof camps !== "object") throw err("peticio", "Falten els camps.");
      const out = {};
      for (const [k, v] of Object.entries(camps)) {
        if (!CAMPS_UNIO.includes(k)) throw err("peticio", `Unions no té el camp editable «${k}».`);
        if (k === "divorci") {
          if (typeof v !== "boolean") throw err("validacio", "«divorci» ha de ser cert o fals.");
          out[k] = v;
          continue;
        }
        out[k] = this.text(v, k === "div_data" ? "data del divorci" : k === "div_lloc" ? "lloc del divorci" : k);
        if (k === "tipus" && !TIPUS_UNIO.includes(String((_a = out[k]) != null ? _a : ""))) throw err("validacio", `El tipus d'unió ha de ser ${TIPUS_UNIO.join(", ")}.`);
        if ((k === "data" || k === "div_data") && out[k]) this.avisos.push(...avisosData(String(out[k]), k === "data" ? k : "data del divorci", this.ara));
        if ((k === "lloc" || k === "div_lloc") && out[k]) this.comprovaLloc(String(out[k]));
      }
      return out;
    }
    comprovaLloc(nom) {
      const L = this.E.taula("Llocs");
      if (L.troba((i) => L.txt(i, "arbre") === this.arbre && L.txt(i, "nom") === nom && !L.bool(i, "eliminada")) < 0) this.avisos.push(`El lloc «${nom}» no és a la pestanya Llocs.`);
    }
    nouId(T, prefix) {
      let max = 0;
      for (let i = 0; i < T.files.length; i++) {
        if (T.txt(i, "arbre") !== this.arbre) continue;
        const m = T.txt(i, "id").match(new RegExp(`^${prefix}(\\d+)$`));
        if (m) max = Math.max(max, Number(m[1]));
      }
      return `${prefix}${max + 1}`;
    }
    idNou(T, op2, prefix, que) {
      if (op2.nou !== void 0 && (typeof op2.nou !== "string" || !/^[A-Za-z0-9_]{1,20}$/.test(op2.nou))) throw err("peticio", "«nou» ha de ser un nom curt (lletres, xifres, _).");
      if (op2.nou && this.refs[op2.nou]) throw err("peticio", `«${op2.nou}» ja s'ha fet servir en aquesta petició.`);
      let id;
      if (op2.id !== void 0) {
        if (typeof op2.id !== "string" || !ID_VALID.test(op2.id)) throw err("validacio", "L'id només pot tenir lletres, xifres, «_» i «-» (màxim 40).");
        if (this.fila(T, op2.id) >= 0) throw err("validacio", `Ja hi ha ${que} amb l'id «${op2.id}» (encara que estigui eliminada, els ids no es reaprofiten).`);
        id = op2.id;
      } else id = this.nouId(T, prefix);
      if (op2.nou) this.refs[op2.nou] = id;
      this.ids[op2.nou || id] = id;
      return id;
    }
    // ── Operacions ──────────────────────────────────────────────────────────
    aplica(op2) {
      var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
      this.tipusOp = op2.tipus;
      const { P, U, F } = this;
      switch (op2.tipus) {
        case "editaPersona": {
          const id = this.resol(op2.id, "l'id de la persona");
          const i = this.viva(P, id, "persona");
          this.nomesCanonica(id, "Les seves dades");
          for (const [k, v] of Object.entries(this.campsPersona(op2.camps))) this.posa(P, i, "persona", id, k, v);
          this.afectats.add(id);
          return;
        }
        case "editaUnio": {
          const id = this.resol(op2.id, "l'id de la unió");
          const i = this.viva(U, id, "unio");
          for (const [k, v] of Object.entries(this.campsUnio(op2.camps))) this.posa(U, i, "unio", id, k, v);
          this.avisDivorci(i);
          this.parella(i).forEach((p) => this.afectats.add(p));
          return;
        }
        case "creaPersona": {
          const camps = this.campsPersona((_a = op2.camps) != null ? _a : {});
          const id = this.idNou(P, op2, "P", "una persona");
          const fila = __spreadValues({ arbre: this.arbre, id, sexe: "U", difunt: false, eliminada: false }, camps);
          for (const d of ["naix", "mort"]) {
            const v = fila[`${d}_data`];
            if (v) {
              const [, any, ordre, precisio, qual] = dateCells(String(v));
              Object.assign(fila, { [`${d}_any`]: any, [`${d}_ordre`]: ordre, [`${d}_precisio`]: precisio, [`${d}_qual`]: qual });
            }
          }
          P.afegeix(fila);
          this.log("persona", id, CAMP_FILA, "", JSON.stringify(Object.fromEntries(Object.entries(__spreadValues({ sexe: fila.sexe }, camps)).filter(([, v]) => v !== null && v !== "" && v !== false))));
          this.afectats.add(id);
          return;
        }
        case "creaUnio": {
          const camps = this.campsUnio(op2.camps);
          const parella = ((_b = op2.parella) != null ? _b : []).map((p, k) => this.resol(p, `la parella ${k + 1}`));
          if (!Array.isArray((_c = op2.parella) != null ? _c : []) || parella.length > 2) throw err("validacio", "Una unió té com a molt dues persones.");
          if (parella.length === 2 && parella[0] === parella[1]) throw err("validacio", "Una persona no pot formar parella amb ella mateixa.");
          parella.forEach((p) => this.viva(P, p, "persona"));
          if (parella.length === 2) {
            const ja = U.troba((u) => U.txt(u, "arbre") === this.arbre && !U.bool(u, "eliminada") && parella.every((p) => this.parella(u).includes(p)));
            if (ja >= 0) this.avisos.push(`Ja hi ha una unió entre ${this.nom(parella[0])} i ${this.nom(parella[1])} (${U.txt(ja, "id")}).`);
          }
          const id = this.idNou(U, op2, "U", "una unió");
          const fila = __spreadValues({ arbre: this.arbre, id, parella1: (_d = parella[0]) != null ? _d : null, parella2: (_e = parella[1]) != null ? _e : null, tipus: "desconegut", eliminada: false }, camps);
          if (fila.data) {
            const [, any, ordre, precisio, qual] = dateCells(String(fila.data));
            Object.assign(fila, { data_any: any, data_ordre: ordre, data_precisio: precisio, data_qual: qual });
          }
          U.afegeix(fila);
          this.avisDivorci(U.files.length - 1);
          this.log("unio", id, CAMP_FILA, "", JSON.stringify(Object.fromEntries(Object.entries(__spreadValues({ parella1: fila.parella1, parella2: fila.parella2, tipus: fila.tipus }, camps)).filter(([, v]) => v !== null && v !== ""))));
          parella.forEach((p) => this.afectats.add(p));
          return;
        }
        case "afegeixFill": {
          const unio = this.resol(op2.unio, "la unió");
          const fill = this.resol(op2.fill, "el fill");
          const u = this.viva(U, unio, "unio");
          this.viva(P, fill, "persona");
          const pares = this.parella(u);
          if (pares.includes(fill)) throw err("validacio", `${this.nom(fill)} no pot ser fill i pare o mare de la mateixa unió.`);
          const desc = this.descendents(fill);
          for (const p of pares)
            if (desc.has(p)) throw err("validacio", `${this.nom(fill)} no pot ser fill de ${this.nom(p)}: ${this.nom(p)} ja és descendent seu.`);
          const ja = this.filaFill(unio, fill);
          if (ja >= 0 && !F.bool(ja, "eliminada")) throw err("validacio", `${this.nom(fill)} ja és fill d'aquesta unió.`);
          const altres = F.troba((i) => F.txt(i, "arbre") === this.arbre && F.txt(i, "fill") === fill && !F.bool(i, "eliminada") && F.txt(i, "unio") !== unio && this.unioActiva(F.txt(i, "unio")));
          if (altres >= 0) this.avisos.push(`${this.nom(fill)} ja era fill d'una altra unió (${F.txt(altres, "unio")}).`);
          if (op2.ordre !== void 0 && (typeof op2.ordre !== "number" || !Number.isFinite(op2.ordre))) throw err("validacio", "L'ordre ha de ser un número.");
          if (ja >= 0) {
            this.posa(F, ja, "fill", `${unio}>${fill}`, "eliminada", false);
            if (op2.ordre !== void 0) this.posa(F, ja, "fill", `${unio}>${fill}`, "ordre", op2.ordre);
          } else {
            let max = 0;
            for (let i = 0; i < F.files.length; i++) if (F.txt(i, "arbre") === this.arbre && F.txt(i, "unio") === unio) max = Math.max(max, Number(F.txt(i, "ordre")) || 0);
            const ordre = (_f = op2.ordre) != null ? _f : max + 1;
            F.afegeix({ arbre: this.arbre, unio, ordre, fill, relacio: "biològic", eliminada: false });
            this.log("fill", `${unio}>${fill}`, CAMP_FILA, "", JSON.stringify({ ordre, relacio: "biològic" }));
          }
          [fill, ...pares].forEach((p) => this.afectats.add(p));
          return;
        }
        case "treuFill": {
          const unio = this.resol(op2.unio, "la unió");
          const fill = this.resol(op2.fill, "el fill");
          const i = this.filaFill(unio, fill);
          if (i < 0 || F.bool(i, "eliminada")) throw err("validacio", `${this.nom(fill)} no és fill de la unió «${unio}».`);
          this.posa(F, i, "fill", `${unio}>${fill}`, "eliminada", true);
          return;
        }
        case "posaParella": {
          const unio = this.resol(op2.unio, "la unió");
          const p = this.resol(op2.persona, "la persona");
          const u = this.viva(U, unio, "unio");
          this.viva(P, p, "persona");
          const ara = this.parella(u);
          if (ara.includes(p)) throw err("validacio", `${this.nom(p)} ja és a la unió «${unio}».`);
          if (ara.length >= 2) throw err("validacio", `La unió «${unio}» ja té dues persones.`);
          const fills = this.fillsDe(unio);
          if (fills.includes(p)) throw err("validacio", `${this.nom(p)} no pot ser pare o mare i fill de la mateixa unió.`);
          for (const f of fills)
            if (f === p || this.descendents(f).has(p)) throw err("validacio", `${this.nom(p)} no pot ser pare o mare de ${this.nom(f)}: ja n'és descendent.`);
          const camp = U.txt(u, "parella1") ? "parella2" : "parella1";
          this.posa(U, u, "unio", unio, camp, p);
          [p, ...fills].forEach((x) => this.afectats.add(x));
          return;
        }
        case "treuParella": {
          const unio = this.resol(op2.unio, "la unió");
          const p = this.resol(op2.persona, "la persona");
          const u = this.viva(U, unio, "unio");
          const camp = U.txt(u, "parella1") === p ? "parella1" : U.txt(u, "parella2") === p ? "parella2" : null;
          if (!camp) throw err("validacio", `${this.nom(p)} no és a la unió «${unio}».`);
          this.posa(U, u, "unio", unio, camp, null);
          return;
        }
        case "elimina":
        case "recupera": {
          if (!["persona", "unio", "foto", "adreca", "nota"].includes(op2.entitat)) throw err("peticio", "Només es poden eliminar persones, unions, fotos, adreces o notes.");
          const T = op2.entitat === "persona" ? P : op2.entitat === "unio" ? U : op2.entitat === "foto" ? this.Fo : this.llista(op2.entitat);
          const id = this.resol(op2.id, "l'id");
          const i = this.fila(T, id);
          const nom = { persona: "persona", unio: "unió", foto: "foto", adreca: "adreça", nota: "nota" }[op2.entitat];
          if (i < 0) throw err("validacio", `No hi ha cap ${nom} «${id}» a l'arbre.`);
          const eliminada2 = T.bool(i, "eliminada");
          if (op2.tipus === "elimina" && eliminada2) throw err("validacio", `La ${nom} «${id}» ja està eliminada.`);
          if (op2.tipus === "recupera" && !eliminada2) throw err("validacio", `La ${nom} «${id}» no està eliminada.`);
          if (op2.tipus === "elimina" && op2.entitat === "persona") {
            let parelles = 0;
            for (let u = 0; u < U.files.length; u++) if (U.txt(u, "arbre") === this.arbre && !U.bool(u, "eliminada") && this.parella(u).includes(id)) parelles++;
            const fill = F.troba((k) => F.txt(k, "arbre") === this.arbre && F.txt(k, "fill") === id && !F.bool(k, "eliminada")) >= 0;
            if (parelles || fill) this.avisos.push(`${this.nom(id)} desapareix de ${parelles} ${parelles === 1 ? "unió" : "unions"} com a parella${fill ? " i de la llista de fills dels seus pares" : ""}.`);
          }
          if (op2.entitat === "foto") {
            this.nomesCanonica(T.txt(i, "persona"), "Les seves fotos");
            this.abansFotos(T.txt(i, "persona"));
          }
          if (op2.entitat === "adreca" || op2.entitat === "nota") this.nomesCanonica(T.txt(i, "persona"), op2.entitat === "adreca" ? "Les seves adreces" : "Les seves notes");
          this.posa(T, i, op2.entitat, id, "eliminada", op2.tipus === "elimina");
          return;
        }
        case "comparteix":
          return this.comparteix(op2);
        case "fixaPosicio": {
          const id = this.resol(op2.id, "l'id");
          if (op2.element !== "persona" && op2.element !== "unio") throw err("peticio", "L'element ha de ser persona o unio.");
          if (typeof op2.disposicio !== "string" || !ID_VALID.test(op2.disposicio)) throw err("peticio", "Falta la disposició.");
          if (![op2.x, op2.y].every((v) => typeof v === "number" && Number.isFinite(v))) throw err("validacio", "Les coordenades han de ser números.");
          this.viva(op2.element === "persona" ? P : U, id, op2.element);
          const S = this.E.taula("Posicions");
          const k = `${op2.disposicio}/${op2.element}/${id}`;
          const fixada = (_g = op2.fixada) != null ? _g : true;
          const i = S.troba((r) => S.txt(r, "arbre") === this.arbre && S.txt(r, "disposicio") === op2.disposicio && S.txt(r, "element") === op2.element && S.txt(r, "id") === id);
          if (i >= 0) {
            this.posa(S, i, "posicio", k, "x", op2.x);
            this.posa(S, i, "posicio", k, "y", op2.y);
            this.posa(S, i, "posicio", k, "fixada", fixada);
            if (S.bool(i, "eliminada")) this.posa(S, i, "posicio", k, "eliminada", false);
          } else {
            S.afegeix({ arbre: this.arbre, disposicio: op2.disposicio, element: op2.element, id, x: op2.x, y: op2.y, fixada, eliminada: false });
            this.log("posicio", k, CAMP_FILA, "", JSON.stringify({ x: op2.x, y: op2.y, fixada }));
          }
          return;
        }
        case "desaDecisions": {
          if (typeof op2.valor !== "string" || op2.valor.length > MAX_DECISIONS) throw err("validacio", "Les decisions han de ser un text JSON (màxim 45.000 caràcters).");
          let d;
          try {
            d = JSON.parse(op2.valor);
          } catch (e) {
            throw err("validacio", "Les decisions no són un JSON vàlid.");
          }
          if (!d || typeof d.versio !== "string" || !Array.isArray(d.girades) || !d.costats || typeof d.costats !== "object")
            throw err("validacio", "Les decisions han de tenir versio, girades i costats.");
          const C = this.E.taula("Config");
          const k = `motor.${this.arbre}.decisions`;
          const i = C.troba((r) => C.txt(r, "clau") === k);
          if (i >= 0) this.posa(C, i, "config", k, "valor", op2.valor);
          else {
            C.afegeix({ clau: k, valor: op2.valor, descripcio: "Decisions de l'optimitzador del mapa (les desa el visor)" });
            this.log("config", k, CAMP_FILA, "", op2.valor);
          }
          return;
        }
        case "creaLloc": {
          const local = this.text(op2.nom_local, "nom del lloc");
          const ambit = this.text((_h = op2.ambit) != null ? _h : null, "comarca o província");
          const pais = this.text((_i = op2.pais) != null ? _i : null, "país");
          if (!local) throw err("validacio", "Un lloc nou necessita com a mínim el nom.");
          if (/[\n;(),]/.test(local) || /[\n;()]/.test(`${ambit != null ? ambit : ""}${pais != null ? pais : ""}`) || /,/.test(ambit != null ? ambit : "") || /,/.test(pais != null ? pais : ""))
            throw err("validacio", "El nom d'un lloc no pot tenir salts de línia, «;», comes ni parèntesis (la comarca i el país van als seus camps).");
          const nom = nomLloc(local, ambit != null ? ambit : "", pais != null ? pais : "");
          const L = this.E.taula("Llocs");
          L.col("eliminada");
          const i = this.filaLloc(nom);
          if (i < 0) {
            L.afegeix(__spreadProps(__spreadValues({ arbre: this.arbre, nom, nom_local: local, comarca_o_provincia: ambit }, pais ? { pais } : {}), { eliminada: false }));
            this.log("lloc", nom, CAMP_FILA, "", JSON.stringify(__spreadValues(__spreadValues({ nom_local: local }, ambit ? { comarca_o_provincia: ambit } : {}), pais ? { pais } : {})));
          } else if (L.bool(i, "eliminada")) this.posa(L, i, "lloc", nom, "eliminada", false);
          else this.avisos.push(`El lloc «${nom}» ja era a la pestanya Llocs.`);
          return;
        }
        case "editaLloc":
          return this.editaLloc(op2.nom, op2.camps);
        case "fusionaLlocs":
          return this.fusionaLlocs(op2.queda, op2.elimina);
        case "pujaFoto": {
          const persona = this.resol(op2.persona, "la persona de la foto");
          this.viva(P, persona, "persona");
          this.nomesCanonica(persona, "Les seves fotos");
          const Fo = this.Fo;
          if (typeof op2.imatge !== "string" || !/^\/9j\/[A-Za-z0-9+/]+=*$/.test(op2.imatge)) throw err("validacio", "La foto ha d'arribar com a JPEG en base64.");
          if (op2.imatge.length > MAX_FOTO_B64) throw err("validacio", "La foto és massa gran (el navegador l'havia de reduir a 1.600 px).");
          const mini = this.miniatura(op2.miniatura);
          const v = this.miniV(op2.mini_v);
          const retall = this.retall(op2.retall);
          if (![op2.amplada, op2.alcada].every((x) => typeof x === "number" && Number.isInteger(x) && x > 0 && x <= 1e4)) throw err("validacio", "Falten les mides de la foto.");
          const peu = this.text(op2.peu, "peu de foto");
          const data2 = this.text(op2.data, "data de la foto");
          if (data2) this.avisos.push(...avisosData(data2, "data de la foto", this.ara));
          if (op2.format !== void 0 && !TIPUS_FOTO.includes(op2.format)) throw err("validacio", "El tipus de foto ha de ser «carnet» o «cos».");
          const quan = this.quan(op2.quan);
          this.abansFotos(persona);
          const ja = this.fotosDe(persona);
          const format = (_j = op2.format) != null ? _j : tipusFoto("", op2.amplada, op2.alcada);
          const principal = (_k = op2.principal) != null ? _k : format === "carnet" && !ja.some((k) => Fo.bool(k, "principal"));
          if (principal) {
            for (const k of ja) if (Fo.bool(k, "principal")) this.posa(Fo, k, "foto", Fo.txt(k, "id"), "principal", false);
          }
          const id = this.idNou(Fo, op2, "F", "una foto");
          const nom = typeof op2.nom === "string" ? op2.nom.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 60) : "";
          const fitxer = this.serveis.desaImatge ? this.serveis.desaImatge(op2.imatge, `${this.arbre} ${persona} ${id}${nom ? ` ${nom}` : ""}.jpg`) : "";
          const fila = __spreadValues(__spreadValues({
            arbre: this.arbre,
            id,
            persona,
            fitxer: fitxer || null,
            principal,
            peu,
            data: data2,
            pujada_per: this.acces.nom,
            pujada_el: this.ara.toISOString(),
            amplada: op2.amplada,
            alcada: op2.alcada,
            retall,
            mini_v: v,
            miniatura: mini,
            eliminada: false
          }, Fo.te("tipus") ? { tipus: format } : {}), quan && Fo.te("quan") ? { quan } : {});
          if (quan && !Fo.te("quan")) throw err("config", "Fotos: falta la columna «quan». Executa preparaFull a l'Apps Script.");
          Fo.afegeix(fila);
          this.log("foto", id, CAMP_FILA, "", JSON.stringify(Object.fromEntries(Object.entries({ persona, fitxer, principal, peu, data: data2, tipus: Fo.te("tipus") ? format : null, quan }).filter(([, x]) => x !== null && x !== "" && x !== false))));
          return;
        }
        case "editaFoto": {
          const id = this.resol(op2.id, "l'id de la foto");
          const Fo = this.Fo;
          const i = this.fila(Fo, id);
          if (i < 0) throw err("validacio", `No hi ha cap foto «${id}» a l'arbre.`);
          if (Fo.bool(i, "eliminada")) throw err("validacio", `La foto «${id}» està eliminada.`);
          this.nomesCanonica(Fo.txt(i, "persona"), "Les seves fotos");
          this.abansFotos(Fo.txt(i, "persona"));
          const c = this.campsFoto(op2.camps);
          if ("miniatura" in c !== "mini_v" in c) throw err("validacio", "Una miniatura nova necessita la seva versió (mini_v).");
          if (c.principal === true) {
            for (const k of this.fotosDe(Fo.txt(i, "persona"))) if (k !== i && Fo.bool(k, "principal")) this.posa(Fo, k, "foto", Fo.txt(k, "id"), "principal", false);
          }
          for (const [k, v] of Object.entries(c)) this.posa(Fo, i, "foto", id, k, v);
          return;
        }
        case "creaAdreca":
        case "creaNota": {
          const ent = op2.tipus === "creaAdreca" ? "adreca" : "nota";
          const persona = this.resol(op2.persona, "la persona");
          const ip = this.viva(P, persona, "persona");
          this.nomesCanonica(persona, ent === "adreca" ? "Les seves adreces" : "Les seves notes");
          const T = this.llista(ent);
          const camps = ent === "adreca" ? this.campsAdreca(op2.camps, ip) : this.campsNota(op2.camps);
          if (!Object.values(camps).some((v) => v !== null && v !== "")) throw err("validacio", ent === "adreca" ? "Una adreça nova necessita alguna dada (el lloc, el carrer o les dates)." : "Una nota nova necessita el text (o el títol).");
          const id = this.idNou(T, op2, ent === "adreca" ? "A" : "N", ent === "adreca" ? "una adreça" : "una nota");
          let max = 0;
          for (let k = 0; k < T.files.length; k++) if (T.txt(k, "arbre") === this.arbre && T.txt(k, "persona") === persona) max = Math.max(max, Number(T.txt(k, "ordre")) || 0);
          T.afegeix(__spreadProps(__spreadValues({ arbre: this.arbre, id, persona, ordre: max + 1 }, camps), { eliminada: false }));
          this.log(ent, id, CAMP_FILA, "", JSON.stringify(Object.fromEntries(Object.entries(__spreadValues({ persona, ordre: max + 1 }, camps)).filter(([, v]) => v !== null && v !== ""))));
          return;
        }
        case "editaAdreca":
        case "editaNota": {
          const ent = op2.tipus === "editaAdreca" ? "adreca" : "nota";
          const T = this.llista(ent);
          const id = this.resol(op2.id, ent === "adreca" ? "l'id de l'adreça" : "l'id de la nota");
          const i = this.fila(T, id);
          const nom = ent === "adreca" ? "adreça" : "nota";
          if (i < 0) throw err("validacio", `No hi ha cap ${nom} «${id}» a l'arbre.`);
          if (T.bool(i, "eliminada")) throw err("validacio", `L'${nom} «${id}» està eliminada.`.replace("L'nota", "La nota"));
          const persona = T.txt(i, "persona");
          this.nomesCanonica(persona, ent === "adreca" ? "Les seves adreces" : "Les seves notes");
          const camps = ent === "adreca" ? this.campsAdreca(op2.camps, this.fila(P, persona), i) : this.campsNota(op2.camps);
          for (const [k, v] of Object.entries(camps)) this.posa(T, i, ent, id, k, v);
          const cols = ent === "adreca" ? CAMPS_ADRECA : CAMPS_NOTA;
          if (!cols.some((c) => T.txt(i, c))) throw err("validacio", ent === "adreca" ? "L'adreça quedaria buida: per treure-la, elimina-la." : "La nota quedaria buida: per treure-la, elimina-la.");
          return;
        }
        case "desfes":
          throw err("peticio", "Desfer ha d'anar sol a la petició.");
      }
    }
    // ── Adreces i notes (4.7) ───────────────────────────────────────────────
    llista(ent) {
      const T = this.E.taula(ent === "adreca" ? "Adreces" : "Notes");
      T.col("eliminada");
      return T;
    }
    /** Camps d'una adreça; `ip`: fila de la persona (per als avisos de dates); `ia`: fila de l'adreça si ja existeix. */
    campsAdreca(camps, ip, ia = -1) {
      if (!camps || typeof camps !== "object") throw err("peticio", "Falten els camps de l'adreça.");
      const out = {};
      const noms = { lloc: "lloc", carrer: "carrer i número", des_de: "des de", fins_a: "fins a", nota: "nota de l'adreça" };
      for (const [k, v] of Object.entries(camps)) {
        if (!CAMPS_ADRECA.includes(k)) throw err("peticio", `Adreces no té el camp editable «${k}».`);
        out[k] = this.text(v, noms[k]);
        if ((k === "des_de" || k === "fins_a") && out[k]) this.avisos.push(...avisosData(String(out[k]), `Adreça, ${noms[k]}`, this.ara));
        if (k === "lloc" && out[k]) this.comprovaLloc(String(out[k]));
      }
      const T = ia >= 0 ? this.llista("adreca") : null;
      const val = (k) => {
        var _a;
        return k in out ? String((_a = out[k]) != null ? _a : "") : T ? T.txt(ia, k) : "";
      };
      const des = parseDate(val("des_de")).year, fins = parseDate(val("fins_a")).year;
      if (des !== void 0 && fins !== void 0 && fins < des) this.avisos.push(`Adreça: «fins a» (${fins}) és abans de «des de» (${des}).`);
      if (ip >= 0) {
        const naix = parseDate(this.P.txt(ip, "naix_data")).year, mort = parseDate(this.P.txt(ip, "mort_data")).year;
        const nom = this.nom(this.P.txt(ip, "id"));
        if (naix !== void 0 && (des !== void 0 && des < naix || fins !== void 0 && fins < naix)) this.avisos.push(`Adreça de ${nom}: hi viu abans de néixer (${naix}).`);
        if (mort !== void 0 && des !== void 0 && des > mort) this.avisos.push(`Adreça de ${nom}: hi va a viure després de morir (${mort}).`);
      }
      return out;
    }
    campsNota(camps) {
      if (!camps || typeof camps !== "object") throw err("peticio", "Falten els camps de la nota.");
      const out = {};
      for (const [k, v] of Object.entries(camps)) {
        if (!CAMPS_NOTA.includes(k)) throw err("peticio", `Notes no té el camp editable «${k}».`);
        out[k] = this.text(v, k === "titol" ? "títol de la nota" : "nota");
        if (k === "titol" && out[k] && String(out[k]).includes("\n")) throw err("validacio", "El títol de la nota ha de ser d'una sola línia.");
      }
      return out;
    }
    // ── Persones compartides (3.5) ──────────────────────────────────────────
    get Co() {
      const T = this.E.taula("Compartides");
      T.col("eliminada");
      return T;
    }
    membres() {
      let T;
      try {
        T = this.E.taula("Compartides");
      } catch (e) {
        return [];
      }
      return llegeixMembres([T.cap, ...T.files]);
    }
    nomArbre(id) {
      const C = this.E.taula("Config");
      const i = C.troba((r) => C.txt(r, "clau") === `arbre.${id}.nom`);
      return i >= 0 && C.txt(i, "valor") || id;
    }
    /** Les dades d'una persona compartida només es canvien a la seva fitxa canònica. */
    nomesCanonica(persona, que) {
      const c = canonicaForana(this.membres(), this.arbre, persona);
      if (c) throw err("validacio", `${this.nom(persona)} també és a l'arbre «${this.nomArbre(c.arbre)}». ${que} s'editen només allà (a la seva fitxa principal) i es veuen a tots dos arbres.`);
    }
    comparteix(op2) {
      var _a, _b;
      const persona = this.resol(op2.persona, "la persona");
      this.viva(this.P, persona, "persona");
      if (typeof op2.arbre !== "string" || !op2.arbre || typeof op2.id !== "string" || !ID_VALID.test(op2.id)) throw err("peticio", "Falta l'arbre o la persona de l'altre arbre.");
      if (op2.arbre === this.arbre) throw err("validacio", "Per enllaçar dues fitxes del mateix arbre fes servir «Ja és a l’arbre».");
      if (!this.acces.arbres.includes(op2.arbre)) throw err("permis", `Aquest codi no dona accés a l'arbre «${op2.arbre}».`);
      const P = this.P;
      const C = this.E.taula("Config");
      const teArbre = C.troba((r) => C.txt(r, "clau") === `arbre.${op2.arbre}.arrel`) >= 0;
      if (teArbre) {
        const j = P.troba((i) => P.txt(i, "arbre") === op2.arbre && P.txt(i, "id") === op2.id);
        if (j < 0) throw err("validacio", `No hi ha cap persona «${op2.id}» a l'arbre «${this.nomArbre(op2.arbre)}».`);
        if (P.bool(j, "eliminada")) throw err("validacio", `La persona «${op2.id}» de l'arbre «${this.nomArbre(op2.arbre)}» està eliminada.`);
      }
      const ms = this.membres();
      if (grupDe(ms, this.arbre, persona).length) throw err("validacio", `${this.nom(persona)} ja està enllaçada amb una persona d'un altre arbre.`);
      const grup = grupDe(ms, op2.arbre, op2.id);
      if (grup.some((m) => m.arbre === this.arbre)) throw err("validacio", `Aquesta persona de l'arbre «${this.nomArbre(op2.arbre)}» ja està enllaçada amb una altra d'aquest arbre.`);
      const Co = this.Co;
      const vell = Co.troba((r) => Co.txt(r, "arbre") === op2.arbre && Co.txt(r, "id_persona") === op2.id && Co.bool(r, "canonica"));
      const global = (_b = (_a = grup[0]) == null ? void 0 : _a.global) != null ? _b : vell >= 0 ? Co.txt(vell, "id_global") : this.nouGlobal(op2.arbre, op2.id);
      const fila = (arbre, id, canonica) => {
        const i = Co.troba((r) => Co.txt(r, "id_global") === global && Co.txt(r, "arbre") === arbre && Co.txt(r, "id_persona") === id);
        const k = `${global}/${arbre}/${id}`;
        if (i >= 0) {
          this.posa(Co, i, "compartida", k, "eliminada", false);
          this.posa(Co, i, "compartida", k, "canonica", canonica);
        } else {
          Co.afegeix({ id_global: global, arbre, id_persona: id, canonica, eliminada: false });
          this.log("compartida", k, CAMP_FILA, "", JSON.stringify({ canonica }));
        }
      };
      if (!grup.length) fila(op2.arbre, op2.id, true);
      fila(this.arbre, persona, false);
      this.afectats.add(persona);
    }
    nouGlobal(arbre, id) {
      const Co = this.Co;
      let g = `${arbre}-${id}`;
      for (let n2 = 2; Co.troba((r) => Co.txt(r, "id_global") === g) >= 0; n2++) g = `${arbre}-${id}-${n2}`;
      return g;
    }
    // ── Fotos (3.4) ─────────────────────────────────────────────────────────
    get Fo() {
      const T = this.E.taula("Fotos");
      T.col("eliminada");
      return T;
    }
    abansFotos(persona) {
      if (!this.fotosAbans.has(persona)) this.fotosAbans.set(persona, this.comptaFotos(persona));
    }
    tipusDe(k) {
      const Fo = this.Fo;
      return tipusFoto(Fo.txt(k, "tipus"), Number(Fo.txt(k, "amplada")) || 0, Number(Fo.txt(k, "alcada")) || 0);
    }
    comptaFotos(persona) {
      const n2 = { carnet: 0, cos: 0 };
      for (const k of this.fotosDe(persona)) n2[this.tipusDe(k)]++;
      return n2;
    }
    /**
     * Al final de la petició (així «Canvia-la» = pujar la nova i treure la vella, a la mateixa petició, funciona):
     * cap persona no pot quedar amb més de MAX_FOTOS_TIPUS fotos actives d'un tipus (carnet, cos sencer), excepte si ja
     * en tenia més abans i no n'ha guanyat.
     */
    comprovaFotos() {
      for (const [persona, abans] of this.fotosAbans) {
        const ara = this.comptaFotos(persona);
        for (const t2 of TIPUS_FOTO)
          if (ara[t2] > MAX_FOTOS_TIPUS && ara[t2] > abans[t2]) {
            const que = t2 === "carnet" ? "de carnet" : "de cos sencer";
            throw err("validacio", `${this.nom(persona)} ja té ${abans[t2]} ${abans[t2] === 1 ? "foto" : "fotos"} ${que}. Cada persona en pot tenir com a molt ${MAX_FOTOS_TIPUS} ${que} (i ${MAX_FOTOS_TIPUS} de l'altre tipus). Treu-ne una o fes servir «Canvia-la».`);
          }
      }
    }
    /** 4.2: avisa si el divorci és abans de la unió. */
    avisDivorci(u) {
      const U = this.U;
      const d = parseDate(U.txt(u, "data")).year, dv = parseDate(U.txt(u, "div_data")).year;
      if (d !== void 0 && dv !== void 0 && dv < d) this.avisos.push(`El divorci (${dv}) és anterior a la unió (${d}).`);
    }
    /** Files de les fotos actives d'una persona. */
    fotosDe(persona) {
      const Fo = this.Fo;
      const out = [];
      for (let k = 0; k < Fo.files.length; k++) if (Fo.txt(k, "arbre") === this.arbre && Fo.txt(k, "persona") === persona && !Fo.bool(k, "eliminada")) out.push(k);
      return out;
    }
    /** 4.7: edat o any de la foto, text curt («12 anys», «1955», «c. 1960»). */
    quan(v) {
      const t2 = this.text(v != null ? v : null, "edat o any de la foto");
      if (t2 && (t2.length > 40 || t2.includes("\n"))) throw err("validacio", "L'edat o l'any de la foto ha de ser un text curt («12 anys», «1955»).");
      return t2;
    }
    miniatura(v) {
      if (typeof v !== "string" || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(v)) throw err("validacio", "La miniatura ha de ser un JPEG (data:image/jpeg;base64,…).");
      if (v.length > MAX_MINI) throw err("validacio", "La miniatura és massa gran.");
      return v;
    }
    miniV(v) {
      if (typeof v !== "string" || !/^[A-Za-z0-9]{1,16}$/.test(v)) throw err("validacio", "Falta la versió de la miniatura.");
      return v;
    }
    retall(v) {
      if (v === void 0 || v === null || v === "") return null;
      if (typeof v !== "string") throw err("validacio", "El retall ha de ser «x,y,costat».");
      const ns = v.split(",").map(Number);
      if (ns.length !== 3 || ns.some((x) => !Number.isFinite(x) || x < 0 || x > 1.0001)) throw err("validacio", "El retall ha de ser tres fraccions entre 0 i 1: «x,y,costat».");
      return ns.map((x) => Math.round(x * 1e4) / 1e4).join(",");
    }
    campsFoto(camps) {
      if (!camps || typeof camps !== "object") throw err("peticio", "Falten els camps.");
      const out = {};
      for (const [k, v] of Object.entries(camps)) {
        if (!CAMPS_FOTO.includes(k)) throw err("peticio", `Fotos no té el camp editable «${k}».`);
        if (k === "principal") {
          if (typeof v !== "boolean") throw err("validacio", "«principal» ha de ser cert o fals.");
          out[k] = v;
        } else if (k === "miniatura") out[k] = this.miniatura(v);
        else if (k === "mini_v") out[k] = this.miniV(v);
        else if (k === "retall") out[k] = this.retall(v);
        else if (k === "tipus") {
          if (!TIPUS_FOTO.includes(String(v))) throw err("validacio", "El tipus de foto ha de ser «carnet» o «cos».");
          out[k] = String(v);
        } else if (k === "quan") out[k] = this.quan(v);
        else {
          out[k] = this.text(v, k === "peu" ? "peu de foto" : "data de la foto");
          if (k === "data" && out[k]) this.avisos.push(...avisosData(String(out[k]), "data de la foto", this.ara));
        }
      }
      return out;
    }
    // ── Llocs (4.6) ─────────────────────────────────────────────────────────
    get L() {
      const L = this.E.taula("Llocs");
      L.col("eliminada");
      return L;
    }
    llocViu(nom, que = "el lloc") {
      if (typeof nom !== "string" || !nom.trim()) throw err("peticio", `Falta ${que}.`);
      const i = this.filaLloc(nom);
      if (i < 0) throw err("validacio", `No hi ha cap lloc «${nom}» a l'arbre.`);
      if (this.L.bool(i, "eliminada")) throw err("validacio", `El lloc «${nom}» està eliminat.`);
      return i;
    }
    coordenada(v, que) {
      if (v === null || v === void 0 || v === "") return null;
      const x = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
      const max = que === "lat" ? 90 : 180;
      if (!Number.isFinite(x) || Math.abs(x) > max) throw err("validacio", `La ${que === "lat" ? "latitud" : "longitud"} ha de ser un número entre −${max} i ${max}.`);
      return Math.round(x * 1e6) / 1e6;
    }
    /** Canvia les referències a un lloc (totes les files de l'arbre, també les eliminades: si es recuperen, han de quadrar). */
    canviaReferencies(abans, despres) {
      for (const [T, cols, ent] of [[this.P, REFERENCIES_LLOC.Persones, "persona"], [this.U, REFERENCIES_LLOC.Unions, "unio"], [this.adrecesSiN(), REFERENCIES_LLOC.Adreces, "adreca"]]) {
        if (!T) continue;
        for (let i = 0; i < T.files.length; i++) {
          if (T.txt(i, "arbre") !== this.arbre) continue;
          for (const c of cols) if (T.te(c) && T.txt(i, c) === abans) this.posa(T, i, ent, T.txt(i, "id"), c, despres);
        }
      }
    }
    /** 4.7: la pestanya Adreces, si el full ja la té (un full d'abans de preparaFull no). */
    adrecesSiN() {
      try {
        return this.E.taula("Adreces");
      } catch (e) {
        return null;
      }
    }
    editaLloc(nom, camps) {
      var _a, _b, _c;
      const L = this.L;
      const i = this.llocViu(nom);
      if (!camps || typeof camps !== "object") throw err("peticio", "Falten els camps del lloc.");
      const nous = {};
      for (const [k, v] of Object.entries(camps)) {
        if (!CAMPS_LLOC.includes(k)) throw err("peticio", `Llocs no té el camp editable «${k}».`);
        if (k === "lat" || k === "lon") nous[k] = this.coordenada(v, k);
        else if (k === "per_revisar") {
          if (typeof v !== "boolean") throw err("validacio", "«per_revisar» ha de ser cert o fals.");
          nous[k] = v;
        } else nous[k] = this.text(v === null ? null : String(v), k === "nom_local" ? "nom del lloc" : k === "pais" ? "país" : k === "notes" ? "notes" : "comarca o província");
      }
      if ("lat" in nous !== "lon" in nous) throw err("validacio", "La latitud i la longitud van juntes.");
      if ("lat" in nous && nous.lat === null !== (nous.lon === null)) throw err("validacio", "Cal la latitud i la longitud (o cap de les dues).");
      if ("per_revisar" in nous) L.col("per_revisar");
      const local = "nom_local" in nous ? String((_a = nous.nom_local) != null ? _a : "") : L.txt(i, "nom_local") || nom;
      const ambit = "comarca_o_provincia" in nous ? String((_b = nous.comarca_o_provincia) != null ? _b : "") : L.txt(i, "comarca_o_provincia");
      const pais = "pais" in nous ? String((_c = nous.pais) != null ? _c : "") : L.txt(i, "pais");
      if (["nom_local", "comarca_o_provincia", "pais"].some((k) => k in nous)) {
        if (!local) throw err("validacio", "Un lloc necessita com a mínim el nom.");
        if (/[\n;(),]/.test(local) || /[\n;(),]/.test(ambit) || /[\n;(),]/.test(pais))
          throw err("validacio", "El nom d'un lloc no pot tenir salts de línia, «;», comes ni parèntesis (la comarca i el país van als seus camps).");
      }
      let id = nom;
      const nouNom = ["nom_local", "comarca_o_provincia", "pais"].some((k) => k in nous) ? nomLloc(local, ambit, pais) : nom;
      if (nouNom !== nom) {
        const j = this.filaLloc(nouNom);
        if (j >= 0)
          throw err("validacio", L.bool(j, "eliminada") ? `Ja hi ha un lloc eliminat que es diu «${nouNom}»: tria un altre nom.` : `Ja hi ha un lloc «${nouNom}»: si són el mateix, fusiona'ls.`);
        id = nouNom;
        this.posa(L, i, "lloc", id, "nom", nouNom);
        this.canviaReferencies(nom, nouNom);
      }
      for (const [k, v] of Object.entries(nous)) this.posa(L, i, "lloc", id, k, v);
    }
    fusionaLlocs(queda, elimina) {
      const L = this.L;
      const iq = this.llocViu(queda, "el lloc que queda");
      const ie = this.llocViu(elimina, "el lloc que s'elimina");
      if (iq === ie) throw err("validacio", "Per fusionar calen dos llocs diferents.");
      this.canviaReferencies(elimina, queda);
      const te = (k) => L.txt(k, "lat") !== "" && L.txt(k, "lon") !== "";
      if (!te(iq) && te(ie)) {
        this.posa(L, iq, "lloc", queda, "lat", L.files[ie][L.col("lat")]);
        this.posa(L, iq, "lloc", queda, "lon", L.files[ie][L.col("lon")]);
        if (L.te("per_revisar") && L.bool(ie, "per_revisar")) this.posa(L, iq, "lloc", queda, "per_revisar", true);
      }
      this.posa(L, ie, "lloc", elimina, "eliminada", true);
    }
    filaLloc(nom) {
      const L = this.E.taula("Llocs");
      return L.troba((i) => L.txt(i, "arbre") === this.arbre && L.txt(i, "nom") === nom);
    }
    /** Quantes persones i unions actives fan servir un lloc. */
    usosLloc(nom) {
      let n2 = 0;
      for (const [T, cols] of [[this.P, ["naix_lloc", "mort_lloc"]], [this.U, ["lloc", "div_lloc"]], [this.adrecesSiN(), ["lloc"]]])
        if (T) {
          for (let i = 0; i < T.files.length; i++)
            if (T.txt(i, "arbre") === this.arbre && !T.bool(i, "eliminada") && cols.some((c) => T.txt(i, c) === nom)) n2++;
        }
      return n2;
    }
    unioActiva(id) {
      const i = this.fila(this.U, id);
      return i >= 0 && !this.U.bool(i, "eliminada");
    }
    // ── Desfer ──────────────────────────────────────────────────────────────
    desfes(quina) {
      this.tipusOp = "desfes";
      if (typeof quina !== "string" || !quina) throw err("peticio", "Falta quina operació s'ha de desfer.");
      const K = this.E.taula("Canvis");
      const tots = llegeixCanvis(K).filter((f) => f.c.arbre === this.arbre);
      let op2 = quina;
      if (quina === "darrera") {
        const meves = tots.filter((f) => f.c.usuari === this.acces.nom && f.c.estat === "aplicada" && f.c.tipus !== "desfes");
        if (!meves.length) throw err("validacio", "No tens cap operació per desfer.");
        op2 = meves.reduce((a, b2) => b2.c.rev > a.c.rev ? b2 : a).c.op;
      }
      const files = tots.filter((f) => f.c.op === op2);
      if (!files.length) throw err("validacio", `No hi ha cap operació «${op2}» en aquest arbre.`);
      if (files.some((f) => f.c.estat === "desfeta")) throw err("validacio", `L'operació ${op2} ja s'ha desfet.`);
      const rev = files[0].c.rev;
      const posteriors = tots.filter((f) => f.c.rev > rev && f.c.estat === "aplicada");
      this.desfa = op2;
      for (const { c } of files) {
        if (c.entitat !== "foto") continue;
        const { T, i } = this.filaDe(c);
        if (i >= 0) this.abansFotos(T.txt(i, "persona"));
      }
      for (const { c } of [...files].sort((a, b2) => b2.i - a.i)) {
        const mateixa = posteriors.filter((f) => clau(f.c) === clau(c)).map((f) => f.c);
        const conflicte = (detall, cs) => {
          throw err("conflicte", `No es pot desfer ${op2}: ${detall}${cs.length ? ` (${resumCanvis(cs)})` : ""}. Desfés primer els canvis posteriors o corregeix-ho a mà.`, { canvis: cs });
        };
        const { T, i } = this.filaDe(c);
        if (i < 0) conflicte(`no es troba la fila de ${c.entitat} ${c.id_entitat}`, []);
        if (c.camp === CAMP_FILA) {
          const editada = mateixa.filter((x) => x.tipus !== "desfes");
          if (editada.length) conflicte(`${c.entitat} ${c.id_entitat} s'ha modificat després`, editada);
          if (c.entitat === "lloc") {
            const usos = this.usosLloc(c.id_entitat);
            if (usos) conflicte(`el lloc «${c.id_entitat}» ja el fan servir altres fitxes (${usos})`, []);
            T.col("eliminada");
          }
          if (c.entitat === "config") this.posa(T, i, c.entitat, c.id_entitat, "valor", null);
          else if (!T.bool(i, "eliminada")) this.posa(T, i, c.entitat, c.id_entitat, "eliminada", true);
        } else {
          const ara = str(T.files[i][T.col(c.camp)]);
          if (ara !== c.valor_nou) conflicte(`${c.entitat} ${c.id_entitat} · ${c.camp} ja no val «${c.valor_nou}» sinó «${ara}»`, mateixa.filter((x) => x.camp === c.camp));
          this.posa(T, i, c.entitat, c.id_entitat, c.camp, tipat(T.tab, c.camp, c.valor_antic));
        }
        for (const p of [c.id_entitat, ...c.id_entitat.split(">")]) if (c.entitat === "persona" || c.entitat === "fill") this.afectats.add(p);
      }
      for (const f of files) K.posa(f.i, "estat", "desfeta");
    }
    filaDe(c) {
      switch (c.entitat) {
        case "persona":
          return { T: this.P, i: this.fila(this.P, c.id_entitat) };
        case "unio":
          return { T: this.U, i: this.fila(this.U, c.id_entitat) };
        case "fill": {
          const [u, f] = c.id_entitat.split(">");
          return { T: this.F, i: this.filaFill(u, f) };
        }
        case "posicio": {
          const S = this.E.taula("Posicions");
          const [d, el, id] = c.id_entitat.split("/");
          return { T: S, i: S.troba((r) => S.txt(r, "arbre") === this.arbre && S.txt(r, "disposicio") === d && S.txt(r, "element") === el && S.txt(r, "id") === id) };
        }
        case "config": {
          const C = this.E.taula("Config");
          return { T: C, i: C.troba((r) => C.txt(r, "clau") === c.id_entitat) };
        }
        case "lloc":
          return { T: this.E.taula("Llocs"), i: this.filaLloc(c.id_entitat) };
        case "foto":
          return { T: this.Fo, i: this.fila(this.Fo, c.id_entitat) };
        case "adreca":
        case "nota": {
          const T = this.llista(c.entitat);
          return { T, i: this.fila(T, c.id_entitat) };
        }
        case "compartida": {
          const Co = this.Co;
          const [g, a, p] = c.id_entitat.split("/");
          return { T: Co, i: Co.troba((r) => Co.txt(r, "id_global") === g && Co.txt(r, "arbre") === a && Co.txt(r, "id_persona") === p) };
        }
      }
      return { T: this.P, i: -1 };
    }
  };
  var MESOS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
  var diesMes = (m, a) => m === 2 ? a === void 0 || a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0) ? 29 : 28 : [4, 6, 9, 11].includes(m) ? 30 : 31;
  var MES = `(?:${Object.keys(MESOS).join("|")})`;
  var DATA = `(?:(?:\\d{1,2} )?${MES} \\d{3,4}|\\d{3,4}(?:/\\d{2})?|\\d{1,2} ${MES})`;
  var GEDCOM = new RegExp(`^(?:(?:(?:ABT|CAL|EST|BEF|AFT|FROM|TO|INT) )?${DATA}|BET ${DATA} AND ${DATA}|FROM ${DATA} TO ${DATA})$`, "i");
  var esGedcom = (d) => GEDCOM.test(d);
  function avisosData(text, camp, ara = /* @__PURE__ */ new Date()) {
    const out = [];
    const d = canonDate(text);
    const p = parseDate(d);
    if (!esGedcom(d)) out.push(`${camp}: «${text}» no és una data GEDCOM (per exemple «9 Feb 1900», «ABT 1900», «BET 1880 AND 1890», «9 Feb»).`);
    for (const m of d.matchAll(/(\d{1,2})\s+([A-Za-z]{3})(?:\s+(\d{3,4}))?/g)) {
      const mes = MESOS[m[2].toUpperCase()];
      if (mes && Number(m[1]) > diesMes(mes, m[3] ? Number(m[3]) : void 0)) out.push(`${camp}: el dia ${m[1]} ${m[2]} no existeix${m[3] ? ` el ${m[3]}` : ""}.`);
      if (mes && Number(m[1]) === 0) out.push(`${camp}: el dia 0 no existeix.`);
    }
    if (p.year !== void 0 && p.year > ara.getFullYear()) out.push(`${camp}: l'any ${p.year} és al futur.`);
    const bet = d.match(/BET\D*?(\d{3,4}).*?AND\D*?(\d{3,4})/i);
    if (bet && Number(bet[1]) > Number(bet[2])) out.push(`${camp}: «entre ${bet[1]} i ${bet[2]}» té els anys al revés.`);
    return out;
  }
  function avisosCoherencia(E, arbre, ids, ara = /* @__PURE__ */ new Date()) {
    var _a, _b, _c, _d;
    if (!ids.size) return [];
    const P = E.taula("Persones");
    const U = E.taula("Unions");
    const F = E.taula("Fills");
    const pers = /* @__PURE__ */ new Map();
    for (let i = 0; i < P.files.length; i++) {
      if (P.txt(i, "arbre") !== arbre || P.bool(i, "eliminada")) continue;
      const id = P.txt(i, "id");
      const nom = [P.txt(i, "noms"), P.txt(i, "cognom1")].filter(Boolean).join(" ") || id;
      pers.set(id, { nom: nom === id ? id : `${nom} (${id})`, sexe: P.txt(i, "sexe"), naix: parseDate(P.txt(i, "naix_data")).year, mort: parseDate(P.txt(i, "mort_data")).year });
    }
    const out = [];
    for (const id of ids) {
      const p = pers.get(id);
      if (!p) continue;
      if (p.naix !== void 0 && p.mort !== void 0) {
        if (p.mort < p.naix) out.push(`${p.nom}: mor (${p.mort}) abans de néixer (${p.naix}).`);
        else if (p.mort - p.naix > 110) out.push(`${p.nom}: hauria viscut ${p.mort - p.naix} anys.`);
      }
      if (p.naix !== void 0 && p.mort === void 0 && ara.getFullYear() - p.naix > 110 && !vbool(P.txt(P.troba((i) => P.txt(i, "arbre") === arbre && P.txt(i, "id") === id), "difunt")))
        out.push(`${p.nom}: va néixer el ${p.naix} i no consta com a difunt.`);
    }
    const unions = /* @__PURE__ */ new Map();
    for (let u = 0; u < U.files.length; u++)
      if (U.txt(u, "arbre") === arbre && !U.bool(u, "eliminada")) unions.set(U.txt(u, "id"), [U.txt(u, "parella1"), U.txt(u, "parella2")].filter(Boolean));
    const unionsDeFill = /* @__PURE__ */ new Map();
    for (let i = 0; i < F.files.length; i++) {
      if (F.txt(i, "arbre") !== arbre || F.bool(i, "eliminada")) continue;
      const u = F.txt(i, "unio");
      const f = F.txt(i, "fill");
      const pares = unions.get(u);
      if (!pares) continue;
      unionsDeFill.set(f, [...(_a = unionsDeFill.get(f)) != null ? _a : [], u]);
      for (const pid of pares) {
        if (!ids.has(pid) && !ids.has(f)) continue;
        const pa = pers.get(pid);
        const fi = pers.get(f);
        if (!pa || !fi || fi.naix === void 0) continue;
        if (pa.naix !== void 0) {
          const edat = fi.naix - pa.naix;
          const max = pa.sexe === "F" ? 55 : 80;
          if (edat < 0) out.push(`${fi.nom} neix ${-edat} anys abans que ${pa.nom}, que en consta com a pare o mare.`);
          else if (edat < 12) out.push(`${pa.nom} tenia ${edat} anys quan va néixer ${fi.nom}.`);
          else if (edat > max) out.push(`${pa.nom} tenia ${edat} anys quan va néixer ${fi.nom}.`);
        }
        if (pa.mort !== void 0 && fi.naix > pa.mort + (pa.sexe === "F" ? 0 : 1)) out.push(`${fi.nom} neix (${fi.naix}) després de la mort de ${pa.nom} (${pa.mort}).`);
      }
    }
    for (const id of ids) {
      const us = (_b = unionsDeFill.get(id)) != null ? _b : [];
      if (us.length > 1) out.push(`${(_d = (_c = pers.get(id)) == null ? void 0 : _c.nom) != null ? _d : id} és fill de ${us.length} unions (${us.join(", ")}).`);
    }
    return out;
  }

  // src/edit/llocs.ts
  function consultesLloc(local, ambit = "", pais = "") {
    const p = pais.trim();
    const qs = [[local, ambit, p], [local, p]].map((xs) => xs.map((x) => x.trim()).filter(Boolean).join(", "));
    return [...new Set(qs.filter(Boolean))];
  }

  // src/gas/main.ts
  var VERSIO_API = 2;
  var AMB_FILES = { Persones: true, Unions: true, Fills: true, Llocs: true, Fonts: true, Config: true, Compartides: true, Posicions: true, Fotos: true, Adreces: true, Notes: true };
  var MAX_FALLITS = 30;
  var COPIES_A_CONSERVAR = 30;
  var NOM_CARPETA = "Arbre — còpies de seguretat";
  var NOM_CARPETA_FOTOS = "Arbre — fotos (privada)";
  var MAX_IDS_MINIATURES = 300;
  var prop = (k) => PropertiesService.getScriptProperties().getProperty(k);
  var json = (obj) => ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  var ERROR_INTERN = { ok: false, error: "intern", missatge: "Error intern de l'Apps Script. Torna-ho a provar d'aquí a una estona." };
  function codis() {
    const raw = prop("CODIS");
    if (!raw) throw new ErrorEdicio("config", "Falta la propietat CODIS a l'Apps Script.");
    let obj;
    try {
      obj = JSON.parse(raw);
    } catch (e) {
      throw new ErrorEdicio("config", "La propietat CODIS no és un JSON vàlid.");
    }
    const out = {};
    for (const k of Object.keys(obj)) {
      const a = normalitzaAcces(obj[k]);
      if (a) out[k] = a;
    }
    return out;
  }
  function autentica(codiRaw) {
    const cache = CacheService.getScriptCache();
    const fallits = Number(cache.get("fallits") || 0);
    if (fallits >= MAX_FALLITS) throw new ErrorEdicio("massa-intents", "Massa intents fallits. Espera deu minuts i torna-ho a provar.");
    const cs = codis();
    const codi = String(codiRaw != null ? codiRaw : "").trim();
    const acces = codi && Object.prototype.hasOwnProperty.call(cs, codi) ? cs[codi] : null;
    if (!acces) {
      cache.put("fallits", String(fallits + 1), 600);
      Utilities.sleep(700);
      throw new ErrorEdicio("codi", "El codi no és correcte.");
    }
    return acces;
  }
  function obreFull() {
    const id = prop("FULL_ID");
    const full = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
    if (!full) throw new Error("No hi ha full: posa FULL_ID a les propietats de l'script");
    return full;
  }
  function valors(sh, nomesCapcalera = false) {
    const files = nomesCapcalera ? 1 : sh.getLastRow();
    const cols = sh.getLastColumn();
    if (files < 1 || cols < 1) return [[]];
    const v = sh.getRange(1, 1, files, cols).getValues();
    for (const r of v) for (let c = 0; c < r.length; c++) if (r[c] instanceof Date) r[c] = Utilities.formatDate(r[c], "UTC", "yyyy-MM-dd");
    return v;
  }
  function filtra(nom, v, arbre, arbres = [arbre]) {
    if (v.length <= 1) return v;
    const cap = v[0];
    if (nom === "Config")
      return [cap, ...v.slice(1).filter((r) => {
        const m = String(r[0]).match(/^(arbre|motor)\.([^.]+)\.(.*)$/);
        return !m || m[2] === arbre || m[1] === "arbre" && m[3] === "nom" && arbres.includes(m[2]);
      })];
    const ia = cap.indexOf("arbre");
    if (ia < 0) return [cap];
    if (nom === "Fotos") return [cap, ...senseFitxer(cap, v.slice(1).filter((r) => String(r[ia]) === arbre))];
    const id = nom === "Posicions" ? cap.indexOf("disposicio") : -1;
    return [cap, ...v.slice(1).filter((r) => String(r[ia]) === arbre && (id < 0 || String(r[id]) === DISPOSICIO_VISOR))];
  }
  function senseFitxer(cap, files) {
    const treu = ["miniatura", "fitxer"].map((c) => cap.indexOf(c)).filter((i) => i >= 0);
    return files.map((r) => r.map((c, i) => treu.includes(i) ? "" : c));
  }
  function doGet(e) {
    var _a, _b;
    try {
      return json(llegeix((_a = e == null ? void 0 : e.parameter) != null ? _a : {}));
    } catch (err2) {
      if (err2 instanceof ErrorEdicio) return json({ ok: false, error: err2.codi, missatge: err2.message });
      console.error((_b = err2 == null ? void 0 : err2.stack) != null ? _b : err2);
      return json(ERROR_INTERN);
    }
  }
  function arbreDe(acces, params) {
    const arbre = params.arbre ? String(params.arbre) : acces.arbres[0];
    if (!acces.arbres.includes(arbre)) throw new ErrorEdicio("permis", `Aquest codi no dona accés a l'arbre «${arbre}».`);
    return arbre;
  }
  function consultaRevisio(params) {
    const arbre = arbreDe(autentica(params.codi), params);
    return __spreadValues({ ok: true }, revisioDe(magatzemFull(obreFull()), arbre, Number(params.des || 0)));
  }
  function consultaHistorial(params) {
    const acces = autentica(params.codi);
    if (acces.rol !== "editor") throw new ErrorEdicio("permis", "L'historial només el veuen els editors.");
    const arbre = arbreDe(acces, params);
    return { ok: true, operacions: historialDe(magatzemFull(obreFull()), arbre, String(params.historial)) };
  }
  function llegeix(params) {
    if (params.nomes === "revisio") return consultaRevisio(params);
    if (params.nomes === "miniatures") return consultaMiniatures(params);
    if (params.foto) return consultaFoto(params);
    if (params.historial) return consultaHistorial(params);
    return llegeixArbre(params);
  }
  function filesFotos(arbre) {
    var _a;
    const full = obreFull();
    const sh = full.getSheetByName("Fotos");
    if (!sh) return null;
    const v = valors(sh);
    const cap = ((_a = v[0]) != null ? _a : []).map((c) => String(c != null ? c : "").trim());
    const [ia, ii, ip] = ["arbre", "id", "persona"].map((c) => cap.indexOf(c));
    const files = v.slice(1).filter((r) => String(r[ia]) === arbre).map((r) => ({ id: String(r[ii]), r }));
    const co = full.getSheetByName("Compartides");
    const fs = co ? foranes(llegeixMembres(valors(co)), arbre) : [];
    if (fs.length) {
      const clau2 = new Set(fs.map((f) => `${f.arbre}\0${f.persona}`));
      for (const r of v.slice(1)) if (String(r[ia]) !== arbre && clau2.has(`${String(r[ia])}\0${String(r[ip])}`)) files.push({ id: idForani(String(r[ia]), String(r[ii])), r });
    }
    return { cap, files };
  }
  var viu = (x) => !/^(true|1|sí|si|yes)$/i.test(String(x != null ? x : "").trim());
  function consultaMiniatures(params) {
    var _a;
    const arbre = arbreDe(autentica(params.codi), params);
    const f = filesFotos(arbre);
    const out = {};
    if (!f) return { ok: true, miniatures: out };
    const ids = params.ids ? new Set(String(params.ids).split(",").slice(0, MAX_IDS_MINIATURES)) : null;
    const [im, iv, ie] = ["miniatura", "mini_v", "eliminada"].map((c) => f.cap.indexOf(c));
    for (const { id, r } of f.files) {
      if (ids && !ids.has(id) || !viu(r[ie]) || !r[im]) continue;
      out[id] = { v: String((_a = r[iv]) != null ? _a : ""), src: String(r[im]) };
    }
    return { ok: true, miniatures: out };
  }
  function consultaFoto(params) {
    var _a, _b;
    const arbre = arbreDe(autentica(params.codi), params);
    const f = filesFotos(arbre);
    const [ifx, ie] = ["fitxer", "eliminada"].map((c) => {
      var _a2;
      return (_a2 = f == null ? void 0 : f.cap.indexOf(c)) != null ? _a2 : -1;
    });
    const r = (_a = f == null ? void 0 : f.files.find((x) => x.id === String(params.foto))) == null ? void 0 : _a.r;
    if (!r || !viu(r[ie])) throw new ErrorEdicio("validacio", "Aquesta foto no existeix o s’ha eliminat.");
    const id = String((_b = r[ifx]) != null ? _b : "");
    if (!id) throw new ErrorEdicio("validacio", "Aquesta foto no té fitxer a Drive.");
    const carpeta = prop("CARPETA_FOTOS");
    let fitxer;
    try {
      fitxer = DriveApp.getFileById(id);
    } catch (e) {
      throw new ErrorEdicio("validacio", "El fitxer de la foto ja no és a Drive.");
    }
    let dins = false;
    const pares = fitxer.getParents();
    while (pares.hasNext()) if (pares.next().getId() === carpeta) dins = true;
    if (!dins) throw new ErrorEdicio("permis", "Aquest fitxer no és a la carpeta de fotos de l’arbre.");
    const blob = fitxer.getBlob();
    const mime = String(blob.getContentType() || "");
    if (!/^image\//.test(mime)) throw new ErrorEdicio("validacio", "El fitxer de la foto no és una imatge.");
    return { ok: true, id: String(params.foto), mime, dades: Utilities.base64Encode(blob.getBytes()) };
  }
  function carpetaFotos() {
    const props = PropertiesService.getScriptProperties();
    const id = props.getProperty("CARPETA_FOTOS");
    let c = null;
    if (id) {
      try {
        c = DriveApp.getFolderById(id);
        if (c.isTrashed()) c = null;
      } catch (e) {
        c = null;
      }
    }
    if (!c) {
      c = DriveApp.createFolder(NOM_CARPETA_FOTOS);
      c.setDescription("Fotos de l'arbre genealògic. Privada: només l'Apps Script hi accedeix. No la comparteixis amb enllaç.");
      props.setProperty("CARPETA_FOTOS", c.getId());
    }
    if (c.getSharingAccess() !== DriveApp.Access.PRIVATE) c.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    return c;
  }
  function desaImatge(base64, nom, creats) {
    const bytes = Utilities.base64Decode(base64);
    const f = carpetaFotos().createFile(Utilities.newBlob(bytes, "image/jpeg", nom));
    if (f.getSharingAccess() !== DriveApp.Access.PRIVATE) f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    creats.push(f);
    return f.getId();
  }
  function llegeixArbre(params) {
    const acces = autentica(params.codi);
    const arbre = arbreDe(acces, params);
    const full = obreFull();
    const tots = {};
    const fulls = {};
    for (const nom of TABS) {
      const sh = full.getSheetByName(nom);
      if (!sh) throw new ErrorEdicio("config", `Al full li falta la pestanya «${nom}».`);
      tots[nom] = valors(sh, !AMB_FILES[nom]);
      fulls[nom] = filtra(nom, tots[nom], arbre, acces.arbres);
    }
    for (const nom of TABS_OPCIONALS) {
      const sh = full.getSheetByName(nom);
      if (sh) fulls[nom] = filtra(nom, tots[nom] = valors(sh, !AMB_FILES[nom]), arbre);
    }
    const extra = filesForanes(tots, arbre);
    for (const [tab, files] of Object.entries(extra))
      if (fulls[tab] && files.length) fulls[tab] = [...fulls[tab], ...tab === "Fotos" ? senseFitxer(fulls[tab][0], files) : files];
    const config = {};
    for (const r of tots.Config.slice(1)) config[String(r[0])] = r[1];
    if (!config[`arbre.${arbre}.arrel`]) throw new ErrorEdicio("config", `L'arbre «${arbre}» no és a la pestanya Config.`);
    return {
      ok: true,
      versio: VERSIO_API,
      arbre,
      arbres: acces.arbres,
      /** 3.5: el nom de cada arbre del codi (per al selector), en l'ordre del codi; només els que existeixen. */
      arbresInfo: acces.arbres.filter((a) => config[`arbre.${a}.arrel`]).map((a) => ({ id: a, nom: String(config[`arbre.${a}.nom`] || a) })),
      rol: acces.rol,
      nom: String(config[`arbre.${arbre}.nom`] || arbre),
      titol: String(config[`arbre.${arbre}.titol`] || ""),
      usuari: acces.nom,
      revisio: Number(config.revisio || 0),
      entorn: prop("ENTORN") || "",
      codiVersio: "db9e7791",
      generat: (/* @__PURE__ */ new Date()).toISOString(),
      fulls
    };
  }
  function magatzemFull(full) {
    const sh = (tab) => {
      const s = full.getSheetByName(tab);
      if (!s) throw new ErrorEdicio("config", `Al full li falta la pestanya «${tab}».`);
      return s;
    };
    const format = (k) => k === "text" ? "@" : k === "num" ? "0.######" : "General";
    return {
      llegeix: (tab) => valors(sh(tab)),
      escriu: (tab, fila, col, valor, kind) => {
        const r = sh(tab).getRange(fila, col);
        if (kind === "text") r.setNumberFormat("@");
        r.setValue(valor === null ? "" : valor);
      },
      afegeix: (tab, fila, kinds) => {
        const s = sh(tab);
        const r = s.getRange(s.getLastRow() + 1, 1, 1, fila.length);
        r.setNumberFormats([kinds.map(format)]);
        r.setValues([fila.map((v) => v === null ? "" : v)]);
      }
    };
  }
  function doPost(e) {
    var _a, _b, _c;
    try {
      return json(escriu((_b = (_a = e == null ? void 0 : e.postData) == null ? void 0 : _a.contents) != null ? _b : ""));
    } catch (err2) {
      console.error((_c = err2 == null ? void 0 : err2.stack) != null ? _c : err2);
      return json(ERROR_INTERN);
    }
  }
  function escriu(cos) {
    let pet;
    try {
      pet = JSON.parse(cos);
    } catch (e) {
      return { ok: false, error: "peticio", missatge: "El cos de la petició no és JSON." };
    }
    let acces;
    try {
      acces = autentica(pet == null ? void 0 : pet.codi);
    } catch (err2) {
      if (err2 instanceof ErrorEdicio) return { ok: false, error: err2.codi, missatge: err2.message };
      throw err2;
    }
    if (acces.rol !== "editor") return { ok: false, error: "permis", missatge: "Aquest codi només pot consultar l'arbre, no modificar-lo." };
    const lock = LockService.getScriptLock();
    try {
      lock.waitLock(2e4);
    } catch (e) {
      return { ok: false, error: "ocupat", missatge: "Algú altre està desant ara mateix. Torna-ho a provar d’aquí a uns segons." };
    }
    const creats = [];
    const serveis = { desaImatge: (b64, nom) => desaImatge(b64, nom, creats) };
    let r;
    try {
      r = respon(magatzemFull(obreFull()), pet, acces, void 0, serveis);
      SpreadsheetApp.flush();
      return r;
    } finally {
      if (!(r == null ? void 0 : r.ok)) for (const f of creats) f.setTrashed(true);
      lock.releaseLock();
    }
  }
  function preparaFull() {
    const full = obreFull();
    const fet = [];
    for (const tab of TABS_OPCIONALS) {
      if (full.getSheetByName(tab)) continue;
      const s = full.insertSheet(tab);
      const cols = COLUMNS[tab];
      const cap = s.getRange(1, 1, 1, cols.length);
      cap.setNumberFormat("@");
      cap.setValues([cols.map((c) => c.nom)]);
      s.setFrozenRows(1);
      cols.forEach((c, i) => s.setColumnWidth(i + 1, c.ample));
      fet.push(`Pestanya «${tab}» creada`);
    }
    if (!prop("CARPETA_FOTOS")) {
      carpetaFotos();
      fet.push(`Carpeta privada «${NOM_CARPETA_FOTOS}» creada a Drive`);
    }
    for (const tab of [...TABS, ...TABS_OPCIONALS]) {
      const s = full.getSheetByName(tab);
      if (!s) throw new Error(`Falta la pestanya «${tab}»`);
      const cap = s.getRange(1, 1, 1, Math.max(1, s.getLastColumn())).getValues()[0].map((c) => String(c != null ? c : "").trim());
      for (const col of COLUMNS[tab]) {
        if (!col.opcional || cap.includes(col.nom)) continue;
        const c = cap.filter(Boolean).length + 1;
        s.getRange(1, c).setValue(col.nom);
        cap[c - 1] = col.nom;
        fet.push(`${tab}: columna «${col.nom}» afegida (columna ${c})`);
      }
    }
    const C = full.getSheetByName("Config");
    const claus = valors(C).slice(1).map((r) => String(r[0]));
    if (!claus.includes("revisio")) {
      const r = C.getRange(C.getLastRow() + 1, 1, 1, 3);
      r.setNumberFormat("@");
      r.setValues([["revisio", "0", "Revisió del full: puja a cada operació d'escriptura (no la toquis a mà)"]]);
      fet.push("Config: clau «revisio» afegida (0)");
    }
    SpreadsheetApp.flush();
    console.log(fet.length ? fet.join("\n") : "El full ja estava preparat: no he canviat res.");
    return fet;
  }
  function carpetaCopies() {
    const props = PropertiesService.getScriptProperties();
    const id = props.getProperty("CARPETA_COPIES");
    if (id) {
      try {
        return DriveApp.getFolderById(id);
      } catch (e) {
      }
    }
    const f = DriveApp.createFolder(NOM_CARPETA);
    props.setProperty("CARPETA_COPIES", f.getId());
    return f;
  }
  function copia(etiqueta) {
    const id = prop("FULL_ID");
    if (!id) throw new Error("Falta FULL_ID a les propietats de l'script");
    const original = DriveApp.getFileById(id);
    const carpeta = carpetaCopies();
    const quan = Utilities.formatDate(/* @__PURE__ */ new Date(), "Europe/Madrid", "yyyy-MM-dd HH.mm");
    const nom = `${original.getName()} — còpia ${quan} (${etiqueta})`;
    const nova = original.makeCopy(nom, carpeta);
    const diaries = [];
    const it = carpeta.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (/\(diària\)$/.test(f.getName())) diaries.push(f);
    }
    diaries.sort((a, b2) => b2.getDateCreated().getTime() - a.getDateCreated().getTime());
    const sobren = diaries.slice(COPIES_A_CONSERVAR);
    for (const f of sobren) f.setTrashed(true);
    console.log(`Còpia «${nom}» feta a la carpeta «${carpeta.getName()}». ${sobren.length ? `${sobren.length} còpies diàries antigues a la paperera.` : ""}`);
    return nova;
  }
  function copiaDiaria() {
    return copia("diària");
  }
  function copiaManual() {
    return copia("manual");
  }
  function instalaCopiaDiaria() {
    for (const t2 of ScriptApp.getProjectTriggers()) if (t2.getHandlerFunction() === "copiaDiaria") ScriptApp.deleteTrigger(t2);
    ScriptApp.newTrigger("copiaDiaria").timeBased().everyDays(1).atHour(3).create();
    console.log("Activador instal·lat: copiaDiaria cada dia entre les 3 i les 4. Mira'l a «Activadors» (icona del rellotge).");
  }
  function provaLector() {
    var _a;
    const cs = codis();
    const codi = (_a = Object.keys(cs).find((k) => cs[k].rol !== "editor")) != null ? _a : Object.keys(cs)[0];
    if (!codi) throw new Error("No hi ha cap codi a CODIS");
    const t0 = Date.now();
    const r = llegeixArbre({ codi });
    const mida = JSON.stringify(r).length;
    const resum = [...TABS, ...TABS_OPCIONALS].filter((p) => r.fulls[p]).map((p) => `${p} ${r.fulls[p].length - 1}`).join(", ");
    console.log(`arbre ${r.arbre} · revisió ${r.revisio} · ${resum} · ${Math.round(mida / 1024)} kB · ${Date.now() - t0} ms · codi ${"db9e7791"}`);
  }
  function provaEscriptura() {
    var _a, _b;
    if (prop("ENTORN") !== "proves") throw new Error("provaEscriptura només funciona amb ENTORN = proves (mai amb el full bo).");
    const cs = codis();
    const codi = Object.keys(cs).find((k) => cs[k].rol === "editor");
    if (!codi) throw new Error("No hi ha cap codi d'editor a CODIS");
    const g = llegeixArbre({ codi });
    const config = {};
    for (const r of g.fulls.Config.slice(1)) config[String(r[0])] = r[1];
    const arrel = String(config[`arbre.${g.arbre}.arrel`]);
    const P = g.fulls.Persones;
    const fila = P.find((r) => String(r[P[0].indexOf("id")]) === arrel);
    const notes = String((_a = fila[P[0].indexOf("notes")]) != null ? _a : "");
    const marca = `${notes}${notes ? "\n" : ""}[prova ${(/* @__PURE__ */ new Date()).toISOString()}]`;
    const r1 = escriu(JSON.stringify({ codi, arbre: g.arbre, revisio: g.revisio, ops: [{ tipus: "editaPersona", id: arrel, camps: { notes: marca } }], motiu: "provaEscriptura" }));
    console.log("1. editar notes:", JSON.stringify(r1).slice(0, 300));
    if (!r1.ok) throw new Error("La primera escriptura ha fallat");
    const r2 = escriu(JSON.stringify({ codi, arbre: g.arbre, ops: [{ tipus: "desfes", op: r1.op }] }));
    console.log("2. desfer:", JSON.stringify(r2).slice(0, 300));
    const r3 = escriu(JSON.stringify({ codi, arbre: g.arbre, revisio: g.revisio, ops: [{ tipus: "afegeixFill", unio: "no-existeix", fill: arrel }] }));
    console.log("3. operació impossible (ha de fallar):", JSON.stringify(r3).slice(0, 200));
    const g2 = llegeixArbre({ codi });
    const fila2 = g2.fulls.Persones.find((r) => String(r[P[0].indexOf("id")]) === arrel);
    const iguals = String((_b = fila2[P[0].indexOf("notes")]) != null ? _b : "") === notes;
    console.log(`${iguals && r2.ok && !r3.ok ? "✓ Tot correcte" : "✗ ALGUNA COSA NO QUADRA"}: revisió ${g.revisio} → ${g2.revisio}; notes ${iguals ? "restaurades" : "NO restaurades"}.`);
  }
  var JPEG_PROVA = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwA0uwN9MwLFY0ALEdfp/OpdV0wWQWSN2aNjj5sZU4/XvVewvZLGYugDKwwyk8H/AOv/AI0/UdSkvioKhI1OQoOfz/z3rqaq+1uvhN9LH//Z";
  function provaFotos() {
    var _a, _b;
    if (prop("ENTORN") !== "proves") throw new Error("provaFotos només funciona amb ENTORN = proves (mai amb el full bo).");
    const cs = codis();
    const codi = Object.keys(cs).find((k) => cs[k].rol === "editor");
    if (!codi) throw new Error("No hi ha cap codi d'editor a CODIS");
    const g = llegeixArbre({ codi });
    if (!g.fulls.Fotos) throw new Error("Al full li falta la pestanya Fotos: executa preparaFull.");
    const config = {};
    for (const r of g.fulls.Config.slice(1)) config[String(r[0])] = r[1];
    const arrel = String(config[`arbre.${g.arbre}.arrel`]);
    const mini = `data:image/jpeg;base64,${JPEG_PROVA}`;
    const r1 = escriu(JSON.stringify({ codi, arbre: g.arbre, revisio: g.revisio, ops: [{ tipus: "pujaFoto", persona: arrel, imatge: JPEG_PROVA, miniatura: mini, mini_v: "prova", amplada: 16, alcada: 16, peu: "Foto de prova", principal: false }], motiu: "provaFotos" }));
    console.log("1. pujar:", JSON.stringify(r1).slice(0, 300));
    if (!r1.ok) throw new Error("La pujada ha fallat");
    const id = r1.ids[Object.keys(r1.ids)[0]];
    const gran = consultaFoto({ codi, arbre: g.arbre, foto: id });
    const minis = consultaMiniatures({ codi, arbre: g.arbre, ids: id });
    const fitxer = filesFotos(g.arbre);
    const fila = fitxer.files.find((x) => x.id === id).r;
    const f = DriveApp.getFileById(String(fila[fitxer.cap.indexOf("fitxer")]));
    const privat = f.getSharingAccess() === DriveApp.Access.PRIVATE && carpetaFotos().getSharingAccess() === DriveApp.Access.PRIVATE;
    console.log(`2. foto gran ${gran.dades === JPEG_PROVA ? "idèntica" : "DIFERENT"} · miniatura ${((_a = minis.miniatures[id]) == null ? void 0 : _a.src) === mini ? "correcta" : "INCORRECTA"} · fitxer ${privat ? "privat" : "NO PRIVAT"}`);
    const r2 = escriu(JSON.stringify({ codi, arbre: g.arbre, ops: [{ tipus: "desfes", op: r1.op }] }));
    console.log("3. desfer:", JSON.stringify(r2).slice(0, 200));
    const ok = gran.dades === JPEG_PROVA && ((_b = minis.miniatures[id]) == null ? void 0 : _b.src) === mini && privat && r2.ok;
    console.log(`${ok ? "✓ Tot correcte" : "✗ ALGUNA COSA NO QUADRA"}. El fitxer de prova queda a la carpeta de fotos (la foto, marcada com a eliminada).`);
  }
  function revisaFotos() {
    const c = carpetaFotos();
    let n2 = 0, arreglats = 0;
    const it = c.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      n2++;
      if (f.getSharingAccess() !== DriveApp.Access.PRIVATE) {
        f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
        arreglats++;
      }
    }
    console.log(`Carpeta «${c.getName()}»: ${n2} fitxers, ${arreglats ? `${arreglats} tornats a privats` : "tots privats"}.`);
  }
  var UBICA_PER_PETICIO = 40;
  var UBICA_USUARI = "ubicaLlocs";
  function ubicaLlocs() {
    var _a, _b;
    const full = obreFull();
    const m = magatzemFull(full);
    const v = m.llegeix("Llocs");
    const cap = ((_a = v[0]) != null ? _a : []).map((c) => String(c != null ? c : "").trim());
    if (!cap.includes("per_revisar")) throw new Error("A Llocs li falta la columna «per_revisar»: executa primer preparaFull.");
    const col = (r, c) => {
      var _a2;
      return String((_a2 = r[cap.indexOf(c)]) != null ? _a2 : "").trim();
    };
    const pendents = /* @__PURE__ */ new Map();
    for (const r of v.slice(1)) {
      const arbre = col(r, "arbre");
      const nom = col(r, "nom");
      if (!arbre || !nom || !viu(r[cap.indexOf("eliminada")]) || col(r, "lat") !== "" && col(r, "lon") !== "") continue;
      pendents.set(arbre, [...(_b = pendents.get(arbre)) != null ? _b : [], { nom, local: col(r, "nom_local") || nom, ambit: col(r, "comarca_o_provincia"), pais: col(r, "pais") }]);
    }
    const geo = Maps.newGeocoder().setRegion("es").setLanguage("ca");
    const memoria = /* @__PURE__ */ new Map();
    const cerca = (q) => {
      var _a2, _b2;
      if (memoria.has(q)) return memoria.get(q);
      let r = null;
      try {
        const res = geo.geocode(q);
        const x = res && res.status === "OK" && res.results && res.results[0];
        if (x) r = { lat: x.geometry.location.lat, lon: x.geometry.location.lng, adreca: String((_a2 = x.formatted_address) != null ? _a2 : "") };
      } catch (e) {
        console.log(`Geocodificador: error amb «${q}»: ${(_b2 = e == null ? void 0 : e.message) != null ? _b2 : e}`);
      }
      memoria.set(q, r);
      Utilities.sleep(120);
      return r;
    };
    const fet = [];
    const ops = [];
    for (const [arbre, llocs] of pendents) {
      const trobats = [];
      const sense = [];
      for (const l of llocs) {
        const r = consultesLloc(l.local, l.ambit, l.pais).reduce((a, q) => a != null ? a : cerca(q), null);
        if (!r) {
          sense.push(l.nom);
          continue;
        }
        trobats.push({ tipus: "editaLloc", nom: l.nom, camps: { lat: r.lat, lon: r.lon, per_revisar: true } });
        console.log(`${arbre} · ${l.nom} → ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} (${r.adreca})`);
      }
      for (let k = 0; k < trobats.length; k += UBICA_PER_PETICIO) {
        const lot = trobats.slice(k, k + UBICA_PER_PETICIO);
        const lock = LockService.getScriptLock();
        lock.waitLock(3e4);
        try {
          const rev = revisioDe(m, arbre, 0).revisio;
          const acces = { nom: UBICA_USUARI, arbres: [arbre], rol: "editor" };
          const r = respon(m, { codi: "", arbre, revisio: rev, ops: lot, motiu: "ubicaLlocs: coordenades automàtiques (Google), per revisar" }, acces);
          SpreadsheetApp.flush();
          if (!r.ok) throw new Error(`${arbre}: no s'han pogut desar les coordenades: ${r.missatge}`);
          if (r.op) ops.push(`${arbre}:${r.op}`);
          fet.push(`${arbre}: ${lot.length} llocs ubicats (operació ${r.op})`);
        } finally {
          lock.releaseLock();
        }
      }
      if (sense.length) fet.push(`${arbre}: ${sense.length} sense resultat (posa'ls a mà des del visor): ${sense.join(" · ")}`);
    }
    if (ops.length) PropertiesService.getScriptProperties().setProperty("UBICA_OPS", JSON.stringify(ops));
    console.log(fet.length ? fet.join("\n") : "Tots els llocs ja tenien coordenades: no he canviat res.");
    return fet;
  }
  function desfesUbicacio() {
    const raw = prop("UBICA_OPS");
    if (!raw) throw new Error("No hi ha cap execució d'ubicaLlocs per desfer.");
    const ops = JSON.parse(raw).reverse();
    const m = magatzemFull(obreFull());
    const fet = [];
    for (const x of ops) {
      const [arbre, op2] = x.split(":");
      const lock = LockService.getScriptLock();
      lock.waitLock(3e4);
      try {
        const r = respon(m, { codi: "", arbre, ops: [{ tipus: "desfes", op: op2 }] }, { nom: UBICA_USUARI, arbres: [arbre], rol: "editor" });
        SpreadsheetApp.flush();
        fet.push(`${arbre} ${op2}: ${r.ok ? "desfeta" : `no s'ha pogut desfer (${r.missatge})`}`);
      } finally {
        lock.releaseLock();
      }
    }
    PropertiesService.getScriptProperties().deleteProperty("UBICA_OPS");
    console.log(fet.join("\n"));
    return fet;
  }
  var MIGRA_USUARI = "migraNotes";
  var MIGRA_PER_PETICIO = 25;
  var MIGRA_TEMPS_MS = 4 * 60 * 1e3;
  function migraNotes() {
    var _a, _b;
    const full = obreFull();
    if (!full.getSheetByName("Notes")) throw new Error("Al full li falta la pestanya «Notes»: executa primer preparaFull.");
    const m = magatzemFull(full);
    const v = m.llegeix("Persones");
    const cap = ((_a = v[0]) != null ? _a : []).map((c) => String(c != null ? c : "").trim());
    const col = (r, c) => {
      var _a2;
      return String((_a2 = r[cap.indexOf(c)]) != null ? _a2 : "").trim();
    };
    const ms = llegeixMembres(m.llegeix("Compartides"));
    const perArbre = /* @__PURE__ */ new Map();
    let copies = 0;
    for (const r of v.slice(1)) {
      const arbre = col(r, "arbre"), id = col(r, "id");
      if (!arbre || !id || !col(r, "notes") || !viu(r[cap.indexOf("eliminada")])) continue;
      if (canonicaForana(ms, arbre, id)) {
        copies++;
        continue;
      }
      perArbre.set(arbre, [...(_b = perArbre.get(arbre)) != null ? _b : [], id]);
    }
    const fet = [];
    const ops = [];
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
        lock.waitLock(3e4);
        try {
          const P = m.llegeix("Persones");
          const text = new Map(P.slice(1).filter((r2) => col(r2, "arbre") === arbre).map((r2) => {
            var _a2;
            return [col(r2, "id"), String((_a2 = r2[cap.indexOf("notes")]) != null ? _a2 : "").trim()];
          }));
          const lotOps = lot.filter((id) => text.get(id)).flatMap((id) => [
            { tipus: "creaNota", persona: id, camps: { text: text.get(id) } },
            { tipus: "editaPersona", id, camps: { notes: null } }
          ]);
          if (!lotOps.length) continue;
          const rev = revisioDe(m, arbre, 0).revisio;
          const r = respon(m, { codi: "", arbre, revisio: rev, ops: lotOps, motiu: "migraNotes: la nota de la fitxa passa a la pestanya Notes" }, { nom: MIGRA_USUARI, arbres: [arbre], rol: "editor" });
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
    if (tallat) fet.push("Temps esgotat: torna a executar migraNotes per acabar (continua on s’ha quedat).");
    if (copies) fet.push(`${copies} notes de còpies de persones compartides es queden on són (les dades són a la fitxa canònica).`);
    if (ops.length) {
      const anteriors = prop("NOTES_OPS");
      PropertiesService.getScriptProperties().setProperty("NOTES_OPS", JSON.stringify([...anteriors ? JSON.parse(anteriors) : [], ...ops]));
    }
    console.log(fet.length ? fet.join("\n") : "Cap persona no tenia nota a la columna «notes»: no he canviat res.");
    return fet;
  }
  function desfesMigracioNotes() {
    const raw = prop("NOTES_OPS");
    if (!raw) throw new Error("No hi ha cap migració de notes per desfer.");
    const ops = JSON.parse(raw).reverse();
    const m = magatzemFull(obreFull());
    const fet = [];
    const queden = [];
    for (const x of ops) {
      const [arbre, op2] = x.split(":");
      const lock = LockService.getScriptLock();
      lock.waitLock(3e4);
      try {
        const r = respon(m, { codi: "", arbre, ops: [{ tipus: "desfes", op: op2 }] }, { nom: MIGRA_USUARI, arbres: [arbre], rol: "editor" });
        SpreadsheetApp.flush();
        fet.push(`${arbre} ${op2}: ${r.ok ? "desfeta" : `no s'ha pogut desfer (${r.missatge})`}`);
        if (!r.ok) queden.unshift(x);
      } finally {
        lock.releaseLock();
      }
    }
    if (queden.length) PropertiesService.getScriptProperties().setProperty("NOTES_OPS", JSON.stringify(queden));
    else PropertiesService.getScriptProperties().deleteProperty("NOTES_OPS");
    console.log(fet.join("\n"));
    return fet;
  }
  return __toCommonJS(main_exports);
})();

function doGet(e) { return Arbre.doGet(e); }
function doPost(e) { return Arbre.doPost(e); }
function preparaFull(e) { return Arbre.preparaFull(e); }
function copiaManual(e) { return Arbre.copiaManual(e); }
function copiaDiaria(e) { return Arbre.copiaDiaria(e); }
function instalaCopiaDiaria(e) { return Arbre.instalaCopiaDiaria(e); }
function provaLector(e) { return Arbre.provaLector(e); }
function provaEscriptura(e) { return Arbre.provaEscriptura(e); }
function provaFotos(e) { return Arbre.provaFotos(e); }
function revisaFotos(e) { return Arbre.revisaFotos(e); }
function ubicaLlocs(e) { return Arbre.ubicaLlocs(e); }
function desfesUbicacio(e) { return Arbre.desfesUbicacio(e); }
function migraNotes(e) { return Arbre.migraNotes(e); }
function desfesMigracioNotes(e) { return Arbre.desfesMigracioNotes(e); }
