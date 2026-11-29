// Compactació global de la coordenada x conservant la topologia (sessió 0.6).
//
// Parteix d'una disposició i en conserva l'ORDRE: a cada fila, l'ordre de les fitxes; a cada franja de
// barres, l'ordre dels punts d'unió i de les fitxes de la fila de sota (de famílies diferents). Amb
// l'ordre fixat, els encreuaments del traçat no poden canviar. Dins d'aquest marc es minimitza:
//
//   Σ wF (unió − centre dels fills)²       pares centrats sobre els fills (línies curtes)
//   Σ wU (unió − punt mig dels cònjuges)²   unió al mig de la parella (parelles no rígides)
//   Σ wS (distància entre cònjuges)²        parelles de la columna juntes
//   Σ wG (x − x de l'arrel)²                atracció lleugera cap a la columna (amplada)
//   Σ wA (x − x anterior)²                  estabilitat (mode incremental, plegar blocs)
//
// amb gradient projectat accelerat (majorant diagonal + projecció exacta amb VPSC). Sense dependències: corre també
// al navegador (plegar blocs al visor).
import type { Layout, Point, Tree } from '../model/types';
import { Con, Solver, Var } from './vpsc';

export interface CompactOptions {
  fitxaW: number;
  sepParella: number;
  sepGermans: number;
  sepBlocs: number;
  sepBarres: number;
  /** Persona → bloc (persones del mateix bloc poden anar a sepGermans; de blocs diferents, a sepBlocs). */
  bloc?: Record<string, string>;
  /** Persona centre de l'atracció (per defecte, x = 0). */
  centre?: string;
  /** Posicions anteriors (estabilitat). */
  ancora?: Record<string, number>;
  /** Pes de l'ancoratge (per defecte 100: lluny de l'edició domina les altres forces i no es mou res). */
  pesAncora?: number;
  /** Amplada de la zona quadràtica de l'ancoratge (per defecte 0,5 u); més enllà, creix linealment. */
  huber?: number;
  /** Posicions fixades per l'usuari. */
  fixades?: Record<string, number>;
  /** Només aquestes persones (plegar blocs). Per defecte, totes les de la disposició. */
  visibles?: Set<string>;
  iteracions?: number;
  /** Moviment màxim per iteració per donar-la per acabada (per defecte 0,02 u). */
  tolerancia?: number;
  /** Millora relativa mínima de l'objectiu: per sota, durant unes quantes iteracions, s'atura (per defecte 1e-7). */
  millora?: number;
  pesos?: Partial<{ wF: number; wU: number; wS: number; wG: number }>;
}

export interface CompactResult {
  layout: Layout;
  iteracions: number;
  ms: number;
  /** Objectiu inicial i final (per a diagnòstic). */
  cost: [number, number];
}

interface Fam {
  u: number; // índex de la variable d'unió
  ps: number[]; // índexs dels cònjuges visibles (ordenats per x)
  ks: number[]; // índexs dels fills visibles
  rigid: boolean;
}

export function compactLayout(t: Tree, lay: Layout, o: CompactOptions): CompactResult {
  const t0 = Date.now();
  const W = { wF: 1, wU: 4, wS: 0.02, wG: 0.002, ...o.pesos };
  const vis = o.visibles ?? new Set(Object.keys(lay.persones));
  const pids = Object.keys(lay.persones).filter((p) => vis.has(p));
  const x0: number[] = [];
  const key: string[] = [];
  const pIdx = new Map<string, number>();
  for (const p of pids) {
    pIdx.set(p, x0.length);
    x0.push(lay.persones[p].x);
    key.push(p);
  }
  const nP = x0.length;
  const origen = new Map<string, string>();
  for (const u of Object.values(t.unions)) for (const k of u.fills) origen.set(k, u.id);
  const spouses = new Set<string>();
  // unions amb algun cònjuge visible
  const fams: Fam[] = [];
  const uIdx = new Map<string, number>();
  for (const [uid, up] of Object.entries(lay.unions)) {
    const un = t.unions[uid];
    if (!un) continue;
    const ps = un.parella.filter((p) => pIdx.has(p)).map((p) => pIdx.get(p)!).sort((a, b) => x0[a] - x0[b]);
    if (!ps.length) continue;
    const ks = un.fills.filter((k) => pIdx.has(k)).map((k) => pIdx.get(k)!);
    const i = x0.length;
    uIdx.set(uid, i);
    x0.push(up.x);
    key.push(uid);
    let rigid = false;
    if (ps.length === 2) {
      const [a, b] = ps.map((q) => key[q]);
      spouses.add(`${a}|${b}`).add(`${b}|${a}`);
      const dist = x0[ps[1]] - x0[ps[0]];
      // parella rígida: a la distància mínima i amb un cònjuge sense família d'origen (cònjuge fulla)
      rigid = dist <= o.fitxaW + o.sepParella + 1 && (!origen.has(a) || !origen.has(b));
    }
    fams.push({ u: i, ps, ks, rigid });
  }
  const n = x0.length;
  const vs = x0.map((x) => new Var(x, 1));
  const cs: Con[] = [];
  /** x_b − x_a ≥ g (o = g). */
  const sep = (a: number, b: number, g: number, eq = false) => cs.push(eq && g < 0 ? new Con(vs[b], vs[a], -g, true) : new Con(vs[a], vs[b], g, eq));
  // files
  const rows = new Map<number, number[]>();
  for (let i = 0; i < nP; i++) {
    const y = Math.round(lay.persones[key[i]].y);
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y)!.push(i);
  }
  for (const r of rows.values()) {
    r.sort((a, b) => x0[a] - x0[b]);
    for (let j = 1; j < r.length; j++) {
      const a = r[j - 1], b = r[j];
      const pa = key[a], pb = key[b];
      const rule = spouses.has(`${pa}|${pb}`) ? o.sepParella : o.bloc && o.bloc[pa] !== undefined && o.bloc[pa] === o.bloc[pb] ? o.sepGermans : o.sepBlocs;
      sep(a, b, Math.min(x0[b] - x0[a], o.fitxaW + rule));
    }
  }
  // parelles i unions
  for (const f of fams) {
    if (f.ps.length === 1) sep(f.ps[0], f.u, x0[f.u] - x0[f.ps[0]], true);
    else if (f.rigid) {
      sep(f.ps[0], f.ps[1], x0[f.ps[1]] - x0[f.ps[0]], true);
      sep(f.ps[0], f.u, x0[f.u] - x0[f.ps[0]], true);
    } else {
      sep(f.ps[0], f.u, Math.min(0, x0[f.u] - x0[f.ps[0]]));
      sep(f.u, f.ps[1], Math.min(0, x0[f.ps[1]] - x0[f.u]));
    }
  }
  // baixades rectes (un sol fill just a sota de la unió): es conserven, perquè no apareguin colzes
  for (const f of fams) if (f.ks.length === 1 && Math.abs(x0[f.u] - x0[f.ks[0]]) < 0.5) sep(f.u, f.ks[0], 0, true);
  // franges: unions de la fila amb fills visibles i fitxes de la fila de sota, per famílies
  const bands = new Map<number, { i: number; fam: number }[]>();
  fams.forEach((f, fi) => {
    if (!f.ks.length) return;
    const y = Math.round(lay.persones[key[f.ks[0]]].y);
    if (!bands.has(y)) bands.set(y, []);
    bands.get(y)!.push({ i: f.u, fam: fi }, ...f.ks.map((k) => ({ i: k, fam: fi })));
  });
  for (const ev of bands.values()) {
    ev.sort((a, b) => x0[a.i] - x0[b.i] || (a.i >= nP ? -1 : 1));
    const runs: { i: number; fam: number }[][] = [];
    for (const e of ev) {
      const last = runs[runs.length - 1];
      if (last && last[0].fam === e.fam) last.push(e);
      else runs.push([e]);
    }
    for (let j = 1; j < runs.length; j++)
      for (const a of runs[j - 1]) for (const b of runs[j]) sep(a.i, b.i, Math.min(x0[b.i] - x0[a.i], o.sepBarres));
  }
  // objectiu
  const cx = o.centre && pIdx.has(o.centre) ? x0[pIdx.get(o.centre)!] : 0;
  const wA = o.pesAncora ?? 100;
  const HUB = o.huber ?? 0.5;
  const anc: (number | undefined)[] = key.map((k, i) => (i < nP ? o.ancora?.[k] : undefined));
  const fixd: (number | undefined)[] = key.map((k, i) => (i < nP ? o.fixades?.[k] : undefined));
  const evalGrad = (x: number[], g: number[], h: number[]) => {
    g.fill(0);
    h.fill(0);
    let f = 0;
    for (const fm of fams) {
      if (fm.ks.length) {
        let m = 0;
        for (const k of fm.ks) m += x[k];
        m /= fm.ks.length;
        const e = x[fm.u] - m;
        f += W.wF * e * e;
        g[fm.u] += 2 * W.wF * e;
        h[fm.u] += 4 * W.wF;
        for (const k of fm.ks) {
          g[k] -= (2 * W.wF * e) / fm.ks.length;
          h[k] += (4 * W.wF) / fm.ks.length;
        }
      }
      if (fm.ps.length === 2 && !fm.rigid) {
        const [a, b] = fm.ps;
        const e = x[fm.u] - (x[a] + x[b]) / 2;
        f += W.wU * e * e;
        g[fm.u] += 2 * W.wU * e;
        h[fm.u] += 4 * W.wU;
        g[a] -= W.wU * e;
        g[b] -= W.wU * e;
        h[a] += 2 * W.wU;
        h[b] += 2 * W.wU;
        const d = x[b] - x[a];
        f += W.wS * d * d;
        g[b] += 2 * W.wS * d;
        g[a] -= 2 * W.wS * d;
        h[a] += 4 * W.wS;
        h[b] += 4 * W.wS;
      }
    }
    for (let i = 0; i < nP; i++) {
      const e = x[i] - cx;
      f += W.wG * e * e;
      g[i] += 2 * W.wG * e;
      h[i] += 2 * W.wG;
      const a = anc[i];
      if (a !== undefined) {
        // pseudo-Huber: quadràtic a prop (|d| < δ) i lineal lluny, com una norma L1 suau. Concentra els
        // desplaçaments en poques persones en lloc de repartir-los entre totes.
        const dd = x[i] - a, q = Math.sqrt(HUB * HUB + dd * dd);
        f += 2 * wA * HUB * (q - HUB);
        g[i] += (2 * wA * HUB * dd) / q;
        h[i] += 2 * wA;
      }
      const fx = fixd[i];
      if (fx !== undefined) {
        f += 1e6 * (x[i] - fx) ** 2;
        g[i] += 2e6 * (x[i] - fx);
        h[i] += 2e6;
      }
    }
    for (let i = 0; i < n; i++) if (h[i] < 1e-6) h[i] = 1e-6;
    return f;
  };
  const solver = new Solver(vs, cs);
  if (o.ancora) {
    // arrencada en calent: la disposició anterior (projectada) en lloc de la nova sense compactar
    const d0 = x0.map((v, i) => anc[i] ?? v);
    const shift = key.map((k, i) => (anc[i] !== undefined ? anc[i]! - x0[i] : NaN)).filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
    const med = shift.length ? shift[shift.length >> 1] : 0;
    solver.setDesired(d0.map((v, i) => (anc[i] === undefined ? v + med : v)), d0.map(() => 1));
  }
  solver.solve();
  let x = vs.map((v) => v.x);
  const g = new Array(n).fill(0), h = new Array(n).fill(0);
  const f0 = evalGrad(x, g, h);
  // gradient projectat accelerat (Nesterov) amb reinici adaptatiu; mètrica diagonal (Jacobi)
  let f = f0, it = 0, tk = 1, xPrev = x.slice(), stall = 0;
  const alpha = 1; // h és un majorant diagonal del hessià (sumes de |H_ij|): pas 1 sempre baixa
  const maxIt = o.iteracions ?? 1500;
  const yv = new Array(n).fill(0), gy = new Array(n).fill(0), hy = new Array(n).fill(0);
  for (; it < maxIt; it++) {
    const tn = (1 + Math.sqrt(1 + 4 * tk * tk)) / 2;
    const beta = (tk - 1) / tn;
    for (let i = 0; i < n; i++) yv[i] = x[i] + beta * (x[i] - xPrev[i]);
    evalGrad(yv, gy, hy);
    solver.setDesired(yv.map((yi, i) => yi - (alpha * gy[i]) / hy[i]), hy);
    solver.solve();
    const xn = vs.map((v) => v.x);
    const fn = evalGrad(xn, g, h);
    let mv = 0;
    for (let i = 0; i < n; i++) mv = Math.max(mv, Math.abs(xn[i] - x[i]));
    xPrev = x;
    x = xn;
    if (fn > f) tk = 1; // reinici
    else tk = tn;
    stall = f - fn < (o.millora ?? 1e-7) * f ? stall + 1 : 0;
    f = Math.min(f, fn);
    if (mv < (o.tolerancia ?? 0.02) || stall > (o.millora ? 5 : 20)) break;
  }
  if (o.ancora) {
    // ajust final: qui ha quedat a menys de 2 u de la posició anterior hi torna exactament (si es pot)
    const snap = x.map((xi, i) => (anc[i] !== undefined && Math.abs(xi - anc[i]!) < 2 ? anc[i]! : xi));
    solver.setDesired(snap, snap.map((v, i) => (anc[i] !== undefined && v === anc[i] ? 1e3 : 1)));
    solver.solve();
    x = vs.map((v) => v.x);
  }
  const out: Layout = { ...lay, persones: { ...lay.persones }, unions: { ...lay.unions } };
  const r2 = (v: number) => Math.round(v * 100) / 100;
  for (let i = 0; i < nP; i++) out.persones[key[i]] = { ...lay.persones[key[i]], x: r2(x[i]) };
  for (const [uid, i] of uIdx) out.unions[uid] = { ...(lay.unions[uid] as Point), x: r2(x[i]) };
  return { layout: out, iteracions: it, ms: Date.now() - t0, cost: [f0, f] };
}
