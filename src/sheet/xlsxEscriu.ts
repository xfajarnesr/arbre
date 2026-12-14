// Escriptura .xlsx mínima (només fflate): també la fa servir el visor per descarregar una còpia del full (4.5).
// Cel·les de text en línia i de format «text» (Sheets no hi converteix res), capçalera fixa en negreta, amplades i validació de llocs.
import { strToU8, zipSync } from 'fflate';
import { COLUMNES_LLOC, COLUMNS, TABS as TABS_FIXES, type Cell, type TabName, type Tabs } from './schema';

const esc = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r/g, '&#13;');

export const lletra = (i: number): string => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

const ESTIL_CAP = 1;
const ESTIL_TEXT = 2;

function fullXml(tab: TabName, rows: Cell[][], nLlocs: number): string {
  const cols = COLUMNS[tab];
  const xml: string[] = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'];
  xml.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
  xml.push('<cols>' + cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${(c.ample / 7).toFixed(1)}" customWidth="1"${c.kind === 'text' ? ` style="${ESTIL_TEXT}"` : ''}/>`).join('') + '</cols>');
  xml.push('<sheetData>');
  rows.forEach((row, r) => {
    xml.push(`<row r="${r + 1}">`);
    row.forEach((v, c) => {
      if (v === null || v === undefined) return;
      const ref = `${lletra(c)}${r + 1}`;
      if (r === 0) xml.push(`<c r="${ref}" s="${ESTIL_CAP}" t="inlineStr"><is><t>${esc(String(v))}</t></is></c>`);
      else if (typeof v === 'number') {
        if (Number.isFinite(v)) xml.push(`<c r="${ref}"><v>${v}</v></c>`);
      } else if (typeof v === 'boolean') xml.push(`<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`);
      else xml.push(`<c r="${ref}" s="${ESTIL_TEXT}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
    });
    xml.push('</row>');
  });
  xml.push('</sheetData>');
  const llocs = COLUMNES_LLOC[tab];
  if (llocs?.length) {
    const fi = Math.max(rows.length, 2) + 500;
    xml.push(`<dataValidations count="${llocs.length}">`);
    for (const nom of llocs) {
      const L = lletra(cols.findIndex((c) => c.nom === nom));
      xml.push(`<dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="${L}2:${L}${fi}"><formula1>Llocs!$B$2:$B$${nLlocs + 501}</formula1></dataValidation>`);
    }
    xml.push('</dataValidations>');
  }
  xml.push('</worksheet>');
  return xml.join('');
}

export function writeXlsx(tabs: Tabs & Partial<Record<'Adreces' | 'Notes', Cell[][]>>): Uint8Array {
  const nLlocs = tabs.Llocs.length;
  // 4.7: Adreces i Notes, si n'hi ha, després de les nou pestanyes de sempre.
  const TABS: TabName[] = [...TABS_FIXES, ...(['Adreces', 'Notes'] as const).filter((t) => tabs[t]?.length)];
  const fulls = tabs as unknown as Record<string, Cell[][]>;
  const files: Record<string, Uint8Array> = {};
  const put = (path: string, text: string) => (files[path] = strToU8(text));
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  put('[Content_Types].xml', H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + TABS.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>');
  put('_rels/.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  put('xl/workbook.xml', H + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + TABS.map((t, i) => `<sheet name="${t}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>');
  put('xl/_rels/workbook.xml.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + TABS.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${TABS.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  put('xl/styles.xml', H + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8E3F3"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>');
  TABS.forEach((tab, i) => put(`xl/worksheets/sheet${i + 1}.xml`, fullXml(tab, fulls[tab], nLlocs)));
  return zipSync(files, { level: 6 });
}

