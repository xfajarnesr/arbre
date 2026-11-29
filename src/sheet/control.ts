// Suma de control per pestanya i columna: serveix per comprovar que el full de Google conté exactament el que s'hi va escriure,
// sense haver de moure les dades. Text: hash FNV-1a de la columna (valors units amb U+0001); números i booleans: nombre de cel·les plenes.
import { COLUMNS, TABS, type Cell, type Tabs } from './schema';

export function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

export interface ControlTab {
  files: number;
  columnes: Record<string, string | number>;
}

export function control(tabs: Tabs): Record<string, ControlTab> {
  const out: Record<string, ControlTab> = {};
  for (const t of TABS) {
    const rows = tabs[t].slice(1);
    const columnes: Record<string, string | number> = {};
    COLUMNS[t].forEach((c, i) => {
      const v = (r: Cell[]) => (r[i] == null ? '' : String(r[i]));
      columnes[c.nom] = c.kind === 'text' ? fnv(rows.map(v).join('\u0001')) : rows.filter((r) => v(r) !== '').length;
    });
    out[t] = { files: rows.length, columnes };
  }
  return out;
}
