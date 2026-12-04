// El clauer (3.5): els codis que recorda aquest aparell i quins arbres obre cadascun. Sense DOM: es prova a Node.
// Cada codi va a la memòria de l'aparell (localStorage, si s'ha marcat «Recorda'l») o només a la de la pestanya
// (sessionStorage: sobreviu a «Recarrega» però no a tancar la pestanya). Els codis no surten mai d'aquí.

export interface Magatzem {
  get(k: string): string | null;
  set(k: string, v: string | null): void;
}

export interface Clau {
  codi: string;
  /** Nom de la persona del codi (el de Canvis). */
  usuari?: string;
  rol?: 'lector' | 'editor';
  /** Arbres als quals dona accés, amb el nom (els sap després de la primera entrada). */
  arbres: { id: string; nom: string }[];
}

export interface ArbreDisponible {
  id: string;
  nom: string;
  /** El codi amb què s'obre (si n'hi ha diversos, el d'editor). */
  codi: string;
  rol?: 'lector' | 'editor';
}

export class Clauer {
  constructor(
    /** Memòria de l'aparell. */
    private aparell: Magatzem,
    /** Memòria de la pestanya. */
    private pestanya: Magatzem,
    /** Sufix de les claus (per implementació: el full de proves té el seu clauer). */
    private sufix = '',
  ) {}

  private get kClauer() {
    return `arbre.clauer${this.sufix}`;
  }
  private get kDarrer() {
    return `arbre.darrer${this.sufix}`;
  }
  private llegeix(m: Magatzem): Clau[] {
    try {
      const v = JSON.parse(m.get(this.kClauer) ?? '[]');
      return Array.isArray(v) ? v.filter((c): c is Clau => !!c && typeof c.codi === 'string' && Array.isArray(c.arbres)) : [];
    } catch {
      return [];
    }
  }
  private escriu(m: Magatzem, cs: Clau[]) {
    m.set(this.kClauer, cs.length ? JSON.stringify(cs) : null);
  }

  /** Tots els codis (primer els recordats a l'aparell). */
  llista(): Clau[] {
    const a = this.llegeix(this.aparell);
    return [...a, ...this.llegeix(this.pestanya).filter((c) => !a.some((x) => x.codi === c.codi))];
  }
  recordat(codi: string): boolean {
    return this.llegeix(this.aparell).some((c) => c.codi === codi);
  }
  /** Afegeix o actualitza un codi (i decideix on es guarda). */
  posa(c: Clau, recorda: boolean) {
    const fora = (m: Magatzem) => this.llegeix(m).filter((x) => x.codi !== c.codi);
    const a = fora(this.aparell), p = fora(this.pestanya);
    if (recorda) a.push(c);
    else p.push(c);
    this.escriu(this.aparell, a);
    this.escriu(this.pestanya, p);
  }
  /** Actualitza les dades d'un codi que ja hi és (sense canviar on es guarda). */
  actualitza(c: Clau) {
    if (!this.llista().some((x) => x.codi === c.codi)) return;
    this.posa(c, this.recordat(c.codi));
  }
  treu(codi: string) {
    for (const m of [this.aparell, this.pestanya]) this.escriu(m, this.llegeix(m).filter((c) => c.codi !== codi));
    const d = this.darrer();
    if (d?.codi === codi) this.aparell.set(this.kDarrer, null);
  }
  /** Oblida tots els codis d'aquest aparell (botó «Surt»). */
  oblida() {
    for (const m of [this.aparell, this.pestanya]) (m.set(this.kClauer, null), m.set(this.kDarrer, null));
  }

  /** Els arbres que es poden obrir, un cop cadascun, amb el millor codi (el d'editor si n'hi ha). */
  arbres(): ArbreDisponible[] {
    const out = new Map<string, ArbreDisponible>();
    for (const c of this.llista())
      for (const a of c.arbres) {
        const ja = out.get(a.id);
        if (!ja || (ja.rol !== 'editor' && c.rol === 'editor')) out.set(a.id, { id: a.id, nom: a.nom, codi: c.codi, rol: c.rol });
      }
    return [...out.values()];
  }
  codiPer(arbre: string): string | undefined {
    return this.arbres().find((a) => a.id === arbre)?.codi;
  }

  /** L'últim arbre obert (per tornar-hi en entrar). */
  darrer(): { arbre: string; codi: string } | undefined {
    try {
      const v = JSON.parse(this.aparell.get(this.kDarrer) ?? this.pestanya.get(this.kDarrer) ?? 'null');
      return v && typeof v.arbre === 'string' && typeof v.codi === 'string' ? v : undefined;
    } catch {
      return undefined;
    }
  }
  posaDarrer(arbre: string, codi: string) {
    const v = JSON.stringify({ arbre, codi });
    (this.recordat(codi) ? this.aparell : this.pestanya).set(this.kDarrer, v);
  }

  /** On cal començar: l'últim arbre (si el seu codi encara hi és) o el primer del primer codi. */
  inici(): { arbre?: string; codi: string } | undefined {
    const d = this.darrer();
    const cs = this.llista();
    if (d && cs.some((c) => c.codi === d.codi)) return d;
    const c = cs[0];
    return c ? { arbre: c.arbres[0]?.id, codi: c.codi } : undefined;
  }

  /** Porta el codi únic de la 2.1–3.4 (clau «arbre.codi») al clauer. */
  migra(clauAntiga: string) {
    const codi = this.aparell.get(clauAntiga);
    if (!codi) return;
    if (!this.llista().some((c) => c.codi === codi)) this.posa({ codi, arbres: [] }, true);
    this.aparell.set(clauAntiga, null);
  }
}
