// Parentiu entre dues persones (sessió 0.5): camí i nom en català.
// Sang: per l'avantpassat comú més proper (a = generacions de A fins a ell, b = de B fins a ell).
// Afinitat: cònjuge, o parentiu de sang a través d'un cònjuge (sogre, gendre, cunyat, oncle polític…).
// Si no n'hi ha cap, el camí més curt pel graf (parent llunyà per aliança).

export interface KPerson {
  id: string;
  s: 'M' | 'F' | 'U';
  /** Unió d'origen i unions com a cònjuge. */
  o?: string;
  u?: string[];
  /** Fitxa fantasma (no compta). */
  pr?: string;
}
export interface KUnion {
  id: string;
  p: string[];
  f: string[];
  /** 4.2: divorciats. */
  dv?: 1;
}
export interface KGraph {
  persones: KPerson[];
  unions: KUnion[];
}

export interface Kinship {
  tipus: 'mateixa' | 'sang' | 'afinitat' | 'llunyà' | 'cap';
  /** Nom del parentiu, del punt de vista de A: «B és [nom] de A». */
  nom: string;
  /** Camí de persones de A a B (inclosos). */
  cami: string[];
  /** Avantpassats comuns (parentiu de sang). */
  comuns?: string[];
  a?: number;
  b?: number;
  /** Comparteixen només una de les dues branques (mig germans…). */
  mig?: boolean;
}

const G = (s: KPerson['s'], m: string, f: string) => (s === 'F' ? f : s === 'M' ? m : `${m}/${f}`);

const ORD_M = ['', 'germà', 'segon', 'tercer', 'quart', 'cinquè', 'sisè', 'setè', 'vuitè', 'novè', 'desè'];
const ORD_F = ['', 'germana', 'segona', 'tercera', 'quarta', 'cinquena', 'sisena', 'setena', 'vuitena', 'novena', 'desena'];
const ord = (n: number, s: KPerson['s']) => G(s, ORD_M[n] ?? `de grau ${n}`, ORD_F[n] ?? `de grau ${n}`);

function ascendent(n: number, s: KPerson['s']) {
  const t = [
    ['', ''],
    ['pare', 'mare'],
    ['avi', 'àvia'],
    ['besavi', 'besàvia'],
    ['rebesavi', 'rebesàvia'],
    ['quadrebesavi', 'quadrebesàvia'],
  ][n];
  return t ? G(s, t[0], t[1]) : `${G(s, 'avantpassat', 'avantpassada')} de ${n} generacions amunt`;
}
function descendent(n: number, s: KPerson['s']) {
  const t = [
    ['', ''],
    ['fill', 'filla'],
    ['nét', 'néta'],
    ['besnét', 'besnéta'],
    ['rebesnét', 'rebesnéta'],
    ['quadrebesnét', 'quadrebesnéta'],
  ][n];
  return t ? G(s, t[0], t[1]) : `${G(s, 'descendent', 'descendent')} de ${n} generacions avall`;
}
function oncle(n: number, s: KPerson['s']) {
  // n = generacions de A fins a l'avantpassat comú (B hi és a 1): 2 oncle, 3 oncle avi…
  if (n === 2) return G(s, 'oncle', 'tia');
  return `${G(s, 'oncle', 'tia')} ${ascendent(n - 1, s)}`;
}
function nebot(n: number, s: KPerson['s']) {
  const t = [
    ['', ''],
    ['', ''],
    ['nebot', 'neboda'],
    ['renebot', 'reneboda'],
    ['besnebot', 'besneboda'],
    ['rebesnebot', 'rebesneboda'],
  ][n];
  return t ? G(s, t[0], t[1]) : `${descendent(n - 1, s)} d'un germà`;
}

/** Nom del parentiu de sang de B respecte de A. */
export function nomSang(a: number, b: number, s: KPerson['s'], mig = false): string {
  if (a === 0 && b === 0) return 'la mateixa persona';
  if (a === 0) return descendent(b, s);
  if (b === 0) return ascendent(a, s);
  if (a === 1 && b === 1) return G(s, 'germà', 'germana') + (mig ? ' per una sola branca' : '');
  let nom: string;
  if (b === 1) nom = oncle(a, s);
  else if (a === 1) nom = nebot(b, s);
  else if (a === b) nom = `${G(s, 'cosí', 'cosina')} ${ord(a - 1, s)}`;
  else if (a - b === 1) nom = `${G(s, 'oncle', 'tia')} ${ord(b, s)}`;
  else if (b - a === 1) nom = `${G(s, 'nebot', 'neboda')} ${ord(a, s)}`;
  else if (a > b) nom = `${G(s, 'cosí', 'cosina')} ${ord(b - 1, s)} ${de(ascendent(a - b, 'U').split('/')[0])}`;
  else nom = `${descendent(b - a, s)} ${de(`cosí ${ord(a - 1, 'M')}`)}`;
  return nom + (mig ? ' (per una sola branca)' : '');
}

/** «de l'avi», «del cosí germà», «de la mare». */
function de(nom: string) {
  return /^[aeiouàèéíòóúh]/i.test(nom) ? `de l'${nom}` : `del ${nom}`;
}
/** Article davant d'un nom de parentiu: «l'àvia», «el cosí», «la tia». */
export function article(nom: string, s: KPerson['s']) {
  if (/^[aeiouàèéíòóú]/i.test(nom) || /^h[aeiouàèéíòóú]/i.test(nom)) return `l'${nom}`;
  return `${s === 'F' ? 'la' : 'el'} ${nom}`;
}

export class KinshipIndex {
  readonly p = new Map<string, KPerson>();
  readonly u = new Map<string, KUnion>();
  constructor(g: KGraph) {
    const real = new Map<string, string>();
    for (const x of g.persones) {
      if (x.pr) real.set(x.id, x.pr);
      else this.p.set(x.id, x);
    }
    // Una fitxa repetida és la mateixa persona: el parentiu no s'hi talla.
    const r = (ids: string[]) => ids.map((id) => real.get(id) ?? id);
    for (const x of g.unions) this.u.set(x.id, real.size ? { ...x, p: r(x.p), f: r(x.f) } : x);
  }
  pares(id: string) {
    const o = this.p.get(id)?.o;
    return o ? this.u.get(o)?.p ?? [] : [];
  }
  conjuges(id: string) {
    return (this.p.get(id)?.u ?? []).flatMap((u) => this.u.get(u)?.p ?? []).filter((x) => x !== id);
  }
  fills(id: string) {
    return (this.p.get(id)?.u ?? []).flatMap((u) => this.u.get(u)?.f ?? []);
  }
  germans(id: string) {
    const o = this.p.get(id)?.o;
    return o ? (this.u.get(o)?.f ?? []).filter((x) => x !== id) : [];
  }
  /** Veïns directes (pares, fills, cònjuges): distància 1. */
  veins(id: string) {
    return [...this.pares(id), ...this.fills(id), ...this.conjuges(id)];
  }
  /** Distància (en passos de pare, fill o cònjuge) des de `id`, fins a `max`. */
  distancies(id: string, max = Infinity) {
    const d = new Map<string, number>([[id, 0]]);
    let front = [id];
    for (let k = 1; k <= max && front.length; k++) {
      const next: string[] = [];
      for (const x of front)
        for (const y of this.veins(x))
          if (!d.has(y)) {
            d.set(y, k);
            next.push(y);
          }
      front = next;
    }
    return d;
  }
  /** Avantpassats amb la distància mínima i el fill pel qual s'hi arriba (per reconstruir el camí). */
  avantpassats(id: string) {
    const d = new Map<string, { n: number; via?: string }>([[id, { n: 0 }]]);
    let front = [id];
    for (let k = 1; front.length; k++) {
      const next: string[] = [];
      for (const x of front)
        for (const y of this.pares(x))
          if (!d.has(y)) {
            d.set(y, { n: k, via: x });
            next.push(y);
          }
      front = next;
    }
    return d;
  }
  /** Parentiu de sang (o null). */
  sang(A: string, B: string): Kinship | null {
    const da = this.avantpassats(A), db = this.avantpassats(B);
    let best: { id: string; a: number; b: number } | null = null;
    const tots: { id: string; a: number; b: number }[] = [];
    for (const [id, x] of da) {
      const y = db.get(id);
      if (!y) continue;
      tots.push({ id, a: x.n, b: y.n });
      if (!best || x.n + y.n < best.a + best.b || (x.n + y.n === best.a + best.b && Math.max(x.n, y.n) < Math.max(best.a, best.b))) best = { id, a: x.n, b: y.n };
    }
    if (!best) return null;
    const { a, b } = best;
    const comuns = tots.filter((t) => t.a === a && t.b === b).map((t) => t.id);
    // Mig parentiu: l'avantpassat comú no té el cònjuge també com a comú (si en té).
    const conj = this.conjuges(best.id);
    const mig = a > 0 && b > 0 && conj.length > 0 && !comuns.some((c) => conj.includes(c));
    const pujar = (m: typeof da, from: string) => {
      const out = [from];
      let x = m.get(from)?.via;
      while (x) {
        out.push(x);
        x = m.get(x)?.via;
      }
      return out; // de l'avantpassat cap avall fins a la persona
    };
    const cami = [...pujar(da, best.id).reverse(), ...pujar(db, best.id).slice(1)];
    const s = this.p.get(B)?.s ?? 'U';
    return { tipus: a === 0 && b === 0 ? 'mateixa' : 'sang', nom: nomSang(a, b, s, mig), cami, comuns, a, b, mig };
  }

  parentiu(A: string, B: string): Kinship {
    const sB = this.p.get(B)?.s ?? 'U';
    if (A === B) return { tipus: 'mateixa', nom: 'la mateixa persona', cami: [A] };
    const s = this.sang(A, B);
    if (s) return s;
    // Cònjuge; 4.2: si totes les unions entre tots dos són de divorciats, exparella.
    if (this.conjuges(A).includes(B)) {
      const us = (this.p.get(A)?.u ?? []).map((u) => this.u.get(u)).filter((u) => u?.p.includes(B));
      const ex = us.length > 0 && us.every((u) => u!.dv);
      return { tipus: 'afinitat', nom: ex ? 'exparella' : G(sB, 'marit', 'muller'), cami: [A, B] };
    }
    const cands: Kinship[] = [];
    // B és cònjuge d'un parent de sang X de A.
    for (const X of this.conjuges(B)) {
      const k = this.sang(A, X);
      if (!k || k.tipus !== 'sang') continue;
      let nom: string;
      if (k.a === 0 && k.b === 1) nom = G(sB, 'gendre', 'nora');
      else if (k.a === 1 && k.b === 1) nom = G(sB, 'cunyat', 'cunyada');
      else if (k.a === 1 && k.b === 0) nom = G(sB, 'padrastre', 'madrastra');
      else nom = `${nomSang(k.a!, k.b!, sB)} ${G(sB, 'polític', 'política')}`;
      cands.push({ tipus: 'afinitat', nom, cami: [...k.cami, B], a: k.a, b: k.b });
    }
    // B és parent de sang d'un cònjuge S de A.
    for (const S of this.conjuges(A)) {
      const k = this.sang(S, B);
      if (!k || k.tipus !== 'sang') continue;
      let nom: string;
      if (k.a === 1 && k.b === 0) nom = G(sB, 'sogre', 'sogra');
      else if (k.a === 1 && k.b === 1) nom = G(sB, 'cunyat', 'cunyada');
      else if (k.a === 0 && k.b === 1) nom = G(sB, 'fillastre', 'fillastra');
      else nom = `${nomSang(k.a!, k.b!, sB)} ${G(sB, 'polític', 'política')}`;
      cands.push({ tipus: 'afinitat', nom, cami: [A, ...k.cami], a: k.a, b: k.b });
    }
    if (cands.length) return cands.sort((x, y) => x.cami.length - y.cami.length)[0];
    // Camí més curt (parent per aliança llunyà).
    const prev = new Map<string, string>([[A, '']]);
    let front = [A];
    while (front.length && !prev.has(B)) {
      const next: string[] = [];
      for (const x of front) for (const y of this.veins(x)) if (!prev.has(y)) (prev.set(y, x), next.push(y));
      front = next;
    }
    if (!prev.has(B)) return { tipus: 'cap', nom: 'sense parentiu a l\'arbre', cami: [] };
    const cami = [B];
    while (cami[0] !== A) cami.unshift(prev.get(cami[0])!);
    return { tipus: 'llunyà', nom: `${G(sB, 'parent', 'parenta')} per aliança (${cami.length - 1} passos)`, cami };
  }
}

/** Frase: «Anna Prat Serra és la besàvia de Joan Vila Prat». */
export function frase(k: Kinship, nomA: string, nomB: string, sB: KPerson['s']) {
  if (k.tipus === 'mateixa') return `${nomA} i ${nomB} són la mateixa persona.`;
  if (k.tipus === 'cap') return `${nomB} i ${nomA} no estan connectats a l'arbre.`;
  if (k.tipus === 'llunyà') return `${nomB} és ${G(sB, 'un parent', 'una parenta')} per aliança de ${nomA}: hi ha ${k.cami.length - 1} passos entre tots dos.`;
  return `${nomB} és ${article(k.nom, sB)} de ${nomA}.`;
}
