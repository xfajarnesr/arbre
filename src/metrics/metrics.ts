// Mètriques de qualitat d'una disposició traçada. Les de files i parelles surten de diagnoseLayout
// (sessió 0.1), perquè els números coincideixin amb el diagnòstic.
import { diagnoseLayout } from '../analysis/layoutDiagnosis';
import { fullName } from '../analysis/graph';
import type { Layout, Point, Tree } from '../model/types';
import { polylineLength, type Routing, type Segment } from '../render/route';

export interface MetricOptions {
  /** Un fill és «lluny dels pares» si en dista més d'aquestes files (en valor absolut, respecte d'1 fila). */
  llindarFillPares: number;
  /** Una parella és «molt desalineada» a partir d'aquestes files. */
  llindarParella: number;
}
export const DEFAULT_METRICS: MetricOptions = { llindarFillPares: 1.5, llindarParella: 0.5 };

export interface Metrics {
  layout: string;
  persones: number;
  unions: number;
  /** Encreuaments reals: un tram horitzontal i un de vertical de famílies diferents que es tallen pel mig. */
  encreuaments: number;
  puntsEncreuament: Point[];
  /** Un tram que acaba just a sobre d'un altre d'una altra família (forma una T falsa). */
  contactes: number;
  /** Trams col·lineals de famílies diferents que es trepitgen. */
  superposicions: number;
  /** Parells (tram, fitxa) on la línia travessa una fitxa aliena. */
  fitxesTravessades: number;
  longitudTotal: number;
  colzes: number;
  amplada: number;
  alcada: number;
  area: number;
  proporcio: number;
  liniaMesLlarga?: { union: string; persona: string; nom: string; tipus: string; longitud: number; punts: Point[] };
  /** Pas de fila (mediana fill–pares) i persones fora de la fila comuna de la seva generació. */
  pasFila: number;
  foraDeFila: number;
  fillPares: {
    /** Mitjana i màxim de |files − 1| (0 = el fill és exactament una fila per sota dels pares). */
    mitjanaDesviacio: number;
    max?: { persona: string; nom: string; files: number };
    lluny: { persona: string; nom: string; files: number }[];
  };
  parellesDesalineades: number;
  parellesMoltDesalineades: { union: string; nom: string; files: number }[];
  germans: {
    unionsAmbGermans: number;
    unionsDesordenades: number;
    /** Parells de germans que surten en ordre contrari al del naixement. */
    inversions: number;
    detall: { union: string; inversions: number; fills: number }[];
  };
  carrils: { barres: number; maxCarrils: number; barresAmbCarrilPropi: number };
  avisos: number;
}

const E = 0.5;
const isH = (s: Segment) => Math.abs(s.y1 - s.y2) < 1e-6;

export function crossings(segs: Segment[]): { punts: Point[]; contactes: number; superposicions: number } {
  const H = segs.filter(isH), V = segs.filter((s) => !isH(s));
  const punts: Point[] = [];
  let contactes = 0, superposicions = 0;
  // Cames de cònjuge per unió: una persona amb dues unions toca la barra de l'altra amb la seva pròpia cama
  const legs = new Set(segs.filter((s) => s.persona).map((s) => `${s.union}|${s.persona}`));
  for (const h of H)
    for (const v of V) {
      if (h.union === v.union) continue;
      const inH = v.x1 > h.x1 - E && v.x1 < h.x2 + E;
      const inV = h.y1 > v.y1 - E && h.y1 < v.y2 + E;
      if (!inH || !inV) continue;
      const strictH = v.x1 > h.x1 + E && v.x1 < h.x2 - E;
      const strictV = h.y1 > v.y1 + E && h.y1 < v.y2 - E;
      if (strictH && strictV) punts.push({ x: v.x1, y: h.y1 });
      else if (!(v.persona && legs.has(`${h.union}|${v.persona}`))) contactes++;
    }
  for (const group of [H, V]) {
    const coord = (s: Segment) => (isH(s) ? s.y1 : s.x1);
    const a0 = (s: Segment) => (isH(s) ? s.x1 : s.y1);
    const a1 = (s: Segment) => (isH(s) ? s.x2 : s.y2);
    const sorted = [...group].sort((p, q) => coord(p) - coord(q));
    for (let i = 0; i < sorted.length; i++)
      for (let j = i + 1; j < sorted.length && coord(sorted[j]) - coord(sorted[i]) < E; j++) {
        const p = sorted[i], q = sorted[j];
        if (p.union === q.union) continue;
        if (p.persona && p.persona === q.persona) continue; // cames de la mateixa persona cap a dues unions
        if (Math.min(a1(p), a1(q)) - Math.max(a0(p), a0(q)) > E) superposicions++;
      }
  }
  return { punts, contactes, superposicions };
}

export function computeMetrics(t: Tree, layout: Layout, r: Routing, gen: Record<string, number>, opts: Partial<MetricOptions> = {}): Metrics {
  const o = { ...DEFAULT_METRICS, ...opts };
  const segs = r.segments;
  const cr = crossings(segs);

  // Fitxes travessades (interior estricte, 1 unitat cap endins)
  let fitxesTravessades = 0;
  for (const s of segs)
    for (const c of Object.values(r.cards)) {
      const L = c.x - c.w / 2 + 1, R = c.x + c.w / 2 - 1, T = c.y - c.h / 2 + 1, B = c.y + c.h / 2 - 1;
      if (s.x2 > L && s.x1 < R && s.y2 > T && s.y1 < B) fitxesTravessades++;
    }

  const longitudTotal = segs.reduce((acc, s) => acc + (s.x2 - s.x1) + (s.y2 - s.y1), 0);

  // Colzes: punts on acaben alhora un tram horitzontal i un de vertical de la mateixa unió
  let colzes = 0;
  const byUnion = new Map<string, Segment[]>();
  for (const s of segs) byUnion.set(s.union, [...(byUnion.get(s.union) ?? []), s]);
  const k = (x: number, y: number) => `${Math.round(x * 100)},${Math.round(y * 100)}`;
  for (const list of byUnion.values()) {
    const hEnds = new Set<string>(), vEnds = new Set<string>();
    for (const s of list) for (const p of [k(s.x1, s.y1), k(s.x2, s.y2)]) (isH(s) ? hEnds : vEnds).add(p);
    for (const p of hEnds) if (vEnds.has(p)) colzes++;
  }

  // Caixa contenidora (fitxes i línies)
  const xs: number[] = [], ys: number[] = [];
  for (const c of Object.values(r.cards)) xs.push(c.x - c.w / 2, c.x + c.w / 2), ys.push(c.y - c.h / 2, c.y + c.h / 2);
  for (const s of segs) xs.push(s.x1, s.x2), ys.push(s.y1, s.y2);
  const amplada = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  const alcada = ys.length ? Math.max(...ys) - Math.min(...ys) : 0;

  let liniaMesLlarga: Metrics['liniaMesLlarga'];
  for (const l of r.links) {
    if (l.tipus === 'barra') continue;
    const len = polylineLength(l.punts);
    if (!liniaMesLlarga || len > liniaMesLlarga.longitud)
      liniaMesLlarga = { union: l.union, persona: l.persona, nom: fullName(t, l.persona), tipus: l.tipus, longitud: len, punts: l.punts };
  }

  // Files, fill–pares i parelles: el mateix càlcul que el diagnòstic de la 0.1
  const ids = t.ordre.filter((id) => layout.persones[id]);
  const d = diagnoseLayout(t, layout, gen, ids);
  const devs: { persona: string; nom: string; files: number }[] = [];
  for (const id of ids) {
    const x = d.destacats[id];
    if (x?.filesPares !== undefined) devs.push({ persona: id, nom: x.nom, files: x.filesPares });
  }
  const dev = (f: number) => Math.abs(f - 1);
  devs.sort((a, b) => dev(b.files) - dev(a.files));

  // Ordre de germans respecte de l'ordre del model (per naixement)
  const det: Metrics['germans']['detall'] = [];
  let unionsAmbGermans = 0;
  for (const u of Object.values(t.unions)) {
    const fx = u.fills.filter((c) => layout.persones[c]).map((c) => layout.persones[c].x);
    if (fx.length < 2) continue;
    unionsAmbGermans++;
    let inv = 0;
    for (let i = 0; i < fx.length; i++) for (let j = i + 1; j < fx.length; j++) if (fx[i] > fx[j]) inv++;
    if (inv) det.push({ union: u.id, inversions: inv, fills: fx.length });
  }
  det.sort((a, b) => b.inversions - a.inversions);

  const unionNom = (uid: string) => t.unions[uid].parella.map((p) => fullName(t, p)).join(' × ');

  return {
    layout: layout.nom,
    persones: ids.length,
    unions: Object.keys(t.unions).length,
    encreuaments: cr.punts.length,
    puntsEncreuament: cr.punts,
    contactes: cr.contactes,
    superposicions: cr.superposicions,
    fitxesTravessades,
    longitudTotal: Math.round(longitudTotal),
    colzes,
    amplada: Math.round(amplada),
    alcada: Math.round(alcada),
    area: Math.round(amplada * alcada),
    proporcio: alcada ? Math.round((amplada / alcada) * 100) / 100 : 0,
    ...(liniaMesLlarga ? { liniaMesLlarga: { ...liniaMesLlarga, longitud: Math.round(liniaMesLlarga.longitud) } } : {}),
    pasFila: d.pasFila,
    foraDeFila: d.totalForaDeFila,
    fillPares: {
      mitjanaDesviacio: devs.length ? Math.round((devs.reduce((s, x) => s + dev(x.files), 0) / devs.length) * 100) / 100 : 0,
      ...(devs.length ? { max: devs[0] } : {}),
      lluny: devs.filter((x) => dev(x.files) > o.llindarFillPares),
    },
    parellesDesalineades: d.parellesDesalineades.length,
    parellesMoltDesalineades: d.parellesDesalineades.filter((p) => p.files >= o.llindarParella).map((p) => ({ union: p.union, nom: unionNom(p.union), files: p.files })),
    germans: { unionsAmbGermans, unionsDesordenades: det.length, inversions: det.reduce((s, x) => s + x.inversions, 0), detall: det },
    carrils: { barres: r.bars.length, maxCarrils: Math.max(0, ...r.bars.map((b) => b.carrils)), barresAmbCarrilPropi: r.bars.filter((b) => b.carrils > 1).length },
    avisos: r.avisos.length,
  };
}
