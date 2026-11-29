// Importador .gno de GenoPro (format modern: zip amb Data.xml).
// El format antic (OLE, "Composite Document") no es pot llegir: cal obrir-lo amb GenoPro i desar-lo de nou.
import { unzipSync, strFromU8 } from 'fflate';
import { XMLParser } from 'fast-xml-parser';
import type { ImportResult } from '../model/types';
import { buildResult, parsePoint, type RawDoc, type RawFamily, type RawIndividual } from './common';

type X = Record<string, any>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name, jpath) =>
    ['GenoPro.Individuals.Individual', 'GenoPro.Families.Family', 'GenoPro.PedigreeLinks.PedigreeLink', 'GenoPro.Places.Place', 'GenoPro.Marriages.Marriage'].includes(String(jpath)),
});

/** GenoPro escriu espais i salts de línia com a entitats numèriques (&#32; &#10;), que el parser no descodifica. */
const decodeEntities = (s: string) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));

const text = (v: unknown): string | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'string') return decodeEntities(v).trim() || undefined;
  if (typeof v === 'object' && '#text' in (v as X)) return decodeEntities(String((v as X)['#text'])).trim() || undefined;
  return undefined;
};

export function isOldGno(bytes: Uint8Array): boolean {
  return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
}

export function readGnoXml(bytes: Uint8Array): string {
  if (isOldGno(bytes)) throw new Error('Fitxer .gno de format antic (OLE). Obre-l\'i desa\'l amb GenoPro 2016 o posterior, o exporta\'l a GEDCOM.');
  const files = unzipSync(bytes);
  const name = Object.keys(files).find((n) => /(^|\/)data\.xml$/i.test(n));
  if (!name) throw new Error('El .gno no conté Data.xml');
  return strFromU8(files[name]);
}

export function importGno(bytes: Uint8Array, meta: { id: string; nom: string; fitxer: string; layoutNom: string }): ImportResult {
  const doc = parser.parse(readGnoXml(bytes)).GenoPro as X;
  const avisos: string[] = [];
  const places = new Map<string, string>();
  for (const p of doc.Places?.Place ?? []) places.set(p['@_ID'], text(p.Name) ?? '');
  const place = (id?: string) => (id ? places.get(id) ?? id : undefined);
  const marriages = new Map<string, { type?: string; date?: string; place?: string }>();
  for (const m of doc.Marriages?.Marriage ?? []) marriages.set(m['@_ID'], { type: text(m.Type), date: text(m.Date), place: place(text(m.Place)) });

  const individuals: RawIndividual[] = (doc.Individuals?.Individual ?? []).map((i: X): RawIndividual => {
    const n: X = typeof i.Name === 'object' ? i.Name : {};
    const deathOn = i.Death !== undefined || /^Y/i.test(text(i.IsDead) ?? '');
    return {
      id: i['@_ID'],
      first: text(n.First),
      middle: text(n.Middle),
      last: text(n.Last),
      last2: text(n.Last2),
      display: text(n.Display) ?? text(n._DISPLAY),
      sex: text(i.Gender),
      birth: i.Birth !== undefined ? { date: text(i.Birth?.Date), place: place(text(i.Birth?.Place)) } : undefined,
      death: deathOn ? { date: text(i.Death?.Date), place: place(text(i.Death?.Place)), isDead: true } : undefined,
      notes: text(i.Comment) ?? '',
      sources: [],
      pos: parsePoint(text(i.Position)),
    };
  });

  const famMap = new Map<string, RawFamily>();
  for (const f of doc.Families?.Family ?? []) {
    const u = text(f.Unions)?.split(/[,\s]+/)[0];
    famMap.set(f['@_ID'], {
      id: f['@_ID'],
      parentLinks: [],
      childLinks: [],
      relation: text(f.Relation),
      marriage: u ? marriages.get(u) : undefined,
      pos: parsePoint(text(f.Position)),
    });
    if (u && !marriages.has(u)) avisos.push(`${f['@_ID']}: unió ${u} sense registre Marriage`);
  }
  for (const l of doc.PedigreeLinks?.PedigreeLink ?? []) {
    const kind = String(l['@_PedigreeLink'] ?? '');
    const fid = l['@_Family'];
    const iid = l['@_Individual'];
    let f = famMap.get(fid);
    if (!f) {
      avisos.push(`PedigreeLink a una família inexistent ${fid}`);
      famMap.set(fid, (f = { id: fid, parentLinks: [], childLinks: [] }));
    }
    if (/^parent/i.test(kind)) f.parentLinks.push(iid);
    else f.childLinks.push(iid);
    if (!/^(parent|biological)$/i.test(kind)) avisos.push(`PedigreeLink ${kind}: ${iid} a ${fid}`);
  }
  const raw: RawDoc = { individuals, families: [...famMap.values()], avisos };
  return buildResult(raw, { ...meta, format: 'gno' });
}
