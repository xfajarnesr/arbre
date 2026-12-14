// Motor d'edició (3.1). Aplica una petició (una o diverses operacions) a les pestanyes, tot o res:
// valida, calcula els canvis en memòria, comprova conflictes amb la revisió del client i, si tot va bé,
// escriu les cel·les, afegeix les files de Canvis i apuja la revisió de Config.
// Corre igual a l'Apps Script (empaquetat a Codi.gs amb `npm run gas`) i al navegador (MagatzemMemoria).
import { canonDate, parseDate } from '../import/common';
import { str } from '../import/sheet';
import { dateCells } from '../sheet/dates';
import { COLUMNS, type Cell, type TabName } from '../sheet/schema';
import {
  CAMPS_FOTO,
  CAMPS_PERSONA,
  MAX_FOTO_B64,
  MAX_FOTOS_TIPUS,
  TIPUS_FOTO,
  tipusFoto,
  CAMPS_ADRECA,
  CAMPS_NOTA,
  type CampsAdreca,
  type CampsNota,
  MAX_MINI,
  CAMPS_UNIO,
  CAMPS_LLOC,
  REFERENCIES_LLOC,
  nomLloc,
  type CampsLloc,
  type Acces,
  type Canvi,
  type CampsFoto,
  type CampsPersona,
  type CampsUnio,
  type Entitat,
  type Op,
  type OperacioHistorial,
  type Peticio,
  type RespostaEscriptura,
  type RespostaEscripturaOk,
} from './protocol';
import { ErrorEdicio, Taula, type Magatzem } from './taula';
import { canonicaForana, grupDe, llegeixMembres, type Membre } from '../sheet/compartides';

export const CLAU_REVISIO = 'revisio';
export const CAMP_FILA = '(fila)';
const MAX_OPS = 50;
const MAX_TEXT = 5000;
const MAX_DECISIONS = 45000;
const TIPUS_UNIO = ['matrimoni', 'parella', 'desconegut'];
const OPS: Op['tipus'][] = ['editaPersona', 'editaUnio', 'creaPersona', 'creaUnio', 'afegeixFill', 'treuFill', 'posaParella', 'treuParella', 'elimina', 'recupera', 'fixaPosicio', 'desaDecisions', 'creaLloc', 'editaLloc', 'fusionaLlocs', 'pujaFoto', 'editaFoto', 'creaAdreca', 'editaAdreca', 'creaNota', 'editaNota', 'comparteix', 'desfes'];

/**
 * Serveis de fora del full que alguna operació necessita. A l'Apps Script, desar la imatge d'una foto a Drive
 * (retorna l'id del fitxer); al navegador no n'hi ha i la foto queda amb el fitxer buit fins que el servidor contesta.
 */
export interface Serveis {
  desaImatge?(base64: string, nom: string): string;
}

const err = (codi: ConstructorParameters<typeof ErrorEdicio>[0], m: string, extra?: Record<string, unknown>) => new ErrorEdicio(codi, m, extra);
const vbool = (s: string) => /^(true|1|sí|si|yes)$/i.test(s.trim());

/** Pestanyes llegides a demanda; s'escriuen totes juntes al final (Config, amb la revisió, l'última). */
class Estat {
  private t: Partial<Record<TabName, Taula>> = {};
  constructor(private m: Magatzem) {}
  taula(tab: TabName): Taula {
    return (this.t[tab] ??= new Taula(tab, this.m.llegeix(tab)));
  }
  bolca(): void {
    for (const tab of ['Llocs', 'Persones', 'Unions', 'Fills', 'Posicions', 'Fotos', 'Adreces', 'Notes', 'Compartides', 'Canvis', 'Config'] as TabName[]) {
      const t = this.t[tab];
      if (t?.canviada) t.bolca(this.m);
    }
  }
}

interface FilaCanvi {
  i: number;
  c: Canvi;
}

/** Les files de Canvis escrites pel motor (les correccions de la fase 1 no en són: no tenen revisió). */
function llegeixCanvis(T: Taula): FilaCanvi[] {
  const out: FilaCanvi[] = [];
  for (let i = 0; i < T.files.length; i++) {
    let ctx: { op?: string; rev?: number; tipus?: string; desfa?: string; ap?: string } = {};
    try {
      ctx = JSON.parse(T.txt(i, 'context') || '{}');
    } catch {
      continue;
    }
    if (!ctx || typeof ctx.rev !== 'number' || !ctx.op) continue;
    out.push({
      i,
      c: {
        id: T.txt(i, 'id'), op: ctx.op, rev: ctx.rev, tipus: ctx.tipus ?? '', data_hora: T.txt(i, 'data_hora'), usuari: T.txt(i, 'usuari'), arbre: T.txt(i, 'arbre'),
        entitat: T.txt(i, 'entitat') as Entitat, id_entitat: T.txt(i, 'id_entitat'), camp: T.txt(i, 'camp'),
        valor_antic: T.txt(i, 'valor_antic'), valor_nou: T.txt(i, 'valor_nou'), estat: T.txt(i, 'estat'),
        ...(ctx.ap ? { aparell: ctx.ap } : {}),
      },
    });
  }
  return out;
}
const clau = (c: Pick<Canvi, 'arbre' | 'entitat' | 'id_entitat'>) => `${c.arbre}|${c.entitat}|${c.id_entitat}`;

/** Executa la petició. Llança ErrorEdicio si no es pot aplicar; en aquest cas no s'ha escrit res. */
export function executa(m: Magatzem, pet: Peticio, acces: Acces, ara: Date = new Date(), serveis: Serveis = {}): RespostaEscripturaOk {
  comprovaPeticio(pet);
  if (acces.rol !== 'editor') throw err('permis', 'Aquest codi només pot consultar l\'arbre, no modificar-lo.');
  if (!acces.arbres.includes(pet.arbre)) throw err('permis', `Aquest codi no dona accés a l'arbre «${pet.arbre}».`);
  if (!acces.nom) throw err('config', 'Aquest codi d\'editor no té «nom» a CODIS: cal per al registre de canvis.');

  const E = new Estat(m);
  const C = E.taula('Config');
  const fr = C.troba((i) => C.txt(i, 'clau') === CLAU_REVISIO);
  if (fr < 0) throw err('config', 'Falta la clau «revisio» a Config. Executa preparaFull a l\'Apps Script.');
  const rev = Number(C.txt(fr, 'valor') || 0);
  if (!Number.isInteger(rev)) throw err('config', 'La clau «revisio» de Config no és un número.');
  if (pet.revisio !== undefined && pet.revisio > rev) throw err('peticio', `La revisió ${pet.revisio} encara no existeix (el full és a la ${rev}).`);
  for (const tab of ['Persones', 'Unions', 'Fills'] as TabName[]) E.taula(tab).col('eliminada');

  const ctx = new Ctx(E, pet, acces, ara, rev + 1, serveis);
  const desfer = pet.ops[0].tipus === 'desfes';
  if (desfer) ctx.desfes((pet.ops[0] as Extract<Op, { tipus: 'desfes' }>).op);
  else for (const op of pet.ops) ctx.aplica(op);
  ctx.comprovaFotos();

  const canvis = ctx.canvis;
  // Canvis d'altres usuaris (o del mateix usuari des d'un altre aparell, 3.5) des de la revisió del client:
  // conflicte si són a les mateixes files; si no, van a «altres».
  const unAltre = (c: Canvi) => c.usuari !== acces.nom || (!!pet.aparell && !!c.aparell && c.aparell !== pet.aparell);
  const altres: Canvi[] =
    pet.revisio !== undefined && pet.revisio < rev
      ? llegeixCanvis(E.taula('Canvis')).map((f) => f.c).filter((c) => c.arbre === pet.arbre && c.rev > pet.revisio! && unAltre(c))
      : [];
  if (!canvis.length) return { ok: true, op: '', revisio: rev, ids: ctx.ids, canvis: [], avisos: ctx.avisos, altres };
  if (!desfer) {
    const nostres = new Set(canvis.map(clau));
    const xoquen = altres.filter((c) => nostres.has(clau(c)));
    if (xoquen.length)
      throw err('conflicte', `Mentrestant algú ha canviat el mateix: ${resumCanvis(xoquen)}. Recarrega l'arbre i torna-ho a provar.`, { canvis: xoquen, revisio: rev });
  }

  const K = E.taula('Canvis');
  canvis.forEach((c, n) => {
    c.id = `${ctx.opId}.${n + 1}`;
    if (pet.aparell) c.aparell = pet.aparell;
    K.afegeix({
      id: c.id, data_hora: c.data_hora, usuari: c.usuari, arbre: c.arbre, entitat: c.entitat, id_entitat: c.id_entitat, camp: c.camp,
      valor_antic: c.valor_antic || null, valor_nou: c.valor_nou || null, motiu: pet.motiu?.trim() || null, font: 'visor',
      categoria: desfer ? 'desfer' : 'edicio', estat: 'aplicada',
      context: JSON.stringify({ op: ctx.opId, rev: ctx.rev, tipus: c.tipus, ...(ctx.desfa ? { desfa: ctx.desfa } : {}), ...(pet.aparell ? { ap: pet.aparell } : {}) }),
    });
  });
  C.posa(fr, 'valor', String(ctx.rev));
  ctx.avisos.push(...avisosCoherencia(E, pet.arbre, ctx.afectats, ara));
  E.bolca();
  return { ok: true, op: ctx.opId, revisio: ctx.rev, ids: ctx.ids, canvis, avisos: [...new Set(ctx.avisos)], altres };
}

/** Com `executa`, però els errors esdevenen una resposta { ok: false }. */
export function respon(m: Magatzem, pet: Peticio, acces: Acces, ara?: Date, serveis?: Serveis): RespostaEscriptura {
  try {
    return executa(m, pet, acces, ara, serveis);
  } catch (e) {
    if (e instanceof ErrorEdicio) return { ok: false, error: e.codi, missatge: e.message, ...e.extra };
    throw e;
  }
}

/**
 * Revisió actual del full i qui ha escrit a l'arbre després de «des». Només llegeix Config i, si cal, Canvis (i Fotos).
 * 3.5: també quins arbres i quines persones s'han tocat (de tot el full), perquè el visor sàpiga si la còpia d'un
 * arbre que té guardada (a la pestanya o a l'aparell) ha quedat vella: un canvi en una fitxa canònica d'un altre
 * arbre també la fa vella.
 */
export function revisioDe(m: Magatzem, arbre: string, des: number): { revisio: number; usuaris: string[]; arbres: string[]; persones: string[] } {
  const E = new Estat(m);
  const C = E.taula('Config');
  const fr = C.troba((i) => C.txt(i, 'clau') === CLAU_REVISIO);
  const revisio = fr < 0 ? 0 : Number(C.txt(fr, 'valor') || 0);
  if (!(revisio > des)) return { revisio, usuaris: [], arbres: [], persones: [] };
  const nous = llegeixCanvis(E.taula('Canvis')).filter((f) => f.c.rev > des).map((f) => f.c);
  const usuaris = nous.filter((c) => c.arbre === arbre).map((c) => c.usuari);
  const arbres = new Set(nous.map((c) => c.arbre));
  const persones = new Set<string>();
  let fotos: Taula | null = null;
  const llistes: Partial<Record<'adreca' | 'nota', Taula | null>> = {};
  for (const c of nous) {
    if (c.entitat === 'adreca' || c.entitat === 'nota') {
      // 4.7: una adreça o una nota compta com la seva persona.
      if (llistes[c.entitat] === undefined) {
        try {
          llistes[c.entitat] = E.taula(c.entitat === 'adreca' ? 'Adreces' : 'Notes');
        } catch {
          llistes[c.entitat] = null;
        }
      }
      const T = llistes[c.entitat];
      const i = T ? T.troba((k) => T.txt(k, 'arbre') === c.arbre && T.txt(k, 'id') === c.id_entitat) : -1;
      if (T && i >= 0) persones.add(`${c.arbre}/${T.txt(i, 'persona')}`);
    }
    if (c.entitat === 'persona') persones.add(`${c.arbre}/${c.id_entitat}`);
    if (c.entitat === 'compartida') {
      const [, a, p] = c.id_entitat.split('/');
      arbres.add(a);
      persones.add(`${a}/${p}`);
    }
    if (c.entitat === 'foto') {
      try {
        fotos ??= E.taula('Fotos');
        const F = fotos;
        const i = F.troba((k) => F.txt(k, 'arbre') === c.arbre && F.txt(k, 'id') === c.id_entitat);
        if (i >= 0) persones.add(`${c.arbre}/${F.txt(i, 'persona')}`);
      } catch {
        /* sense pestanya Fotos */
      }
    }
  }
  return { revisio, usuaris: [...new Set(usuaris)], arbres: [...arbres], persones: [...persones] };
}

/** Les darreres operacions que han tocat una persona (la seva fila, les seves unions i els vincles de filiació). */
export function historialDe(m: Magatzem, arbre: string, persona: string, maxim = 15): OperacioHistorial[] {
  const E = new Estat(m);
  const U = E.taula('Unions');
  const unions = new Set<string>();
  for (let i = 0; i < U.files.length; i++) if (U.txt(i, 'arbre') === arbre && [U.txt(i, 'parella1'), U.txt(i, 'parella2')].includes(persona)) unions.add(U.txt(i, 'id'));
  const tots = llegeixCanvis(E.taula('Canvis')).filter((f) => f.c.arbre === arbre);
  const fotos = new Set<string>();
  try {
    const Fo = E.taula('Fotos');
    for (let i = 0; i < Fo.files.length; i++) if (Fo.txt(i, 'arbre') === arbre && Fo.txt(i, 'persona') === persona) fotos.add(Fo.txt(i, 'id'));
  } catch {
    /* full sense pestanya Fotos */
  }
  const llistes: Record<'adreca' | 'nota', Set<string>> = { adreca: new Set(), nota: new Set() };
  for (const [ent, tab] of [['adreca', 'Adreces'], ['nota', 'Notes']] as const) {
    try {
      const T = E.taula(tab);
      for (let i = 0; i < T.files.length; i++) if (T.txt(i, 'arbre') === arbre && T.txt(i, 'persona') === persona) llistes[ent].add(T.txt(i, 'id'));
    } catch {
      /* full sense la pestanya (4.7) */
    }
  }
  const toca = (c: Canvi) =>
    ((c.entitat === 'adreca' || c.entitat === 'nota') && llistes[c.entitat].has(c.id_entitat)) ||
    (c.entitat === 'compartida' && c.id_entitat.endsWith(`/${arbre}/${persona}`)) ||
    (c.entitat === 'foto' && fotos.has(c.id_entitat)) ||
    (c.entitat === 'persona' && c.id_entitat === persona) ||
    (c.entitat === 'unio' && unions.has(c.id_entitat)) ||
    (c.entitat === 'fill' && (c.id_entitat.split('>')[1] === persona || unions.has(c.id_entitat.split('>')[0])));
  const ops = [...new Set(tots.filter((f) => toca(f.c)).sort((a, b) => b.c.rev - a.c.rev).map((f) => f.c.op))].slice(0, maxim);
  return ops.map((op) => {
    const fs = tots.filter((f) => f.c.op === op).map((f) => f.c);
    const c = fs[0];
    return {
      op, rev: c.rev, data_hora: c.data_hora, usuari: c.usuari, desfer: c.tipus === 'desfes', desfeta: fs.some((x) => x.estat === 'desfeta'),
      canvis: fs.map(({ entitat, id_entitat, camp, valor_antic, valor_nou }) => ({ entitat, id_entitat, camp, valor_antic, valor_nou })),
    };
  });
}

/**
 * Aplica a la còpia local els canvis de camps que ha retornat el servidor (per desfer, que el navegador no pot
 * calcular perquè no té la pestanya Canvis). Les files que el navegador no té (p. ex. Posicions) s'ignoren.
 */
export function aplicaCanvis(m: Magatzem, canvis: Canvi[]): void {
  const E = new Estat(m);
  for (const c of canvis) {
    if (c.camp === CAMP_FILA) continue;
    const tab = ({ persona: 'Persones', unio: 'Unions', fill: 'Fills', config: 'Config', lloc: 'Llocs', posicio: 'Posicions', foto: 'Fotos', compartida: 'Compartides', adreca: 'Adreces', nota: 'Notes' } as const)[c.entitat];
    let T: Taula;
    try {
      T = E.taula(tab);
    } catch {
      continue; // còpia local sense aquesta pestanya
    }
    const a = (i: number) => T.txt(i, 'arbre') === c.arbre;
    const [u, f] = c.id_entitat.split('>');
    const [disp, el, idp] = c.id_entitat.split('/');
    const i = T.troba((i) =>
      c.entitat === 'config' ? T.txt(i, 'clau') === c.id_entitat
      : c.entitat === 'compartida' ? T.txt(i, 'id_global') === disp && T.txt(i, 'arbre') === el && T.txt(i, 'id_persona') === idp
      : c.entitat === 'fill' ? a(i) && T.txt(i, 'unio') === u && T.txt(i, 'fill') === f
      : c.entitat === 'lloc' ? a(i) && T.txt(i, 'nom') === c.id_entitat
      : c.entitat === 'posicio' ? a(i) && T.txt(i, 'disposicio') === disp && T.txt(i, 'element') === el && T.txt(i, 'id') === idp
      : a(i) && T.txt(i, 'id') === c.id_entitat,
    );
    if (i >= 0 && T.te(c.camp)) T.posa(i, c.camp, tipat(tab, c.camp, c.valor_nou));
  }
  E.bolca();
}

export function resumCanvis(cs: Canvi[]): string {
  const vistos = [...new Set(cs.map((c) => `${c.usuari} (${c.op}, ${c.entitat} ${c.id_entitat}${c.camp === CAMP_FILA ? '' : ` · ${c.camp}`})`))];
  return vistos.slice(0, 5).join('; ') + (vistos.length > 5 ? ` i ${vistos.length - 5} més` : '');
}

function comprovaPeticio(pet: Peticio): void {
  if (!pet || typeof pet !== 'object') throw err('peticio', 'Petició buida.');
  if (typeof pet.arbre !== 'string' || !pet.arbre) throw err('peticio', 'Falta l\'arbre.');
  if (!Array.isArray(pet.ops) || !pet.ops.length) throw err('peticio', 'No hi ha cap operació.');
  if (pet.ops.length > MAX_OPS) throw err('peticio', `Massa operacions en una petició (màxim ${MAX_OPS}).`);
  for (const op of pet.ops) if (!op || !OPS.includes(op.tipus)) throw err('peticio', `Operació desconeguda: «${(op as { tipus?: string })?.tipus}».`);
  const desfer = pet.ops.some((o) => o.tipus === 'desfes');
  if (desfer && pet.ops.length > 1) throw err('peticio', 'Desfer ha d\'anar sol a la petició.');
  if (!desfer && (typeof pet.revisio !== 'number' || !Number.isInteger(pet.revisio) || pet.revisio < 0))
    throw err('peticio', 'Falta la revisió del full amb què treballes (revisio).');
  if (pet.motiu !== undefined && (typeof pet.motiu !== 'string' || pet.motiu.length > MAX_TEXT)) throw err('peticio', 'El motiu ha de ser un text curt.');
  if (pet.aparell !== undefined && (typeof pet.aparell !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(pet.aparell))) throw err('peticio', 'L\'identificador de l\'aparell no és vàlid.');
}

const kindCol = (tab: TabName, camp: string) => COLUMNS[tab].find((c) => c.nom === camp)?.kind ?? 'text';
/** Text guardat a Canvis → valor de la cel·la. */
function tipat(tab: TabName, camp: string, s: string): Cell {
  const k = kindCol(tab, camp);
  if (s === '') return null;
  if (k === 'num') return Number(s);
  if (k === 'bool') return vbool(s);
  return s;
}

const ID_VALID = /^[A-Za-z0-9_-]{1,40}$/;

class Ctx {
  canvis: Canvi[] = [];
  avisos: string[] = [];
  ids: Record<string, string> = {};
  afectats = new Set<string>();
  desfa?: string;
  readonly opId: string;
  private refs: Record<string, string> = {};
  private P: Taula;
  private U: Taula;
  private F: Taula;
  private tipusOp = '';

  constructor(
    private E: Estat,
    private pet: Peticio,
    private acces: Acces,
    private ara: Date,
    readonly rev: number,
    private serveis: Serveis = {},
  ) {
    this.opId = `o${rev}`;
    this.P = E.taula('Persones');
    this.U = E.taula('Unions');
    this.F = E.taula('Fills');
  }
  private get arbre() {
    return this.pet.arbre;
  }

  private log(entitat: Entitat, id: string, camp: string, antic: string, nou: string) {
    this.canvis.push({
      id: '', op: this.opId, rev: this.rev, data_hora: this.ara.toISOString(), usuari: this.acces.nom, arbre: this.arbre,
      entitat, id_entitat: id, camp, valor_antic: antic, valor_nou: nou, estat: 'aplicada', tipus: this.tipusOp,
    });
  }

  // ── Cerca ───────────────────────────────────────────────────────────────
  private resol(id: unknown, que: string): string {
    if (typeof id !== 'string' || !id) throw err('peticio', `Falta ${que}.`);
    if (id.startsWith('$')) {
      const r = this.refs[id.slice(1)];
      if (!r) throw err('peticio', `«${id}» no fa referència a res creat abans en aquesta petició.`);
      return r;
    }
    return id;
  }
  private fila(T: Taula, id: string): number {
    return T.troba((i) => T.txt(i, 'arbre') === this.arbre && T.txt(i, 'id') === id);
  }
  private viva(T: Taula, id: string, que: 'persona' | 'unio'): number {
    const i = this.fila(T, id);
    const nom = que === 'persona' ? 'persona' : 'unió';
    if (i < 0) throw err('validacio', `No hi ha cap ${nom} «${id}» a l'arbre.`);
    if (T.bool(i, 'eliminada')) throw err('validacio', `La ${nom} «${id}» està eliminada.`);
    return i;
  }
  private nom(id: string): string {
    const i = this.fila(this.P, id);
    if (i < 0) return id;
    const n = [this.P.txt(i, 'noms'), this.P.txt(i, 'cognom1')].filter(Boolean).join(' ');
    return n ? `${n} (${id})` : id;
  }
  private parella(u: number): string[] {
    return [this.U.txt(u, 'parella1'), this.U.txt(u, 'parella2')].filter(Boolean);
  }
  private filaFill(unio: string, fill: string): number {
    const F = this.F;
    return F.troba((i) => F.txt(i, 'arbre') === this.arbre && F.txt(i, 'unio') === unio && F.txt(i, 'fill') === fill);
  }
  private fillsDe(unio: string): string[] {
    const F = this.F;
    const out: string[] = [];
    for (let i = 0; i < F.files.length; i++) if (F.txt(i, 'arbre') === this.arbre && F.txt(i, 'unio') === unio && !F.bool(i, 'eliminada')) out.push(F.txt(i, 'fill'));
    return out;
  }
  /** Descendents (actius) d'una persona. */
  private descendents(p: string): Set<string> {
    const U = this.U;
    const vist = new Set<string>();
    const cua = [p];
    while (cua.length) {
      const x = cua.pop()!;
      for (let u = 0; u < U.files.length; u++) {
        if (U.txt(u, 'arbre') !== this.arbre || U.bool(u, 'eliminada') || !this.parella(u).includes(x)) continue;
        for (const f of this.fillsDe(U.txt(u, 'id'))) if (!vist.has(f)) (vist.add(f), cua.push(f));
      }
    }
    return vist;
  }

  // ── Escriptura amb registre ─────────────────────────────────────────────
  /** Posa un camp (amb les columnes derivades de les dates) i el registra si canvia. */
  private posa(T: Taula, i: number, entitat: Entitat, id: string, camp: string, valor: Cell) {
    const antic = str(T.files[i][T.col(camp)]);
    if (antic === str(valor)) return;
    T.posa(i, camp, valor);
    const pref = camp === 'data' ? 'data' : camp.endsWith('_data') ? camp.slice(0, -5) : null;
    if (pref && (T.tab === 'Persones' || T.tab === 'Unions')) {
      const [, any, ordre, precisio, qual] = dateCells(valor ? String(valor) : undefined);
      for (const [c, v] of [[`${pref}_any`, any], [`${pref}_ordre`, ordre], [`${pref}_precisio`, precisio], [`${pref}_qual`, qual]] as [string, Cell][])
        if (T.te(c)) T.posa(i, c, v);
    }
    this.log(entitat, id, camp, antic, str(valor));
  }

  private text(v: unknown, camp: string): string | null {
    if (v === null || v === undefined) return null;
    if (typeof v !== 'string') throw err('validacio', `«${camp}» ha de ser text.`);
    const s = v.trim().replace(/\r\n?/g, '\n');
    if (s.length > MAX_TEXT) throw err('validacio', `«${camp}» és massa llarg (màxim ${MAX_TEXT} caràcters).`);
    if (s.startsWith('=')) throw err('validacio', `«${camp}» no pot començar amb «=» (el full ho prendria per una fórmula).`);
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s)) throw err('validacio', `«${camp}» té caràcters de control.`);
    return s || null;
  }

  private campsPersona(camps: CampsPersona | undefined): Record<string, Cell> {
    if (camps === undefined) return {};
    if (!camps || typeof camps !== 'object') throw err('peticio', 'Falten els camps.');
    const out: Record<string, Cell> = {};
    for (const [k, v] of Object.entries(camps)) {
      if (!(CAMPS_PERSONA as readonly string[]).includes(k)) throw err('peticio', `Persones no té el camp editable «${k}».`);
      if (k === 'difunt') {
        if (typeof v !== 'boolean') throw err('validacio', '«difunt» ha de ser cert o fals.');
        out[k] = v;
      } else if (k === 'sexe') {
        const s = String(v ?? '').trim().toUpperCase() || 'U';
        if (!['M', 'F', 'U'].includes(s)) throw err('validacio', 'El sexe ha de ser M, F o U (desconegut).');
        out[k] = s;
      } else if (k === 'professio') {
        // Diverses professions separades per «;» (o una per línia): es desen «pagès; teixidor».
        const t = this.text(v, 'professió');
        out[k] = t ? t.split(/[;\n]/).map((x) => x.trim()).filter(Boolean).join('; ') || null : null;
      } else out[k] = this.text(v, k === 'mort_causa' ? 'causa de la mort' : k);
      if (k.endsWith('_data') && out[k]) this.avisos.push(...avisosData(String(out[k]), k, this.ara));
      if (k.endsWith('_lloc') && out[k]) this.comprovaLloc(String(out[k]));
    }
    return out;
  }
  private campsUnio(camps: CampsUnio | undefined): Record<string, Cell> {
    if (camps === undefined) return {};
    if (!camps || typeof camps !== 'object') throw err('peticio', 'Falten els camps.');
    const out: Record<string, Cell> = {};
    for (const [k, v] of Object.entries(camps)) {
      if (!(CAMPS_UNIO as readonly string[]).includes(k)) throw err('peticio', `Unions no té el camp editable «${k}».`);
      if (k === 'divorci') {
        if (typeof v !== 'boolean') throw err('validacio', '«divorci» ha de ser cert o fals.');
        out[k] = v;
        continue;
      }
      out[k] = this.text(v, k === 'div_data' ? 'data del divorci' : k === 'div_lloc' ? 'lloc del divorci' : k);
      if (k === 'tipus' && !TIPUS_UNIO.includes(String(out[k] ?? ''))) throw err('validacio', `El tipus d'unió ha de ser ${TIPUS_UNIO.join(', ')}.`);
      if ((k === 'data' || k === 'div_data') && out[k]) this.avisos.push(...avisosData(String(out[k]), k === 'data' ? k : 'data del divorci', this.ara));
      if ((k === 'lloc' || k === 'div_lloc') && out[k]) this.comprovaLloc(String(out[k]));
    }
    return out;
  }
  private comprovaLloc(nom: string) {
    const L = this.E.taula('Llocs');
    if (L.troba((i) => L.txt(i, 'arbre') === this.arbre && L.txt(i, 'nom') === nom && !L.bool(i, 'eliminada')) < 0) this.avisos.push(`El lloc «${nom}» no és a la pestanya Llocs.`);
  }

  private nouId(T: Taula, prefix: string): string {
    let max = 0;
    for (let i = 0; i < T.files.length; i++) {
      if (T.txt(i, 'arbre') !== this.arbre) continue;
      const m = T.txt(i, 'id').match(new RegExp(`^${prefix}(\\d+)$`));
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `${prefix}${max + 1}`;
  }
  private idNou(T: Taula, op: { id?: string; nou?: string }, prefix: string, que: string): string {
    if (op.nou !== undefined && (typeof op.nou !== 'string' || !/^[A-Za-z0-9_]{1,20}$/.test(op.nou))) throw err('peticio', '«nou» ha de ser un nom curt (lletres, xifres, _).');
    if (op.nou && this.refs[op.nou]) throw err('peticio', `«${op.nou}» ja s'ha fet servir en aquesta petició.`);
    let id: string;
    if (op.id !== undefined) {
      if (typeof op.id !== 'string' || !ID_VALID.test(op.id)) throw err('validacio', 'L\'id només pot tenir lletres, xifres, «_» i «-» (màxim 40).');
      if (this.fila(T, op.id) >= 0) throw err('validacio', `Ja hi ha ${que} amb l'id «${op.id}» (encara que estigui eliminada, els ids no es reaprofiten).`);
      id = op.id;
    } else id = this.nouId(T, prefix);
    if (op.nou) this.refs[op.nou] = id;
    this.ids[op.nou || id] = id;
    return id;
  }

  // ── Operacions ──────────────────────────────────────────────────────────
  aplica(op: Op) {
    this.tipusOp = op.tipus;
    const { P, U, F } = this;
    switch (op.tipus) {
      case 'editaPersona': {
        const id = this.resol(op.id, 'l\'id de la persona');
        const i = this.viva(P, id, 'persona');
        this.nomesCanonica(id, 'Les seves dades');
        for (const [k, v] of Object.entries(this.campsPersona(op.camps))) this.posa(P, i, 'persona', id, k, v);
        this.afectats.add(id);
        return;
      }
      case 'editaUnio': {
        const id = this.resol(op.id, 'l\'id de la unió');
        const i = this.viva(U, id, 'unio');
        for (const [k, v] of Object.entries(this.campsUnio(op.camps))) this.posa(U, i, 'unio', id, k, v);
        this.avisDivorci(i);
        this.parella(i).forEach((p) => this.afectats.add(p));
        return;
      }
      case 'creaPersona': {
        const camps = this.campsPersona(op.camps ?? {});
        const id = this.idNou(P, op, 'P', 'una persona');
        const fila: Record<string, Cell> = { arbre: this.arbre, id, sexe: 'U', difunt: false, eliminada: false, ...camps };
        for (const d of ['naix', 'mort']) {
          const v = fila[`${d}_data`];
          if (v) {
            const [, any, ordre, precisio, qual] = dateCells(String(v));
            Object.assign(fila, { [`${d}_any`]: any, [`${d}_ordre`]: ordre, [`${d}_precisio`]: precisio, [`${d}_qual`]: qual });
          }
        }
        P.afegeix(fila);
        this.log('persona', id, CAMP_FILA, '', JSON.stringify(Object.fromEntries(Object.entries({ sexe: fila.sexe, ...camps }).filter(([, v]) => v !== null && v !== '' && v !== false))));
        this.afectats.add(id);
        return;
      }
      case 'creaUnio': {
        const camps = this.campsUnio(op.camps);
        const parella = (op.parella ?? []).map((p, k) => this.resol(p, `la parella ${k + 1}`));
        if (!Array.isArray(op.parella ?? []) || parella.length > 2) throw err('validacio', 'Una unió té com a molt dues persones.');
        if (parella.length === 2 && parella[0] === parella[1]) throw err('validacio', 'Una persona no pot formar parella amb ella mateixa.');
        parella.forEach((p) => this.viva(P, p, 'persona'));
        if (parella.length === 2) {
          const ja = U.troba((u) => U.txt(u, 'arbre') === this.arbre && !U.bool(u, 'eliminada') && parella.every((p) => this.parella(u).includes(p)));
          if (ja >= 0) this.avisos.push(`Ja hi ha una unió entre ${this.nom(parella[0])} i ${this.nom(parella[1])} (${U.txt(ja, 'id')}).`);
        }
        const id = this.idNou(U, op, 'U', 'una unió');
        const fila: Record<string, Cell> = { arbre: this.arbre, id, parella1: parella[0] ?? null, parella2: parella[1] ?? null, tipus: 'desconegut', eliminada: false, ...camps };
        if (fila.data) {
          const [, any, ordre, precisio, qual] = dateCells(String(fila.data));
          Object.assign(fila, { data_any: any, data_ordre: ordre, data_precisio: precisio, data_qual: qual });
        }
        U.afegeix(fila);
        this.avisDivorci(U.files.length - 1);
        this.log('unio', id, CAMP_FILA, '', JSON.stringify(Object.fromEntries(Object.entries({ parella1: fila.parella1, parella2: fila.parella2, tipus: fila.tipus, ...camps }).filter(([, v]) => v !== null && v !== ''))));
        parella.forEach((p) => this.afectats.add(p));
        return;
      }
      case 'afegeixFill': {
        const unio = this.resol(op.unio, 'la unió');
        const fill = this.resol(op.fill, 'el fill');
        const u = this.viva(U, unio, 'unio');
        this.viva(P, fill, 'persona');
        const pares = this.parella(u);
        if (pares.includes(fill)) throw err('validacio', `${this.nom(fill)} no pot ser fill i pare o mare de la mateixa unió.`);
        const desc = this.descendents(fill);
        for (const p of pares)
          if (desc.has(p)) throw err('validacio', `${this.nom(fill)} no pot ser fill de ${this.nom(p)}: ${this.nom(p)} ja és descendent seu.`);
        const ja = this.filaFill(unio, fill);
        if (ja >= 0 && !F.bool(ja, 'eliminada')) throw err('validacio', `${this.nom(fill)} ja és fill d'aquesta unió.`);
        const altres = F.troba((i) => F.txt(i, 'arbre') === this.arbre && F.txt(i, 'fill') === fill && !F.bool(i, 'eliminada') && F.txt(i, 'unio') !== unio && this.unioActiva(F.txt(i, 'unio')));
        if (altres >= 0) this.avisos.push(`${this.nom(fill)} ja era fill d'una altra unió (${F.txt(altres, 'unio')}).`);
        if (op.ordre !== undefined && (typeof op.ordre !== 'number' || !Number.isFinite(op.ordre))) throw err('validacio', 'L\'ordre ha de ser un número.');
        if (ja >= 0) {
          this.posa(F, ja, 'fill', `${unio}>${fill}`, 'eliminada', false);
          if (op.ordre !== undefined) this.posa(F, ja, 'fill', `${unio}>${fill}`, 'ordre', op.ordre);
        } else {
          let max = 0;
          for (let i = 0; i < F.files.length; i++) if (F.txt(i, 'arbre') === this.arbre && F.txt(i, 'unio') === unio) max = Math.max(max, Number(F.txt(i, 'ordre')) || 0);
          const ordre = op.ordre ?? max + 1;
          F.afegeix({ arbre: this.arbre, unio, ordre, fill, relacio: 'biològic', eliminada: false });
          this.log('fill', `${unio}>${fill}`, CAMP_FILA, '', JSON.stringify({ ordre, relacio: 'biològic' }));
        }
        [fill, ...pares].forEach((p) => this.afectats.add(p));
        return;
      }
      case 'treuFill': {
        const unio = this.resol(op.unio, 'la unió');
        const fill = this.resol(op.fill, 'el fill');
        const i = this.filaFill(unio, fill);
        if (i < 0 || F.bool(i, 'eliminada')) throw err('validacio', `${this.nom(fill)} no és fill de la unió «${unio}».`);
        this.posa(F, i, 'fill', `${unio}>${fill}`, 'eliminada', true);
        return;
      }
      case 'posaParella': {
        const unio = this.resol(op.unio, 'la unió');
        const p = this.resol(op.persona, 'la persona');
        const u = this.viva(U, unio, 'unio');
        this.viva(P, p, 'persona');
        const ara = this.parella(u);
        if (ara.includes(p)) throw err('validacio', `${this.nom(p)} ja és a la unió «${unio}».`);
        if (ara.length >= 2) throw err('validacio', `La unió «${unio}» ja té dues persones.`);
        const fills = this.fillsDe(unio);
        if (fills.includes(p)) throw err('validacio', `${this.nom(p)} no pot ser pare o mare i fill de la mateixa unió.`);
        for (const f of fills)
          if (f === p || this.descendents(f).has(p)) throw err('validacio', `${this.nom(p)} no pot ser pare o mare de ${this.nom(f)}: ja n'és descendent.`);
        const camp = U.txt(u, 'parella1') ? 'parella2' : 'parella1';
        this.posa(U, u, 'unio', unio, camp, p);
        [p, ...fills].forEach((x) => this.afectats.add(x));
        return;
      }
      case 'treuParella': {
        const unio = this.resol(op.unio, 'la unió');
        const p = this.resol(op.persona, 'la persona');
        const u = this.viva(U, unio, 'unio');
        const camp = U.txt(u, 'parella1') === p ? 'parella1' : U.txt(u, 'parella2') === p ? 'parella2' : null;
        if (!camp) throw err('validacio', `${this.nom(p)} no és a la unió «${unio}».`);
        this.posa(U, u, 'unio', unio, camp, null);
        return;
      }
      case 'elimina':
      case 'recupera': {
        if (!['persona', 'unio', 'foto', 'adreca', 'nota'].includes(op.entitat)) throw err('peticio', 'Només es poden eliminar persones, unions, fotos, adreces o notes.');
        const T = op.entitat === 'persona' ? P : op.entitat === 'unio' ? U : op.entitat === 'foto' ? this.Fo : this.llista(op.entitat);
        const id = this.resol(op.id, 'l\'id');
        const i = this.fila(T, id);
        const nom = ({ persona: 'persona', unio: 'unió', foto: 'foto', adreca: 'adreça', nota: 'nota' } as const)[op.entitat];
        if (i < 0) throw err('validacio', `No hi ha cap ${nom} «${id}» a l'arbre.`);
        const eliminada = T.bool(i, 'eliminada');
        if (op.tipus === 'elimina' && eliminada) throw err('validacio', `La ${nom} «${id}» ja està eliminada.`);
        if (op.tipus === 'recupera' && !eliminada) throw err('validacio', `La ${nom} «${id}» no està eliminada.`);
        if (op.tipus === 'elimina' && op.entitat === 'persona') {
          let parelles = 0;
          for (let u = 0; u < U.files.length; u++) if (U.txt(u, 'arbre') === this.arbre && !U.bool(u, 'eliminada') && this.parella(u).includes(id)) parelles++;
          const fill = F.troba((k) => F.txt(k, 'arbre') === this.arbre && F.txt(k, 'fill') === id && !F.bool(k, 'eliminada')) >= 0;
          if (parelles || fill) this.avisos.push(`${this.nom(id)} desapareix de ${parelles} ${parelles === 1 ? 'unió' : 'unions'} com a parella${fill ? ' i de la llista de fills dels seus pares' : ''}.`);
        }
        if (op.entitat === 'foto') {
          this.nomesCanonica(T.txt(i, 'persona'), 'Les seves fotos');
          this.abansFotos(T.txt(i, 'persona'));
        }
        if (op.entitat === 'adreca' || op.entitat === 'nota') this.nomesCanonica(T.txt(i, 'persona'), op.entitat === 'adreca' ? 'Les seves adreces' : 'Les seves notes');
        this.posa(T, i, op.entitat, id, 'eliminada', op.tipus === 'elimina');
        return;
      }
      case 'comparteix':
        return this.comparteix(op);
      case 'fixaPosicio': {
        const id = this.resol(op.id, 'l\'id');
        if (op.element !== 'persona' && op.element !== 'unio') throw err('peticio', 'L\'element ha de ser persona o unio.');
        if (typeof op.disposicio !== 'string' || !ID_VALID.test(op.disposicio)) throw err('peticio', 'Falta la disposició.');
        if (![op.x, op.y].every((v) => typeof v === 'number' && Number.isFinite(v))) throw err('validacio', 'Les coordenades han de ser números.');
        this.viva(op.element === 'persona' ? P : U, id, op.element);
        const S = this.E.taula('Posicions');
        const k = `${op.disposicio}/${op.element}/${id}`;
        const fixada = op.fixada ?? true;
        const i = S.troba((r) => S.txt(r, 'arbre') === this.arbre && S.txt(r, 'disposicio') === op.disposicio && S.txt(r, 'element') === op.element && S.txt(r, 'id') === id);
        if (i >= 0) {
          this.posa(S, i, 'posicio', k, 'x', op.x);
          this.posa(S, i, 'posicio', k, 'y', op.y);
          this.posa(S, i, 'posicio', k, 'fixada', fixada);
          if (S.bool(i, 'eliminada')) this.posa(S, i, 'posicio', k, 'eliminada', false);
        } else {
          S.afegeix({ arbre: this.arbre, disposicio: op.disposicio, element: op.element, id, x: op.x, y: op.y, fixada, eliminada: false });
          this.log('posicio', k, CAMP_FILA, '', JSON.stringify({ x: op.x, y: op.y, fixada }));
        }
        return;
      }
      case 'desaDecisions': {
        if (typeof op.valor !== 'string' || op.valor.length > MAX_DECISIONS) throw err('validacio', 'Les decisions han de ser un text JSON (màxim 45.000 caràcters).');
        let d: { versio?: unknown; girades?: unknown; costats?: unknown };
        try {
          d = JSON.parse(op.valor);
        } catch {
          throw err('validacio', 'Les decisions no són un JSON vàlid.');
        }
        if (!d || typeof d.versio !== 'string' || !Array.isArray(d.girades) || !d.costats || typeof d.costats !== 'object')
          throw err('validacio', 'Les decisions han de tenir versio, girades i costats.');
        const C = this.E.taula('Config');
        const k = `motor.${this.arbre}.decisions`;
        const i = C.troba((r) => C.txt(r, 'clau') === k);
        if (i >= 0) this.posa(C, i, 'config', k, 'valor', op.valor);
        else {
          C.afegeix({ clau: k, valor: op.valor, descripcio: 'Decisions de l\'optimitzador del mapa (les desa el visor)' });
          this.log('config', k, CAMP_FILA, '', op.valor);
        }
        return;
      }
      case 'creaLloc': {
        // 4.2: n'hi ha prou amb el nom; la comarca o província i el país (per als de fora) són opcionals.
        const local = this.text(op.nom_local, 'nom del lloc');
        const ambit = this.text(op.ambit ?? null, 'comarca o província');
        const pais = this.text(op.pais ?? null, 'país');
        if (!local) throw err('validacio', 'Un lloc nou necessita com a mínim el nom.');
        if (/[\n;(),]/.test(local) || /[\n;()]/.test(`${ambit ?? ''}${pais ?? ''}`) || /,/.test(ambit ?? '') || /,/.test(pais ?? ''))
          throw err('validacio', 'El nom d\'un lloc no pot tenir salts de línia, «;», comes ni parèntesis (la comarca i el país van als seus camps).');
        const nom = nomLloc(local, ambit ?? '', pais ?? '');
        const L = this.E.taula('Llocs');
        L.col('eliminada');
        const i = this.filaLloc(nom);
        if (i < 0) {
          L.afegeix({ arbre: this.arbre, nom, nom_local: local, comarca_o_provincia: ambit, ...(pais ? { pais } : {}), eliminada: false });
          this.log('lloc', nom, CAMP_FILA, '', JSON.stringify({ nom_local: local, ...(ambit ? { comarca_o_provincia: ambit } : {}), ...(pais ? { pais } : {}) }));
        } else if (L.bool(i, 'eliminada')) this.posa(L, i, 'lloc', nom, 'eliminada', false);
        else this.avisos.push(`El lloc «${nom}» ja era a la pestanya Llocs.`);
        return;
      }
      case 'editaLloc':
        return this.editaLloc(op.nom, op.camps);
      case 'fusionaLlocs':
        return this.fusionaLlocs(op.queda, op.elimina);
      case 'pujaFoto': {
        const persona = this.resol(op.persona, 'la persona de la foto');
        this.viva(P, persona, 'persona');
        this.nomesCanonica(persona, 'Les seves fotos');
        const Fo = this.Fo;
        if (typeof op.imatge !== 'string' || !/^\/9j\/[A-Za-z0-9+/]+=*$/.test(op.imatge)) throw err('validacio', 'La foto ha d\'arribar com a JPEG en base64.');
        if (op.imatge.length > MAX_FOTO_B64) throw err('validacio', 'La foto és massa gran (el navegador l\'havia de reduir a 1.600 px).');
        const mini = this.miniatura(op.miniatura);
        const v = this.miniV(op.mini_v);
        const retall = this.retall(op.retall);
        if (![op.amplada, op.alcada].every((x) => typeof x === 'number' && Number.isInteger(x) && x > 0 && x <= 10000)) throw err('validacio', 'Falten les mides de la foto.');
        const peu = this.text(op.peu, 'peu de foto');
        const data = this.text(op.data, 'data de la foto');
        if (data) this.avisos.push(...avisosData(data, 'data de la foto', this.ara));
        if (op.format !== undefined && !(TIPUS_FOTO as readonly string[]).includes(op.format)) throw err('validacio', 'El tipus de foto ha de ser «carnet» o «cos».');
        const quan = this.quan(op.quan);
        this.abansFotos(persona);
        const ja = this.fotosDe(persona);
        const format = op.format ?? tipusFoto('', op.amplada, op.alcada);
        const principal = op.principal ?? (format === 'carnet' && !ja.some((k) => Fo.bool(k, 'principal')));
        if (principal) for (const k of ja) if (Fo.bool(k, 'principal')) this.posa(Fo, k, 'foto', Fo.txt(k, 'id'), 'principal', false);
        const id = this.idNou(Fo, op, 'F', 'una foto');
        const nom = typeof op.nom === 'string' ? op.nom.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 60) : '';
        const fitxer = this.serveis.desaImatge ? this.serveis.desaImatge(op.imatge, `${this.arbre} ${persona} ${id}${nom ? ` ${nom}` : ''}.jpg`) : '';
        const fila: Record<string, Cell> = {
          arbre: this.arbre, id, persona, fitxer: fitxer || null, principal, peu, data, pujada_per: this.acces.nom, pujada_el: this.ara.toISOString(),
          amplada: op.amplada, alcada: op.alcada, retall, mini_v: v, miniatura: mini, eliminada: false,
          ...(Fo.te('tipus') ? { tipus: format } : {}), ...(quan && Fo.te('quan') ? { quan } : {}),
        };
        if (quan && !Fo.te('quan')) throw err('config', 'Fotos: falta la columna «quan». Executa preparaFull a l\'Apps Script.');
        Fo.afegeix(fila);
        // La miniatura no va al registre (és la mateixa fila); la imatge, enlloc.
        this.log('foto', id, CAMP_FILA, '', JSON.stringify(Object.fromEntries(Object.entries({ persona, fitxer, principal, peu, data, tipus: Fo.te('tipus') ? format : null, quan }).filter(([, x]) => x !== null && x !== '' && x !== false))));
        return;
      }
      case 'editaFoto': {
        const id = this.resol(op.id, 'l\'id de la foto');
        const Fo = this.Fo;
        const i = this.fila(Fo, id);
        if (i < 0) throw err('validacio', `No hi ha cap foto «${id}» a l'arbre.`);
        if (Fo.bool(i, 'eliminada')) throw err('validacio', `La foto «${id}» està eliminada.`);
        this.nomesCanonica(Fo.txt(i, 'persona'), 'Les seves fotos');
        this.abansFotos(Fo.txt(i, 'persona'));
        const c = this.campsFoto(op.camps);
        if ('miniatura' in c !== 'mini_v' in c) throw err('validacio', 'Una miniatura nova necessita la seva versió (mini_v).');
        if (c.principal === true) {
          for (const k of this.fotosDe(Fo.txt(i, 'persona'))) if (k !== i && Fo.bool(k, 'principal')) this.posa(Fo, k, 'foto', Fo.txt(k, 'id'), 'principal', false);
        }
        for (const [k, v] of Object.entries(c)) this.posa(Fo, i, 'foto', id, k, v);
        return;
      }
      case 'creaAdreca':
      case 'creaNota': {
        const ent = op.tipus === 'creaAdreca' ? 'adreca' : 'nota';
        const persona = this.resol(op.persona, 'la persona');
        const ip = this.viva(P, persona, 'persona');
        this.nomesCanonica(persona, ent === 'adreca' ? 'Les seves adreces' : 'Les seves notes');
        const T = this.llista(ent);
        const camps = ent === 'adreca' ? this.campsAdreca(op.camps as CampsAdreca, ip) : this.campsNota(op.camps as CampsNota);
        if (!Object.values(camps).some((v) => v !== null && v !== '')) throw err('validacio', ent === 'adreca' ? 'Una adreça nova necessita alguna dada (el lloc, el carrer o les dates).' : 'Una nota nova necessita el text (o el títol).');
        const id = this.idNou(T, op, ent === 'adreca' ? 'A' : 'N', ent === 'adreca' ? 'una adreça' : 'una nota');
        let max = 0;
        for (let k = 0; k < T.files.length; k++) if (T.txt(k, 'arbre') === this.arbre && T.txt(k, 'persona') === persona) max = Math.max(max, Number(T.txt(k, 'ordre')) || 0);
        T.afegeix({ arbre: this.arbre, id, persona, ordre: max + 1, ...camps, eliminada: false });
        this.log(ent, id, CAMP_FILA, '', JSON.stringify(Object.fromEntries(Object.entries({ persona, ordre: max + 1, ...camps }).filter(([, v]) => v !== null && v !== ''))));
        return;
      }
      case 'editaAdreca':
      case 'editaNota': {
        const ent = op.tipus === 'editaAdreca' ? 'adreca' : 'nota';
        const T = this.llista(ent);
        const id = this.resol(op.id, ent === 'adreca' ? 'l\'id de l\'adreça' : 'l\'id de la nota');
        const i = this.fila(T, id);
        const nom = ent === 'adreca' ? 'adreça' : 'nota';
        if (i < 0) throw err('validacio', `No hi ha cap ${nom} «${id}» a l'arbre.`);
        if (T.bool(i, 'eliminada')) throw err('validacio', `L'${nom} «${id}» està eliminada.`.replace('L\'nota', 'La nota'));
        const persona = T.txt(i, 'persona');
        this.nomesCanonica(persona, ent === 'adreca' ? 'Les seves adreces' : 'Les seves notes');
        const camps = ent === 'adreca' ? this.campsAdreca(op.camps as CampsAdreca, this.fila(P, persona), i) : this.campsNota(op.camps as CampsNota);
        for (const [k, v] of Object.entries(camps)) this.posa(T, i, ent, id, k, v);
        const cols = ent === 'adreca' ? CAMPS_ADRECA : CAMPS_NOTA;
        if (!cols.some((c) => T.txt(i, c))) throw err('validacio', ent === 'adreca' ? 'L\'adreça quedaria buida: per treure-la, elimina-la.' : 'La nota quedaria buida: per treure-la, elimina-la.');
        return;
      }
      case 'desfes':
        throw err('peticio', 'Desfer ha d\'anar sol a la petició.');
    }
  }

  // ── Adreces i notes (4.7) ───────────────────────────────────────────────
  private llista(ent: 'adreca' | 'nota'): Taula {
    const T = this.E.taula(ent === 'adreca' ? 'Adreces' : 'Notes');
    T.col('eliminada');
    return T;
  }
  /** Camps d'una adreça; `ip`: fila de la persona (per als avisos de dates); `ia`: fila de l'adreça si ja existeix. */
  private campsAdreca(camps: CampsAdreca | undefined, ip: number, ia = -1): Record<string, Cell> {
    if (!camps || typeof camps !== 'object') throw err('peticio', 'Falten els camps de l\'adreça.');
    const out: Record<string, Cell> = {};
    const noms: Record<string, string> = { lloc: 'lloc', carrer: 'carrer i número', des_de: 'des de', fins_a: 'fins a', nota: 'nota de l\'adreça' };
    for (const [k, v] of Object.entries(camps)) {
      if (!(CAMPS_ADRECA as readonly string[]).includes(k)) throw err('peticio', `Adreces no té el camp editable «${k}».`);
      out[k] = this.text(v, noms[k]);
      if ((k === 'des_de' || k === 'fins_a') && out[k]) this.avisos.push(...avisosData(String(out[k]), `Adreça, ${noms[k]}`, this.ara));
      if (k === 'lloc' && out[k]) this.comprovaLloc(String(out[k]));
    }
    // Avisos de coherència: «fins a» abans de «des de», o anys fora de la vida de la persona.
    const T = ia >= 0 ? this.llista('adreca') : null;
    const val = (k: string) => (k in out ? String(out[k] ?? '') : T ? T.txt(ia, k) : '');
    const des = parseDate(val('des_de')).year, fins = parseDate(val('fins_a')).year;
    if (des !== undefined && fins !== undefined && fins < des) this.avisos.push(`Adreça: «fins a» (${fins}) és abans de «des de» (${des}).`);
    if (ip >= 0) {
      const naix = parseDate(this.P.txt(ip, 'naix_data')).year, mort = parseDate(this.P.txt(ip, 'mort_data')).year;
      const nom = this.nom(this.P.txt(ip, 'id'));
      if (naix !== undefined && ((des !== undefined && des < naix) || (fins !== undefined && fins < naix))) this.avisos.push(`Adreça de ${nom}: hi viu abans de néixer (${naix}).`);
      if (mort !== undefined && des !== undefined && des > mort) this.avisos.push(`Adreça de ${nom}: hi va a viure després de morir (${mort}).`);
    }
    return out;
  }
  private campsNota(camps: CampsNota | undefined): Record<string, Cell> {
    if (!camps || typeof camps !== 'object') throw err('peticio', 'Falten els camps de la nota.');
    const out: Record<string, Cell> = {};
    for (const [k, v] of Object.entries(camps)) {
      if (!(CAMPS_NOTA as readonly string[]).includes(k)) throw err('peticio', `Notes no té el camp editable «${k}».`);
      out[k] = this.text(v, k === 'titol' ? 'títol de la nota' : 'nota');
      if (k === 'titol' && out[k] && String(out[k]).includes('\n')) throw err('validacio', 'El títol de la nota ha de ser d\'una sola línia.');
    }
    return out;
  }

  // ── Persones compartides (3.5) ──────────────────────────────────────────
  private get Co(): Taula {
    const T = this.E.taula('Compartides');
    T.col('eliminada');
    return T;
  }
  private membres(): Membre[] {
    let T: Taula;
    try {
      T = this.E.taula('Compartides');
    } catch {
      return [];
    }
    return llegeixMembres([T.cap, ...T.files]);
  }
  private nomArbre(id: string): string {
    const C = this.E.taula('Config');
    const i = C.troba((r) => C.txt(r, 'clau') === `arbre.${id}.nom`);
    return (i >= 0 && C.txt(i, 'valor')) || id;
  }
  /** Les dades d'una persona compartida només es canvien a la seva fitxa canònica. */
  private nomesCanonica(persona: string, que: string) {
    const c = canonicaForana(this.membres(), this.arbre, persona);
    if (c) throw err('validacio', `${this.nom(persona)} també és a l'arbre «${this.nomArbre(c.arbre)}». ${que} s'editen només allà (a la seva fitxa principal) i es veuen a tots dos arbres.`);
  }
  private comparteix(op: Extract<Op, { tipus: 'comparteix' }>) {
    const persona = this.resol(op.persona, 'la persona');
    this.viva(this.P, persona, 'persona');
    if (typeof op.arbre !== 'string' || !op.arbre || typeof op.id !== 'string' || !ID_VALID.test(op.id)) throw err('peticio', 'Falta l\'arbre o la persona de l\'altre arbre.');
    if (op.arbre === this.arbre) throw err('validacio', 'Per enllaçar dues fitxes del mateix arbre fes servir «Ja és a l’arbre».');
    if (!this.acces.arbres.includes(op.arbre)) throw err('permis', `Aquest codi no dona accés a l'arbre «${op.arbre}».`);
    const P = this.P;
    // Al navegador la còpia local no té l'altre arbre sencer (només algunes fitxes canòniques, i a Config no hi ha
    // la seva arrel): la comprovació la fa el servidor.
    const C = this.E.taula('Config');
    const teArbre = C.troba((r) => C.txt(r, 'clau') === `arbre.${op.arbre}.arrel`) >= 0;
    if (teArbre) {
      const j = P.troba((i) => P.txt(i, 'arbre') === op.arbre && P.txt(i, 'id') === op.id);
      if (j < 0) throw err('validacio', `No hi ha cap persona «${op.id}» a l'arbre «${this.nomArbre(op.arbre)}».`);
      if (P.bool(j, 'eliminada')) throw err('validacio', `La persona «${op.id}» de l'arbre «${this.nomArbre(op.arbre)}» està eliminada.`);
    }
    const ms = this.membres();
    if (grupDe(ms, this.arbre, persona).length) throw err('validacio', `${this.nom(persona)} ja està enllaçada amb una persona d'un altre arbre.`);
    const grup = grupDe(ms, op.arbre, op.id);
    if (grup.some((m) => m.arbre === this.arbre)) throw err('validacio', `Aquesta persona de l'arbre «${this.nomArbre(op.arbre)}» ja està enllaçada amb una altra d'aquest arbre.`);
    const Co = this.Co;
    // Un grup desfet abans (files eliminades) es torna a fer servir.
    const vell = Co.troba((r) => Co.txt(r, 'arbre') === op.arbre && Co.txt(r, 'id_persona') === op.id && Co.bool(r, 'canonica'));
    const global = grup[0]?.global ?? (vell >= 0 ? Co.txt(vell, 'id_global') : this.nouGlobal(op.arbre, op.id));
    const fila = (arbre: string, id: string, canonica: boolean) => {
      // Una fila eliminada (un enllaç desfet) es torna a fer servir.
      const i = Co.troba((r) => Co.txt(r, 'id_global') === global && Co.txt(r, 'arbre') === arbre && Co.txt(r, 'id_persona') === id);
      const k = `${global}/${arbre}/${id}`;
      if (i >= 0) {
        this.posa(Co, i, 'compartida', k, 'eliminada', false);
        this.posa(Co, i, 'compartida', k, 'canonica', canonica);
      } else {
        Co.afegeix({ id_global: global, arbre, id_persona: id, canonica, eliminada: false });
        this.log('compartida', k, CAMP_FILA, '', JSON.stringify({ canonica }));
      }
    };
    if (!grup.length) fila(op.arbre, op.id, true);
    fila(this.arbre, persona, false);
    this.afectats.add(persona);
  }
  private nouGlobal(arbre: string, id: string): string {
    const Co = this.Co;
    let g = `${arbre}-${id}`;
    for (let n = 2; Co.troba((r) => Co.txt(r, 'id_global') === g) >= 0; n++) g = `${arbre}-${id}-${n}`;
    return g;
  }

  // ── Fotos (3.4) ─────────────────────────────────────────────────────────
  private get Fo(): Taula {
    const T = this.E.taula('Fotos');
    T.col('eliminada');
    return T;
  }
  /** 4.2 (4.7: per tipus): fotos actives de cada persona tocada abans de l'operació (per al límit de MAX_FOTOS_TIPUS). */
  private fotosAbans = new Map<string, Record<string, number>>();
  private abansFotos(persona: string) {
    if (!this.fotosAbans.has(persona)) this.fotosAbans.set(persona, this.comptaFotos(persona));
  }
  private tipusDe(k: number): string {
    const Fo = this.Fo;
    return tipusFoto(Fo.txt(k, 'tipus'), Number(Fo.txt(k, 'amplada')) || 0, Number(Fo.txt(k, 'alcada')) || 0);
  }
  private comptaFotos(persona: string): Record<string, number> {
    const n: Record<string, number> = { carnet: 0, cos: 0 };
    for (const k of this.fotosDe(persona)) n[this.tipusDe(k)]++;
    return n;
  }
  /**
   * Al final de la petició (així «Canvia-la» = pujar la nova i treure la vella, a la mateixa petició, funciona):
   * cap persona no pot quedar amb més de MAX_FOTOS_TIPUS fotos actives d'un tipus (carnet, cos sencer), excepte si ja
   * en tenia més abans i no n'ha guanyat.
   */
  comprovaFotos() {
    for (const [persona, abans] of this.fotosAbans) {
      const ara = this.comptaFotos(persona);
      for (const t of TIPUS_FOTO)
        if (ara[t] > MAX_FOTOS_TIPUS && ara[t] > abans[t]) {
          const que = t === 'carnet' ? 'de carnet' : 'de cos sencer';
          throw err('validacio', `${this.nom(persona)} ja té ${abans[t]} ${abans[t] === 1 ? 'foto' : 'fotos'} ${que}. Cada persona en pot tenir com a molt ${MAX_FOTOS_TIPUS} ${que} (i ${MAX_FOTOS_TIPUS} de l'altre tipus). Treu-ne una o fes servir «Canvia-la».`);
        }
    }
  }
  /** 4.2: avisa si el divorci és abans de la unió. */
  private avisDivorci(u: number) {
    const U = this.U;
    const d = parseDate(U.txt(u, 'data')).year, dv = parseDate(U.txt(u, 'div_data')).year;
    if (d !== undefined && dv !== undefined && dv < d) this.avisos.push(`El divorci (${dv}) és anterior a la unió (${d}).`);
  }
  /** Files de les fotos actives d'una persona. */
  private fotosDe(persona: string): number[] {
    const Fo = this.Fo;
    const out: number[] = [];
    for (let k = 0; k < Fo.files.length; k++) if (Fo.txt(k, 'arbre') === this.arbre && Fo.txt(k, 'persona') === persona && !Fo.bool(k, 'eliminada')) out.push(k);
    return out;
  }
  /** 4.7: edat o any de la foto, text curt («12 anys», «1955», «c. 1960»). */
  private quan(v: unknown): string | null {
    const t = this.text(v ?? null, 'edat o any de la foto');
    if (t && (t.length > 40 || t.includes('\n'))) throw err('validacio', 'L\'edat o l\'any de la foto ha de ser un text curt («12 anys», «1955»).');
    return t;
  }
  private miniatura(v: unknown): string {
    if (typeof v !== 'string' || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(v)) throw err('validacio', 'La miniatura ha de ser un JPEG (data:image/jpeg;base64,…).');
    if (v.length > MAX_MINI) throw err('validacio', 'La miniatura és massa gran.');
    return v;
  }
  private miniV(v: unknown): string {
    if (typeof v !== 'string' || !/^[A-Za-z0-9]{1,16}$/.test(v)) throw err('validacio', 'Falta la versió de la miniatura.');
    return v;
  }
  private retall(v: unknown): string | null {
    if (v === undefined || v === null || v === '') return null;
    if (typeof v !== 'string') throw err('validacio', 'El retall ha de ser «x,y,costat».');
    const ns = v.split(',').map(Number);
    if (ns.length !== 3 || ns.some((x) => !Number.isFinite(x) || x < 0 || x > 1.0001)) throw err('validacio', 'El retall ha de ser tres fraccions entre 0 i 1: «x,y,costat».');
    return ns.map((x) => Math.round(x * 10000) / 10000).join(',');
  }
  private campsFoto(camps: CampsFoto | undefined): Record<string, Cell> {
    if (!camps || typeof camps !== 'object') throw err('peticio', 'Falten els camps.');
    const out: Record<string, Cell> = {};
    for (const [k, v] of Object.entries(camps)) {
      if (!(CAMPS_FOTO as readonly string[]).includes(k)) throw err('peticio', `Fotos no té el camp editable «${k}».`);
      if (k === 'principal') {
        if (typeof v !== 'boolean') throw err('validacio', '«principal» ha de ser cert o fals.');
        out[k] = v;
      } else if (k === 'miniatura') out[k] = this.miniatura(v);
      else if (k === 'mini_v') out[k] = this.miniV(v);
      else if (k === 'retall') out[k] = this.retall(v);
      else if (k === 'tipus') {
        if (!(TIPUS_FOTO as readonly string[]).includes(String(v))) throw err('validacio', 'El tipus de foto ha de ser «carnet» o «cos».');
        out[k] = String(v);
      } else if (k === 'quan') out[k] = this.quan(v);
      else {
        out[k] = this.text(v, k === 'peu' ? 'peu de foto' : 'data de la foto');
        if (k === 'data' && out[k]) this.avisos.push(...avisosData(String(out[k]), 'data de la foto', this.ara));
      }
    }
    return out;
  }
  // ── Llocs (4.6) ─────────────────────────────────────────────────────────
  private get L(): Taula {
    const L = this.E.taula('Llocs');
    L.col('eliminada');
    return L;
  }
  private llocViu(nom: unknown, que = 'el lloc'): number {
    if (typeof nom !== 'string' || !nom.trim()) throw err('peticio', `Falta ${que}.`);
    const i = this.filaLloc(nom);
    if (i < 0) throw err('validacio', `No hi ha cap lloc «${nom}» a l'arbre.`);
    if (this.L.bool(i, 'eliminada')) throw err('validacio', `El lloc «${nom}» està eliminat.`);
    return i;
  }
  private coordenada(v: unknown, que: 'lat' | 'lon'): number | null {
    if (v === null || v === undefined || v === '') return null;
    const x = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(',', '.')) : NaN;
    const max = que === 'lat' ? 90 : 180;
    if (!Number.isFinite(x) || Math.abs(x) > max) throw err('validacio', `La ${que === 'lat' ? 'latitud' : 'longitud'} ha de ser un número entre −${max} i ${max}.`);
    return Math.round(x * 1e6) / 1e6;
  }
  /** Canvia les referències a un lloc (totes les files de l'arbre, també les eliminades: si es recuperen, han de quadrar). */
  private canviaReferencies(abans: string, despres: string) {
    for (const [T, cols, ent] of [[this.P, REFERENCIES_LLOC.Persones, 'persona'], [this.U, REFERENCIES_LLOC.Unions, 'unio'], [this.adrecesSiN(), REFERENCIES_LLOC.Adreces, 'adreca']] as [Taula | null, readonly string[], Entitat][]) {
      if (!T) continue;
      for (let i = 0; i < T.files.length; i++) {
        if (T.txt(i, 'arbre') !== this.arbre) continue;
        for (const c of cols) if (T.te(c) && T.txt(i, c) === abans) this.posa(T, i, ent, T.txt(i, 'id'), c, despres);
      }
    }
  }
  /** 4.7: la pestanya Adreces, si el full ja la té (un full d'abans de preparaFull no). */
  private adrecesSiN(): Taula | null {
    try {
      return this.E.taula('Adreces');
    } catch {
      return null;
    }
  }
  private editaLloc(nom: string, camps: CampsLloc | undefined) {
    const L = this.L;
    const i = this.llocViu(nom);
    if (!camps || typeof camps !== 'object') throw err('peticio', 'Falten els camps del lloc.');
    const nous: Record<string, Cell> = {};
    for (const [k, v] of Object.entries(camps)) {
      if (!(CAMPS_LLOC as readonly string[]).includes(k)) throw err('peticio', `Llocs no té el camp editable «${k}».`);
      if (k === 'lat' || k === 'lon') nous[k] = this.coordenada(v, k);
      else if (k === 'per_revisar') {
        if (typeof v !== 'boolean') throw err('validacio', '«per_revisar» ha de ser cert o fals.');
        nous[k] = v;
      } else nous[k] = this.text(v === null ? null : String(v), k === 'nom_local' ? 'nom del lloc' : k === 'pais' ? 'país' : k === 'notes' ? 'notes' : 'comarca o província');
    }
    if (('lat' in nous) !== ('lon' in nous)) throw err('validacio', 'La latitud i la longitud van juntes.');
    if ('lat' in nous && (nous.lat === null) !== (nous.lon === null)) throw err('validacio', 'Cal la latitud i la longitud (o cap de les dues).');
    if ('per_revisar' in nous) L.col('per_revisar');
    // El nom nou, si canvia la forma local, la comarca o el país.
    const local = 'nom_local' in nous ? String(nous.nom_local ?? '') : L.txt(i, 'nom_local') || nom;
    const ambit = 'comarca_o_provincia' in nous ? String(nous.comarca_o_provincia ?? '') : L.txt(i, 'comarca_o_provincia');
    const pais = 'pais' in nous ? String(nous.pais ?? '') : L.txt(i, 'pais');
    if (['nom_local', 'comarca_o_provincia', 'pais'].some((k) => k in nous)) {
      if (!local) throw err('validacio', 'Un lloc necessita com a mínim el nom.');
      if (/[\n;(),]/.test(local) || /[\n;(),]/.test(ambit) || /[\n;(),]/.test(pais))
        throw err('validacio', 'El nom d\'un lloc no pot tenir salts de línia, «;», comes ni parèntesis (la comarca i el país van als seus camps).');
    }
    let id = nom;
    const nouNom = ['nom_local', 'comarca_o_provincia', 'pais'].some((k) => k in nous) ? nomLloc(local, ambit, pais) : nom;
    if (nouNom !== nom) {
      const j = this.filaLloc(nouNom);
      if (j >= 0)
        throw err('validacio', L.bool(j, 'eliminada') ? `Ja hi ha un lloc eliminat que es diu «${nouNom}»: tria un altre nom.` : `Ja hi ha un lloc «${nouNom}»: si són el mateix, fusiona'ls.`);
      // El canvi de nom es registra amb el nom nou: desfer-lo (que va al revés) troba la fila pel nom que té llavors.
      id = nouNom;
      this.posa(L, i, 'lloc', id, 'nom', nouNom);
      this.canviaReferencies(nom, nouNom);
    }
    for (const [k, v] of Object.entries(nous)) this.posa(L, i, 'lloc', id, k, v);
  }
  private fusionaLlocs(queda: string, elimina: string) {
    const L = this.L;
    const iq = this.llocViu(queda, 'el lloc que queda');
    const ie = this.llocViu(elimina, 'el lloc que s\'elimina');
    if (iq === ie) throw err('validacio', 'Per fusionar calen dos llocs diferents.');
    this.canviaReferencies(elimina, queda);
    // Si el que queda no té coordenades i l'altre sí, s'hi queden.
    const te = (k: number) => L.txt(k, 'lat') !== '' && L.txt(k, 'lon') !== '';
    if (!te(iq) && te(ie)) {
      this.posa(L, iq, 'lloc', queda, 'lat', L.files[ie][L.col('lat')]);
      this.posa(L, iq, 'lloc', queda, 'lon', L.files[ie][L.col('lon')]);
      if (L.te('per_revisar') && L.bool(ie, 'per_revisar')) this.posa(L, iq, 'lloc', queda, 'per_revisar', true);
    }
    this.posa(L, ie, 'lloc', elimina, 'eliminada', true);
  }
  private filaLloc(nom: string): number {
    const L = this.E.taula('Llocs');
    return L.troba((i) => L.txt(i, 'arbre') === this.arbre && L.txt(i, 'nom') === nom);
  }
  /** Quantes persones i unions actives fan servir un lloc. */
  private usosLloc(nom: string): number {
    let n = 0;
    for (const [T, cols] of [[this.P, ['naix_lloc', 'mort_lloc']], [this.U, ['lloc', 'div_lloc']], [this.adrecesSiN(), ['lloc']]] as [Taula | null, string[]][])
      if (T) for (let i = 0; i < T.files.length; i++)
        if (T.txt(i, 'arbre') === this.arbre && !T.bool(i, 'eliminada') && cols.some((c) => T.txt(i, c) === nom)) n++;
    return n;
  }
  private unioActiva(id: string): boolean {
    const i = this.fila(this.U, id);
    return i >= 0 && !this.U.bool(i, 'eliminada');
  }

  // ── Desfer ──────────────────────────────────────────────────────────────
  desfes(quina: string) {
    this.tipusOp = 'desfes';
    if (typeof quina !== 'string' || !quina) throw err('peticio', 'Falta quina operació s\'ha de desfer.');
    const K = this.E.taula('Canvis');
    const tots = llegeixCanvis(K).filter((f) => f.c.arbre === this.arbre);
    let op = quina;
    if (quina === 'darrera') {
      const meves = tots.filter((f) => f.c.usuari === this.acces.nom && f.c.estat === 'aplicada' && f.c.tipus !== 'desfes');
      if (!meves.length) throw err('validacio', 'No tens cap operació per desfer.');
      op = meves.reduce((a, b) => (b.c.rev > a.c.rev ? b : a)).c.op;
    }
    const files = tots.filter((f) => f.c.op === op);
    if (!files.length) throw err('validacio', `No hi ha cap operació «${op}» en aquest arbre.`);
    if (files.some((f) => f.c.estat === 'desfeta')) throw err('validacio', `L'operació ${op} ja s'ha desfet.`);
    const rev = files[0].c.rev;
    const posteriors = tots.filter((f) => f.c.rev > rev && f.c.estat === 'aplicada');
    this.desfa = op;
    for (const { c } of files) {
      if (c.entitat !== 'foto') continue;
      const { T, i } = this.filaDe(c);
      if (i >= 0) this.abansFotos(T.txt(i, 'persona'));
    }

    for (const { c } of [...files].sort((a, b) => b.i - a.i)) {
      const mateixa = posteriors.filter((f) => clau(f.c) === clau(c)).map((f) => f.c);
      const conflicte = (detall: string, cs: Canvi[]): never => {
        throw err('conflicte', `No es pot desfer ${op}: ${detall}${cs.length ? ` (${resumCanvis(cs)})` : ''}. Desfés primer els canvis posteriors o corregeix-ho a mà.`, { canvis: cs });
      };
      const { T, i } = this.filaDe(c);
      if (i < 0) conflicte(`no es troba la fila de ${c.entitat} ${c.id_entitat}`, []);
      if (c.camp === CAMP_FILA) {
        // Desfer una creació: es marca com a eliminada (o es buida el valor de Config). Ningú no l'ha de tocar després.
        const editada = mateixa.filter((x) => x.tipus !== 'desfes');
        if (editada.length) conflicte(`${c.entitat} ${c.id_entitat} s'ha modificat després`, editada);
        if (c.entitat === 'lloc') {
          // Les files de la mateixa operació ja s'han revertit (van al revés): si encara s'usa, és d'algú altre.
          const usos = this.usosLloc(c.id_entitat);
          if (usos) conflicte(`el lloc «${c.id_entitat}» ja el fan servir altres fitxes (${usos})`, []);
          T.col('eliminada');
        }
        if (c.entitat === 'config') this.posa(T, i, c.entitat, c.id_entitat, 'valor', null);
        else if (!T.bool(i, 'eliminada')) this.posa(T, i, c.entitat, c.id_entitat, 'eliminada', true);
      } else {
        const ara = str(T.files[i][T.col(c.camp)]);
        if (ara !== c.valor_nou) conflicte(`${c.entitat} ${c.id_entitat} · ${c.camp} ja no val «${c.valor_nou}» sinó «${ara}»`, mateixa.filter((x) => x.camp === c.camp));
        this.posa(T, i, c.entitat, c.id_entitat, c.camp, tipat(T.tab, c.camp, c.valor_antic));
      }
      for (const p of [c.id_entitat, ...c.id_entitat.split('>')]) if (c.entitat === 'persona' || c.entitat === 'fill') this.afectats.add(p);
    }
    for (const f of files) K.posa(f.i, 'estat', 'desfeta');
  }

  private filaDe(c: Canvi): { T: Taula; i: number } {
    switch (c.entitat) {
      case 'persona':
        return { T: this.P, i: this.fila(this.P, c.id_entitat) };
      case 'unio':
        return { T: this.U, i: this.fila(this.U, c.id_entitat) };
      case 'fill': {
        const [u, f] = c.id_entitat.split('>');
        return { T: this.F, i: this.filaFill(u, f) };
      }
      case 'posicio': {
        const S = this.E.taula('Posicions');
        const [d, el, id] = c.id_entitat.split('/');
        return { T: S, i: S.troba((r) => S.txt(r, 'arbre') === this.arbre && S.txt(r, 'disposicio') === d && S.txt(r, 'element') === el && S.txt(r, 'id') === id) };
      }
      case 'config': {
        const C = this.E.taula('Config');
        return { T: C, i: C.troba((r) => C.txt(r, 'clau') === c.id_entitat) };
      }
      case 'lloc':
        return { T: this.E.taula('Llocs'), i: this.filaLloc(c.id_entitat) };
      case 'foto':
        return { T: this.Fo, i: this.fila(this.Fo, c.id_entitat) };
      case 'adreca':
      case 'nota': {
        const T = this.llista(c.entitat);
        return { T, i: this.fila(T, c.id_entitat) };
      }
      case 'compartida': {
        const Co = this.Co;
        const [g, a, p] = c.id_entitat.split('/');
        return { T: Co, i: Co.troba((r) => Co.txt(r, 'id_global') === g && Co.txt(r, 'arbre') === a && Co.txt(r, 'id_persona') === p) };
      }
    }
    return { T: this.P, i: -1 };
  }
}

// ── Avisos (no impedeixen desar) ──────────────────────────────────────────
const MESOS: Record<string, number> = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const diesMes = (m: number, a?: number) => (m === 2 ? (a === undefined || (a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0)) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);

const MES = `(?:${Object.keys(MESOS).join('|')})`;
const DATA = `(?:(?:\\d{1,2} )?${MES} \\d{3,4}|\\d{3,4}(?:/\\d{2})?|\\d{1,2} ${MES})`;
const GEDCOM = new RegExp(`^(?:(?:(?:ABT|CAL|EST|BEF|AFT|FROM|TO|INT) )?${DATA}|BET ${DATA} AND ${DATA}|FROM ${DATA} TO ${DATA})$`, 'i');
/** El text (ja en forma canònica) segueix la gramàtica de dates GEDCOM que fa servir l'arbre. */
export const esGedcom = (d: string) => GEDCOM.test(d);

/** Avisos sobre el text d'una data GEDCOM: dies que no existeixen, anys futurs, «BET» al revés, text que no s'entén. */
export function avisosData(text: string, camp: string, ara = new Date()): string[] {
  const out: string[] = [];
  const d = canonDate(text);
  const p = parseDate(d);
  if (!esGedcom(d)) out.push(`${camp}: «${text}» no és una data GEDCOM (per exemple «9 Feb 1900», «ABT 1900», «BET 1880 AND 1890», «9 Feb»).`);
  for (const m of d.matchAll(/(\d{1,2})\s+([A-Za-z]{3})(?:\s+(\d{3,4}))?/g)) {
    const mes = MESOS[m[2].toUpperCase()];
    if (mes && Number(m[1]) > diesMes(mes, m[3] ? Number(m[3]) : undefined)) out.push(`${camp}: el dia ${m[1]} ${m[2]} no existeix${m[3] ? ` el ${m[3]}` : ''}.`);
    if (mes && Number(m[1]) === 0) out.push(`${camp}: el dia 0 no existeix.`);
  }
  if (p.year !== undefined && p.year > ara.getFullYear()) out.push(`${camp}: l'any ${p.year} és al futur.`);
  const bet = d.match(/BET\D*?(\d{3,4}).*?AND\D*?(\d{3,4})/i);
  if (bet && Number(bet[1]) > Number(bet[2])) out.push(`${camp}: «entre ${bet[1]} i ${bet[2]}» té els anys al revés.`);
  return out;
}

/** Coherència entre les dates d'unes persones i les dels seus pares i fills (només avisos). */
export function avisosCoherencia(E: { taula(t: TabName): Taula }, arbre: string, ids: Set<string>, ara = new Date()): string[] {
  if (!ids.size) return [];
  const P = E.taula('Persones');
  const U = E.taula('Unions');
  const F = E.taula('Fills');
  const pers = new Map<string, { nom: string; sexe: string; naix?: number; mort?: number }>();
  for (let i = 0; i < P.files.length; i++) {
    if (P.txt(i, 'arbre') !== arbre || P.bool(i, 'eliminada')) continue;
    const id = P.txt(i, 'id');
    const nom = [P.txt(i, 'noms'), P.txt(i, 'cognom1')].filter(Boolean).join(' ') || id;
    pers.set(id, { nom: nom === id ? id : `${nom} (${id})`, sexe: P.txt(i, 'sexe'), naix: parseDate(P.txt(i, 'naix_data')).year, mort: parseDate(P.txt(i, 'mort_data')).year });
  }
  const out: string[] = [];
  for (const id of ids) {
    const p = pers.get(id);
    if (!p) continue;
    if (p.naix !== undefined && p.mort !== undefined) {
      if (p.mort < p.naix) out.push(`${p.nom}: mor (${p.mort}) abans de néixer (${p.naix}).`);
      else if (p.mort - p.naix > 110) out.push(`${p.nom}: hauria viscut ${p.mort - p.naix} anys.`);
    }
    if (p.naix !== undefined && p.mort === undefined && ara.getFullYear() - p.naix > 110 && !vbool(P.txt(P.troba((i) => P.txt(i, 'arbre') === arbre && P.txt(i, 'id') === id), 'difunt')))
      out.push(`${p.nom}: va néixer el ${p.naix} i no consta com a difunt.`);
  }
  const unions = new Map<string, string[]>();
  for (let u = 0; u < U.files.length; u++)
    if (U.txt(u, 'arbre') === arbre && !U.bool(u, 'eliminada')) unions.set(U.txt(u, 'id'), [U.txt(u, 'parella1'), U.txt(u, 'parella2')].filter(Boolean));
  const unionsDeFill = new Map<string, string[]>();
  for (let i = 0; i < F.files.length; i++) {
    if (F.txt(i, 'arbre') !== arbre || F.bool(i, 'eliminada')) continue;
    const u = F.txt(i, 'unio');
    const f = F.txt(i, 'fill');
    const pares = unions.get(u);
    if (!pares) continue;
    unionsDeFill.set(f, [...(unionsDeFill.get(f) ?? []), u]);
    for (const pid of pares) {
      if (!ids.has(pid) && !ids.has(f)) continue;
      const pa = pers.get(pid);
      const fi = pers.get(f);
      if (!pa || !fi || fi.naix === undefined) continue;
      if (pa.naix !== undefined) {
        const edat = fi.naix - pa.naix;
        const max = pa.sexe === 'F' ? 55 : 80;
        if (edat < 0) out.push(`${fi.nom} neix ${-edat} anys abans que ${pa.nom}, que en consta com a pare o mare.`);
        else if (edat < 12) out.push(`${pa.nom} tenia ${edat} anys quan va néixer ${fi.nom}.`);
        else if (edat > max) out.push(`${pa.nom} tenia ${edat} anys quan va néixer ${fi.nom}.`);
      }
      if (pa.mort !== undefined && fi.naix > pa.mort + (pa.sexe === 'F' ? 0 : 1)) out.push(`${fi.nom} neix (${fi.naix}) després de la mort de ${pa.nom} (${pa.mort}).`);
    }
  }
  for (const id of ids) {
    const us = unionsDeFill.get(id) ?? [];
    if (us.length > 1) out.push(`${pers.get(id)?.nom ?? id} és fill de ${us.length} unions (${us.join(', ')}).`);
  }
  return out;
}
