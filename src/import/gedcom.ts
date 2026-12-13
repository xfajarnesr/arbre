// Importador GEDCOM tolerant amb les exportacions de GenoPro (ANSI, POSITION, PEDIGREELINK, Marriage, PLAC…).
import type { ImportResult } from '../model/types';
import { buildResult, parsePoint, type RawDoc, type RawFamily, type RawIndividual } from './common';

export interface GedNode {
  level: number;
  xref?: string;
  tag: string;
  value: string;
  children: GedNode[];
}

/**
 * Descodifica bytes GEDCOM. GenoPro escriu "CHAR ANSI" (Windows-1252); també s'accepta UTF-8 (amb o sense BOM).
 * Si el fitxer diu UTF-8 però no ho és, es torna a Windows-1252.
 */
export function decodeGedcom(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes.subarray(3));
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4000));
  const ch = head.match(/^1 CHAR (\S+)/m)?.[1]?.toUpperCase();
  if (ch === 'UTF-8' || ch === 'UTF8') {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      /* cau a 1252 */
    }
  }
  return new TextDecoder('windows-1252').decode(bytes);
}

/** Text → arbre de nodes, amb CONC/CONT aplicats. */
export function parseGedcomLines(text: string): GedNode[] {
  const roots: GedNode[] = [];
  const stack: GedNode[] = [];
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.replace(/^\s+/, '');
    if (!line) continue;
    const m = line.match(/^(\d+)\s+(?:(@[^@]+@)\s+)?(\S+)(?: (.*))?$/);
    if (!m) continue;
    const level = Number(m[1]);
    const node: GedNode = { level, tag: m[3], value: (m[4] ?? '').replace(/@@/g, '@'), children: [] };
    if (m[2]) node.xref = m[2].slice(1, -1);
    if (node.tag === 'CONC' || node.tag === 'CONT') {
      const parent = stack[level - 1];
      if (parent) parent.value += (node.tag === 'CONT' ? '\n' : '') + node.value;
      continue;
    }
    while (stack.length > level) stack.pop();
    if (level === 0) roots.push(node);
    else stack[level - 1]?.children.push(node);
    stack[level] = node;
  }
  return roots;
}

const child = (n: GedNode, tag: string) => n.children.find((c) => c.tag === tag);
const val = (n: GedNode | undefined, ...path: string[]) => {
  let cur = n;
  for (const t of path) cur = cur && child(cur, t);
  return cur?.value.trim() || undefined;
};
const ref = (s?: string) => s?.replace(/^@|@$/g, '').trim() || undefined;

export function importGedcom(bytes: Uint8Array, meta: { id: string; nom: string; fitxer: string; layoutNom: string }): ImportResult {
  const roots = parseGedcomLines(decodeGedcom(bytes));
  const avisos: string[] = [];
  const places = new Map<string, string>();
  const marriages = new Map<string, { type?: string; date?: string; place?: string }>();
  for (const r of roots) {
    if (r.tag === 'PLAC' && r.xref) places.set(r.xref, val(r, 'NAME') ?? r.value);
    if (r.tag === 'Marriage' && r.xref) marriages.set(r.xref, { type: val(r, 'TYPE'), date: val(r, 'DATE'), place: val(r, 'PLAC') });
  }
  const placeOf = (ev?: GedNode) => {
    if (!ev) return undefined;
    const p = child(ev, 'PLAC');
    if (!p) return undefined;
    return p.value.trim() || places.get(ref(val(p, '_XREF')) ?? '') || undefined;
  };

  const individuals: RawIndividual[] = [];
  const famMap = new Map<string, RawFamily>();
  const fam = (id: string) => {
    let f = famMap.get(id);
    if (!f) famMap.set(id, (f = { id, parentLinks: [], childLinks: [] }));
    return f;
  };
  const known = new Set(['HEAD', 'TRLR', 'GLOBAL', 'GENOMAP', 'INDI', 'FAM', 'PEDIGREELINK', 'PLAC', 'Marriage', 'Occupation', 'Contact', 'SOUR', 'NOTE', 'OBJE', 'REPO', 'SUBM']);
  for (const r of roots) {
    if (!known.has(r.tag)) avisos.push(`registre no reconegut: 0 ${r.xref ? '@' + r.xref + '@ ' : ''}${r.tag}`);
    if (r.tag === 'INDI' && r.xref) {
      const name = child(r, 'NAME');
      let first = val(name, 'GIVN');
      let last = val(name, 'SURN');
      if (name && !first && !last) {
        // NAME "Nom /Cognom/" sense subetiquetes
        const m = name.value.match(/^([^/]*)\/([^/]*)\//);
        if (m) [first, last] = [m[1].trim(), m[2].trim()];
        else first = name.value.trim();
      }
      const birt = child(r, 'BIRT');
      const deat = child(r, 'DEAT');
      const notes = r.children.filter((c) => c.tag === 'NOTE').map((c) => c.value.trim());
      individuals.push({
        id: r.xref,
        first,
        middle: val(name, 'MIDDLE') ?? val(name, '_MIDDLE'),
        last,
        last2: val(name, 'LAST2') ?? val(name, '_LAST2') ?? val(name, '_SURN2'),
        display: val(name, 'DISPLAY') ?? val(name, '_DISPLAY'),
        sex: val(r, 'SEX'),
        birth: birt ? { date: val(birt, 'DATE'), place: placeOf(birt) } : undefined,
        death: deat || child(r, 'ISDEAD')
          ? { date: deat && val(deat, 'DATE'), place: placeOf(deat), isDead: !!deat || /^Y/i.test(val(r, 'ISDEAD') ?? ''), cause: deat && val(deat, 'CAUS') }
          : undefined,
        // Professions: «1 OCCU text» (estàndard). Una línia per professió; una que en porti diverses amb «;» es parteix.
        occupations: r.children.filter((c) => c.tag === 'OCCU').flatMap((c) => c.value.split(';')).map((x) => x.trim()).filter(Boolean),
        notes: notes.join('\n'),
        sources: r.children.filter((c) => c.tag === 'SOUR').map((c) => c.value.trim()).filter(Boolean),
        revisar: r.children.filter((c) => c.tag === '_REVISAR').map((c) => c.value.trim()).filter(Boolean),
        pos: parsePoint(val(r, 'POSITION')),
      });
      for (const c of r.children) {
        // FAMC/FAMS només serveixen per crear la família si no tingués registre propi.
        if ((c.tag === 'FAMC' || c.tag === 'FAMS') && ref(c.value)) fam(ref(c.value)!);
      }
    }
    if (r.tag === 'FAM' && r.xref) {
      const f = fam(r.xref);
      f.husb = ref(val(r, 'HUSB'));
      f.wife = ref(val(r, 'WIFE'));
      f.chil = r.children.filter((c) => c.tag === 'CHIL').map((c) => ref(c.value)!).filter(Boolean);
      f.relation = val(r, 'RELATION') ?? val(r, '_TIPUS');
      f.notes = r.children.filter((c) => c.tag === 'NOTE').map((c) => c.value.trim()).join('\n') || undefined;
      f.sources = r.children.filter((c) => c.tag === 'SOUR').map((c) => c.value.trim()).filter(Boolean);
      f.pos = parsePoint(val(r, 'POSITION'));
      const u = ref(val(r, 'UNIONS'))?.split(/[,\s]+/)[0];
      const mar = child(r, 'MARR');
      if (u && marriages.has(u)) f.marriage = marriages.get(u);
      else if (mar) f.marriage = { date: val(mar, 'DATE'), place: placeOf(mar), type: val(mar, 'TYPE') };
      else if (u) avisos.push(`${r.xref}: unió ${u} sense registre Marriage`);
      const div = child(r, 'DIV');
      if (div && !/^N/i.test(div.value.trim())) f.divorce = { date: val(div, 'DATE'), place: placeOf(div) };
    }
  }
  for (const r of roots) {
    if (r.tag !== 'PEDIGREELINK') continue;
    const kind = r.value.trim() || val(r, 'PEDIGREELINK') || '';
    const f = ref(val(r, 'FAMILY'));
    const i = ref(val(r, 'INDIVIDUAL'));
    if (!f || !i) {
      avisos.push('PEDIGREELINK incomplet');
      continue;
    }
    if (/^parent/i.test(kind)) fam(f).parentLinks.push(i);
    else fam(f).childLinks.push(i);
    if (!/^(parent|biological)$/i.test(kind)) avisos.push(`PEDIGREELINK ${kind}: ${i} a ${f}`);
  }
  const raw: RawDoc = { individuals, families: [...famMap.values()], avisos };
  return buildResult(raw, { ...meta, format: 'gedcom' });
}
