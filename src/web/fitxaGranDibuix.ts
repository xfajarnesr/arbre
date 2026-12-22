// La fitxa gran refeta (22/12, opció C triada pel Xavi): la família dibuixada com al mapa, la vida en una línia i la
// frase que la resumeix. Tot pur (sense DOM): posicions i text, que es proven a Node; fitxaGran.ts hi posa els colors.
import { gedcomACa } from '../edit/datesCa';
import { parseDate } from '../import/common';
import type { Tree } from '../model/types';
import type { DadesFG } from './fitxaGranDades';

// ── Família propera ───────────────────────────────────────────────────────
export interface NodeF {
  rol: 'avi' | 'pare' | 'jo' | 'parella' | 'fill';
  id?: string;
  /** Falta: el pare, la mare o la parella. */
  falta?: 'pare' | 'mare' | 'parella';
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface LiniaF {
  d: string;
  /** La línia és del color del llinatge d'aquesta persona (com al mapa: el del fill). Sense: tinta. */
  de?: string;
  tipus?: 'falta' | 'divorci';
}
export interface ArbreF {
  ample: number;
  alt: number;
  nodes: NodeF[];
  linies: LiniaF[];
  /** Pares que no hi caben (més de dos): van a la llista de sota. */
  altresPares: string[];
}

const H = 46, H_JO = 56, SALT = 34;

/** Camí ortogonal amb les cantonades arrodonides. */
function cami(pts: [number, number][], r = 12): string {
  let d = `M${n(pts[0][0])} ${n(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (!l1 || !l2) continue;
    const k = Math.min(r, l1 / 2, l2 / 2);
    d += `L${n(b[0] - ((b[0] - a[0]) / l1) * k)} ${n(b[1] - ((b[1] - a[1]) / l1) * k)}Q${n(b[0])} ${n(b[1])} ${n(b[0] + ((c[0] - b[0]) / l2) * k)} ${n(b[1] + ((c[1] - b[1]) / l2) * k)}`;
  }
  const f = pts[pts.length - 1];
  return `${d}L${n(f[0])} ${n(f[1])}`;
}
const n = (x: number) => Math.round(x * 10) / 10;

const paresDe = (t: Tree, id: string) => [...new Set(Object.values(t.unions).filter((u) => u.fills.includes(id)).flatMap((u) => u.parella))].filter((p) => t.persones[p]);
/** Pare a l'esquerra i mare a la dreta (si no se'n sap el sexe, l'ordre de la unió). */
function parella(t: Tree, ids: string[]): [string | undefined, string | undefined, string[]] {
  const mare = ids.find((p) => t.persones[p].sexe === 'F');
  const pare = ids.find((p) => p !== mare && t.persones[p].sexe !== 'F');
  const resta = ids.filter((p) => p !== mare && p !== pare);
  return [pare ?? (mare ? undefined : resta.shift()), mare ?? resta.shift(), resta];
}

export function arbreProper(t: Tree, d: DadesFG, ample: number): ArbreF {
  const W = Math.max(280, ample), T = Math.min(W, 880), estret = W < 560, g = estret ? 8 : 14;
  const cx = W / 2, x0 = cx - T / 2;
  const nodes: NodeF[] = [], linies: LiniaF[] = [];
  const posa = (rol: NodeF['rol'], x: number, y: number, w: number, qui: { id?: string; falta?: NodeF['falta'] }, h = H) => {
    const k: NodeF = { rol, ...qui, x: x - w / 2, y, w, h };
    nodes.push(k);
    return k;
  };
  let y = 0;
  const [pare, mare, altresPares] = parella(t, d.pares);
  const costat = [cx - T / 4, cx + T / 4];
  const avis = [pare, mare].map((p) => (p ? parella(t, paresDe(t, p)) : [undefined, undefined]));
  if (avis.some(([a, b]) => a || b)) {
    const w = Math.min(estret ? 200 : 170, (T - 3 * g) / 4);
    avis.forEach(([a, b], i) => {
      const p = i ? mare : pare;
      const xs = [costat[i] - (w + g) / 2, costat[i] + (w + g) / 2];
      [a, b].forEach((id, j) => {
        if (!id) return;
        posa('avi', xs[j], y, w, { id });
        linies.push({ d: cami([[xs[j], y + H], [xs[j], y + H + SALT / 2], [costat[i], y + H + SALT / 2], [costat[i], y + H + SALT + 4]]), de: p });
      });
    });
    y += H + SALT;
  }
  const us = d.parelles, sola = us.length === 1;
  const ambNode = sola && !!us[0].id;
  const wJo = Math.min(estret ? 170 : 230, (T - g * 2) / 2), wPa = estret ? Math.min(150, (T - g * 2) / 2) : 180;
  const sep = estret ? 16 : 40;
  const xJo = ambNode ? cx - (wPa + sep) / 2 : cx;
  const yJo = y + H + SALT;
  ([[pare, 'pare'], [mare, 'mare']] as const).forEach(([id, que], i) => {
    posa('pare', costat[i], y, Math.min(200, (T - g) / 2), id ? { id } : { falta: que });
    const x = xJo + (i ? 5 : -5);
    linies.push({ d: cami([[costat[i], y + H], [costat[i], y + H + SALT / 2], [x, y + H + SALT / 2], [x, yJo + 4]]), ...(id ? { de: d.id } : { tipus: 'falta' as const }) });
  });
  posa('jo', xJo, yJo, wJo, { id: d.id }, H_JO);
  y = yJo + H_JO;
  const mig = yJo + H_JO / 2;

  if (sola) {
    const u = us[0];
    let xT = xJo;
    if (ambNode) {
      const xPa = xJo + wJo / 2 + sep + wPa / 2;
      posa('parella', xPa, mig - H / 2, wPa, { id: u.id });
      linies.push({ d: `M${n(xJo + wJo / 2)} ${n(mig)}H${n(xPa - wPa / 2)}`, ...(u.divorci ? { tipus: 'divorci' as const } : {}) });
      xT = xJo + wJo / 2 + sep / 2;
    }
    const fs = u.fills;
    if (fs.length) {
      const min = estret ? 100 : 132, cols0 = Math.max(1, Math.floor((T + g) / (min + g)));
      const files = Math.ceil(fs.length / cols0), cols = files > 1 ? Math.max(1, Math.floor((T - 16 + g) / (min + g))) : fs.length;
      const util = fs.length > cols ? T - 16 : T, w = Math.min(170, (util - (cols - 1) * g) / cols);
      const nf = Math.ceil(fs.length / cols), rail = x0 + 4;
      for (let f = 0; f < nf; f++) {
        const fila = fs.slice(f * cols, (f + 1) * cols), top = y + SALT + f * (H + SALT * 0.8), bus = top - SALT / 2;
        const tot = fila.length * w + (fila.length - 1) * g;
        const esq = nf > 1 ? x0 + 16 : cx - tot / 2;
        fila.forEach((id, j) => {
          const x = esq + w / 2 + j * (w + g);
          posa('fill', x, top, w, { id });
          linies.push({ d: f ? cami([[rail, y + SALT / 2 + 12], [rail, bus], [x, bus], [x, top + 4]]) : cami([[xT, ambNode ? mig : y], [xT, bus], [x, bus], [x, top + 4]]), de: id });
        });
        if (f === 1) linies.push({ d: cami([[xT, bus - H - SALT * 0.8], [rail, bus - H - SALT * 0.8], [rail, y + SALT / 2 + 14]]), de: fila[0] });
      }
      y += SALT + nf * H + (nf - 1) * SALT * 0.8;
    }
  } else if (us.length) {
    // Diverses parelles: una fila per a cadascuna, amb els seus fills al costat.
    const rail = x0 + 5, wP = estret ? 128 : 180, xP = x0 + 22 + wP / 2, xF = x0 + 22 + wP + 26;
    const min = estret ? 100 : 132, dins = x0 + T - xF, cols = Math.max(1, Math.floor((dins + g) / (min + g)));
    y += SALT;
    for (const u of us) {
      const k = Math.min(cols, Math.max(1, u.fills.length)), w = Math.min(170, (dins - (k - 1) * g) / k);
      const files = Math.max(1, Math.ceil(u.fills.length / cols)), yc = y + H / 2;
      linies.push({ d: cami([[xJo, yJo + H_JO], [xJo, yJo + H_JO + SALT / 2], [rail, yJo + H_JO + SALT / 2], [rail, yc], [xP - wP / 2, yc]]), ...(u.divorci ? { tipus: 'divorci' as const } : {}) });
      posa('parella', xP, y, wP, u.id ? { id: u.id } : { falta: 'parella' });
      u.fills.forEach((id, i) => {
        const f = Math.floor(i / cols), x = xF + w / 2 + (i % cols) * (w + g), yf = y + f * (H + 18);
        posa('fill', x, yf, w, { id });
        linies.push({ d: cami([[xP + wP / 2, yc], [xF - 13, yc], [xF - 13, yf - 9], [x, yf - 9], [x, yf + 4]], 8), de: id });
      });
      y += files * H + (files - 1) * 18 + 22;
    }
    y -= 22;
  }
  return { ample: W, alt: Math.ceil(y + 2), nodes, linies, altresPares };
}

// ── La vida en una línia ──────────────────────────────────────────────────
export interface Fita {
  any: number;
  tipus: 'neix' | 'unio' | 'divorci' | 'fill' | 'mor' | 'avui';
  text: string;
  aprox?: boolean;
  id?: string;
}
export interface Vida {
  de: number;
  fins: number;
  /** El final no és una data: viu («avui») o no se sap quan va morir («incert»). */
  final: 'mor' | 'avui' | 'incert';
  fites: Fita[];
  cases: { de: number; fins: number; nom: string; obert: boolean }[];
}
const APROX = /^\s*(ABT|EST|CAL|BEF|AFT|BET|FROM|TO|INT)\b/i;
const curt = (lloc = '') => lloc.replace(/\s*\([^()]*\)\s*$/, '');

/** Res si no se'n sap l'any de naixement o no hi ha res més per posar-hi. */
export function vidaDe(t: Tree, d: DadesFG, avui = new Date()): Vida | null {
  const p = t.persones[d.id], de = p?.naixement.year;
  if (!de) return null;
  const nom = (id?: string) => (id && t.persones[id]?.noms) || '';
  const fites: Fita[] = [{ any: de, tipus: 'neix', text: curt(d.naixement.lloc) || 'neix', aprox: APROX.test(p.naixement.date ?? '') }];
  for (const u of d.parelles) {
    if (u.any && u.any >= de) fites.push({ any: u.any, tipus: 'unio', text: `${u.tipus === 'Matrimoni' ? 'es casa' : 'unió'}${nom(u.id) ? ` amb ${nom(u.id)}` : ''}`, ...(u.id ? { id: u.id } : {}) });
    const dv = t.unions[u.unio]?.divorci?.year;
    if (dv && dv >= de) fites.push({ any: dv, tipus: 'divorci', text: 'es divorcia' });
    for (const f of u.fills) {
      const a = t.persones[f].naixement.year;
      if (a && a > de) fites.push({ any: a, tipus: 'fill', text: nom(f) || '?', id: f });
    }
  }
  const mort = p.defuncio.year;
  const cases = (p.adreces ?? []).flatMap((a) => {
    const c = parseDate(a.desDe).year, f = parseDate(a.finsA).year;
    return a.lloc && (c || f) ? [{ c, f, nom: curt(a.lloc) }] : [];
  });
  let fins: number, final: Vida['final'];
  if (mort && mort >= de) [fins, final] = [mort, 'mor'];
  else if (d.viva) [fins, final] = [avui.getFullYear(), 'avui'];
  else [fins, final] = [Math.max(de, ...fites.map((f) => f.any), ...cases.map((c) => c.f ?? c.c!)), 'incert'];
  if (final === 'mor') fites.push({ any: fins, tipus: 'mor', text: d.edatAnys !== undefined ? `mor als ${d.edat.includes('c.') ? 'c. ' : ''}${d.edatAnys} anys` : 'mor', aprox: APROX.test(p.defuncio.date ?? '') });
  if (final === 'avui') fites.push({ any: fins, tipus: 'avui', text: d.edatAnys !== undefined ? `${d.edatAnys} anys` : '' });
  if (fins <= de || (final === 'incert' && fites.length < 2 && !cases.length)) return null;
  return {
    de, fins, final,
    fites: fites.filter((f) => f.any <= fins || f.tipus === 'fill').map((f) => ({ ...f, any: Math.min(f.any, fins) })).sort((a, b) => a.any - b.any),
    cases: cases.map((c) => ({ de: Math.max(de, c.c ?? de), fins: Math.min(fins, c.f ?? fins), nom: c.nom, obert: !c.f || !c.c })).filter((c) => c.fins >= c.de).sort((a, b) => a.de - b.de),
  };
}

export interface EtiquetaV extends Fita {
  x: number;
  /** On va el text (o res, si no hi cap: llavors només surt en passar-hi per sobre). */
  lloc?: { x: number; y: number; ancora: 'start' | 'middle' | 'end' };
}
/** Reparteix els textos de la línia sense que se'n trepitgi cap: naixement i final sempre; la resta, si hi caben. */
export function colocaVida(v: Vida, ample: number): { etiquetes: EtiquetaV[]; cases: (Vida['cases'][number] & { x: number; w: number; fila: number })[]; x: (any: number) => number; files: number } {
  const M = 14, x = (a: number) => M + ((a - v.de) / (v.fins - v.de)) * (ample - 2 * M);
  const llarg = (f: Fita) => Math.max(38, f.text.length * 6.7);
  const ocupat: Record<string, [number, number][]> = { dalt: [], baix: [] };
  const cap = (k: string, a: number, b: number) => a >= 0 && b <= ample && ocupat[k].every(([c, d]) => b + 10 < c || a - 10 > d);
  const et: EtiquetaV[] = v.fites.map((f) => ({ ...f, x: x(f.any) }));
  const extrem = (e: EtiquetaV | undefined, fi: boolean) => {
    if (!e) return;
    const w = llarg(e);
    ocupat.dalt.push(fi ? [ample - w, ample] : [0, w]);
    e.lloc = { x: fi ? ample - 2 : 2, y: 0, ancora: fi ? 'end' : 'start' };
  };
  extrem(et.find((e) => e.tipus === 'neix'), false);
  extrem(et.find((e) => e.tipus === 'mor' || e.tipus === 'avui'), true);
  for (const e of [...et.filter((e) => e.tipus === 'unio'), ...et.filter((e) => e.tipus === 'divorci'), ...et.filter((e) => e.tipus === 'fill')]) {
    if (e.lloc) continue;
    const w = llarg(e), k = e.tipus === 'fill' ? 'baix' : 'dalt';
    for (const [a, ancora] of [[e.x - w / 2, 'middle'], [e.x - 8, 'start'], [e.x - w + 8, 'end']] as const)
      if (cap(k, a, a + w)) {
        ocupat[k].push([a, a + w]);
        e.lloc = { x: ancora === 'middle' ? e.x : ancora === 'start' ? a : a + w, y: k === 'dalt' ? 0 : 1, ancora };
        break;
      }
  }
  const finals: number[] = [];
  const cases = v.cases.map((c) => {
    const a = x(c.de), w = Math.max(6, x(c.fins) - a);
    let fila = finals.findIndex((f) => f <= a + 1);
    if (fila < 0) fila = finals.length;
    finals[fila] = a + w;
    return { ...c, x: a, w, fila };
  });
  return { etiquetes: et, cases, x, files: finals.length };
}

// ── La frase ──────────────────────────────────────────────────────────────
const NUMS = ['', 'un', 'dos', 'tres', 'quatre', 'cinc', 'sis', 'set', 'vuit', 'nou', 'deu'];
/** «el 29 de juliol de 1990», «l’1 de maig de 1900», «el 1900», «cap a 1838», «entre 1880 i 1890». */
export function quanCa(gedcom?: string): string {
  const s = gedcom ? gedcomACa(gedcom) : '';
  if (!s) return '';
  if (/^(estimat|calculat): /.test(s)) return `(${s})`;
  if (/^(1|11) /.test(s)) return `l’${s}`;
  if (/^[ao]\p{L}+ de \d/u.test(s) && !/^abans/.test(s)) return `l’${s}`;
  if (/^(\d|(gener|febrer|març|maig|juny|juliol|setembre|novembre|desembre) )/.test(s)) return `el ${s}`;
  return s;
}
export function aLloc(lloc?: string): string {
  const s = curt(lloc);
  return !s ? '' : /^Els /.test(s) ? `als ${s.slice(4)}` : /^(La|Les) |^L['’]/.test(s) ? `a ${s[0].toLowerCase()}${s.slice(1)}` : `a ${s}`;
}
/** Resum en una o dues frases, només amb dades que hi són. Buida si no se'n sap res. */
export function fraseVida(t: Tree, d: DadesFG): string {
  const p = t.persones[d.id];
  if (!p) return '';
  const nom = (id: string) => [t.persones[id].noms, t.persones[id].cognom1].filter(Boolean).join(' ');
  const amb = (id: string) => `amb ${nom(id)}`;
  const naix = [aLloc(p.naixement.place), quanCa(p.naixement.date)].filter(Boolean).join(' ');
  const fr: string[] = [];
  const us = d.parelles, fills = d.fills.length;
  let casa = '';
  if (us.length === 1) {
    const u = us[0], x = t.unions[u.unio], quan = quanCa(x.data?.date);
    const any = x.data?.year, a0 = p.naixement.year;
    const exacte = any && a0 && !APROX.test(x.data?.date ?? '') && !APROX.test(p.naixement.date ?? '');
    const edat = exacte ? edatA(p.naixement.sortKey, x.data?.sortKey) : undefined;
    if (x.tipus === 'matrimoni') casa = ['es va casar', u.id && nom(u.id) ? amb(u.id) : '', quan, edat ? `, ${edat === 1 ? 'a l’1 any' : `als ${edat} anys`}` : ''].filter(Boolean).join(' ').replace(' ,', ',');
  } else if (us.length > 1 && us.every((u) => t.unions[u.unio].tipus === 'matrimoni')) casa = us.length === 2 ? 'es va casar dues vegades' : `es va casar ${NUMS[us.length] ?? us.length} vegades`;
  if (naix) fr.push(`Va néixer ${naix}${casa ? ` i ${casa}` : ''}.`);
  else if (casa) fr.push(`${casa[0].toUpperCase()}${casa.slice(1)}.`);
  if (fills) fr.push(`En coneixem ${NUMS[fills] ?? fills} ${fills === 1 ? 'fill' : 'fills'}.`);
  if (!d.viva) {
    const m = [aLloc(p.defuncio.place), quanCa(p.defuncio.date)].filter(Boolean).join(' ');
    if (m) fr.push(`Va morir ${m}${d.edatAnys !== undefined ? `, als ${d.edatAnys} ${d.edatAnys === 1 ? 'any' : 'anys'}${d.edat.includes('c.') ? ' aproximadament' : ''}` : ''}.`);
  }
  return fr.join(' ');
}
function edatA(a?: number, b?: number): number | undefined {
  if (!a || !b) return undefined;
  let e = Math.floor(b / 10000) - Math.floor(a / 10000);
  // només amb el mes de les dues dates se sap l'edat exacta
  if (a % 10000 < 100 || b % 10000 < 100) return undefined;
  if (b % 10000 < a % 10000) e--;
  return e >= 10 && e <= 100 ? e : undefined;
}
