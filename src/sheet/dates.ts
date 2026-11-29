// Columnes derivades d'una data: [data, any, ordre, precisio, qual]. El text és la font de veritat.
import { parseDate } from '../import/common';
import type { Cell } from './schema';

export function dateCells(date?: string): Cell[] {
  if (!date) return [null, null, null, null, null];
  const p = parseDate(date);
  const sk = p.sortKey;
  const precisio = p.year === undefined || sk === undefined ? 'sense_any' : sk % 100 ? 'dia' : Math.floor(sk / 100) % 100 ? 'mes' : 'any';
  const q = date.trim().match(/^\(?\s*(ABT|BEF|AFT|BET|EST|CAL)\b/i);
  return [date, p.year ?? null, sk ?? null, precisio, q ? q[1].toUpperCase() : 'exacta'];
}
