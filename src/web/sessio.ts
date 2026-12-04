// La còpia local de l'arbre obert i la manera d'escriure-hi (3.2): canvi optimista amb el mateix motor que
// l'Apps Script, confirmació del servidor i marxa enrere si falla. No toca el DOM: es prova a Node.
import { CLAU_REVISIO } from '../edit/motor';
import type { Acces, Canvi, Op, OperacioHistorial, Peticio, RespostaEscriptura, RespostaHistorial, RespostaRevisio } from '../edit/protocol';
import { readFull, str } from '../import/sheet';
import type { Tree } from '../model/types';
import { aplicaCanvisLocals, aplicaLocal, demanaHistorial, demanaRevisio, envia, type RespostaError, type RespostaOk } from './api';

export interface Transport {
  envia(pet: Peticio): Promise<RespostaEscriptura>;
  revisio(des: number): Promise<RespostaRevisio | RespostaError>;
  historial(persona: string): Promise<RespostaHistorial | RespostaError>;
}

export const transportWeb = (api: string, codi: string, arbre: string): Transport => ({
  envia: (pet) => envia(api, pet),
  revisio: (des) => demanaRevisio(api, codi, arbre, des),
  historial: (p) => demanaHistorial(api, codi, arbre, p),
});

export interface Lloc {
  nom: string;
  nomLocal: string;
  ambit: string;
}

export type Resultat =
  | { ok: true; op: string; avisos: string[]; estructura: boolean }
  /** `motiu`: «validacio» (no s'ha enviat o no s'ha acceptat), «conflicte», «xarxa» (no se sap si ha arribat) o «altre». */
  | { ok: false; motiu: 'validacio' | 'conflicte' | 'xarxa' | 'altre'; missatge: string };

export interface Esdeveniments {
  /** La còpia local ha canviat (canvi optimista, confirmació amb canvis o marxa enrere). */
  canvi(): void;
  /** Algú altre ha escrit al full des que es va carregar: cal recarregar. */
  desfasat(usuaris: string[]): void;
}

export class Sessio {
  readonly arbre: string;
  readonly editor: boolean;
  tree!: Tree;
  llocs: Lloc[] = [];
  revisio: number;
  /** Revisió més alta de la qual ja s'ha avisat. */
  private avisada = 0;
  desant = false;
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
    const f = readFull(this.resposta.fulls);
    this.tree = f.arbres.find((a) => a.id === this.arbre)!.tree;
    this.llocs = f.llocs.filter((l) => l.arbre === this.arbre && l.nom).map((l) => ({ nom: l.nom, nomLocal: l.nomLocal, ambit: l.ambit }));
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
    return { codi: this.codi, arbre: this.arbre, revisio: this.revisio, ops, ...(motiu ? { motiu } : {}) };
  }

  private copia() {
    return structuredClone(this.resposta.fulls);
  }

  /** Què passaria si es desés: avisos del motor o l'error de validació, sense tocar res. */
  assaja(ops: Op[]): { error?: string; avisos: string[] } {
    const r = aplicaLocal(this.copia(), this.peticio(ops), this.acces);
    return r.ok ? { avisos: r.avisos } : { error: r.missatge, avisos: [] };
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
      this.posaAlDia(r.revisio, r.altres.map((c) => c.usuari));
      return { ok: true, op: r.op, avisos: r.avisos, estructura: false };
    } catch (e) {
      console.warn(e);
      enrere();
      return { ok: false, motiu: 'xarxa', missatge: 'No he rebut resposta del full (connexió). He desfet el canvi a la pantalla; si havia arribat a desar-se, ho veuràs en recarregar. Pots tornar a prémer «Desa».' };
    } finally {
      this.desant = false;
    }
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
      const estructura = r.canvis.some((c) => c.entitat === 'fill' || c.camp === 'eliminada' && c.entitat !== 'lloc' || c.camp.startsWith('parella'));
      return { ok: true, op: r.op, avisos: r.avisos, estructura };
    } catch (e) {
      console.warn(e);
      return { ok: false, motiu: 'xarxa', missatge: 'No he rebut resposta del full (connexió). Recarrega per comprovar si s’ha desfet.' };
    } finally {
      this.desant = false;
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
      if (r.ok && !this.desant && this.revisio === des && r.revisio > des) this.avisa(r.revisio, r.usuaris ?? []);
    } catch {
      /* sense connexió */
    }
  }

  async historial(persona: string): Promise<OperacioHistorial[]> {
    const r = await this.t.historial(persona);
    if (!r.ok) throw new Error(r.missatge);
    if (!r.operacions) throw new Error('L’Apps Script desplegat encara no sap donar l’historial.');
    return r.operacions;
  }
}
