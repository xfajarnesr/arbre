// Executa apps-script/Codi.gs (generat amb `npm run gas`) a Node amb uns serveis de Google simulats:
// SpreadsheetApp (lectura i escriptura, amb la conversió de text a número que fa Sheets si la cel·la no té format de text),
// PropertiesService, CacheService, ContentService, Utilities, LockService, DriveApp i ScriptApp.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import type { Cell } from '../sheet/schema';

type Funcio = (e?: unknown) => unknown;
export interface GasSimulat {
  doGet(e: { parameter: Record<string, string> }): { getContent(): string };
  doPost(e: { postData: { contents: string; type?: string } }): { getContent(): string };
  /** Crida doPost amb un objecte (es converteix en text/plain) i en retorna el JSON. */
  post(cos: unknown): any; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Crida doGet i en retorna el JSON. */
  get(params: Record<string, string>): any; // eslint-disable-line @typescript-eslint/no-explicit-any
  preparaFull: Funcio;
  copiaManual: Funcio;
  copiaDiaria: Funcio;
  instalaCopiaDiaria: Funcio;
  provaLector: Funcio;
  provaEscriptura: Funcio;
  provaFotos: Funcio;
  revisaFotos: Funcio;
  ubicaLlocs: Funcio;
  desfesUbicacio: Funcio;
  migraNotes: Funcio;
  desfesMigracioNotes: Funcio;
  /** 4.6: consultes que ha rebut el geocodificador simulat (Maps.newGeocoder). */
  geocodificades: string[];
  /** Crides a Utilities.sleep (ms). */
  esperes: number[];
  logs: string[];
  propietats: Record<string, string>;
  /** Bloqueig de l'script: `ocupat` simula una altra execució que el té agafat. */
  lock: { ocupat: boolean; agafat: boolean; vegades: number };
  /** Drive simulat: carpetes i fitxers (copies del full). */
  drive: {
    carpetes: { id: string; nom: string; acces: string; paperera?: boolean }[];
    fitxers: { id: string; nom: string; carpeta: string; creat: number; paperera: boolean; bytes?: Uint8Array; mime?: string; acces?: string }[];
  };
  activadors: { funcio: string; hora: number }[];
  /** Nombre d'escriptures (setValue/setValues) al full. */
  escriptures: { n: number };
}

export const CODI_GS_PATH = resolve(import.meta.dirname, '../../apps-script/Codi.gs');

/** Resposta del geocodificador simulat per a una consulta: coordenades o res. */
export type Geocodificador = (consulta: string) => { lat: number; lon: number } | null;

export function carregaGas(
  fulls: Record<string, Cell[][]>,
  propietats: Record<string, string>,
  opcions: { codi?: string; nomFull?: string; geocodifica?: Geocodificador } = {},
): GasSimulat {
  const geocodificades: string[] = [];
  const codi = opcions.codi ?? readFileSync(CODI_GS_PATH, 'utf8');
  const cache = new Map<string, string>();
  const esperes: number[] = [];
  const logs: string[] = [];
  const lock = { ocupat: false, agafat: false, vegades: 0 };
  const escriptures = { n: 0 };
  const formats = new Map<string, string>(); // "pestanya!fila!col" → format
  const drive: GasSimulat['drive'] = { carpetes: [], fitxers: [] };
  const activadors: GasSimulat['activadors'] = [];
  let rellotge = Date.UTC(2026, 11, 4, 3);
  let ids = 0;

  /** Com Sheets: un text que sembla un número es converteix en número si la cel·la no té format de text. */
  const coerceix = (nom: string, r: number, c: number, v: unknown): Cell => {
    if (v === '' || v === null || v === undefined) return null;
    if (typeof v === 'string' && formats.get(`${nom}!${r}!${c}`) !== '@') {
      if (/^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
      if (/^(true|false)$/i.test(v.trim())) return v.trim().toLowerCase() === 'true';
    }
    return v as Cell;
  };
  const sheet = (nom: string) => {
    const v = fulls[nom];
    if (!v) return null;
    const amplada = () => Math.max(0, ...v.map((r) => r.length));
    const rang = (r: number, c: number, nr = 1, nc = 1) => {
      const cel = (fn: (i: number, j: number) => void) => {
        for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fn(r - 1 + i, c - 1 + j);
      };
      const posa = (i: number, j: number, x: unknown) => {
        while (v.length <= i) v.push([]);
        while (v[i].length <= j) v[i].push(null);
        v[i][j] = coerceix(nom, i + 1, j + 1, x);
      };
      return {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => v[r - 1 + i]?.[c - 1 + j] ?? '')),
        setValue: (x: unknown) => (escriptures.n++, cel((i, j) => posa(i, j, x))),
        setValues: (xs: unknown[][]) => {
          if (xs.length !== nr || xs.some((f) => f.length !== nc)) throw new Error('setValues: mida incorrecta');
          escriptures.n++;
          cel((i, j) => posa(i, j, xs[i - (r - 1)][j - (c - 1)]));
        },
        setNumberFormat: (f: string) => cel((i, j) => formats.set(`${nom}!${i + 1}!${j + 1}`, f)),
        setNumberFormats: (fs: string[][]) => cel((i, j) => formats.set(`${nom}!${i + 1}!${j + 1}`, fs[i - (r - 1)][j - (c - 1)])),
      };
    };
    return {
      getName: () => nom,
      getLastRow: () => v.length,
      getLastColumn: () => amplada(),
      getRange: rang,
    };
  };
  const full = {
    getSheetByName: sheet,
    insertSheet: (nom: string) => {
      fulls[nom] = [];
      const s = sheet(nom)!;
      return { ...s, setFrozenRows: () => undefined, setColumnWidth: () => undefined };
    },
  };

  const nouFitxer = (nom: string, carpeta: string, extra: { bytes?: Uint8Array; mime?: string } = {}) => {
    const f = { id: `f${++ids}`, nom, carpeta, creat: (rellotge += 1000), paperera: false, acces: 'PRIVATE', ...extra };
    drive.fitxers.push(f);
    return fitxer(f);
  };
  const fitxer = (f: GasSimulat['drive']['fitxers'][number]) => ({
    getId: () => f.id,
    getName: () => (f.id === 'FULL' ? opcions.nomFull ?? 'Dades Arbre' : f.nom),
    getDateCreated: () => new Date(f.creat),
    setTrashed: (t: boolean) => void (f.paperera = t),
    makeCopy: (nom: string, carpeta: { getId(): string }) => nouFitxer(nom, carpeta.getId()),
    getParents: () => {
      const l = drive.carpetes.filter((c) => c.id === f.carpeta);
      let k = 0;
      return { hasNext: () => k < l.length, next: () => carpeta(l[k++]) };
    },
    getBlob: () => ({ getBytes: () => f.bytes ?? new Uint8Array(), getContentType: () => f.mime ?? 'application/octet-stream' }),
    getSharingAccess: () => f.acces ?? 'PRIVATE',
    setSharing: (a: string) => void (f.acces = a),
  });
  const carpeta = (c: GasSimulat['drive']['carpetes'][number]) => ({
    getId: () => c.id,
    getName: () => c.nom,
    isTrashed: () => !!c.paperera,
    setDescription: () => undefined,
    getSharingAccess: () => c.acces,
    setSharing: (a: string) => void (c.acces = a),
    createFile: (b: { nom: string; bytes: Uint8Array; mime: string }) => nouFitxer(b.nom, c.id, { bytes: b.bytes, mime: b.mime }),
    getFiles: () => {
      const l = drive.fitxers.filter((f) => f.carpeta === c.id && !f.paperera);
      let k = 0;
      return { hasNext: () => k < l.length, next: () => fitxer(l[k++]) };
    },
  });

  const ctx = createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => full, openById: () => full, flush: () => undefined },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => propietats[k] ?? null,
        setProperty: (k: string, v: string) => void (propietats[k] = v),
        deleteProperty: (k: string) => void delete propietats[k],
      }),
    },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, put: (k: string, v: string) => void cache.set(k, v) }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s: string) => ({ setMimeType: () => ({ getContent: () => s }), getContent: () => s }),
    },
    Utilities: {
      sleep: (ms: number) => void esperes.push(ms),
      formatDate: (d: Date, _tz: string, f: string) => (f === 'yyyy-MM-dd' ? d.toISOString().slice(0, 10) : d.toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')),
      base64Decode: (s: string) => new Uint8Array(Buffer.from(s, 'base64')),
      base64Encode: (b: Uint8Array) => Buffer.from(b).toString('base64'),
      newBlob: (bytes: Uint8Array, mime: string, nom: string) => ({ bytes, mime, nom }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {
          if (lock.ocupat || lock.agafat) throw new Error('Lock timeout');
          lock.agafat = true;
          lock.vegades++;
        },
        releaseLock: () => void (lock.agafat = false),
      }),
    },
    DriveApp: {
      Access: { PRIVATE: 'PRIVATE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', ANYONE: 'ANYONE' },
      Permission: { NONE: 'NONE', VIEW: 'VIEW' },
      getFileById: (id: string) => {
        const f = drive.fitxers.find((x) => x.id === id);
        if (f) return fitxer(f);
        if (id !== propietats.FULL_ID) throw new Error('No existeix');
        return fitxer({ id: 'FULL', nom: '', carpeta: '', creat: 0, paperera: false });
      },
      getFolderById: (id: string) => {
        const c = drive.carpetes.find((x) => x.id === id);
        if (!c) throw new Error('No existeix');
        return carpeta(c);
      },
      createFolder: (nom: string) => {
        const c = { id: `c${++ids}`, nom, acces: 'PRIVATE' };
        drive.carpetes.push(c);
        return carpeta(c);
      },
    },
    ScriptApp: {
      getProjectTriggers: () => activadors.map((a) => ({ getHandlerFunction: () => a.funcio, _a: a })),
      deleteTrigger: (t: { _a: GasSimulat['activadors'][number] }) => void activadors.splice(activadors.indexOf(t._a), 1),
      newTrigger: (funcio: string) => {
        const a = { funcio, hora: -1 };
        const b = { timeBased: () => b, everyDays: () => b, atHour: (h: number) => ((a.hora = h), b), create: () => void activadors.push(a) };
        return b;
      },
    },
    Maps: {
      newGeocoder: () => {
        const g = {
          setRegion: () => g,
          setLanguage: () => g,
          geocode: (q: string) => {
            geocodificades.push(q);
            const r = opcions.geocodifica?.(q);
            return r ? { status: 'OK', results: [{ formatted_address: q, geometry: { location: { lat: r.lat, lng: r.lon } } }] } : { status: 'ZERO_RESULTS', results: [] };
          },
        };
        return g;
      },
    },
    console: { log: (...a: unknown[]) => logs.push(a.join(' ')), error: (...a: unknown[]) => logs.push(a.join(' ')) },
  });
  runInContext(codi, ctx, { filename: 'Codi.gs' });
  const g = ctx as unknown as Record<string, Funcio>;
  const gas: GasSimulat = {
    doGet: g.doGet as GasSimulat['doGet'],
    doPost: g.doPost as GasSimulat['doPost'],
    post: (cos) => JSON.parse((g.doPost({ postData: { contents: typeof cos === 'string' ? cos : JSON.stringify(cos), type: 'text/plain' } }) as { getContent(): string }).getContent()),
    get: (params) => JSON.parse((g.doGet({ parameter: params }) as { getContent(): string }).getContent()),
    preparaFull: g.preparaFull,
    copiaManual: g.copiaManual,
    copiaDiaria: g.copiaDiaria,
    instalaCopiaDiaria: g.instalaCopiaDiaria,
    provaLector: g.provaLector,
    provaEscriptura: g.provaEscriptura,
    provaFotos: g.provaFotos,
    revisaFotos: g.revisaFotos,
    ubicaLlocs: g.ubicaLlocs,
    desfesUbicacio: g.desfesUbicacio,
    migraNotes: g.migraNotes,
    desfesMigracioNotes: g.desfesMigracioNotes,
    geocodificades,
    esperes,
    logs,
    propietats,
    lock,
    drive,
    activadors,
    escriptures,
  };
  return gas;
}
