// Pantalla d'estadístiques (4.3, refeta a la 4.13b): un gràfic protagonista (el riu dels llinatges) i seccions amb un
// fil: qui som, quan, on, quant vivien. Cada dada té la seva forma, es pot tocar per veure qui hi ha darrere (i obrir-ne
// la fitxa o anar a l'arbre) i porta el seu equivalent en text. Els gràfics es dibuixen a l'amplada real de la targeta.
import { estadistiques, nHiHaProu, roma, type Compte, type EntradaStats, type Estadistiques, type PerSegle } from '../stats/estadistiques';
import { pila, radiArea, riu, sector } from '../stats/formes';
import { BAND_INK, esc, genNom, PALETTE } from '../viz/theme';

const MESOS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
const CURTS = ['gen', 'feb', 'març', 'abr', 'maig', 'juny', 'jul', 'ag', 'set', 'oct', 'nov', 'des'];
const ICONA =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M4 20h16v2H4zM5 11h3v7H5zm5.5-6h3v13h-3zM16 8h3v10h-3z"/></svg>';
const num = (n: number) => n.toLocaleString('ca', { maximumFractionDigits: 1 });
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
/** Quilòmetres: amb un decimal fins a 10. */
const km = (n: number) => num(n < 10 ? n : Math.round(n));
const quants = (n: number, un: string, molts: string) => `${num(n)} ${n === 1 ? un : molts}`;
const pers = (n: number) => quants(n, 'persona', 'persones');
const al = (mes: number) => (/^[ao]/.test(MESOS[mes]) ? `a l’${MESOS[mes]}` : `al ${MESOS[mes]}`);

export interface OpcionsEstadistiques {
  dades(): EntradaStats & { titol: string };
  nom(id: string): string;
  anys(id: string): string;
  obre(id: string): void;
  fitxa(id: string): void;
}

// ── Què hi ha darrere d'una dada ────────────────────────────────────────────
interface Qui {
  id: string;
  extra?: string;
}
interface Detall {
  titol: string;
  nota?: string;
  grups: { titol?: string; persones: Qui[] }[];
}
const soles = (ids: string[]): Detall['grups'] => [{ persones: ids.map((id) => ({ id })) }];

interface Targeta {
  id: string;
  titol: string;
  nota?: string;
  /** Amplada mínima (px) i part de la fila que es queda. */
  base: number;
  pes?: number;
  classe?: string;
  /** Gràfic: es dibuixa quan se sap l'amplada. */
  grafic?: (w: number) => string;
  html?: string;
  /** Equivalent en text: capçaleres i files. */
  taula?: { caps: string[]; files: (string | number)[][] };
}
export interface Pagina {
  html: string;
  grafics: Map<string, (w: number) => string>;
  detalls: Map<string, () => Detall>;
}

/** «?» sol no diu res: és una persona de qui no sabem el nom. */
const ambNom = (n: string) => (n.trim() === '?' ? 'Sense nom conegut' : n);
const tx = (x: number, y: number, s: string | number, cl = '', anc = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}"${cl ? ` class="${cl}"` : ''}${anc ? ` text-anchor="${anc}"` : ''}>${esc(String(s))}</text>`;
const color = (k: number | undefined) => PALETTE[k ?? -1] ?? 'var(--vora)';

/** Blanc o tinta: el que contrasta més amb el color de la branca (que cadascú pot canviar). */
export function tintaSobre(c: string) {
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  return /^#[0-9a-f]{6}$/i.test(c) && 1.05 / (lum(c) + 0.05) >= (lum(c) + 0.05) / (lum(BAND_INK) + 0.05) ? '#ffffff' : BAND_INK;
}

/** Tota la pantalla com a text (pur: les proves la poden comprovar sense navegador). */
export function construeix(s: Estadistiques, nom: (id: string) => string, ll: Record<string, number> = {}): Pagina {
  const grafics: Pagina['grafics'] = new Map(), detalls: Pagina['detalls'] = new Map();
  const r = s.resum;
  /** Atributs d'una dada que es pot tocar dins d'un SVG (un sol punt de tabulació per gràfic; dins, les fletxes). */
  const marca = (clau: string, text: string, d: () => Detall) => (detalls.set(clau, d), `data-q="${esc(clau)}" role="button" tabindex="-1" aria-label="${esc(text)}"`);
  const botoQ = (clau: string, d: () => Detall) => (detalls.set(clau, d), `data-q="${esc(clau)}"`);
  const svg = (w: number, h: number, titol: string, cos: string, cl = '') => `<svg class="${cl}" width="${w}" height="${h.toFixed(0)}" viewBox="0 0 ${w} ${h.toFixed(0)}" role="group" aria-label="${esc(titol)}">${cos}</svg>`;
  const perLl = (ids: string[]) => {
    const m = new Map<number, number>();
    for (const id of ids) m.set(ll[id] ?? -1, (m.get(ll[id] ?? -1) ?? 0) + 1);
    return [...m].sort((a, b) => a[0] - b[0]);
  };
  const nomLl = (k: number) => s.llinatges[k] ?? 'Sense llinatge';
  const ambLl = Object.keys(ll).length > 0;

  const targeta = (t: Targeta) => {
    if (t.grafic) grafics.set(t.id, t.grafic);
    return (
      `<section class="targeta ${t.classe ?? ''}" data-t="${t.id}" style="flex:${t.pes ?? 1} 1 ${t.base}px" aria-labelledby="t-${t.id}"><h4 id="t-${t.id}">${esc(t.titol)}</h4>` +
      (t.nota ? `<p class="nota">${t.nota}</p>` : '') +
      (t.grafic ? `<div class="graf" data-g="${t.id}"></div>` : '') +
      (t.html ?? '') +
      (t.taula
        ? `<details class="entext"><summary>En text</summary><div class="rodet"><table><thead><tr>${t.taula.caps.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.taula.files
            .map((f) => `<tr>${f.map((c, i) => (i ? `<td>${esc(String(c))}</td>` : `<th scope="row">${esc(String(c))}</th>`)).join('')}</tr>`)
            .join('')}</tbody></table></div></details>`
        : '') +
      `</section>`
    );
  };
  const seccio = (id: string, titol: string, ts: (Targeta | false | undefined)[]) => {
    const xs = ts.filter((t): t is Targeta => !!t);
    return xs.length ? `<section class="seccio" aria-labelledby="s-${id}"><h3 id="s-${id}">${titol}</h3><div class="targetes">${xs.map(targeta).join('')}</div></section>` : '';
  };

  // ── Xifres i riu ──────────────────────────────────────────────────────────
  const xifra = (n: string, t: string, sub = '') => `<div class="xifra"><b>${n}</b><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const xifres =
    `<div class="xifres">` +
    xifra(num(r.persones), r.persones === 1 ? 'persona' : 'persones') +
    xifra(num(r.generacions), r.generacions === 1 ? 'generació' : 'generacions', r.anyMin ? (r.anyMin === r.anyMax ? `${r.anyMin}` : `${r.anyMin}–${r.anyMax}`) : '') +
    xifra(num(r.unions), r.unions === 1 ? 'família' : 'famílies') +
    xifra(num(r.cognoms), r.cognoms === 1 ? 'cognom' : 'cognoms') +
    xifra(num(r.llocs), r.llocs === 1 ? 'lloc' : 'llocs') +
    `</div>`;

  const K = Math.max(1, ...s.riu.map((g) => g.per.length));
  const totalLl = Array.from({ length: K }, (_, k) => s.riu.flatMap((g) => g.per[k] ?? []));
  const branques = totalLl.filter((x) => x.length).length;
  const inici = s.riu[0]?.per.filter((x) => x.length).length ?? 0;
  const titolRiu = branques > 1 && inici === 1 ? `D’un sol fil a ${pers(r.persones)}` : branques > 1 ? `${num(branques)} branques, ${pers(r.persones)}` : pers(r.persones);
  const anyGen = (g: Estadistiques['riu'][number]) => (g.med ? `${g.est ? 'c. ' : ''}${g.med}` : '');
  const dibuixaRiu = (w: number) => {
    const n = s.riu.length, ample = w > 700;
    const cw = w / Math.max(1, n), ambNom = cw >= 92;
    const dalt = 26, baix = ample ? 300 : 236, H = baix + (ambNom ? 62 : 46);
    const f = riu(s.riu.map((g) => Array.from({ length: K }, (_, k) => g.per[k]?.length ?? 0)), w, dalt, baix);
    const pas = Math.max(1, Math.ceil(50 / cw));
    let fons = '', peu = '', noms = '', toc = '';
    s.riu.forEach((g, i) => {
      const x = f.x[i], tots = g.per.flat();
      const et = `${genNom(g.g)}: ${pers(tots.length)}${anyGen(g) ? `, cap al ${g.med}` : ''}`;
      fons += `<line class="guia" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${dalt - 6}" y2="${baix + 4}"/>`;
      peu +=
        `<g class="genc" ${marca(`gen|${g.g}`, et, () => ({ titol: genNom(g.g), nota: `Generació ${g.num}${anyGen(g) ? `, cap al ${g.med}` : ''}`, grups: totalLl.map((_, k) => ({ titol: nomLl(k), persones: (g.per[k] ?? []).map((id) => ({ id })) })).filter((q) => q.persones.length) }))}><title>${esc(et)}</title>` +
        `<rect class="area" x="${(x - f.col / 2).toFixed(1)}" y="${baix + 6}" width="${f.col.toFixed(1)}" height="${H - baix - 6}"/>` +
        tx(x, baix + 22, g.num, 'k', 'middle') +
        (ambNom ? tx(x, baix + 39, genNom(g.g).replace(/ generació$/, '').replace(/^Generació /, 'Gen. '), '', 'middle') : '') +
        ((n - 1 - i) % pas === 0 ? tx(x, baix + (ambNom ? 56 : 39), anyGen(g), '', 'middle') : '') +
        `</g>` +
        tx(x, f.vores[i][0] - 7, tots.length, 'k total', 'middle');
    });
    for (const t of f.trams) {
      const g = s.riu[t.i], ids = g.per[t.k], et = `${nomLl(t.k)}, ${genNom(g.g)}: ${pers(ids.length)}`, h = Math.max(6, t.y1 - t.y0);
      toc += `<rect class="area" ${marca(`riu|${g.g}|${t.k}`, et, () => ({ titol: `${nomLl(t.k)} · ${genNom(g.g)}`, nota: `${pers(ids.length)} d’aquesta branca${anyGen(g) ? `, cap al ${g.med}` : ''}`, grups: soles(ids) }))} x="${(f.x[t.i] - f.col / 2).toFixed(1)}" y="${((t.y0 + t.y1 - h) / 2).toFixed(1)}" width="${f.col.toFixed(1)}" height="${h.toFixed(1)}"><title>${esc(et)}</title></rect>`;
    }
    // El nom de la branca, dins del riu on és més gruixuda (si hi cap)
    if (branques > 1)
      for (let k = 0; k < K; k++) {
        const ts = f.trams.filter((t) => t.k === k), m = ts.sort((a, b) => b.y1 - b.y0 - (a.y1 - a.y0))[0];
        const llarg = nomLl(k).length * 8.6;
        if (!m || m.y1 - m.y0 < 24 || llarg > f.col * 1.5) continue;
        // Si és més llarg que la columna, la branca ha de continuar a la mateixa alçada a banda i banda
        const yc = (m.y0 + m.y1) / 2, segueix = (i: number) => i < 0 || i >= n || ts.some((t) => t.i === i && t.y0 + 9 < yc && t.y1 - 9 > yc);
        if (llarg > f.col * 0.95 && !(segueix(m.i - 1) && segueix(m.i + 1))) continue;
        const x = Math.min(w - llarg / 2 - 4, Math.max(llarg / 2 + 4, f.x[m.i]));
        noms += `<text class="nomll" x="${x.toFixed(1)}" y="${((m.y0 + m.y1) / 2 + 5).toFixed(1)}" text-anchor="middle" style="fill:${tintaSobre(color(k))}">${esc(nomLl(k))}</text>`;
      }
    return svg(w, H, 'Persones de cada llinatge per generació', `${fons}<g class="corrent">${f.bandes.map((b) => `<path d="${b.d}" style="fill:${color(b.k)}"/>`).join('')}${noms}</g>${toc}${peu}`, 'riu');
  };
  const llegenda = branques
    ? `<div class="llegendall">${totalLl
        .map((ids, k) => (ids.length ? `<button ${botoQ(`ll|${k}`, () => ({ titol: nomLl(k), nota: `${pers(ids.length)} d’aquesta branca`, grups: s.riu.map((g) => ({ titol: genNom(g.g), persones: (g.per[k] ?? []).map((id) => ({ id })) })).filter((q) => q.persones.length) }))}><i style="background:${color(k)}"></i>${esc(nomLl(k))} <small>${num(ids.length)}</small></button>` : ''))
        .join('')}</div>`
    : '';
  const protagonista = targeta({
    id: 'riu', titol: titolRiu, base: 600, classe: 'gran',
    nota: 'Cada color és un llinatge i el gruix són les persones de cada generació, de la més antiga a la més jove. Toca qualsevol tros per veure qui hi ha.',
    grafic: dibuixaRiu, html: llegenda,
    taula: {
      caps: ['Generació', 'Persones', 'Any típic', 'Per llinatge'],
      files: s.riu.map((g) => [genNom(g.g), g.per.flat().length, anyGen(g) || '—', g.per.map((x, k) => (x.length ? `${nomLl(k)} ${x.length}` : '')).filter(Boolean).join(', ')]),
    },
  });

  // ── Qui som ───────────────────────────────────────────────────────────────
  const net = (x: string) => x.trim().toLocaleLowerCase('ca');
  const paraules = (id: string, xs: Compte[], maxPx: number, quantes: number, titol: (c: Compte) => string, ambColor = false) => {
    const mx = xs[0]?.n ?? 1;
    return `<div class="paraules">${xs
      .slice(0, quantes)
      .map((c) => {
        const k = ambColor ? s.llinatges.findIndex((l) => net(l) === net(c.nom)) : -1;
        return `<button ${botoQ(`${id}|${c.nom}`, () => ({ titol: titol(c), nota: pers(c.n), grups: soles(c.ids) }))} style="font-size:${(14 + Math.sqrt(c.n / mx) * (maxPx - 14) * Math.min(1, 0.45 + mx / 20)).toFixed(1)}px"><span${k >= 0 ? ` class="dell" style="border-color:${color(k)}"` : ''}>${esc(c.nom)}</span> <small>${num(c.n)}</small></button>`;
      })
      .join('')}</div>`;
  };
  const mesura = (id: string, n: number, text: string, titol: string, ids: string[]) =>
    `<button class="mesura" ${ids.length ? botoQ(id, () => ({ titol, nota: `${pers(ids.length)}. Si en saps res, obre la fitxa i afegeix-ho.`, grups: soles(ids) })) : 'disabled'}><span>${text}</span><b>${pct(n, r.persones)}%</b><i class="pista"><u style="width:${pct(n, r.persones)}%"></u></i><small>${num(n)} de ${num(r.persones)}</small></button>`;
  const sx = s.sexes, quins: [string, string, string[]][] = [['homes', 'homes', sx.homes], ['dones', 'dones', sx.dones], ['altres', 'sense dada', sx.altres]];
  const quiSom = seccio('qui', 'Qui som', [
    s.cognoms.length > 0 && { id: 'cognoms', titol: 'Cognoms', nota: 'Com més gran, més persones el porten, de primer o de segon. Els subratllats donen nom a una branca.', base: 440, pes: 3, html: paraules('cognom', s.cognoms, 34, 15, (c) => `Cognom ${c.nom}`, true) },
    {
      id: 'sabem', titol: 'Què en sabem', nota: 'Toca una línia per veure de qui falta la dada.', base: 400, pes: 2,
      html:
        `<div class="sexes">${quins.filter(([, , x]) => x.length).map(([id, t, x]) => `<button class="s-${id}" style="flex-grow:${x.length}" ${botoQ(`sexe|${id}`, () => ({ titol: t[0].toUpperCase() + t.slice(1), nota: pers(x.length), grups: soles(x) }))}><b>${num(x.length)}</b> <span>${t}</span></button>`).join('')}</div>` +
        mesura('falta|any', r.persones - s.falta.any.length, 'Any de naixement', 'Sense any de naixement', s.falta.any) +
        mesura('falta|lloc', r.persones - s.falta.lloc.length, 'Lloc de naixement', 'Sense lloc de naixement', s.falta.lloc) +
        `<p class="nota sota">De ${pers(r.mortes)} sabem que ja ${r.mortes === 1 ? 'és morta' : 'són mortes'}.</p>`,
    },
    s.nomsHomes.length > 0 && { id: 'nomsh', titol: 'Noms d’home', base: 300, html: paraules('nomh', s.nomsHomes, 28, 10, (c) => c.nom) },
    s.nomsDones.length > 0 && { id: 'nomsd', titol: 'Noms de dona', base: 300, html: paraules('nomd', s.nomsDones, 28, 10, (c) => c.nom) },
  ]);

  // ── Fins on arribem i quan vam néixer ─────────────────────────────────────
  const ascend = s.ventall, coneguts = new Set(ascend.flatMap((f) => f.celes.map((c) => c.id))).size;
  let completa = 0;
  for (const f of ascend) if (f.celes.length === 2 ** f.k && f.k === completa + 1) completa = f.k;
  const dibuixaVentall = (w0: number) => {
    const w = Math.min(w0, 520), n = ascend.length, cx = w / 2, r0 = Math.max(13, w * 0.05), dr = Math.min(46, (w / 2 - r0 - 2) / n);
    // Només l'alçada que fan servir les caselles que es dibuixen (de vegades les més llunyanes són totes a un costat)
    const puja = (p: number, t: number, r: number) => r * (p < t / 2 && p + 1 > t / 2 ? 1 : Math.max(Math.sin((p * Math.PI) / t), Math.sin(((p + 1) * Math.PI) / t)));
    const y = Math.max(...ascend.map((f) => (f.k <= 6 ? r0 + f.k * dr : Math.max(...f.celes.map((c) => puja(c.pos, 2 ** f.k, r0 + f.k * dr)))))) + 4;
    let h = `<path class="arrelv" d="${sector(cx, y, 0, r0 - 3, -Math.PI, 0)}"/>`;
    for (const f of ascend) {
      const t = 2 ** f.k, m = new Map(f.celes.map((c) => [c.pos, c.id])), a = r0 + (f.k - 1) * dr;
      const cela = (p: number) => sector(cx, y, a, a + dr, -Math.PI + (p * Math.PI) / t, -Math.PI + ((p + 1) * Math.PI) / t);
      // Les caselles buides, només mentre es poden distingir
      if (f.k <= 6) for (let p = 0; p < t; p++) if (!m.has(p)) h += `<path class="buida" d="${cela(p)}"/>`;
      for (const [p, id] of m) {
        const et = `${nom(id)}, ${genNom(-f.k)}`;
        h += `<path class="${(Math.PI * a) / t < 3 ? 'fina' : ''}" ${marca(`vent|${f.k}|${p}`, et, () => ({ titol: genNom(-f.k), nota: `${num(m.size)} de ${num(t)} coneguts`, grups: [{ persones: [{ id }] }] }))} d="${cela(p)}" style="fill:${color(ambLl ? ll[id] : 0)}"><title>${esc(et)}</title></path>`;
      }
    }
    return svg(w, y + 2, 'Avantpassats coneguts de l’arrel', h, 'ventallet');
  };
  const maxMes = Math.max(...s.mesos), totMesos = s.mesos.reduce((a, b) => a + b, 0);
  const dibuixaMesos = (w0: number) => {
    const w = Math.min(w0, 330), c = w / 2, R = c - 30, r0 = R * 0.24;
    let h = `<circle class="anell" cx="${c}" cy="${c}" r="${R.toFixed(1)}"/>`;
    s.mesos.forEach((n, i) => {
      const a0 = -Math.PI / 2 + (i * Math.PI) / 6 + 0.02, a1 = a0 + Math.PI / 6 - 0.04, am = (a0 + a1) / 2, rr = radiArea(n, maxMes, r0, R);
      const pos = (q: number): [number, number] => [c + q * Math.cos(am), c + q * Math.sin(am) + 4];
      const et = `${quants(n, 'naixement', 'naixements')} ${al(i)}`;
      if (n) h += `<path class="petal" ${marca(`mes|${i}`, et, () => ({ titol: `Nascuts ${al(i)}`, nota: pers(n), grups: soles(s.mesosQui[i]) }))} d="${sector(c, c, r0, rr, a0, a1)}"><title>${esc(et)}</title></path>`;
      const dins = rr - r0 > 22, [x, y] = pos(dins ? rr - 11 : rr + 10);
      if (n) h += tx(x, y, n, dins ? 'blanc' : 'k', 'middle');
      const [mx, my] = pos(R + 17);
      h += tx(mx, my, w < 260 ? MESOS[i][0] : CURTS[i], 'mesnom', 'middle');
    });
    return svg(w, w, 'Naixements per mes', h, 'mesos');
  };
  const quan = seccio('quan', 'D’on venim i quan vam néixer', [
    {
      id: 'ventall', titol: 'Fins on arribem', base: 420, pes: 3,
      nota: ascend.length
        ? `Coneixem ${quants(coneguts, 'avantpassat directe', 'avantpassats directes')} de l’arrel. ${completa ? `Hi són tots fins als ${genNom(-completa).toLocaleLowerCase('ca').replace(/^(\S+ generació)$/, 'de la $1')}; ` : ''}${ascend.some((f) => f.k <= 6 && f.celes.length < 2 ** f.k) ? 'les caselles clares són les que falten per trobar.' : 'més amunt, encara no en sabem res.'}`
        : 'L’arrel no té pares a l’arbre.',
      ...(ascend.length ? { grafic: dibuixaVentall, taula: { caps: ['Generació', 'Coneguts', 'Possibles', 'Part'], files: ascend.map((f) => [genNom(-f.k), f.celes.length, 2 ** f.k, `${pct(f.celes.length, 2 ** f.k)}%`]) } } : {}),
    },
    {
      id: 'mesos', titol: 'Mes de naixement', base: 300, pes: 2, nota: totMesos ? `${pers(totMesos)} amb el mes conegut.` : 'Cap data de naixement amb el mes.',
      ...(totMesos ? { grafic: dibuixaMesos, taula: { caps: ['Mes', 'Naixements'], files: s.mesos.map((n, i) => [MESOS[i], n]) } } : {}),
    },
  ]);

  // ── Barres amb el color de cada branca (comarques; professions i causes quan n'hi ha prou) ────
  const barres = (id: string, xs: { nom: string; ids: string[]; detall: () => Detall }[]) => {
    const mx = Math.max(1, ...xs.map((x) => x.ids.length));
    return `<div class="barres">${xs
      .map((x) => {
        const parts = perLl(x.ids), text = `${x.nom}: ${pers(x.ids.length)}${ambLl ? ` (${parts.map(([k, n]) => `${nomLl(k)} ${n}`).join(', ')})` : ''}`;
        return `<button class="fila" ${botoQ(`${id}|${x.nom}`, x.detall)} aria-label="${esc(text)}" title="${esc(text)}"><span class="et">${esc(x.nom)}</span><span class="tros" style="--w:${((x.ids.length / mx) * 100).toFixed(1)}%">${parts.map(([k, n]) => `<i style="flex-grow:${n};background:${ambLl ? color(k) : 'var(--graf)'}"></i>`).join('')}</span><b>${num(x.ids.length)}</b></button>`;
      })
      .join('')}</div>`;
  };

  // ── On ────────────────────────────────────────────────────────────────────
  const detallLlocs = (titol: string, llocs: Estadistiques['comarques'][number]['llocs'], nota: string): (() => Detall) => () => ({ titol, nota, grups: llocs.map((l) => ({ titol: l.nom, persones: l.ids.map((id) => ({ id, ...(l.fets?.[id] ? { extra: l.fets[id] } : {}) })) })) });
  const TOP = 8, dalt = s.comarques.length <= TOP + 1 ? s.comarques : s.comarques.slice(0, TOP), resta = s.comarques.slice(dalt.length);
  const idsResta = [...new Set(resta.flatMap((c) => c.ids))];
  const on = seccio('on', 'On', [
    {
      id: 'comarques', titol: 'D’on ve cada branca', base: 420, pes: 1,
      nota: s.comarques.length ? 'Persones que hi van néixer o morir, amb el color del seu llinatge. Toca una comarca per veure’n els pobles.' : 'Encara no hi ha cap lloc de naixement ni de defunció.',
      html: s.comarques.length
        ? barres('comarca', [
            ...dalt.map((c) => ({ nom: c.nom, ids: c.ids, detall: detallLlocs(c.nom, c.llocs, `${pers(c.n)} hi van néixer o morir`) })),
            ...(resta.length ? [{ nom: `${resta.length} llocs més`, ids: idsResta, detall: (): Detall => ({ titol: 'Altres comarques i llocs', nota: pers(idsResta.length), grups: resta.map((c) => ({ titol: c.nom, persones: c.ids.map((id) => ({ id })) })) }) }] : []),
          ])
        : '',
    },
    {
      id: 'distancia', titol: 'Distància per generació', base: 420, pes: 1,
      nota: s.distancies.length ? 'Quilòmetres entre on va néixer el pare o la mare i on va néixer el fill. <span class="nb"><span><i class="rod ple"></i> mitjana</span><span><i class="rod"></i> mediana</span></span>' : 'Cal saber el lloc de naixement del pare o la mare i el del fill, amb coordenades.',
      ...(s.distancies.length
        ? {
            grafic: (w: number) => {
              const mx = Math.max(10, ...s.distancies.map((d) => Math.max(d.m, d.mediana))), x0 = w < 360 ? 116 : 136, K2 = (v: number) => x0 + (v / mx) * (w - x0 - 58), alt = 30;
              return svg(
                w, s.distancies.length * alt + 4, 'Distància entre pares i fills per generació',
                s.distancies
                  .map((d, i) => {
                    const y = i * alt + alt / 2 + 2, lluny = d.enllacos.filter((e) => e.km >= 1), et = `${genNom(d.g)}: mitjana ${km(d.m)} km, mediana ${km(d.mediana)} km, ${quants(d.n, 'enllaç', 'enllaços')}`;
                    return (
                      tx(0, y + 4, genNom(d.g), 'et') +
                      `<line class="guia" x1="${x0}" x2="${w}" y1="${y}" y2="${y}"/><line class="salt" x1="${x0}" x2="${K2(d.m).toFixed(1)}" y1="${y}" y2="${y}"/><circle class="med" cx="${K2(d.mediana).toFixed(1)}" cy="${y}" r="4.5"/><circle class="mit" cx="${K2(d.m).toFixed(1)}" cy="${y}" r="6"/>` +
                      tx(Math.max(K2(d.m), K2(d.mediana)) + 12, y + 4, `${km(d.m)}${i ? '' : ' km'}`, 'k') +
                      `<rect class="area" ${marca(`km|${d.g}`, et, () => ({
                        titol: `${genNom(d.g)}, lluny dels pares`,
                        nota: `Mitjana de ${km(d.m)} km i mediana de ${km(d.mediana)} (${quants(d.n, 'enllaç', 'enllaços')}).${lluny.length ? '' : ' Tothom va néixer al mateix poble que els pares.'}`,
                        grups: [{ persones: (lluny.length ? lluny : d.enllacos).map((e) => ({ id: e.fill, extra: e.km >= 1 ? `a ${km(e.km)} km d’on va néixer ${nom(e.pare)}` : `al mateix lloc que ${nom(e.pare)}` })) }],
                      }))} x="0" y="${y - alt / 2}" width="${w}" height="${alt}"><title>${esc(et)}</title></rect>`
                    );
                  })
                  .join(''), 'km',
              );
            },
            taula: { caps: ['Generació', 'Mitjana', 'Mediana', 'Enllaços'], files: s.distancies.map((d) => [genNom(d.g), `${km(d.m)} km`, `${km(d.mediana)} km`, d.n]) },
          }
        : {}),
    },
  ]);

  // ── Quant vivien ──────────────────────────────────────────────────────────
  const dibuixaVida = (w: number) => {
    const x0 = 58, px = (w - x0 - 12) / 100, rad = w < 500 ? 4.5 : 5.5, V = (v: number) => x0 + v * px;
    let h = '', y = 0;
    for (const x of s.vida) {
      const p = pila(x.persones.map((q) => q.v), px, rad * 2 + 1), alt = Math.max(46, p.alcada * (rad * 2 + 1) + 12), b = y + 22 + alt;
      const m = V(x.tots.m), esq = m > w * 0.4;
      h += `<line class="eix" x1="${x0}" x2="${w}" y1="${b}" y2="${b}"/><line class="mitjana" x1="${m.toFixed(1)}" x2="${m.toFixed(1)}" y1="${y + 8}" y2="${b}"/>` + tx(m + (esq ? -7 : 7), y + 17, `mitjana ${num(x.tots.m)} anys`, 'k', esq ? 'end' : '') + tx(0, b, `s. ${roma(x.segle)}`, 'k');
      x.persones.forEach((q, i) => {
        const et = `${nom(q.id)}: ${q.v} anys`;
        h += `<circle class="punt" ${marca(`vida|${q.id}`, et, () => ({ titol: q.v === 1 ? 'Va viure 1 any' : q.v ? `Va viure ${q.v} anys` : 'Va morir abans de fer l’any', nota: `Nascuts al segle ${roma(x.segle)}: ${num(x.tots.m)} anys de mitjana`, grups: [{ persones: [{ id: q.id }] }] }))} cx="${V(p.punts[i].c).toFixed(1)}" cy="${(b - (p.punts[i].j + 0.5) * (rad * 2 + 1) - 1).toFixed(1)}" r="${rad}" style="fill:${ambLl ? color(ll[q.id]) : 'var(--graf)'}"><title>${esc(et)}</title></circle>`;
      });
      y = b + 4;
    }
    for (let a = 0; a <= 100; a += 20) h += tx(V(a), y + 16, a, '', 'middle');
    return svg(w, y + 22, 'Edat de la mort de cada persona', h, 'vida');
  };
  const segles = [...new Set([...s.casament, ...s.primerFill].map((x) => x.segle))].sort((a, b) => a - b);
  const mitjanes = [...s.casament, ...s.primerFill].flatMap((x) => [x.homes?.m, x.dones?.m].filter((v): v is number => v !== undefined));
  const eMin = Math.min(20, Math.floor((Math.min(...mitjanes) - 1) / 5) * 5), eMax = Math.max(40, Math.ceil((Math.max(...mitjanes) + 1) / 5) * 5);
  const dibuixaEdats = (w: number) => {
    const x0 = 84, E = (v: number) => x0 + 22 + ((v - eMin) / (eMax - eMin)) * (w - x0 - 50);
    let h = '', y = 0;
    const fila = (t: string, cl: string, x: PerSegle | undefined) => {
      if (!x) return;
      const b = y + 12, H = x.homes?.m, D = x.dones?.m, mi = Math.min(H ?? 999, D ?? 999), ma = Math.max(H ?? 0, D ?? 0);
      const et = `${t}, segle ${roma(x.segle)}: ${[D !== undefined && `dones ${num(D)}`, H !== undefined && `homes ${num(H)}`].filter(Boolean).join(', ')} anys (${pers(x.tots.n)})`;
      h += tx(0, b + 4, t) + `<g class="${cl}">`;
      if (H !== undefined && D !== undefined) h += `<line x1="${E(mi).toFixed(1)}" x2="${E(ma).toFixed(1)}" y1="${b}" y2="${b}"/>`;
      if (H !== undefined) h += `<rect x="${(E(H) - 5).toFixed(1)}" y="${b - 5}" width="10" height="10"/>`;
      if (D !== undefined) h += `<circle cx="${E(D).toFixed(1)}" cy="${b}" r="5.5"/>`;
      h += `</g>`;
      if (ma !== mi) h += tx(E(mi) - 10, b + 4, num(mi), 'k', 'end');
      h += tx(E(ma) + 10, b + 4, num(ma), 'k') + `<rect class="area" ${marca(`edat|${cl}|${x.segle}`, et, () => ({ titol: `${cl === 'casen' ? 'Edat en casar-se' : 'Edat en tenir el primer fill'}`, nota: `Nascuts al segle ${roma(x.segle)}: ${num(x.tots.m)} anys de mitjana, ${pers(new Set(x.persones.map((q) => q.id)).size)}`, grups: [{ persones: x.persones.map((q) => ({ id: q.id, extra: `als ${q.v} anys` })) }] }))} x="0" y="${b - 12}" width="${w}" height="24"><title>${esc(et)}</title></rect>`;
      y += 25;
    };
    for (const g of segles) {
      h += tx(0, y + 14, `s. ${roma(g)}`, 'k');
      y += 20;
      fila('es casen', 'casen', s.casament.find((x) => x.segle === g));
      fila('primer fill', 'fill', s.primerFill.find((x) => x.segle === g));
      y += 10;
    }
    let guies = '';
    for (let a = eMin; a <= eMax; a += eMax - eMin > 30 ? 10 : 5) (guies += `<line class="guia" x1="${E(a).toFixed(1)}" x2="${E(a).toFixed(1)}" y1="18" y2="${y - 4}"/>`), (h += tx(E(a), y + 10, a, '', 'middle'));
    return svg(w, y + 16, 'Edat en casar-se i en tenir el primer fill', guies + h, 'edats');
  };
  const maxFills = Math.max(1, ...s.fills.map((f) => Math.ceil(f.m)));
  const dibuixaFills = (w: number) => {
    const alt = w > 380 ? 54 : 44, rad = Math.min(w > 380 ? 16 : 13, (w - 58 - 50) / maxFills / 2 - 3);
    return svg(
      w, s.fills.length * alt, 'Fills per família',
      s.fills
        .map((f, i) => {
          const y = i * alt + alt / 2, X = (j: number) => 58 + rad + j * (rad * 2 + 6), et = `Segle ${roma(f.segle)}: ${num(f.m)} fills de mitjana (màxim ${f.max}), ${quants(f.unions, 'família', 'famílies')}`;
          let h = tx(0, y + 4, `s. ${roma(f.segle)}`, 'k');
          for (let j = 0; j < Math.ceil(f.m); j++) {
            const part = Math.min(1, f.m - j);
            h += `<circle class="buida" cx="${X(j)}" cy="${y}" r="${rad}"/>`;
            // La part del cercle, tallada per una vertical
            const t = 1 - 2 * part, yy = rad * Math.sqrt(Math.max(0, 1 - t * t));
            h += part >= 0.999 ? `<circle class="petal" cx="${X(j)}" cy="${y}" r="${rad}"/>` : `<path class="petal" d="M${(X(j) - t * rad).toFixed(2)},${(y - yy).toFixed(2)}A${rad},${rad} 0 ${part > 0.5 ? 1 : 0} 0 ${(X(j) - t * rad).toFixed(2)},${(y + yy).toFixed(2)}Z"/>`;
          }
          return (
            h + tx(X(Math.ceil(f.m)) - rad + 4, y + 4, num(f.m), 'k') +
            `<rect class="area" ${marca(`fills|${f.segle}`, et, () => ({ titol: `Fills per família, segle ${roma(f.segle)}`, nota: `${num(f.m)} de mitjana en ${quants(f.unions, 'família', 'famílies')}`, grups: agrupaFills(f.families) }))} x="0" y="${y - alt / 2}" width="${w}" height="${alt}"><title>${esc(et)}</title></rect>`
          );
        })
        .join(''), 'fills',
    );
  };
  const agrupaFills = (fs: { parella: string[]; n: number }[]): Detall['grups'] => {
    const m = new Map<number, Qui[]>();
    for (const f of fs) m.set(f.n, [...(m.get(f.n) ?? []), ...f.parella.slice(0, 1).map((id) => ({ id, ...(f.parella[1] ? { extra: `amb ${nom(f.parella[1])}` } : {}) }))]);
    return [...m].map(([n, persones]) => ({ titol: quants(n, 'fill', 'fills'), persones }));
  };
  const textSegle = (xs: PerSegle[], que: string) => xs.map((x) => [`${que}, s. ${roma(x.segle)}`, num(x.tots.m), x.dones ? num(x.dones.m) : '—', x.homes ? num(x.homes.m) : '—', x.tots.n]);
  const profGran = nHiHaProu(s.professions, s.ambProfessio), causGran = nHiHaProu(s.causes, s.ambCausa);
  const comBarres = (id: string, xs: Compte[]) => barres(id, xs.slice(0, 10).map((c) => ({ nom: c.nom, ids: c.ids, detall: () => ({ titol: c.nom, nota: pers(c.n), grups: soles(c.ids) }) })));
  const vivien = seccio('vida', 'Quant vivien', [
    {
      id: 'vida', titol: 'Edat de la mort', base: 600, classe: 'sencera',
      nota: s.vida.length ? `Cada punt és una persona${ambLl ? ', del color del seu llinatge' : ''}, segons el segle en què va néixer.` : 'Calen almenys 3 persones del mateix segle amb les dates de naixement i de defunció.',
      ...(s.vida.length ? { grafic: dibuixaVida, taula: { caps: ['Segle de naixement', 'Mitjana', 'Dones', 'Homes', 'Persones'], files: s.vida.map((x) => [`s. ${roma(x.segle)}`, num(x.tots.m), x.dones ? num(x.dones.m) : '—', x.homes ? num(x.homes.m) : '—', x.tots.n]) } } : {}),
    },
    {
      id: 'edats', titol: 'Casar-se i tenir el primer fill', base: 420, pes: 3,
      nota: segles.length ? 'Edat mitjana, segons el segle de naixement. <span class="nb"><span><i class="rod ple"></i> dones</span><span><i class="rod ple quad"></i> homes</span></span>' : 'Calen almenys 3 persones del mateix segle amb les dues dates.',
      ...(segles.length ? { grafic: dibuixaEdats, taula: { caps: ['', 'Mitjana', 'Dones', 'Homes', 'Persones'], files: [...textSegle(s.casament, 'Es casen'), ...textSegle(s.primerFill, 'Primer fill')] } } : {}),
    },
    s.fills.length > 0 && {
      id: 'fills', titol: 'Fills per família', base: 300, pes: 2, nota: 'De mitjana, segons el segle en què va néixer el primer.', grafic: dibuixaFills,
      taula: { caps: ['Segle', 'Mitjana', 'Màxim', 'Famílies'], files: s.fills.map((f) => [`s. ${roma(f.segle)}`, num(f.m), f.max, f.unions]) },
    },
    causGran && { id: 'causes', titol: 'De què morien', base: 600, classe: 'sencera', nota: `${pers(s.ambCausa)} amb la causa coneguda.`, html: comBarres('causa', s.causes) },
  ]);
  const feina = profGran ? seccio('feina', 'De què vivien', [{ id: 'professions', titol: 'Professions', base: 600, nota: `${pers(s.ambProfessio)} amb alguna professió.`, html: comBarres('prof', s.professions) }]) : '';

  // ── Rècords i el que encara és poc ────────────────────────────────────────
  const rec = s.records;
  const record = (id: string, n: string, t: string, qui: string[]) =>
    `<button class="record" ${botoQ(`rec|${id}`, () => ({ titol: t, nota: n, grups: soles(qui) }))}><b>${n}</b><span>${t}</span><em>${qui.map((p) => esc(ambNom(nom(p)))).join(' i ')}</em></button>`;
  const recs = [
    rec.longeva && record('vida', quants(rec.longeva.anys, 'any', 'anys'), 'La vida més llarga', [rec.longeva.id]),
    rec.familia && record('familia', quants(rec.familia.fills, 'fill', 'fills'), 'La família més nombrosa', rec.familia.parella),
    rec.antic && record('antic', String(rec.antic.any), 'El naixement més antic', [rec.antic.id]),
    rec.descendents && record('desc', num(rec.descendents.n), rec.descendents.n === 1 ? 'Més descendents (1)' : 'Més descendents', [rec.descendents.id]),
  ].filter(Boolean);
  const petita = (id: string, xs: Compte[]) => `<div class="petita">${xs.map((c) => `<button ${botoQ(`${id}|${c.nom}`, () => ({ titol: c.nom, nota: pers(c.n), grups: soles(c.ids) }))}>${esc(c.nom)}${c.n > 1 ? ` <small>${c.n}</small>` : ''}</button>`).join('')}</div>`;
  const tambe = seccio('tambe', 'També en sabem', [
    !profGran && s.professions.length > 0 && { id: 'professions', titol: 'Professions', base: 300, pes: 1, nota: `De ${pers(s.ambProfessio)}.`, html: petita('prof', s.professions) },
    !causGran && s.causes.length > 0 && { id: 'causes', titol: 'Causes de la mort', base: 300, pes: 2, nota: `De ${pers(s.ambCausa)}.`, html: petita('causa', s.causes) },
  ]);
  const records = recs.length ? `<section class="seccio" aria-labelledby="s-rec"><h3 id="s-rec">Els rècords</h3><div class="records">${recs.join('')}</div><p class="nota sota">Si alguna xifra és estranya, potser hi ha una data mal escrita.</p></section>` : '';

  return { html: `${xifres}<div class="targetes">${protagonista}</div>${quiSom}${quan}${on}${vivien}${feina}${records}${tambe}`, grafics, detalls };
}

/** Pàgina sencera amb els gràfics dibuixats a una amplada fixa (per a les proves). */
export function pintaEstadistiques(s: Estadistiques, nom: (id: string) => string, ll?: Record<string, number>, w = 520) {
  const p = construeix(s, nom, ll);
  return p.html.replace(/(<div class="graf" data-g="([^"]+)">)/g, (_, a, id) => a + p.grafics.get(id)!(w));
}

const PAGINA = 60;

/** Botó a la capçalera i pantalla sencera. Es calcula cada cop que s'obre (sempre amb les dades del moment). */
export function muntaEstadistiques(o: OpcionsEstadistiques) {
  const eines = document.querySelector('header .eines');
  if (!eines || document.getElementById('obreestad')) return;
  const boto = document.createElement('button');
  boto.className = 'boto icona';
  boto.id = 'obreestad';
  boto.title = 'Estadístiques';
  boto.setAttribute('aria-label', 'Estadístiques');
  boto.innerHTML = ICONA;
  eines.prepend(boto);

  const capa = document.createElement('div');
  capa.id = 'estadistiques';
  capa.hidden = true;
  capa.setAttribute('role', 'dialog');
  capa.setAttribute('aria-modal', 'true');
  capa.setAttribute('aria-labelledby', 'estadtitol');
  capa.innerHTML =
    `<div class="cap"><h2 id="estadtitol">Estadístiques</h2><button class="tanca" data-tanca aria-label="Tanca" title="Tanca">×</button></div>` +
    `<div class="zonae"><div class="cos"><div class="pagina"></div></div><aside class="quie" role="region" aria-labelledby="quititol" hidden></aside></div>`;
  document.body.append(capa);
  const cos = capa.querySelector<HTMLDivElement>('.cos')!, pag = capa.querySelector<HTMLDivElement>('.pagina')!, qui = capa.querySelector<HTMLElement>('.quie')!;

  let p: Pagina | null = null, ll: Record<string, number> = {}, triada = '', ampla = 0, mostrats = PAGINA;
  const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Cada gràfic entra un sol cop, quan es veu
  const vista = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) e.target.classList.remove('espera'), vista.unobserve(e.target);
  }, { root: cos, threshold: 0.15 });

  const marques = (g: Element) => [...g.querySelectorAll<SVGElement>('svg [data-q]')];
  function dibuixa(primer: boolean) {
    if (!p) return;
    ampla = cos.clientWidth;
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.q;
    for (const g of pag.querySelectorAll<HTMLElement>('.graf')) {
      g.innerHTML = p.grafics.get(g.dataset.g!)!(Math.floor(g.clientWidth));
      marques(g)[0]?.setAttribute('tabindex', '0');
    }
    if (primer && !quiet()) for (const g of pag.querySelectorAll('.graf, .barres')) g.classList.add('espera'), vista.observe(g);
    ressalta();
    if (focus && !primer) cerca(focus)?.focus({ preventScroll: true });
  }
  const cerca = (clau: string) => pag.querySelector<HTMLElement>(`[data-q="${CSS.escape(clau)}"]`);
  function ressalta() {
    pag.querySelectorAll('.triada').forEach((x) => x.classList.remove('triada'));
    if (triada) cerca(triada)?.classList.add('triada');
  }

  function pinta() {
    const d = o.dades();
    ll = d.ll ?? {};
    capa.querySelector('h2')!.innerHTML = `Estadístiques <span class="de">${esc(d.titol)}</span>`;
    vista.disconnect();
    try {
      p = construeix(estadistiques(d), o.nom, ll);
      pag.innerHTML = p.html;
    } catch (err) {
      p = null;
      console.error(err);
      pag.innerHTML = `<p class="buit">No s’han pogut calcular les estadístiques. Tanca-les i torna-ho a provar.</p>`;
    }
  }
  function obre() {
    pinta();
    tancaQui(false);
    capa.hidden = false;
    cos.scrollTop = 0;
    dibuixa(true);
    capa.querySelector<HTMLElement>('[data-tanca]')!.focus();
  }
  function tanca(focus = true) {
    if (capa.hidden) return;
    capa.hidden = true;
    tancaQui(false);
    vista.disconnect();
    if (focus) boto.focus();
  }

  // ── Qui hi ha darrere ─────────────────────────────────────────────────────
  function obreQui(clau: string) {
    if (!p?.detalls.has(clau)) return;
    triada = clau;
    mostrats = PAGINA;
    pintaQui();
    qui.scrollTop = 0;
    qui.querySelector<HTMLElement>('h3')!.focus({ preventScroll: true });
    ressalta();
    // Que el full de baix (mòbil) no tapi el que s'acaba de tocar
    const m = cerca(triada)?.getBoundingClientRect(), dalt = cos.getBoundingClientRect().top + qui.offsetTop; // offsetTop: sense comptar l'animació
    if (m && qui.offsetTop > 40 && m.bottom > dalt - 16) cos.scrollBy({ top: m.bottom - dalt + 24, behavior: quiet() ? 'auto' : 'smooth' });
  }
  function pintaQui() {
    const d = p?.detalls.get(triada)?.();
    if (!d) return tancaQui(false);
    let queden = mostrats;
    const total = d.grups.reduce((a, g) => a + g.persones.length, 0);
    qui.innerHTML =
      `<button class="tancap" data-tancaqui aria-label="Tanca la llista">×</button><h3 id="quititol" tabindex="-1">${esc(d.titol)}</h3>${d.nota ? `<p class="nota">${esc(d.nota)}</p>` : ''}` +
      d.grups
        .map((g) => {
          const xs = g.persones.slice(0, Math.max(0, queden));
          queden -= xs.length;
          if (!xs.length) return '';
          return (
            (g.titol ? `<h4>${esc(g.titol)} <small>${num(g.persones.length)}</small></h4>` : '') +
            `<ul>${xs
              .map((x) => {
                const nom = ambNom(o.nom(x.id)), anys = o.anys(x.id);
                return `<li><i style="background:${color(ll[x.id])}"></i><div><b>${esc(nom)}</b>${anys || x.extra ? `<span>${esc([anys, x.extra].filter(Boolean).join(' · '))}</span>` : ''}<p><button data-arbre="${esc(x.id)}" aria-label="Mostra ${esc(nom)} a l’arbre">Mostra-la a l’arbre</button><button data-fitxa="${esc(x.id)}" aria-label="Fitxa de ${esc(nom)}">Fitxa</button></p></div></li>`;
              })
              .join('')}</ul>`
          );
        })
        .join('') +
      (total > mostrats ? `<button class="boto mes" data-mes>Mostra’n més (en queden ${num(total - mostrats)})</button>` : '');
    qui.hidden = false;
  }
  function tancaQui(focus = true) {
    const clau = triada;
    triada = '';
    qui.hidden = true;
    qui.innerHTML = '';
    ressalta();
    if (focus && clau) cerca(clau)?.focus({ preventScroll: true });
  }

  boto.addEventListener('click', obre);
  // A tot el document (en repintar es pot perdre el focus); si hi ha res a sobre, no fa res.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || capa.hidden || document.getElementById('visorfoto') || document.body.classList.contains('ambeditor') || document.body.classList.contains('ambfitxagran')) return;
    e.stopPropagation();
    if (!qui.hidden) tancaQui();
    else tanca();
  }, true);
  capa.addEventListener('keydown', (e) => {
    const t = (e.target as Element).closest<SVGElement>('svg [data-q]');
    if (!t) return;
    if (e.key === 'Enter' || e.key === ' ') return e.preventDefault(), obreQui(t.dataset.q!);
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    const ms = marques(t.closest('.graf')!);
    let nova: SVGElement | undefined;
    if (e.key === 'Home') nova = ms[0];
    else if (e.key === 'End') nova = ms.at(-1);
    else if (dir) nova = veina(t, ms, dir);
    else return;
    e.preventDefault();
    e.stopPropagation();
    if (!nova) return;
    t.setAttribute('tabindex', '-1');
    nova.setAttribute('tabindex', '0');
    nova.focus();
  });
  capa.addEventListener('click', (e) => {
    const t = e.target as Element, d = (t.closest<HTMLElement>('button') ?? null)?.dataset;
    if (d && 'tanca' in d) return tanca();
    if (d && 'tancaqui' in d) return tancaQui();
    if (d && 'mes' in d) {
      const dalt = qui.scrollTop, abans = mostrats;
      mostrats += PAGINA;
      pintaQui();
      qui.scrollTop = dalt;
      return qui.querySelectorAll<HTMLElement>('[data-arbre]')[abans]?.focus({ preventScroll: true });
    }
    if (d?.fitxa) return o.fitxa(d.fitxa);
    if (d?.arbre) return tanca(false), o.obre(d.arbre);
    const q = t.closest<HTMLElement>('[data-q]');
    if (q) return obreQui(q.dataset.q!);
    // Marques petites: val la més propera (fins a 22 px)
    const g = t.closest('.graf');
    const prop = g && marques(g).map((m) => ({ m, d: distancia(m.getBoundingClientRect(), e.clientX, e.clientY) })).sort((a, b) => a.d - b.d)[0];
    if (prop && prop.d <= 22) return obreQui(prop.m.dataset.q!);
    if (!qui.hidden && !qui.contains(t)) tancaQui(false);
  });
  let espera = 0;
  new ResizeObserver(() => {
    if (capa.hidden || !cos.clientWidth || cos.clientWidth === ampla) return;
    cancelAnimationFrame(espera);
    espera = requestAnimationFrame(() => !capa.hidden && dibuixa(false));
  }).observe(cos);

  return {
    tanca: () => tanca(false),
    /** Les dades han canviat (una edició des de la fitxa): es refà sense moure's de lloc. */
    refresca() {
      if (capa.hidden) return;
      const dalt = cos.scrollTop, clau = triada;
      pinta();
      dibuixa(false);
      cos.scrollTop = dalt;
      if (clau && p?.detalls.has(clau)) (triada = clau), pintaQui(), ressalta();
      else if (clau) tancaQui(false);
    },
  };
}
const distancia = (r: DOMRect, x: number, y: number) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
/** La marca més propera cap a una banda (per moure's amb les fletxes). */
function veina(de: Element, ms: SVGElement[], [dx, dy]: [number, number]) {
  const c = (e: Element) => {
    const r = e.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const [x, y] = c(de);
  let bona: SVGElement | undefined, cost = Infinity;
  for (const m of ms) {
    if (m === de) continue;
    const [a, b] = c(m), endavant = (a - x) * dx + (b - y) * dy, costat = Math.abs((a - x) * dy) + Math.abs((b - y) * dx);
    if (endavant < 2) continue;
    const k = endavant + costat * 2.5;
    if (k < cost) (cost = k), (bona = m);
  }
  return bona;
}
