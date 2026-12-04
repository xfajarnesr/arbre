// Dates escrites en català ↔ text GEDCOM (3.2). El text GEDCOM continua sent la font de veritat del full:
// el formulari ensenya la data en català, la torna a convertir i mostra com l'ha entesa abans de desar.
import { canonDate } from '../import/common';
import { esGedcom } from './motor';

const GED = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MESOS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
/** Noms i abreviatures que s'accepten (sense accents). També el castellà i les abreviatures GEDCOM. */
const NOMS_MES: string[][] = [
  ['gener', 'gen', 'jan', 'enero'], ['febrer', 'febr', 'feb', 'febrero'], ['marc', 'mar', 'marzo'], ['abril', 'abr', 'apr'], ['maig', 'mai', 'may', 'mayo'],
  ['juny', 'jun', 'junio'], ['juliol', 'jul', 'julio'], ['agost', 'ag', 'ago', 'aug', 'agosto'], ['setembre', 'set', 'sep', 'sept', 'septiembre'],
  ['octubre', 'oct'], ['novembre', 'nov', 'noviembre'], ['desembre', 'des', 'dec', 'diciembre'],
];
const MES_DE = new Map(NOMS_MES.flatMap((noms, i) => noms.map((n) => [n, i + 1] as const)));

export type DataCa = { ok: true; gedcom: string; text: string } | { ok: false; error: string };

const pla = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’´`]/g, "'").replace(/\bd'/g, 'de ').replace(/\bl'/g, '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim().replace(/(?<=\d)\.$/, '');

/** Una data sense qualificador («9 de febrer de 1900», «2/1900», «9 de febrer», «1900») → «9 Feb 1900». */
function simple(s: string): string | { error: string } {
  const t = s.replace(/^(?:(?:el|al|del|de|dia|any) )+/, '').trim();
  const mes = (m: number) => (m >= 1 && m <= 12 ? GED[m - 1] : null);
  const dm = (d: string, m: number, a?: string) => {
    const nom = mes(m);
    if (!nom) return { error: `No hi ha cap mes ${m}.` };
    const dia = Number(d);
    if (dia < 1 || dia > 31) return { error: `No hi ha cap dia ${dia}.` };
    return a ? `${dia} ${nom} ${a}` : `${dia} ${nom}`;
  };
  let r: RegExpMatchArray | null;
  if (/^\d{3,4}$/.test(t)) return t;
  if ((r = t.match(/^(\d{1,2}) ?[/.-] ?(\d{1,2}) ?[/.-] ?(\d{3,4})$/))) return dm(r[1], Number(r[2]), r[3]);
  if ((r = t.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return dm(r[3], Number(r[2]), r[1]);
  if ((r = t.match(/^(\d{1,2}) ?[/.] ?(\d{4})$/))) return mes(Number(r[1])) ? `${mes(Number(r[1]))} ${r[2]}` : { error: `No hi ha cap mes ${r[1]}.` };
  if (/^\d{1,2} ?[/.-] ?\d{1,2} ?[/.-] ?\d{1,2}$/.test(t)) return { error: 'Escriu l’any amb quatre xifres.' };
  if ((r = t.match(/^(\d{1,2})(?:r|er|n|t|e)? ?(?:de )?([a-z]+)\.?(?: (?:de |del |de l'any |any )?(\d+))?$/)) && MES_DE.has(r[2])) {
    if (r[3] && r[3].length < 3) return { error: 'Escriu l’any amb quatre xifres.' };
    return dm(r[1], MES_DE.get(r[2])!, r[3]);
  }
  if ((r = t.match(/^([a-z]+)\.? (?:de |del |de l'any |any )?(\d{3,4})$/)) && MES_DE.has(r[1])) return `${GED[MES_DE.get(r[1])! - 1]} ${r[2]}`;
  if (MES_DE.has(t)) return { error: 'Falta el dia o l’any.' };
  if (/^\d{1,2}$/.test(t)) return { error: 'Escriu l’any amb quatre xifres.' };
  if (/^\d{3,4} ?- ?\d{3,4}$/.test(t)) return { error: `Per a un interval escriu «entre ${t.split('-')[0].trim()} i ${t.split('-')[1].trim()}».` };
  return { error: 'No entenc aquesta data. Exemples: «9 de febrer de 1900», «febrer de 1900», «cap a 1900», «abans de 1850», «entre 1880 i 1890», «9 de febrer».' };
}

const QUAL: [RegExp, string][] = [
  [/^(?:cap al?|vers(?: el)?|al voltant del?|aproximadament(?: el)?|aprox\.?|circa|ca\.|c\.|~) ?/, 'ABT'],
  [/^(?:abans del?|abans|<) ?/, 'BEF'],
  [/^(?:despres del?|despres|>) ?/, 'AFT'],
  [/^(?:estimada|estimat|estimacio)\b:? ?/, 'EST'],
  [/^(?:calculada|calculat)\b:? ?/, 'CAL'],
  [/^(?:des del?|a partir del?) /, 'FROM'],
  [/^(?:fins al?|fins) /, 'TO'],
];

function gedcomDe(entrada: string): string | { error: string } {
  let s = pla(entrada);
  const un = (q: string, x: string) => {
    const d = simple(x);
    return typeof d === 'string' ? `${q} ${d}` : d;
  };
  const dos = (q: string, x: string, i: string, y: string) => {
    const a = simple(x), b = simple(y);
    if (typeof a !== 'string') return a;
    if (typeof b !== 'string') return b;
    return `${q} ${a} ${i} ${b}`;
  };
  let r: RegExpMatchArray | null;
  if ((r = s.match(/^entre (.+?) i (.+)$/))) return dos('BET', r[1], 'AND', r[2]);
  if (/^entre\b/.test(s)) return { error: 'Un interval necessita dues dates: «entre 1880 i 1890».' };
  if ((r = s.match(/^del? (.+?) al? (.+)$/))) return dos('FROM', r[1], 'TO', r[2]);
  for (const [re, q] of QUAL)
    if (re.test(s)) {
      s = s.replace(re, '');
      return s ? un(q, s) : { error: 'Falta la data.' };
    }
  if (/\?$/.test(s)) return un('ABT', s.replace(/ ?\?+$/, ''));
  return simple(s);
}

/** Interpreta el que s'ha escrit. Accepta també el text GEDCOM tal qual («ABT 1900»). Buit → data buida. */
export function parseDataCa(entrada: string): DataCa {
  const t = entrada.trim();
  if (!t) return { ok: true, gedcom: '', text: '' };
  const g = gedcomDe(t);
  if (typeof g === 'string') return { ok: true, gedcom: g, text: gedcomACa(g) };
  const c = canonDate(t);
  if (esGedcom(c)) return { ok: true, gedcom: c, text: gedcomACa(c) };
  return { ok: false, error: g.error };
}

function simpleACa(d: string): string | null {
  const r = d.match(/^(?:(?:(\d{1,2}) )?([A-Z][a-z]{2}) ?)?(\d{3,4})?$/);
  if (!r || !d) return null;
  const [, dia, mes, any] = r;
  if (!mes) return any ?? null;
  const m = GED.indexOf(mes);
  if (m < 0) return null;
  const nom = MESOS[m];
  if (!dia) return any ? `${nom} de ${any}` : null;
  const de = /^[ao]/.test(nom) ? 'd’' : 'de ';
  return `${Number(dia)} ${de}${nom}${any ? ` de ${any}` : ''}`;
}

/** «cap a 1900», però «cap al 9 de febrer de 1900». */
const amb = (prep: 'a' | 'de', x: string) => {
  if (/^\d{3,4}$/.test(x)) return `${prep} ${x}`;
  if (/^(1|11) /.test(x)) return `${prep === 'a' ? 'a l’' : 'de l’'}${x}`;
  if (/^\d/.test(x)) return `${prep}l ${x}`;
  return /^[ao]/.test(x) ? `${prep === 'a' ? 'a l’' : 'd’'}${x}` : `${prep} ${x}`;
};

/** Text GEDCOM → català. El que no se sap dir (any doble, text lliure) es deixa tal com és. */
export function gedcomACa(gedcom: string): string {
  const g = canonDate(gedcom);
  if (!g) return '';
  const s = (x: string) => simpleACa(x);
  let r: RegExpMatchArray | null;
  const dos = (a: string, b: string, f: (x: string, y: string) => string) => {
    const x = s(a), y = s(b);
    return x && y ? f(x, y) : gedcom;
  };
  if ((r = g.match(/^BET (.+?) AND (.+)$/))) return dos(r[1], r[2], (x, y) => `entre ${/^(1|11) /.test(x) ? 'l’' : /^\d{1,2} /.test(x) ? 'el ' : ''}${x} i ${/^(1|11) /.test(y) ? 'l’' : /^\d{1,2} /.test(y) ? 'el ' : ''}${y}`);
  if ((r = g.match(/^FROM (.+?) TO (.+)$/))) return dos(r[1], r[2], (x, y) => `${amb('de', x)} ${amb('a', y)}`);
  if ((r = g.match(/^(ABT|BEF|AFT|EST|CAL|FROM|TO) (.+)$/))) {
    const x = s(r[2]);
    if (!x) return gedcom;
    switch (r[1]) {
      case 'ABT': return `cap ${amb('a', x)}`;
      case 'BEF': return `abans ${amb('de', x)}`;
      case 'AFT': return `després ${amb('de', x)}`;
      case 'EST': return `estimat: ${x}`;
      case 'CAL': return `calculat: ${x}`;
      case 'FROM': return `des ${amb('de', x)}`;
      default: return `fins ${amb('a', x)}`;
    }
  }
  return s(g) ?? gedcom;
}

/** Frase curta sobre la precisió, per acompanyar la interpretació al formulari. */
export function precisioCa(gedcom: string): string {
  if (!gedcom) return '';
  if (/^(ABT|EST|CAL)\b/.test(gedcom)) return 'data aproximada';
  if (/^(BEF|AFT|TO|FROM(?!.* TO ))\b/.test(gedcom)) return 'límit';
  if (/^(BET|FROM)\b/.test(gedcom)) return 'interval';
  if (!/\d{3,4}$/.test(gedcom)) return 'sense any';
  if (/^\d{3,4}$/.test(gedcom)) return 'només l’any';
  if (/^[A-Z]/.test(gedcom)) return 'mes i any';
  return 'dia exacte';
}
