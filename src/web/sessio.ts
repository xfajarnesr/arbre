// La còpia local de l'arbre obert i la manera d'escriure-hi (3.2): canvi optimista amb el mateix motor que
// l'Apps Script, confirmació del servidor i marxa enrere si falla. No toca el DOM: es prova a Node.
import { CLAU_REVISIO } from '../edit/motor';
import type { Acces, Canvi, Op, OperacioHistorial, Peticio, RespostaEscriptura, RespostaFoto, RespostaHistorial, RespostaMiniatures, RespostaRevisio } from '../edit/protocol';
import { readFull, str } from '../import/sheet';
import type { Tree } from '../model/types';
import { COLUMNS, capcalera, type Cell, type TabName } from '../sheet/schema';
import { adrecesPerPersona, notesPerPersona, type FilaAdreca, type FilaNota } from '../sheet/llistes';
import { aplicaCanvisLocals, aplicaLocal, arbreDeFulls, demanaFoto, demanaHistorial, demanaMiniatures, demanaRevisio, envia, type RespostaError, type RespostaOk } from './api';
import { fotosPerPersona, type Foto } from './fotosModel';
import { foranes, grupDe, llegeixMembres, type Membre } from '../sheet/compartides';

/** Identificador d'aquesta pestanya (3.5): dos aparells del mateix usuari es tracten com dos usuaris en els conflictes. */
export const APARELL = (() => {
  try {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  } catch {
    return Math.random().toString(36).slice(2, 14);
  }
})();

export interface Transport {
  envia(pet: Peticio): Promise<RespostaEscriptura>;
  revisio(des: number): Promise<RespostaRevisio | RespostaError>;
  historial(persona: string): Promise<RespostaHistorial | RespostaError>;
  miniatures?(ids?: string[]): Promise<RespostaMiniatures | RespostaError>;
  foto?(id: string): Promise<RespostaFoto | RespostaError>;
}

export const transportWeb = (api: string, codi: string, arbre: string): Transport => ({
  envia: (pet) => envia(api, pet),
  revisio: (des) => demanaRevisio(api, codi, arbre, des),
  historial: (p) => demanaHistorial(api, codi, arbre, p),
  miniatures: (ids) => demanaMiniatures(api, codi, arbre, ids),
  foto: (id) => demanaFoto(api, codi, arbre, id),
});

export interface Lloc {
  nom: string;
  nomLocal: string;
  ambit: string;
  /** 4.2: país (per als llocs de fora). */
  pais?: string;
  /** 4.6: coordenades (per al mapa de la 4.7) i si són automàtiques i encara s'han de revisar. */
  lat?: number;
  lon?: number;
  perRevisar?: boolean;
}

/** 4.6: qui fa servir un lloc (files actives d'aquest arbre). */
export interface UsosLloc {
  /** Persones diferents (naixement, defunció o parella d'una unió feta o desfeta allà). */
  persones: Set<string>;
  naixements: number;
  defuncions: number;
  unions: number;
  /** 4.7: cases on ha viscut algú. */
  adreces: number;
}

export type Resultat =
  | { ok: true; op: string; avisos: string[]; estructura: boolean; ids?: Record<string, string> }
  /** `motiu`: «validacio» (no s'ha enviat o no s'ha acceptat), «conflicte», «xarxa» (no se sap si ha arribat) o «altre». */
  | { ok: false; motiu: 'validacio' | 'conflicte' | 'xarxa' | 'altre'; missatge: string };

export interface Esdeveniments {
  /** La còpia local ha canviat (canvi optimista, confirmació amb canvis o marxa enrere). */
  canvi(): void;
  /** Algú altre ha escrit al full des que es va carregar: cal recarregar. */
  desfasat(usuaris: string[]): void;
  /** S'ha acabat de desar o de desfer (ja es pot tornar a escriure). */
  lliure?(): void;
}

export class Sessio {
  readonly arbre: string;
  readonly editor: boolean;
  tree!: Tree;
  arrel = '';
  llocs: Lloc[] = [];
  /** Els de l'arbre i els de les fitxes compartides d'altres arbres: per dibuixar els mapes (no es poden editar aquí). */
  llocsMapa: Lloc[] = [];
  revisio: number;
  /** Revisió més alta de la qual ja s'ha avisat. */
  private avisada = 0;
  desant = false;
  /** Quan no arriba la resposta d'una escriptura: esperes (ms) abans de cada mirada a la revisió del full. */
  esperes = [500, 3000, 8000];
  private readonly acces: Acces;

  constructor(
    private resposta: RespostaOk,
    private codi: string,
    private t: Transport,
    private ev: Esdeveniments,
  ) {
    this.arbre = resposta.arbre;
    this.revisio = resposta.revisio ?? 0;
    this.editor = resposta.rol === 'editor' && resposta.versio === 2;
    this.acces = { nom: resposta.usuari ?? resposta.nom, arbres: resposta.arbres ?? [resposta.arbre], rol: resposta.rol };
    this.rellegeix();
  }

  private rellegeix() {
    completaColumnes(this.resposta.fulls);
    const f = readFull(this.resposta.fulls, { canoniques: true });
    const a = f.arbres.find((a) => a.id === this.arbre)!;
    this.tree = a.tree;
    this.arrel = a.arrel;
    const lloc = (l: (typeof f.llocs)[number]): Lloc => ({
      nom: l.nom, nomLocal: l.nomLocal, ambit: l.ambit, ...(l.pais ? { pais: l.pais } : {}),
      ...(l.lat !== undefined && l.lon !== undefined ? { lat: l.lat, lon: l.lon } : {}), ...(l.perRevisar ? { perRevisar: true } : {}),
    });
    this.llocs = f.llocs.filter((l) => l.arbre === this.arbre && l.nom).map(lloc);
    const propis = new Set(this.llocs.map((l) => l.nom));
    this.llocsMapa = [...this.llocs, ...f.llocs.filter((l) => l.arbre !== this.arbre && l.nom && !propis.has(l.nom)).map(lloc)];
  }

  /** Títol d'una font, si la referència és un id de la pestanya Fonts. */
  font(ref: string): string {
    const F = this.resposta.fulls.Fonts;
    if (!F?.length) return ref;
    const cap = F[0].map(str);
    const r = F.find((x) => str(x[cap.indexOf('arbre')]) === this.arbre && str(x[cap.indexOf('id')]) === ref);
    return (r && str(r[cap.indexOf('titol')])) || ref;
  }

  private peticio(ops: Op[], motiu?: string): Peticio {
    return { codi: this.codi, arbre: this.arbre, revisio: this.revisio, ops, aparell: APARELL, ...(motiu ? { motiu } : {}) };
  }

  // ── Diversos arbres (3.5) ───────────────────────────────────────────────
  /** El codi amb què s'ha obert aquest arbre. */
  get codiAcces(): string {
    return this.codi;
  }
  /** Arbres del codi, amb el nom (l'Apps Script d'abans de la 3.5 no l'envia: llavors només aquest). */
  get arbresInfo(): { id: string; nom: string }[] {
    return this.resposta.arbresInfo ?? [{ id: this.arbre, nom: this.resposta.nom }];
  }
  nomArbre(id: string): string {
    return this.arbresInfo.find((a) => a.id === id)?.nom ?? (id === this.arbre ? this.resposta.nom : this.config(`arbre.${id}.nom`) || id);
  }
  private membres(): Membre[] {
    return llegeixMembres(this.resposta.fulls.Compartides);
  }
  /**
   * Si la persona és compartida amb altres arbres: les altres fitxes del grup i la canònica (on s'editen les dades).
   * `aqui`: la canònica és la d'aquest arbre.
   */
  compartida(id: string): { altres: Membre[]; canonica?: Membre; aqui: boolean } | null {
    const g = grupDe(this.membres(), this.arbre, id);
    if (g.length < 2) return null;
    const canonica = g.find((m) => m.canonica);
    return { altres: g.filter((m) => m.arbre !== this.arbre), canonica, aqui: canonica?.arbre === this.arbre };
  }
  /** Es poden canviar les dades i les fotos d'aquesta persona en aquest arbre (no és còpia d'una canònica d'un altre). */
  dadesEditables(id: string): boolean {
    const c = this.compartida(id);
    return !c || !c.canonica || c.aqui;
  }
  /** La persona d'aquest arbre que correspon a una persona d'un altre arbre, si estan enllaçades. */
  enllacada(arbre: string, id: string): string | undefined {
    return grupDe(this.membres(), arbre, id).find((m) => m.arbre === this.arbre)?.persona;
  }
  /**
   * Amb el que diu `?nomes=revisio`: la còpia que tenim d'aquest arbre ha quedat vella? Ho és si s'ha tocat aquest
   * arbre o alguna fitxa canònica d'un altre arbre que es veu aquí. Sense detall (Apps Script antic), sí.
   */
  esVella(r: RespostaRevisio): boolean {
    if (!(r.revisio > this.revisio)) return false;
    if (!r.arbres) return true;
    if (r.arbres.includes(this.arbre)) return true;
    const canon = new Set(foranes(this.membres(), this.arbre).map((f) => `${f.arbre}/${f.persona}`));
    return (r.persones ?? []).some((p) => canon.has(p));
  }
  /** El full ha avançat però res del que es veu aquí no ha canviat: la còpia passa a la revisió nova. */
  avancaRevisio(revisio: number) {
    if (revisio <= this.revisio) return;
    this.revisio = revisio;
    const C = this.resposta.fulls.Config;
    const r = C.find((x) => str(x[0]) === CLAU_REVISIO);
    if (r) r[1] = String(revisio);
  }
  /** Còpia nova de l'arbre (després de comprovar que la vella ha quedat vella): substitueix la local. */
  posaResposta(r: RespostaOk) {
    this.resposta = r;
    this.revisio = r.revisio ?? 0;
    this.avisada = Math.max(this.avisada, this.revisio);
    this.rellegeix();
    this.ev.canvi();
  }
  /** La resposta tal com és ara (amb els canvis desats), per guardar-la a l'aparell. */
  instantania(): RespostaOk {
    return { ...this.resposta, revisio: this.revisio };
  }
  /** Consulta de revisió sense avisar (per decidir si cal renovar la còpia). */
  async revisioActual(): Promise<RespostaRevisio | RespostaError> {
    return this.t.revisio(this.revisio);
  }

  private copia() {
    return structuredClone(this.resposta.fulls);
  }

  /** Què passaria si es desés: avisos del motor o l'error de validació, sense tocar res. */
  assaja(ops: Op[]): { error?: string; avisos: string[] } {
    const r = aplicaLocal(this.copia(), this.peticio(ops), this.acces);
    return r.ok ? { avisos: r.avisos } : { error: r.missatge, avisos: [] };
  }

  /** Diversos lots seguits sobre la mateixa còpia (Importa canvis), sense tocar res. */
  assajaLots(lots: Op[][], resol: (ops: Op[], ids: Record<string, string>) => Op[]): { error?: string; avisos: string[] } {
    const fulls = this.copia();
    const ids: Record<string, string> = {};
    const avisos: string[] = [];
    for (const [i, lot] of lots.entries()) {
      const r = aplicaLocal(fulls, this.peticio(resol(lot, ids)), this.acces);
      if (!r.ok) return { error: `Lot ${i + 1}: ${r.missatge}`, avisos };
      for (const [k, v] of Object.entries(r.ids)) ids[k.replace(/^\$/, '')] = v;
      avisos.push(...r.avisos);
    }
    return { avisos };
  }

  async desa(ops: Op[]): Promise<Resultat> {
    if (this.desant) return { ok: false, motiu: 'altre', missatge: 'Encara s’està desant el canvi anterior.' };
    const abans = this.copia();
    const pet = this.peticio(ops);
    const local = aplicaLocal(this.resposta.fulls, pet, this.acces);
    if (!local.ok) {
      this.resposta.fulls = abans;
      return { ok: false, motiu: 'validacio', missatge: local.missatge };
    }
    if (!local.canvis.length) return { ok: true, op: '', avisos: local.avisos, estructura: false };
    this.desant = true;
    this.rellegeix();
    this.ev.canvi();
    const enrere = () => {
      this.resposta.fulls = abans;
      this.rellegeix();
      this.ev.canvi();
    };
    try {
      const r = await this.t.envia(pet);
      if (!r.ok) {
        enrere();
        if (r.error === 'conflicte') {
          this.avisa(r.revisio ?? this.revisio + 1, [...new Set((r.canvis ?? []).map((c) => c.usuari))]);
          return { ok: false, motiu: 'conflicte', missatge: `No s’ha desat. ${this.explica(r.canvis ?? []) || r.missatge}` };
        }
        return { ok: false, motiu: r.error === 'validacio' ? 'validacio' : 'altre', missatge: `No s’ha desat. ${r.missatge}` };
      }
      // Si el servidor ha donat altres ids a les persones o unions noves (algú n'havia creat mentrestant),
      // la còpia local es refà amb els ids del servidor.
      if (local.ok && Object.entries(r.ids).some(([k, v]) => local.ids[k] !== v)) {
        this.resposta.fulls = abans;
        aplicaLocal(this.resposta.fulls, { ...pet, ops: ambIds(ops, r.ids) }, this.acces);
        this.rellegeix();
        this.ev.canvi();
      }
      this.posaAlDia(r.revisio, r.altres.map((c) => c.usuari));
      return { ok: true, op: r.op, avisos: r.avisos, estructura: false, ids: r.ids };
    } catch (e) {
      console.warn(e);
      // L'Apps Script pot haver desat el canvi encara que la resposta s'hagi perdut: tornar a prémer «Desa»
      // duplicaria una persona nova, una casa o una nota. Abans de fer marxa enrere, es mira la revisió del full.
      const arribat = await this.haArribat(local.canvis);
      if (arribat === 'si') {
        this.posaAlDia(this.revisio + 1, []);
        return { ok: true, op: local.op, avisos: local.avisos, estructura: false, ids: local.ids };
      }
      enrere();
      if (arribat === 'dubte') {
        this.avisa(this.revisio + 1, []);
        return { ok: false, motiu: 'xarxa', missatge: 'S’ha perdut la connexió mentre es desava i el full ha canviat: no sé si el teu canvi hi és. Recarrega la pàgina i mira-ho abans de tornar-ho a desar.' };
      }
      return { ok: false, motiu: 'xarxa', missatge: arribat === 'no' ? 'No s’ha desat: s’ha perdut la connexió. Pots tornar a prémer «Desa».' : 'No hi ha connexió i no sé si el canvi s’ha desat. Quan en tinguis, recarrega la pàgina i mira-ho abans de tornar-ho a desar.' };
    } finally {
      this.desant = false;
      this.ev.lliure?.();
    }
  }

  /**
   * S'ha perdut la resposta d'una escriptura: el full ha pujat exactament una revisió, l'ha pujada aquest usuari i
   * toca les mateixes persones? «dubte»: ha canviat, però no se sap si és això. «desconegut»: tampoc no contesta.
   */
  private async haArribat(canvis: Canvi[]): Promise<'si' | 'no' | 'dubte' | 'desconegut'> {
    const meves = canvis.filter((c) => c.entitat === 'persona').map((c) => `${this.arbre}/${c.id_entitat}`);
    let vist: 'no' | 'desconegut' = 'desconegut';
    for (const ms of this.esperes) {
      await new Promise((ok) => setTimeout(ok, ms));
      try {
        const r = await this.t.revisio(this.revisio);
        if (!r.ok) continue;
        vist = 'no';
        if (!(r.revisio > this.revisio)) continue;
        const es = r.revisio === this.revisio + 1 && r.usuaris.length === 1 && r.usuaris[0] === this.acces.nom && meves.every((p) => r.persones?.includes(p));
        return es ? 'si' : 'dubte';
      } catch {
        vist = 'desconegut';
      }
    }
    return vist;
  }

  /** «Maria ha canviat Joan Prat mentre…», amb noms en lloc d'ids. */
  private explica(canvis: Canvi[]): string {
    if (!canvis.length) return '';
    const nom = (id: string) => {
      const p = this.tree.persones[id];
      return p ? [p.noms || '?', p.cognom1].filter(Boolean).join(' ') : '';
    };
    const que = canvis.map((c) =>
      c.entitat === 'persona' ? nom(c.id_entitat) : c.entitat === 'unio' ? `la unió de ${(this.tree.unions[c.id_entitat]?.parella ?? []).map(nom).filter(Boolean).join(' i ')}` : '',
    );
    const qui = [...new Set(canvis.map((c) => c.usuari))].join(' i ');
    return `${qui} ha canviat ${[...new Set(que.filter(Boolean))].join(', ') || 'el mateix'} mentre el tenies obert. Prem «Recarrega» (el que has escrit es conserva), revisa-ho i torna a desar.`;
  }

  /** Desfer no és optimista: el navegador no té la pestanya Canvis; s'apliquen els canvis que retorna el servidor. */
  async desfes(op: string): Promise<Resultat> {
    if (this.desant) return { ok: false, motiu: 'altre', missatge: 'Encara s’està desant el canvi anterior.' };
    this.desant = true;
    try {
      const r = await this.t.envia({ codi: this.codi, arbre: this.arbre, revisio: this.revisio, ops: [{ tipus: 'desfes', op }] });
      if (!r.ok) return { ok: false, motiu: r.error === 'conflicte' ? 'conflicte' : 'altre', missatge: r.missatge };
      aplicaCanvisLocals(this.resposta.fulls, r.canvis);
      this.rellegeix();
      this.posaAlDia(r.revisio, r.altres.map((c) => c.usuari));
      this.ev.canvi();
      // Si el que es desfà canvia qui és parent de qui, el mapa s'ha de tornar a calcular.
      const estructura = r.canvis.some((c) => c.entitat === 'fill' || (c.camp === 'eliminada' && !['lloc', 'foto', 'adreca', 'nota'].includes(c.entitat)) || c.camp.startsWith('parella'));
      return { ok: true, op: r.op, avisos: r.avisos, estructura };
    } catch (e) {
      console.warn(e);
      return { ok: false, motiu: 'xarxa', missatge: 'No he rebut resposta del full (connexió). Recarrega per comprovar si s’ha desfet.' };
    } finally {
      this.desant = false;
      this.ev.lliure?.();
    }
  }

  /** Després d'una escriptura: si no hi havia canvis d'altres, la còpia local és la revisió nova. */
  private posaAlDia(revisio: number, altres: string[]) {
    // La còpia local de Config segueix el servidor: el motor local no accepta peticions amb una revisió que no coneix.
    const C = this.resposta.fulls.Config;
    const r = C.find((x) => str(x[0]) === CLAU_REVISIO);
    if (r) r[1] = String(revisio);
    if (altres.length) this.avisa(revisio, [...new Set(altres)]);
    else this.revisio = revisio;
  }

  private avisa(revisio: number, usuaris: string[]) {
    if (revisio <= this.avisada) return;
    this.avisada = revisio;
    this.ev.desfasat(usuaris);
  }

  /** Mira si el full ha canviat (consulta lleugera). Els errors de xarxa s'ignoren: ja es tornarà a mirar. */
  async comprova(): Promise<void> {
    if (this.desant) return;
    const des = this.revisio;
    try {
      const r = await this.t.revisio(des);
      // Mentre es feia la consulta pot haver acabat una escriptura pròpia.
      if (!r.ok || this.desant || this.revisio !== des || !(r.revisio > des)) return;
      // 3.5: si el que ha canviat és d'un altre arbre i aquí no es veu, la còpia segueix bona.
      if (this.esVella(r)) this.avisa(r.revisio, r.usuaris ?? []);
      else this.avancaRevisio(r.revisio);
    } catch {
      /* sense connexió */
    }
  }

  /** Files d'una pestanya de la còpia local, amb accés per nom de columna. */
  private files(tab: string): ((c: string) => string)[] {
    const T = this.resposta.fulls[tab];
    if (!T?.length) return [];
    const cap = T[0].map(str);
    return T.slice(1).map((r: Cell[]) => (c: string) => (cap.indexOf(c) < 0 ? '' : str(r[cap.indexOf(c)]).trim()));
  }
  private static si = (s: string) => /^(true|1|sí|si|yes)$/i.test(s);

  /** Ordre de cada fill d'una unió (columna «ordre» de Fills). */
  ordres(unio: string): Map<string, number> {
    const m = new Map<string, number>();
    for (const f of this.files('Fills')) if (f('arbre') === this.arbre && f('unio') === unio && !Sessio.si(f('eliminada')) && f('ordre') !== '') m.set(f('fill'), Number(f('ordre')));
    return m;
  }

  /** 4.6: per a cada lloc, qui el fa servir (només les fitxes actives d'aquest arbre). */
  usosLlocs(): Map<string, UsosLloc> {
    const m = new Map<string, UsosLloc>();
    const u = (nom: string) => {
      let x = m.get(nom);
      if (!x) m.set(nom, (x = { persones: new Set(), naixements: 0, defuncions: 0, unions: 0, adreces: 0 }));
      return x;
    };
    for (const f of this.files('Persones')) {
      if (f('arbre') !== this.arbre || Sessio.si(f('eliminada'))) continue;
      if (f('naix_lloc')) (u(f('naix_lloc')).naixements++, u(f('naix_lloc')).persones.add(f('id')));
      if (f('mort_lloc')) (u(f('mort_lloc')).defuncions++, u(f('mort_lloc')).persones.add(f('id')));
    }
    for (const f of this.files('Unions')) {
      if (f('arbre') !== this.arbre || Sessio.si(f('eliminada'))) continue;
      for (const c of ['lloc', 'div_lloc']) {
        if (!f(c)) continue;
        const x = u(f(c));
        x.unions++;
        for (const p of [f('parella1'), f('parella2')]) if (p) x.persones.add(p);
      }
    }
    const vives = new Set(this.files('Persones').filter((f) => f('arbre') === this.arbre && !Sessio.si(f('eliminada'))).map((f) => f('id')));
    for (const f of this.files('Adreces')) {
      if (f('arbre') !== this.arbre || Sessio.si(f('eliminada')) || !f('lloc') || !vives.has(f('persona'))) continue;
      const x = u(f('lloc'));
      x.adreces++;
      x.persones.add(f('persona'));
    }
    return m;
  }

  /** 4.6: els canvis que faria una petició, sense desar res (per ensenyar-los abans de fusionar dos llocs). */
  previsio(ops: Op[]): { error?: string; canvis: Canvi[] } {
    const r = aplicaLocal(this.copia(), this.peticio(ops), this.acces);
    return r.ok ? { canvis: r.canvis } : { error: r.missatge, canvis: [] };
  }

  /** Persones eliminades (marca reversible): per recuperar-les. */
  eliminades(): { id: string; nom: string; anys: string }[] {
    return this.files('Persones')
      .filter((f) => f('arbre') === this.arbre && Sessio.si(f('eliminada')))
      .map((f) => ({ id: f('id'), nom: [f('noms') || '?', f('cognom1'), f('cognom2')].filter(Boolean).join(' '), anys: [f('naix_any'), f('mort_any')].some(Boolean) ? `${f('naix_any')}–${f('mort_any')}` : '' }));
  }

  /** L'arbre tal com el dibuixa el mapa: amb generacions i decisions desades. */
  arbreMapa() {
    return arbreDeFulls(this.resposta.fulls, this.arbre);
  }

  /** Valor d'una clau de Config a la còpia local. */
  config(clau: string): string {
    const f = this.files('Config').find((f) => f('clau') === clau);
    return f ? f('valor') : '';
  }

  // ── Adreces i notes (4.7) ───────────────────────────────────────────────
  /** Cases on ha viscut una persona, amb l'id de la fila (o «arbre:A3» si són de la fitxa canònica d'un altre arbre). */
  adrecesDe(persona: string): FilaAdreca[] {
    return adrecesPerPersona(this.resposta.fulls, this.arbre).get(persona) ?? [];
  }
  /** La persona d'una adreça (per id de fila), per explicar canvis. */
  personaAdreca(id: string): string {
    return this.files('Adreces').find((f) => f('arbre') === this.arbre && f('id') === id)?.('persona') ?? '';
  }
  /** Notes de la pestanya Notes d'una persona. La nota d'abans (columna «notes») és `tree.persones[id].notes`. */
  notesDe(persona: string): FilaNota[] {
    return notesPerPersona(this.resposta.fulls, this.arbre).get(persona) ?? [];
  }

  // ── Fotos (3.4) ─────────────────────────────────────────────────────────
  /** Totes les fotos actives de l'arbre, per persona (la principal primer). */
  fotos(): Map<string, Foto[]> {
    return fotosPerPersona(this.resposta.fulls, this.arbre);
  }
  fotosDe(persona: string): Foto[] {
    return this.fotos().get(persona) ?? [];
  }
  /** Si el full té (o la implementació sap fer) fotos: l'Apps Script d'abans de la 3.4 no envia la pestanya. */
  get ambFotos(): boolean {
    return !!this.resposta.fulls.Fotos && !!this.t.miniatures;
  }
  /** Les miniatures que hi ha a la còpia local (només les pujades o retallades en aquesta sessió): id → data URL. */
  minisLocals(): Map<string, string> {
    const m = new Map<string, string>();
    for (const f of this.files('Fotos')) if (f('arbre') === this.arbre && f('miniatura')) m.set(f('id'), f('miniatura'));
    return m;
  }
  async miniatures(ids?: string[]): Promise<RespostaMiniatures['miniatures']> {
    if (!this.t.miniatures) return {};
    const r = await this.t.miniatures(ids);
    if (!r.ok) throw new Error(r.missatge);
    return r.miniatures ?? {};
  }
  /** L'id que el motor donarà a la propera foto (el servidor el confirma o en dona un altre). */
  properIdFoto(): string {
    let max = 0;
    for (const f of this.files('Fotos')) if (f('arbre') === this.arbre) max = Math.max(max, Number(f('id').match(/^F(\d+)$/)?.[1] ?? 0));
    return `F${max + 1}`;
  }
  async foto(id: string): Promise<RespostaFoto> {
    if (!this.t.foto) throw new Error('L’Apps Script desplegat encara no sap donar fotos.');
    const r = await this.t.foto(id);
    if (!r.ok) throw new Error(r.missatge);
    return r;
  }

  async historial(persona: string): Promise<OperacioHistorial[]> {
    const r = await this.t.historial(persona);
    if (!r.ok) throw new Error(r.missatge);
    if (!r.operacions) throw new Error('L’Apps Script desplegat encara no sap donar l’historial.');
    return r.operacions;
  }
}

/** Les operacions amb els ids que ha assignat el servidor en lloc de «nou». */
function ambIds(ops: Op[], ids: Record<string, string>): Op[] {
  return ops.map((o) => ((o.tipus === 'creaPersona' || o.tipus === 'creaUnio' || o.tipus === 'pujaFoto') && o.nou && ids[o.nou] ? { ...o, id: ids[o.nou] } : o));
}

/**
 * 4.2: una còpia desada abans que `preparaFull` afegís columnes noves (a la memòria de l'aparell, o d'un Apps Script
 * antic) no les té: s'afegeix la capçalera a la còpia local perquè el motor del navegador pugui assajar els canvis.
 * Qui decideix és el servidor: si el full encara no té la columna, ho diu ell.
 */
export function completaColumnes(fulls: Record<string, Cell[][]>) {
  // 4.7: les pestanyes Adreces i Notes, si la còpia (o l'Apps Script) és d'abans, es creen buides a la còpia local.
  for (const tab of ['Adreces', 'Notes'] as const) if (!fulls[tab]?.length) fulls[tab] = [capcalera(tab)];
  for (const [tab, cols] of Object.entries(COLUMNS) as [TabName, (typeof COLUMNS)[TabName]][]) {
    const T = fulls[tab];
    if (!T?.length) continue;
    const cap = T[0].map((c) => str(c).trim());
    for (const c of cols) if (c.opcional && !cap.includes(c.nom)) (T[0] = [...T[0], c.nom]), cap.push(c.nom);
  }
}
