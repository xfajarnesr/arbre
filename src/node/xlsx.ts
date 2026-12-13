// .xlsx mínim, sense dependències noves (fflate + fast-xml-parser, que ja hi són).
// Escriu: src/sheet/xlsxEscriu.ts (també al navegador).
// Llegeix: .xlsx escrits per aquest mòdul i els que exporta Google Sheets (cadenes compartides).
import { strFromU8, unzipSync } from 'fflate';
import { XMLParser } from 'fast-xml-parser';
import type { Cell } from '../sheet/schema';
export { lletra, writeXlsx } from '../sheet/xlsxEscriu';

// ───────────── lectura ─────────────

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  isArray: (nom) => ['sheet', 'Relationship', 'si', 'row', 'c', 'r', 't'].includes(nom),
});

const text = (n: unknown): string => {
  if (n == null) return '';
  if (typeof n === 'string') return n;
  if (Array.isArray(n)) return n.map(text).join('');
  if (typeof n === 'object') {
    const o = n as Record<string, unknown>;
    if ('#text' in o) return String(o['#text']);
    if ('t' in o || 'r' in o) return text(o.t ?? '') + text(o.r ?? '');
    return '';
  }
  return String(n);
};

const colIndex = (ref: string): number => {
  let n = 0;
  for (const ch of ref.replace(/[0-9]/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** Pestanyes d'un .xlsx → files de cel·les (text, número o booleà). Les cel·les buides són null. */
export function readXlsx(bytes: Uint8Array): Record<string, Cell[][]> {
  const z = unzipSync(bytes);
  const xml = (p: string) => parser.parse(strFromU8(z[p] ?? (() => { throw new Error(`xlsx: falta ${p}`); })()));
  const wb = xml('xl/workbook.xml').workbook.sheets.sheet as { '@_name': string; '@_r:id': string }[];
  const rels = new Map((xml('xl/_rels/workbook.xml.rels').Relationships.Relationship as { '@_Id': string; '@_Target': string }[]).map((r) => [r['@_Id'], r['@_Target']]));
  const shared: string[] = z['xl/sharedStrings.xml'] ? ((xml('xl/sharedStrings.xml').sst?.si ?? []) as unknown[]).map(text) : [];
  const out: Record<string, Cell[][]> = {};
  for (const s of wb) {
    let target = rels.get(s['@_r:id'])!;
    target = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const rows = (xml(target).worksheet.sheetData?.row ?? []) as { '@_r'?: string; c?: Record<string, unknown>[] }[];
    const grid: Cell[][] = [];
    rows.forEach((row, k) => {
      const r = row['@_r'] ? Number(row['@_r']) - 1 : k;
      const cells: Cell[] = [];
      for (const c of row.c ?? []) {
        const ref = c['@_r'] as string | undefined;
        const col = ref ? colIndex(ref) : cells.length;
        const t = c['@_t'] as string | undefined;
        const v = c.v === undefined ? undefined : text(c.v);
        let val: Cell = null;
        if (t === 's') val = shared[Number(v)] ?? null;
        else if (t === 'inlineStr') val = text(c.is);
        else if (t === 'str' || t === 'e') val = v ?? null;
        else if (t === 'b') val = v === '1';
        else if (v !== undefined && v !== '') val = Number(v);
        while (cells.length < col) cells.push(null);
        cells[col] = val;
      }
      while (grid.length < r) grid.push([]);
      grid[r] = cells;
    });
    out[s['@_name']] = grid;
  }
  return out;
}
