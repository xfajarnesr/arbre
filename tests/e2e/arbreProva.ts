// Arbre inventat per a les proves de navegador (4.5): cap dada real. Unes 45 persones en 7 generacions, amb dates
// exactes, aproximades, sense data, difunts sense data i persones de més de 100 anys sense defunció.
import { computeGenerations } from '../../src/analysis/generations';
import { importGedcom } from '../../src/import/gedcom';
import type { TreeFile } from '../../src/model/types';

export const COGNOMS = ['Vidal', 'Puig', 'Serra', 'Soler', 'Roca', 'Pons', 'Mas', 'Font', 'Riba', 'Coll', 'Sala', 'Bosch', 'Camps', 'Rius', 'Prat', 'Vila'];
export const LLOCS = [
  { nom: 'Caldes de Montbui', ambit: 'Vallès Oriental' },
  { nom: 'Sabadell', ambit: 'Vallès Occidental' },
  { nom: 'Vic', ambit: 'Osona' },
];

export function arbreProva(id = 'prova', nom = 'Prova'): TreeFile {
  const cog = COGNOMS;
  let n = 0, f = 0;
  const L: string[] = ['0 HEAD', '1 CHAR UTF-8'];
  const ind = (noms: string, c1: string, s: 'M' | 'F', naix?: string, mort?: string | true, lloc = 0) => {
    const x = `@I${++n}@`;
    L.push(`0 ${x} INDI`, `1 NAME ${noms} /${c1}/`, `1 SEX ${s}`);
    if (naix) L.push('1 BIRT', `2 DATE ${naix}`, `2 PLAC ${LLOCS[lloc % LLOCS.length].nom}`);
    if (mort === true) L.push('1 DEAT Y');
    else if (mort) L.push('1 DEAT', `2 DATE ${mort}`);
    return x;
  };
  const fam = (h: string, w: string, fills: string[], data?: string, divorci?: string) => {
    L.push(`0 @F${++f}@ FAM`, `1 HUSB ${h}`, `1 WIFE ${w}`, ...fills.map((c) => `1 CHIL ${c}`));
    if (data) L.push('1 MARR', `2 DATE ${data}`);
    if (divorci) L.push('1 DIV', `2 DATE ${divorci}`, `2 PLAC ${LLOCS[0].nom}`);
  };
  const extra = (fill: string, c1: string, c2: string, any: number, prof: number) => {
    if (prof === 0) return;
    const pa = ind(['Ramon', 'Francesc', 'Isidre', 'Jaume'][prof % 4], c1, 'M', String(any - 28), String(any + 40), prof);
    const ma = ind(['Josepa', 'Francesca', 'Eulàlia', 'Magdalena'][prof % 4], c2, 'F', `ABT ${any - 25}`, undefined, prof + 1);
    fam(pa, ma, [fill], String(any - 2));
    extra(pa, c1, cog[(prof * 3) % 16], any - 28, prof - 1);
    if (prof > 1) extra(ma, c2, cog[(prof * 5) % 16], any - 25, prof - 1);
  };
  const bes = cog.slice(0, 8).map((c, i) => ind(i % 2 ? 'Rosa' : 'Pere', c, i % 2 ? 'F' : 'M', i < 2 ? 'ABT 1880' : i < 4 ? '3 MAR 1885' : i < 6 ? '1890' : undefined, i < 4 ? (i % 2 ? '12 JAN 1960' : '1950') : i < 6 ? true : undefined, i));
  const avis = [ind('Joan', cog[0], 'M', '14 FEB 1912', '2 DEC 1990'), ind('Maria', cog[3], 'F', '20 JUN 1915', '1 JUN 2015', 1), ind('Josep', cog[4], 'M', '5 MAY 1920', '2001', 2), ind('Teresa', cog[7], 'F', '8 AUG 1925')];
  fam(bes[0], bes[1], [avis[0], ind('Anna', cog[0], 'F', '1914')], '1910');
  fam(bes[2], bes[3], [avis[1]], '12 MAY 1912');
  fam(bes[4], bes[5], [avis[2], ind('Lluís', cog[4], 'M', 'BET 1918 AND 1922', 'ABT 1980')]);
  fam(bes[6], bes[7], [avis[3]]);
  const pare = ind('Jordi', cog[0], 'M', '11 NOV 1950'), mare = ind('Montse', cog[4], 'F', '30 DEC 1953', undefined, 1);
  fam(avis[0], avis[1], [pare, ind('Carme', cog[0], 'F', '1948', true)], '1946');
  const enric = ind('Enric', cog[4], 'M', '1956', '2020', 2);
  fam(avis[2], avis[3], [mare, enric], '1949');
  // 4.2: l'Enric es va divorciar de la Glòria (amb un fill) i es va tornar a casar amb la Pilar.
  fam(enric, ind('Glòria', cog[10], 'F', '1958'), [ind('Marc', cog[4], 'M', '1980')], '1978', '1985');
  fam(enric, ind('Pilar', cog[7], 'F', '1960'), [], '1990');
  const arrel = ind('Xavier', cog[0], 'M', '15 APR 1985');
  const parella = ind('Laia', cog[10], 'F', '2 SEP 1987', undefined, 2);
  fam(pare, mare, [arrel, ind('Núria', cog[0], 'F', '1988')], '1983');
  fam(arrel, parella, [ind('Pau', cog[0], 'M', '10 JAN 2018'), ind('Jana', cog[0], 'F', '2021')], '2015');
  extra(bes[0], cog[0], cog[12], 1880, 3);
  extra(bes[1], cog[1], cog[13], 1880, 2);
  extra(bes[2], cog[2], cog[14], 1885, 1);
  L.push('0 TRLR');
  const r = importGedcom(new TextEncoder().encode(L.join('\n')), { id, nom, fitxer: `${id}.ged`, layoutNom: 'prova' });
  const idArrel = Object.keys(r.tree.persones).find((k) => r.tree.persones[k].noms === 'Xavier')!;
  const g = computeGenerations(r.tree, idArrel);
  return { ...r.tree, id, nom, arrel: g.arrel, generacio: g.gen };
}

/**
 * 4.13b: arbres inventats d'altres mides per a les estadístiques. «gran»: unes 450 persones en 11 generacions (una sola
 * branca a les més antigues, dades que falten). «petit»: 4 generacions, gairebé sense dates.
 */
export function arbreMida(mida: 'gran' | 'petit', id = 'prova', nom = 'Prova'): TreeFile {
  let llavor = 7, n = 0, f = 0;
  const rn = () => (llavor = (llavor * 9301 + 49297) % 233280) / 233280;
  const un = <T>(xs: T[]) => xs[Math.floor(rn() * rn() * xs.length)];
  const L: string[] = ['0 HEAD', '1 CHAR UTF-8'], gran = mida === 'gran';
  const H = ['Josep', 'Joan', 'Antoni', 'Jaume', 'Francesc', 'Manel', 'Pere', 'Jordi', 'Ramon', 'Lluís', 'Miquel', 'Marc'], D = ['Maria', 'Isabel', 'Marta', 'Rosa', 'Teresa', 'Anna', 'Antònia', 'Carme', 'Eulàlia', 'Laia', 'Núria'];
  const MES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const ind = (c: string, s: 'M' | 'F', any: number, lloc: number, arrel = false) => {
    const x = `@I${++n}@`, sap = arrel || rn() < (gran ? (any < 1850 ? 0.25 : 0.62) : 0.35);
    L.push(`0 ${x} INDI`, `1 NAME ${arrel ? 'Xavier' : un(s === 'M' ? H : D)} /${c}/`, `1 SEX ${s}`);
    if (sap) L.push('1 BIRT', `2 DATE ${rn() < 0.7 ? `${1 + Math.floor(rn() * 28)} ${MES[Math.floor(rn() * 12)]} ` : ''}${any}`, ...(rn() < 0.72 ? [`2 PLAC ${LLOCS[lloc % LLOCS.length].nom}`] : []));
    if (any < 1945 && rn() < (gran ? 0.6 : 0.2)) L.push('1 DEAT', `2 DATE ${any + Math.round(rn() < 0.15 ? rn() * 40 : 48 + rn() * 46)}`);
    return x;
  };
  const fam = (h: string, w: string, fills: string[], any?: number) => (L.push(`0 @F${++f}@ FAM`, `1 HUSB ${h}`, `1 WIFE ${w}`, ...fills.map((c) => `1 CHIL ${c}`)), any && rn() < 0.6 && L.push('1 MARR', `2 DATE ${any}`));
  const avall = (x: string, sexe: 'M' | 'F', c: string, any: number, lloc: number, files: number) => {
    if (files <= 0 || rn() < 0.4) return;
    const s2 = sexe === 'M' ? 'F' : 'M', p = ind(un(COGNOMS), s2, any + 2, lloc), fills: string[] = [];
    for (let i = 0, m = 1 + Math.floor(rn() * 2.6); i < m; i++) {
      const s = rn() < 0.52 ? 'M' : 'F', a = any + 26 + i * 3, l = rn() < 0.8 ? lloc : lloc + 1, y = ind(c, s, a, l);
      fills.push(y);
      avall(y, s, c, a, l, files - 1);
    }
    fam(sexe === 'M' ? x : p, sexe === 'M' ? p : x, fills, any + 24);
  };
  const amunt = (x: string, c: string, any: number, k: number, pos: number) => {
    const maxim = gran ? (pos >> Math.max(0, k - 3) === 5 || k < 3 ? 9 : 5) : 3;
    if (k >= maxim || (k > 3 && rn() < 0.3 && maxim < 9)) return;
    const lloc = k >= 2 ? pos >> Math.max(0, k - 2) : pos, c2 = COGNOMS[(pos * 2 + k * 3 + 1) % 16];
    const pa = ind(c, 'M', any - 29, lloc), ma = ind(c2, 'F', any - 27, lloc + (k < 2 ? 1 : 0)), fills = [x];
    if (k && k < 6) for (let i = 0, m = Math.floor(rn() * (gran ? 4 : 1.6)); i < m; i++) {
      const s = rn() < 0.5 ? 'M' : 'F', y = ind(c, s, any + 2 + i * 3, lloc);
      fills.push(y);
      avall(y, s, c, any + 2 + i * 3, lloc, Math.min(gran ? 3 : 1, k));
    }
    fam(pa, ma, fills, any - 2);
    amunt(pa, c, any - 29, k + 1, pos * 2);
    if (k < 4 || maxim < 9 || rn() < 0.75) amunt(ma, c2, any - 27, k + 1, pos * 2 + 1);
  };
  const arrel = ind('Vidal', 'M', 1985, 0, true);
  avall(arrel, 'M', 'Vidal', 1985, 0, 1);
  amunt(arrel, 'Vidal', 1985, 0, 0);
  L.push('0 TRLR');
  const r = importGedcom(new TextEncoder().encode(L.join('\n')), { id, nom, fitxer: `${id}.ged`, layoutNom: 'prova' });
  const g = computeGenerations(r.tree, Object.keys(r.tree.persones).find((k) => r.tree.persones[k].noms === 'Xavier')!);
  return { ...r.tree, id, nom, arrel: g.arrel, generacio: g.gen };
}

/** Família inventada de la Laia: els seus pares i avis, i la parella i els fills que també són a l'arbre de prova. */
export function arbreMare(id = 'mare', nom = 'Mare'): TreeFile {
  const gent: [string, string, 'M' | 'F', string][] = [
    ['Laia', 'Sala', 'F', '2 SEP 1987'], ['Xavier', 'Vidal', 'M', '15 APR 1985'], ['Pau', 'Vidal', 'M', '10 JAN 2018'], ['Jana', 'Vidal', 'F', '2021'],
    ['Oriol', 'Sala', 'M', '1955'], ['Berta', 'Coll', 'F', '1957'], ['Narcís', 'Sala', 'M', '1925'], ['Quima', 'Prat', 'F', '1928'], ['Bernat', 'Coll', 'M', '1930'], ['Neus', 'Rius', 'F', '1931'],
  ];
  const fam: [number, number, number[]][] = [[2, 1, [3, 4]], [5, 6, [1]], [7, 8, [5]], [9, 10, [6]]];
  const L = ['0 HEAD', '1 CHAR UTF-8', ...gent.flatMap(([n, c, s, d], i) => [`0 @I${i + 1}@ INDI`, `1 NAME ${n} /${c}/`, `1 SEX ${s}`, '1 BIRT', `2 DATE ${d}`]), ...fam.flatMap(([h, w, f], i) => [`0 @F${i + 1}@ FAM`, `1 HUSB @I${h}@`, `1 WIFE @I${w}@`, ...f.map((x) => `1 CHIL @I${x}@`)]), '0 TRLR'];
  const r = importGedcom(new TextEncoder().encode(L.join('\n')), { id, nom, fitxer: `${id}.ged`, layoutNom: 'prova' });
  const g = computeGenerations(r.tree, Object.keys(r.tree.persones).find((k) => r.tree.persones[k].noms === 'Laia')!);
  return { ...r.tree, id, nom, arrel: g.arrel, generacio: g.gen };
}
