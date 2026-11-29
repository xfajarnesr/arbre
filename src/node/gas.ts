// Executa apps-script/Codi.gs a Node amb uns serveis de Google simulats (SpreadsheetApp, PropertiesService,
// CacheService, ContentService, Utilities). Serveix per a les proves i per generar les decisions del motor.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import type { Cell } from '../sheet/schema';

export interface GasSimulat {
  doGet(e: { parameter: Record<string, string> }): { getContent(): string };
  provaLector(): void;
  /** Crides a Utilities.sleep (ms). */
  esperes: number[];
  logs: string[];
}

export function carregaGas(fulls: Record<string, Cell[][]>, propietats: Record<string, string>): GasSimulat {
  const codi = readFileSync(resolve(import.meta.dirname, '../../apps-script/Codi.gs'), 'utf8');
  const cache = new Map<string, string>();
  const esperes: number[] = [];
  const logs: string[] = [];
  const sheet = (nom: string) => {
    const v = fulls[nom];
    if (!v) return null;
    const cols = Math.max(0, ...v.map((r) => r.length));
    return {
      getLastRow: () => v.length,
      getLastColumn: () => cols,
      getRange: (r: number, c: number, nr: number, nc: number) => ({
        getValues: () => v.slice(r - 1, r - 1 + nr).map((row) => Array.from({ length: nc }, (_, i) => row[c - 1 + i] ?? '')),
      }),
    };
  };
  const full = { getSheetByName: sheet };
  const ctx = createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => full, openById: () => full },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => propietats[k] ?? null }) },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, put: (k: string, v: string) => void cache.set(k, v) }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s: string) => ({ setMimeType: () => ({ getContent: () => s }), getContent: () => s }),
    },
    Utilities: { sleep: (ms: number) => void esperes.push(ms), formatDate: (d: Date) => d.toISOString().slice(0, 10) },
    console: { log: (...a: unknown[]) => logs.push(a.join(' ')), error: (...a: unknown[]) => logs.push(a.join(' ')) },
    JSON,
    Date,
  });
  runInContext(codi, ctx, { filename: 'Codi.gs' });
  return { doGet: ctx.doGet, provaLector: ctx.provaLector, esperes, logs };
}
