// Accés a les pestanyes per al motor d'edició (3.1). El mateix codi corre a l'Apps Script (full de Google)
// i al navegador o a les proves (fulls en memòria): només canvia el Magatzem.
import { str } from '../import/sheet';
import { COLUMNS, type Cell, type Kind, type TabName } from '../sheet/schema';

/** On viuen les pestanyes. Files i columnes comencen a 1, com a SpreadsheetApp; la fila 1 és la capçalera. */
export interface Magatzem {
  llegeix(tab: TabName): Cell[][];
  escriu(tab: TabName, fila: number, col: number, valor: Cell, kind: Kind): void;
  afegeix(tab: TabName, valors: Cell[], kinds: Kind[]): void;
}

/** Fulls en memòria (navegador, proves): les escriptures modifiquen els arrays. */
export class MagatzemMemoria implements Magatzem {
  constructor(public fulls: Record<string, Cell[][]>) {}
  llegeix(tab: TabName): Cell[][] {
    const v = this.fulls[tab];
    if (!v) throw new ErrorEdicio('config', `Falta la pestanya «${tab}»`);
    return v.map((r) => [...r]);
  }
  escriu(tab: TabName, fila: number, col: number, valor: Cell): void {
    const r = this.fulls[tab][fila - 1];
    while (r.length < col) r.push(null);
    r[col - 1] = valor;
  }
  afegeix(tab: TabName, valors: Cell[]): void {
    this.fulls[tab].push([...valors]);
  }
}

export type CodiError = 'peticio' | 'permis' | 'validacio' | 'conflicte' | 'config' | 'ocupat' | 'codi' | 'massa-intents' | 'intern';

export class ErrorEdicio extends Error {
  constructor(
    public codi: CodiError,
    missatge: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(missatge);
  }
}

const kindDe = (tab: TabName, nom: string): Kind => COLUMNS[tab].find((c) => c.nom === nom)?.kind ?? 'text';

/** Una pestanya llegida, amb índex per nom de columna. Les modificacions queden pendents fins a `bolca`. */
export class Taula {
  readonly cap: string[];
  readonly files: Cell[][];
  private readonly idx = new Map<string, number>();
  private readonly originals: number;
  private readonly tocades = new Map<number, Set<number>>();

  constructor(
    readonly tab: TabName,
    valors: Cell[][],
  ) {
    this.cap = (valors[0] ?? []).map((c) => str(c).trim());
    this.cap.forEach((c, i) => c && !this.idx.has(c) && this.idx.set(c, i));
    this.files = valors.slice(1).map((r) => {
      const f = [...r];
      while (f.length < this.cap.length) f.push(null);
      return f;
    });
    this.originals = this.files.length;
  }

  te(nom: string): boolean {
    return this.idx.has(nom);
  }
  col(nom: string): number {
    const i = this.idx.get(nom);
    if (i === undefined) throw new ErrorEdicio('config', `${this.tab}: falta la columna «${nom}». Executa preparaFull a l'Apps Script.`);
    return i;
  }
  /** Valor en text (com el llegeix el visor). */
  txt(i: number, nom: string): string {
    return this.te(nom) ? str(this.files[i][this.col(nom)]).trim() : '';
  }
  bool(i: number, nom: string): boolean {
    return /^(true|1|sí|si|yes)$/i.test(this.txt(i, nom));
  }
  posa(i: number, nom: string, valor: Cell): void {
    const c = this.col(nom);
    this.files[i][c] = valor;
    if (i < this.originals) {
      const s = this.tocades.get(i) ?? new Set<number>();
      s.add(c);
      this.tocades.set(i, s);
    }
  }
  afegeix(valors: Record<string, Cell>): number {
    const f: Cell[] = this.cap.map(() => null);
    for (const [k, v] of Object.entries(valors)) f[this.col(k)] = v;
    this.files.push(f);
    return this.files.length - 1;
  }
  troba(pred: (i: number) => boolean): number {
    for (let i = 0; i < this.files.length; i++) if (pred(i)) return i;
    return -1;
  }
  get canviada(): boolean {
    return this.tocades.size > 0 || this.files.length > this.originals;
  }
  /** Escriu al magatzem les cel·les canviades i les files noves. */
  bolca(m: Magatzem): void {
    const kinds = this.cap.map((c) => kindDe(this.tab, c));
    for (const [i, cols] of [...this.tocades.entries()].sort((a, b) => a[0] - b[0]))
      for (const c of [...cols].sort((a, b) => a - b)) m.escriu(this.tab, i + 2, c + 1, this.files[i][c], kinds[c]);
    for (let i = this.originals; i < this.files.length; i++) m.afegeix(this.tab, this.files[i], kinds);
  }
}
