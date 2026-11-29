// Projecció en 1D amb restriccions de separació (VPSC: Dwyer, Marriott i Stuckey, «Fast node overlap
// removal», 2005; variant de satisfacció global amb divisió de blocs pels multiplicadors de Lagrange).
//
//   minimitza Σ wᵢ (xᵢ − dᵢ)²   amb   x_r − x_l ≥ g   (o = g si és d'igualtat)
//
// Sense dependències: corre igual a Node i al navegador. Pensat per a uns quants centenars de variables.

export class Var {
  off = 0;
  b!: Block;
  ins: Con[] = [];
  outs: Con[] = [];
  /** Treball intern (recorreguts): marca, restricció d'arribada i suma de dfdv del subarbre. */
  mark = 0;
  via: Con | null = null;
  sum = 0;
  constructor(public d: number, public w: number) {}
  get x() {
    return this.b.p + this.off;
  }
}

export class Con {
  active = false;
  lm = 0;
  constructor(public l: Var, public r: Var, public g: number, public eq = false) {
    l.outs.push(this);
    r.ins.push(this);
  }
  get slack() {
    return this.r.x - this.l.x - this.g;
  }
}

class Block {
  vars: Var[] = [];
  p = 0;
  update() {
    let ws = 0, wd = 0;
    for (const v of this.vars) {
      ws += v.w;
      wd += v.w * (v.d - v.off);
    }
    this.p = ws > 0 ? wd / ws : 0;
  }
  cost() {
    let s = 0;
    for (const v of this.vars) s += v.w * (v.x - v.d) ** 2;
    return s;
  }
  /** Calcula el λ de cada restricció activa del bloc (arbre d'actives) i retorna les restriccions amb el seu fill. */
  lagrange(): { c: Con; child: Var }[] {
    if (this.vars.length < 2) return [];
    const st = ++stamp;
    const root = this.vars[0];
    root.mark = st;
    root.via = null;
    const order: Var[] = [root];
    for (let i = 0; i < order.length; i++) {
      const v = order[i];
      for (const c of v.outs) if (c.active && c.r.mark !== st) ((c.r.mark = st), (c.r.via = c), order.push(c.r));
      for (const c of v.ins) if (c.active && c.l.mark !== st) ((c.l.mark = st), (c.l.via = c), order.push(c.l));
    }
    for (const v of order) v.sum = 2 * v.w * (v.x - v.d);
    const out: { c: Con; child: Var }[] = [];
    for (let i = order.length - 1; i > 0; i--) {
      const v = order[i];
      const c = v.via!;
      c.lm = c.r === v ? v.sum : -v.sum;
      out.push({ c, child: v });
      (c.l === v ? c.r : c.l).sum += v.sum;
    }
    return out;
  }
}
let stamp = 0;

/** Variables connectades a `from` per restriccions actives, sense passar per `skip`. */
function component(from: Var, skip: Con): Var[] {
  const st = ++stamp;
  from.mark = st;
  const out = [from];
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    for (const c of v.outs) if (c !== skip && c.active && c.r.mark !== st) ((c.r.mark = st), out.push(c.r));
    for (const c of v.ins) if (c !== skip && c.active && c.l.mark !== st) ((c.l.mark = st), out.push(c.l));
  }
  return out;
}

export class Solver {
  blocks = new Set<Block>();
  inactive: Con[];
  constructor(public vs: Var[], public cs: Con[]) {
    for (const v of vs) {
      const b = new Block();
      v.off = 0;
      v.b = b;
      b.vars.push(v);
      b.update();
      this.blocks.add(b);
    }
    this.inactive = [...cs];
  }
  /** Canvia les posicions desitjades (i els pesos) mantenint els blocs: arrencada en calent. */
  setDesired(ds: number[], ws?: number[]) {
    this.vs.forEach((v, i) => {
      v.d = ds[i];
      if (ws) v.w = ws[i];
    });
    for (const b of this.blocks) b.update();
  }
  private merge(c: Con) {
    const L = c.l.b, R = c.r.b;
    c.active = true;
    const [keep, gone, dist] = L.vars.length >= R.vars.length ? [L, R, c.l.off + c.g - c.r.off] : [R, L, c.r.off - c.g - c.l.off];
    for (const v of gone.vars) {
      v.off += dist;
      v.b = keep;
      keep.vars.push(v);
    }
    keep.update();
    this.blocks.delete(gone);
  }
  private splitAt(c: Con, child: Var) {
    const B = c.l.b;
    const side = component(child, c);
    c.active = false;
    this.inactive.push(c);
    const S = new Set(side);
    const nb = new Block();
    B.vars = B.vars.filter((v) => !S.has(v));
    for (const v of side) {
      v.b = nb;
      nb.vars.push(v);
    }
    B.update();
    nb.update();
    this.blocks.add(nb);
  }
  private mostViolated(): number {
    let best = -1, min = -1e-7, bestEq = false;
    for (let i = 0; i < this.inactive.length; i++) {
      const c = this.inactive[i];
      const s = c.slack;
      if (c.eq) {
        if (Math.abs(s) > 1e-7 && (!bestEq || s < min)) {
          best = i;
          min = s;
          bestEq = true;
        }
      } else if (!bestEq && s < min) {
        min = s;
        best = i;
      }
    }
    return best;
  }
  /** Retorna si s'ha dividit algun bloc (si no, la solució ja és òptima). */
  private satisfy(): boolean {
    let split = false;
    for (const b of [...this.blocks]) {
      let worst: { c: Con; child: Var } | undefined;
      for (const e of b.lagrange()) if (!e.c.eq && e.c.lm < -1e-7 && (!worst || e.c.lm < worst.c.lm)) worst = e;
      if (worst) {
        this.splitAt(worst.c, worst.child);
        split = true;
      }
    }
    let guard = 0;
    for (;;) {
      const i = this.mostViolated();
      if (i < 0) break;
      if (++guard > 50 * this.cs.length + 1000) throw new Error('VPSC: no convergeix');
      const c = this.inactive[i];
      this.inactive.splice(i, 1);
      if (c.l.b !== c.r.b) {
        this.merge(c);
        continue;
      }
      // mateix bloc: es divideix pel camí actiu entre l i r (restricció amb λ mínim)
      const lms = c.l.b.lagrange();
      const path = activePath(c.l, c.r);
      let worst: { c: Con; child: Var } | undefined;
      for (const e of lms) if (path.has(e.c) && !e.c.eq && (!worst || e.c.lm < worst.c.lm)) worst = e;
      if (!worst) continue; // insatisfactible
      this.splitAt(worst.c, worst.child);
      if (c.slack >= 0 && !c.eq) this.inactive.push(c);
      else this.merge(c);
    }
    return split;
  }
  solve(maxRounds = 10000): number {
    this.satisfy();
    for (let n = 0; n < maxRounds && this.satisfy(); n++);
    return this.cost();
  }
  cost() {
    let s = 0;
    for (const b of this.blocks) s += b.cost();
    return s;
  }
}

function activePath(a: Var, z: Var): Set<Con> {
  const prev = new Map<Var, { v: Var; c: Con } | null>([[a, null]]);
  const q = [a];
  for (let i = 0; i < q.length && !prev.has(z); i++) {
    const v = q[i];
    for (const c of v.ins.concat(v.outs)) {
      if (!c.active) continue;
      const o = c.l === v ? c.r : c.l;
      if (prev.has(o)) continue;
      prev.set(o, { v, c });
      q.push(o);
    }
  }
  const out = new Set<Con>();
  // només les restriccions orientades d'l cap a r (com findMinLMBetween de libvpsc)
  for (let cur = z, p = prev.get(z); p; cur = p.v, p = prev.get(cur)) if (p.c.r === cur) out.add(p.c);
  return out;
}
