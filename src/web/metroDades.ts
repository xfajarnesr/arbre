// 4.11: les dades del «plànol de metro» dels orígens d'una persona: columnes = generacions (a la dreta, la persona),
// files = pobles agrupats per zona, una línia per llinatge (un dels 8 besavis) amb totes les seves branques. Una
// estació és un poble en una generació; si no en sabem el lloc, és buida. Sense DOM: es prova a Node.
import type { Tree } from '../model/types';

export interface LlocMetro {
  nom: string;
  nomLocal?: string;
  ambit?: string;
  pais?: string;
  lat?: number;
  lon?: number;
}

/** Un avantpassat en un camí concret des de la persona («» = ella; «pm» = la mare del pare). */
interface Node {
  cami: string;
  id: string;
  fill?: Node;
  pares: Node[];
  lloc?: string;
  /** Se sap el lloc d'aquesta persona o d'algun avantpassat seu. */
  viu: boolean;
}

export interface Linia {
  /** Índex del color i del filtre. */
  ll: number;
  nom: string;
  /** Cap de la línia: el besaví (o l'avantpassat més llunyà conegut per sota). */
  cap: string;
}
export interface FilaMetro {
  lloc: string;
  nom: string;
  zona: string;
  /** Primer poble de la zona: porta el títol a sobre. */
  primera: boolean;
  y: number;
  h: number;
  /** Centre dels carrils. */
  c: number;
  /** Línies que hi passen, en ordre de carril. */
  linies: number[];
}
export interface Estacio {
  clau: string;
  col: number;
  /** Sense lloc: estació buida. */
  lloc?: string;
  ids: string[];
  /** Línies que hi paren. */
  linies: number[];
  y0: number;
  y1: number;
}
export interface Tram {
  ll: number;
  /** Columna de l'extrem antic (el jove és a `col − 1`). */
  col: number;
  ya: number;
  yb: number;
  /** Estacions dels extrems. */
  a: string;
  b: string;
  /** Falta el lloc d'un dels extrems: a ratlles. */
  dubte: boolean;
  /** [avantpassat, fill] de cada enllaç que hi passa. */
  gent: [string, string][];
}
export interface Metro {
  linies: Linia[];
  /** Totes les línies de la persona que es poden dibuixar, passin o no el filtre. */
  totes: Linia[];
  files: FilaMetro[];
  estacions: Estacio[];
  trams: Tram[];
  columnes: number;
  alt: number;
  /** Línia → estació → qui d'aquella línia hi va néixer. */
  perLinia: Map<number, Map<string, string[]>>;
  /** Avantpassats (sense repetir) amb lloc conegut que surten al plànol. */
  coneguts: number;
  /** Branques sense cap lloc conegut: nom del cap de línia. */
  sense: string[];
  /** Besavis que no són a l'arbre. */
  besavisFora: number;
}

const BESAVIS = 3;
const MAX_PROF = 30;
const MAX_NODES = 6000;
export const CARRIL = 6;
const FILA = 26;
const ZONA = 24;
const FOLGA = 12;
export const DALT = 8;

const clauEstacio = (n: Node) => (n.lloc ? `${n.cami.length}|${n.lloc}` : `${n.cami.length}?${n.id}`);

function ascendencia(t: Tree, arrel: string): Node[] {
  const pares = new Map<string, string[]>();
  for (const u of Object.values(t.unions)) for (const f of u.fills) pares.set(f, [...new Set([...(pares.get(f) ?? []), ...u.parella.filter((x) => t.persones[x])])]);
  const tots: Node[] = [];
  const fes = (id: string, cami: string, fill: Node | undefined, vist: Set<string>): Node => {
    const n: Node = { cami, id, fill, pares: [], lloc: t.persones[id].naixement.place || undefined, viu: false };
    tots.push(n);
    if (cami.length < MAX_PROF && tots.length < MAX_NODES) {
      // El pare primer; si no se'n sap el sexe, per l'ordre de la unió
      const ps = [...(pares.get(id) ?? [])].filter((x) => !vist.has(x)).sort((a, b) => Number(t.persones[a].sexe === 'F') - Number(t.persones[b].sexe === 'F'));
      ps.forEach((x, i) => n.pares.push(fes(x, cami + (i ? 'm' : t.persones[x].sexe === 'F' ? 'm' : 'p'), n, new Set([...vist, x]))));
    }
    n.viu = !!n.lloc || n.pares.some((x) => x.viu);
    return n;
  };
  fes(arrel, '', undefined, new Set([arrel]));
  return tots;
}

/** Ordre dels pobles dins de la seva zona: d'oest a est i, després, canvis de parella que escurcen els trams. */
function ordena(zones: string[][], trams: [string, string][]): string[] {
  const cost = () => {
    const k = new Map(zones.flat().map((l, i) => [l, i]));
    let s = 0;
    for (let i = 0; i < trams.length; i++) s += Math.abs(k.get(trams[i][0])! - k.get(trams[i][1])!);
    return s;
  };
  let millor = cost();
  for (let volta = 0; volta < 8; volta++) {
    let canvi = false;
    for (const z of zones)
      for (let i = 0; i < z.length; i++)
        for (let j = i + 1; j < z.length; j++) {
          [z[i], z[j]] = [z[j], z[i]];
          const c = cost();
          if (c < millor) (millor = c), (canvi = true);
          else [z[i], z[j]] = [z[j], z[i]];
        }
    if (!canvi) break;
  }
  return zones.flat();
}

/**
 * El plànol d'una persona. `llDe` dona l'índex (color i filtre) de cada línia a partir del seu cap: per a l'arrel, el
 * llinatge del mapa; per a qualsevol altra persona, els seus propis besavis per ordre (sense `llDe`).
 * `filtre` buit = totes les línies.
 */
export function metro(t: Tree, llocs: LlocMetro[], persona: string, filtre: Set<number> = new Set(), llDe?: (id: string) => number | undefined): Metro {
  const buit: Metro = { linies: [], totes: [], files: [], estacions: [], trams: [], perLinia: new Map(), columnes: 0, alt: 0, coneguts: 0, sense: [], besavisFora: 8 };
  if (!t.persones[persona]) return buit;
  const nodes = ascendencia(t, persona);
  const nomCap = (id: string) => t.persones[id].cognom1 || t.persones[id].noms || '?';

  // Caps de línia: els besavis, i els avantpassats de més avall que no tenen pares a l'arbre
  const caps = nodes.filter((n) => n.cami && (n.cami.length === BESAVIS || (n.cami.length < BESAVIS && !n.pares.length)));
  const besavisFora = Math.max(0, 2 ** BESAVIS - nodes.filter((n) => n.cami.length === BESAVIS).length);
  const index = (n: Node) => {
    const v = llDe?.(n.id);
    if (v !== undefined && v >= 0) return v;
    return parseInt(n.cami.padEnd(BESAVIS, 'p').replace(/p/g, '0').replace(/m/g, '1'), 2);
  };
  const cua = (n: Node) => {
    const out: Node[] = [];
    for (let x: Node | undefined = n; x; x = x.fill) out.push(x);
    return out;
  };
  const totes: (Linia & { de: Node[] })[] = [];
  const sense: Node[] = [];
  for (const c of caps) {
    if (!c.viu) {
      sense.push(c);
      continue;
    }
    // Totes les branques: cada avantpassat conegut més llunyà, fins a la persona
    const puntes = nodes.filter((n) => n.cami.startsWith(c.cami) && n.lloc && !n.pares.some((x) => x.viu));
    totes.push({ ll: index(c), nom: nomCap(c.id), cap: c.id, de: puntes });
  }
  // Una branca sense cap lloc des del besavi amunt encara pot tenir el del pare o l'avi: la línia surt d'allà
  const sobren: Node[] = [];
  for (const c of sense) {
    const n = cua(c).find((x) => x.cami && x.lloc);
    if (!n || totes.some((l) => l.de.some((x) => x.cami.startsWith(n.cami)))) sobren.push(c);
    else totes.push({ ll: index(c), nom: nomCap(n.id), cap: n.id, de: [n] }), sobren.push(...(n.id === c.id ? [] : [c]));
  }
  totes.sort((a, b) => a.ll - b.ll);
  const neta = ({ ll, nom, cap }: Linia): Linia => ({ ll, nom, cap });
  const linies = totes.filter((l) => !filtre.size || filtre.has(l.ll));
  const base = { totes: totes.map(neta), linies: linies.map(neta), sense: [...new Set(sobren.map((n) => nomCap(n.id)))], besavisFora };
  if (!linies.length) return { ...buit, ...base };

  // Nodes i trams de cada línia
  const usos = new Map<string, Set<number>>();
  const arestes: { ll: number; n: Node }[] = [];
  const perLinia = linies.map((l) => {
    const s = new Set(l.de.flatMap(cua));
    for (const n of s) {
      if (n.lloc) usos.set(n.lloc, (usos.get(n.lloc) ?? new Set()).add(l.ll));
      if (n.fill) arestes.push({ ll: l.ll, n });
    }
    return { ll: l.ll, s };
  });

  // Files: zones d'oest a est
  const info = new Map(llocs.map((l) => [l.nom, l]));
  const zonaDe = (l: string) => info.get(l)?.ambit || info.get(l)?.pais || 'Altres llocs';
  const lon = (l: string) => info.get(l)?.lon;
  const perZona = new Map<string, string[]>();
  for (const l of [...usos.keys()].sort((a, b) => (lon(a) ?? 999) - (lon(b) ?? 999) || a.localeCompare(b, 'ca'))) perZona.set(zonaDe(l), [...(perZona.get(zonaDe(l)) ?? []), l]);
  const mitjana = (ls: string[]) => {
    const xs = ls.map(lon).filter((x): x is number => x !== undefined);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 999;
  };
  const zones = [...perZona.entries()].sort((a, b) => mitjana(a[1]) - mitjana(b[1]) || a[0].localeCompare(b[0], 'ca')).map(([, ls]) => ls);
  const ambLloc = (n?: Node): Node | undefined => (!n || n.lloc ? n : ambLloc(n.fill));
  const parelles = arestes.filter(({ n }) => n.lloc).map(({ n }): [string, string] => [n.lloc!, ambLloc(n.fill)?.lloc ?? n.lloc!]);
  const ordre = ordena(zones, parelles);
  const files = new Map<string, FilaMetro>();
  let y = DALT;
  /** Files amb lloc de més a sobre: hi ha de cabre una estació buida i l'any de l'estació de sota. */
  const folgades = new Set<string>();
  const colloca = () => {
    files.clear();
    y = DALT;
    let abans = '';
    for (const l of ordre) {
      const zona = zonaDe(l), primera = zona !== abans, ls = [...usos.get(l)!].sort((a, b) => a - b);
      if (primera) y += ZONA;
      abans = zona;
      const dalt = y;
      if (folgades.has(l)) y += FOLGA;
      const h = FILA + ls.length * CARRIL;
      files.set(l, { lloc: l, nom: info.get(l)?.nomLocal || l, zona, primera, y: dalt, h: h + y - dalt, c: y + h / 2 + 5, linies: ls });
      y += h;
    }
  };

  const carril = (f: FilaMetro, ll: number) => f.c + (f.linies.indexOf(ll) - (f.linies.length - 1) / 2) * CARRIL;
  // Línies que passen per cada persona, i estacions amb any (columna|lloc)
  const perPersona = new Map<string, number[]>(), plenes = new Set<string>();
  for (const { ll, s } of perLinia)
    for (const n of s) {
      const xs = perPersona.get(n.id) ?? [];
      if (!xs.includes(ll)) perPersona.set(n.id, [...xs, ll].sort((a, b) => a - b));
      if (n.lloc) plenes.add(`${n.cami.length}|${n.lloc}`);
    }
  // Sense lloc: entremig del següent conegut i de l'avantpassat conegut més proper. Si són el mateix poble, a la seva
  // fila; si no, mai a sobre de la franja d'un poble (semblaria que hi van néixer).
  const ys = new Map<string, number>();
  const yDe = (n: Node, ll: number): number => {
    if (n.lloc) return carril(files.get(n.lloc)!, ll);
    const jove = ambLloc(n.fill);
    let nivell = n.pares, salt = 1;
    while (nivell.length && !nivell.some((x) => x.lloc)) (nivell = nivell.flatMap((x) => x.pares)), salt++;
    const vell = nivell.find((x) => x.lloc);
    if (jove && jove.lloc === vell?.lloc) return carril(files.get(jove.lloc!)!, ll);
    const seves = perPersona.get(n.id)!;
    const carrilet = (seves.indexOf(ll) - (seves.length - 1) / 2) * CARRIL;
    const k = `${n.cami.length}|${n.id}`;
    let v = ys.get(k);
    if (v === undefined) {
      const a = jove ? files.get(jove.lloc!)!.c : undefined, b = vell ? files.get(vell.lloc!)!.c : undefined;
      const d = n.cami.length - (jove?.cami.length ?? 0);
      v = a !== undefined && b !== undefined ? a + ((b - a) * d) / (d + salt) : (a ?? b ?? DALT) + 1;
      for (const f of files.values()) {
        const m = ((f.linies.length + seves.length - 1) * CARRIL) / 2 + 12;
        if (Math.abs(v - f.c) >= m) continue;
        const puja = v < f.c;
        if (puja && plenes.has(`${n.cami.length}|${f.lloc}`)) folgades.add(f.lloc);
        v = f.c + (puja ? -m - (folgades.has(f.lloc) ? FOLGA : 0) : m);
        break;
      }
      ys.set(k, v);
    }
    return v + carrilet;
  };
  // Dues passades: la primera descobreix quines files necessiten més lloc
  for (let volta = 0; volta < 2; volta++) {
    colloca();
    ys.clear();
    for (const { ll, s } of perLinia) for (const n of s) yDe(n, ll);
  }

  const gent: Metro['perLinia'] = new Map();
  const est = new Map<string, Estacio>();
  for (const { ll, s } of perLinia)
    for (const n of s) {
      const clau = clauEstacio(n), yy = yDe(n, ll);
      const e = est.get(clau) ?? { clau, col: n.cami.length, ...(n.lloc ? { lloc: n.lloc } : {}), ids: [], linies: [], y0: yy, y1: yy };
      if (!e.ids.includes(n.id)) e.ids.push(n.id);
      if (!e.linies.includes(ll)) e.linies.push(ll);
      const g = gent.get(ll) ?? new Map<string, string[]>();
      gent.set(ll, g.set(clau, [...new Set([...(g.get(clau) ?? []), n.id])]));
      e.y0 = Math.min(e.y0, yy);
      e.y1 = Math.max(e.y1, yy);
      est.set(clau, e);
    }
  const trams = new Map<string, Tram>();
  for (const { ll, n } of arestes) {
    const a = clauEstacio(n), b = clauEstacio(n.fill!), k = `${ll}|${a}|${b}`, dubte = !n.lloc || !n.fill!.lloc;
    const t0 = trams.get(k);
    if (t0) t0.gent.push([n.id, n.fill!.id]);
    else trams.set(k, { ll, col: n.cami.length, ya: yDe(n, ll), yb: yDe(n.fill!, ll), a, b, dubte, gent: [[n.id, n.fill!.id]] });
  }
  const estacions = [...est.values()].sort((a, b) => b.col - a.col || a.y0 - b.y0);
  return {
    ...base,
    files: [...files.values()],
    estacions,
    trams: [...trams.values()],
    perLinia: gent,
    columnes: Math.max(...estacions.map((e) => e.col)) + 1,
    alt: Math.max(y, ...estacions.map((e) => e.y1 + 12)) + 8,
    coneguts: new Set(estacions.filter((e) => e.lloc && e.col).flatMap((e) => e.ids)).size,
  };
}

/** Els camins de la gent d'una estació: avall fins a la persona i amunt fins als orígens, cadascú per la seva línia. */
export function camins(m: Metro, clau: string): { estacions: Set<string>; trams: Set<Tram> } {
  const estacions = new Set([clau]), trams = new Set<Tram>();
  for (const [ll, per] of m.perLinia)
    for (const avall of [true, false]) {
      let vora = new Set(per.get(clau) ?? []), on = new Set([clau]);
      while (vora.size) {
        const seg = new Set<string>(), seg2 = new Set<string>();
        for (const t of m.trams) {
          const [de, a] = avall ? [t.a, t.b] : [t.b, t.a];
          if (t.ll !== ll || !on.has(de)) continue;
          for (const [vell, jove] of t.gent) if (vora.has(avall ? vell : jove)) trams.add(t), estacions.add(a), seg.add(avall ? jove : vell), seg2.add(a);
        }
        (vora = seg), (on = seg2);
      }
    }
  return { estacions, trams };
}

/** Un tram: horitzontal a les estacions i en diagonal entremig, amb les cantonades rodones. */
export function camiTram(x0: number, y0: number, x1: number, y1: number): string {
  const f = (n: number) => +n.toFixed(1);
  if (Math.abs(y0 - y1) < 0.1) return `M${f(x0)} ${f(y0)}H${f(x1)}`;
  const m = (x1 - x0) * 0.28, d = (y1 - y0) * 0.12;
  return `M${f(x0)} ${f(y0)}H${f(x0 + m * 0.6)}Q${f(x0 + m)} ${f(y0)} ${f(x0 + m * 1.15)} ${f(y0 + d)}L${f(x1 - m * 1.15)} ${f(y1 - d)}Q${f(x1 - m)} ${f(y1)} ${f(x1 - m * 0.6)} ${f(y1)}H${f(x1)}`;
}
