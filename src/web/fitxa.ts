// La fitxa completa d'una persona dins del panell del visor, i el formulari d'edició (3.2).
import { gedcomACa, parseDataCa, precisioCa } from '../edit/datesCa';
import type { CampsPersona, OperacioHistorial } from '../edit/protocol';
import { indexTree } from '../analysis/graph';
import type { Detall, EinesDetall } from '../viewer/main';
import { mortesSegures } from '../viz/mortes';
import { esc } from '../viz/theme';
import { fontsHtml, textHtml } from './enllacos';
import { analitzaEliminacio, campsCopia, NOM_RELACIO, opsAfegeix, opsElimina, relacionsPossibles, unionsPerFill, type Relacio } from './familia';
import type { Tree } from '../model/types';
import { adrecaBuida, cercaLlocs, completaBuides, llocExacte, NOTA_ANTIGA, nomLlocNou, notaBuida, operacions, parteixLloc, pla, senseBuides, valorsDe, type LlocNou, type Preparat, type Valors, type ValorsAdreca, type ValorsNota, type ValorsUnio } from './formulari';
import { periode } from '../sheet/llistes';
import type { FotosUi } from './fotos';
import type { Resultat, Sessio } from './sessio';

/** Afegir un parent (3.3): el formulari és el de la 3.2 per a una persona nova, o un cercador per enllaçar-ne una. */
export interface Afegeix {
  rel: Relacio;
  /** «altre» (3.5): és a un altre arbre; es crea aquí i s'enllaça amb aquella (que en serà la fitxa canònica). */
  mode: 'nova' | 'existent' | 'altre';
  /** Per a un fill: la unió (null = una de nova). */
  unio?: string | null;
  tipusUnio: string;
  existent?: string;
  cerca: string;
  /** Mode «altre»: l'arbre on es busca i la persona triada. */
  altreArbre?: string;
  externa?: string;
}

/** El que la fitxa demana a la resta del visor. */
export interface AccionsFitxa {
  /** Missatge a la part de baix de la pantalla (amb «Desfés» si porta l'operació). */
  avis(text: string, op?: string, error?: boolean): void;
  /** La persona que ha de quedar quieta a la pantalla quan el mapa es recol·loqui. */
  ancora(id: string): void;
  /** Galeria de fotos (3.4). */
  fotos?: FotosUi;
  /** Diversos arbres (3.5). */
  arbres?: AccionsArbres;
}

export interface AccionsArbres {
  /** Els altres arbres que es poden obrir amb els codis d'aquest aparell. */
  altres(): { id: string; nom: string }[];
  /** Es pot obrir aquest arbre amb algun codi d'aquest aparell. */
  pot(arbre: string): boolean;
  /** Canvia a l'arbre i hi obre la persona. */
  obre(arbre: string, persona: string): void;
  /** Les persones d'un altre arbre (el porta si cal). */
  persones(arbre: string): Promise<Tree>;
}

const buit = (): Valors => ({
  noms: '', cognom1: '', cognom2: '', sexe: 'U', naix_data: '', naix_lloc: '', difunt: false, mort_data: '', mort_lloc: '', mort_causa: '', professio: '', biografia: '',
  notes: '', fonts: '', marcaRevisar: false, revisar: '', unions: [], adreces: [adrecaBuida()], notesLl: [notaBuida()],
});

/** Edició a mitges, per no perdre-la si cal recarregar. */
export interface Esborrany {
  persona: string;
  inicial: Valors;
  ara: Valors;
  nous: LlocNou[];
  /** Si és per afegir un parent de `persona` (3.3). */
  afegeix?: Afegeix;
  /** 4.2: s'edita només aquesta unió de `persona` («Edita la unió»). */
  unio?: string;
}

interface Edicio extends Esborrany {
  /** En afegir algú: els cognoms i el sexe que proposa el programa (sortir sense haver escrit res no ha d'avisar). */
  proposta?: Esborrany['ara'];
  /** S'ha provat de sortir amb canvis sense desar. */
  avisaSortida?: boolean;
  /** Error de l'últim intent de desar. */
  error?: string;
}

interface Estat {
  persona: string;
  tipus: 'desant' | 'fet' | 'error';
  /** El missatge ve d'haver desfet: l'operació que s'ofereix torna a fer el canvi. */
  desfet?: boolean;
  text: string;
  op?: string;
  avisos?: string[];
  /** Persona que s'acaba d'afegir: botó per obrir-ne la fitxa. */
  obre?: string;
}

const TIPUS: Record<string, string> = { matrimoni: 'Matrimoni', parella: 'Parella', desconegut: 'Unió' };
/** «Divorciats el 1975», «Divorciats el 3 de maig de 1975 · Vic», «Divorciats». */
export function textDivorci(d: { date?: string; place?: string }): string {
  const data = d.date ? gedcomACa(d.date) : '';
  const quan = !data ? '' : /^\d{3,4}$/.test(data) ? ` el ${data}` : /^(cap a|abans|després|entre)/.test(data) ? ` ${data}` : ` el ${data}`;
  return `Divorciats${quan}${d.place ? ` · ${d.place}` : ''}`;
}
const CAMPS: Record<string, string> = {
  noms: 'Noms', cognom1: 'Primer cognom', cognom2: 'Segon cognom', sexe: 'Sexe', naix_data: 'Data de naixement', naix_lloc: 'Lloc de naixement',
  mort_data: 'Data de defunció', mort_lloc: 'Lloc de defunció', difunt: 'Difunt', notes: 'Notes', fonts: 'Fonts', revisar: 'Per revisar',
  tipus: 'Tipus', subtipus: 'Subtipus', data: 'Data', lloc: 'Lloc', eliminada: 'Eliminada', parella1: 'Parella', parella2: 'Parella', ordre: 'Ordre',
  peu: 'Peu de foto', principal: 'Principal',
  professio: 'Professió', biografia: 'Biografia', mort_causa: 'Causa de la mort', divorci: 'Divorci', div_data: 'Data del divorci', div_lloc: 'Lloc del divorci',
  carrer: 'Carrer i número', des_de: 'Des de', fins_a: 'Fins a', nota: 'Nota', titol: 'Títol', text: 'Text', quan: 'Edat o any',
};

export interface Fitxa extends Detall {
  /** Torna a pintar la fitxa oberta (les dades han canviat). */
  refresca(): void;
  esborrany(): Esborrany | undefined;
  /** Reobre una edició a mitges sobre les dades actuals. */
  recupera(e: Esborrany): void;
  /** 4.8: obre la finestra d'edició gran de la persona del panell (des de la fitxa gran). */
  edita(camp?: string): void;
  /** 22/12: des de la fitxa gran, afegir un parent o editar una unió. */
  afegeix(rel: Relacio): void;
  editaUnio(id: string): void;
}

export function creaFitxa(sessio: Sessio, obre: (id: string) => void, nomDe: (id: string) => string, accions: AccionsFitxa): Fitxa {
  let el: HTMLElement | null = null;
  let eines: EinesDetall;
  let persona = '';
  let edicio: Edicio | null = null;
  let estat: Estat | null = null;
  let historial: { persona: string; ops?: OperacioHistorial[]; error?: string } | null = null;
  /** Confirmació d'eliminar (3.3). */
  let eliminant: { persona: string; amb: boolean } | null = null;

  const brut = () => !!edicio && (JSON.stringify(senseBuides(edicio.ara)) !== JSON.stringify(senseBuides(edicio.proposta ?? edicio.inicial)) || !!edicio.afegeix?.existent || !!edicio.afegeix?.externa);
  /** 4.7: els valors del formulari d'una persona, amb les seves adreces i notes (de la pestanya, amb els ids). */
  const valors = (id: string) => valorsDe(sessio.tree, id, { adreces: sessio.adrecesDe(id), notes: sessio.notesDe(id) });
  /** Arbres d'altres codis carregats per al mode «És a un altre arbre». */
  const altres = new Map<string, Tree | { error: string } | 'carregant'>();

  // ── Lectura ─────────────────────────────────────────────────────────────
  const dataLloc = (data?: string, lloc?: string) => [data ? gedcomACa(data) : '', lloc ?? ''].filter(Boolean).map(esc).join('<br>');
  const bloc = (t: string, html: string) => (html ? `<h3>${t}</h3>${html}` : '');

  function lectura(): string {
    const t = sessio.tree, p = t.persones[persona];
    if (!p) return `<p class="nota">Aquesta persona ja no és a l’arbre.</p>`;
    if (eliminant?.persona === persona) return confirmacioEliminar();
    const naix = dataLloc(p.naixement.date, p.naixement.place);
    const mort = dataLloc(p.defuncio.date, p.defuncio.place);
    const sexe = p.sexe === 'M' ? 'Home' : p.sexe === 'F' ? 'Dona' : 'Sexe desconegut';
    const parelles = Object.values(t.unions)
      .filter((u) => u.parella.includes(persona))
      .map((u) => {
        const altra = u.parella.find((x) => x !== persona);
        const d = [TIPUS[u.tipus], u.data?.date ? gedcomACa(u.data.date) : '', u.data?.place ?? ''].filter(Boolean).map(esc).join(' · ');
        const edita = sessio.editor ? `<button class="editaunio" data-d="editaunio" data-u="${esc(u.id)}"${sessio.desant ? ' disabled' : ''}>Edita la unió</button>` : '';
        return `<div class="unio${u.divorci ? ' divorciada' : ''}">${altra ? eines.chip(altra) : '<p class="nota">Parella desconeguda</p>'}<p>${d}</p>${u.divorci ? `<p class="div">${esc(textDivorci(u.divorci))}</p>` : ''}${u.notes ? `<p class="notes">${esc(u.notes)}</p>` : ''}${edita}</div>`;
      })
      .join('');
    const s = estat?.persona === persona ? estat : null;
    return (
      (s
        ? `<div class="estat ${s.tipus}" role="status"><p>${esc(s.text)}</p>${s.avisos?.length ? `<ul>${s.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}${s.op ? `<button data-d="desfes" data-op="${esc(s.op)}">${s.desfet ? 'Torna-ho a fer' : 'Desfés'}</button>` : ''}${s.obre && sessio.tree.persones[s.obre] ? ` <button data-d="obre" data-id="${esc(s.obre)}">Obre la fitxa de ${esc(nomDe(s.obre))}</button>` : ''}</div>`
        : '') +
      (accions.fotos?.html(persona) ?? '') +
      compartidaHtml() +
      (sessio.editor
        ? (sessio.dadesEditables(persona) ? `<div class="accions"><button data-d="edita" class="principal"${sessio.desant ? ' disabled' : ''}>Edita les dades</button></div>` : '') + botonsAfegir()
        : '') +
      (p.revisar?.length ? `<div class="revisar"><b>Per revisar</b>${p.revisar.map((r) => `<p>${esc(r)}</p>`).join('')}</div>` : '') +
      `<dl><dt>Nom complet</dt><dd>${esc([p.noms || '?', p.cognom1 || '?', p.cognom2].filter(Boolean).join(' '))}<br><small>${sexe}</small></dd>` +
      `<dt>Naixement</dt><dd>${naix || '<small>No se sap</small>'}</dd>` +
      `<dt>Defunció</dt><dd>${mort || `<small>${mortesSegures(t).has(persona) ? 'Difunt, sense data ni lloc' : 'No consta'}</small>`}</dd>` +
      (p.defuncio.causa ? `<dt>Causa de la mort</dt><dd>${esc(p.defuncio.causa)}</dd>` : '') +
      (p.professions?.length ? `<dt>Professió</dt><dd>${p.professions.map(esc).join('<br>')}</dd>` : '') +
      `</dl>` +
      bloc('Biografia', p.biografia ? `<p class="notes biografia">${textHtml(p.biografia)}</p>` : '') +
      bloc('Parelles', parelles) +
      eines.llista('Pares', eines.pares(persona)) +
      eines.llista('Germans', eines.germans(persona)) +
      eines.llista('Fills', eines.fills(persona)) +
      bloc('Cases on ha viscut', adrecesHtml(p.adreces ?? [])) +
      bloc('Fonts', p.fonts.length ? `<ul class="fonts">${fontsHtml(p.fonts.map((f) => sessio.font(f)))}</ul>` : '') +
      notesPlegades(p) +
      (sessio.editor ? historialHtml() + `<h3>Eliminar</h3><div class="accions"><button data-d="elimina" class="perill"${sessio.desant || persona === sessio.arrel ? ' disabled' : ''}>Elimina ${esc(nomDe(persona))}…</button></div>${persona === sessio.arrel ? '<p class="nota">És l’arrel de l’arbre: no es pot eliminar.</p>' : ''}` : '')
    );
  }

  // ── Adreces i notes (4.7) ───────────────────────────────────────────────
  function adrecesHtml(as: NonNullable<Tree['persones'][string]['adreces']>): string {
    if (!as.length) return '';
    return `<ul class="adreces">${as
      .map((a) => {
        const quan = periode(a.desDe ? gedcomACa(a.desDe) : '', a.finsA ? gedcomACa(a.finsA) : '');
        const cap = [a.lloc, a.carrer].filter((x): x is string => !!x).map(esc).join(' · ') || '<i>Lloc desconegut</i>';
        return `<li>${cap}${quan ? `<br><small>${esc(quan)}</small>` : ''}${a.nota ? `<p class="notes">${esc(a.nota)}</p>` : ''}</li>`;
      })
      .join('')}</ul>`;
  }
  /** 5.3: les notes són de recerca: plegades i al final, amb el nombre. */
  function notesPlegades(p: Tree['persones'][string]): string {
    const n = (p.notes ? 1 : 0) + (p.notesLlista?.length ?? 0);
    return n ? `<details class="recerca"><summary>Notes de recerca <small>${n}</small></summary>${notesHtml(p.notes, p.notesLlista ?? [])}</details>` : '';
  }
  function notesHtml(antiga: string, ns: NonNullable<Tree['persones'][string]['notesLlista']>): string {
    const totes = [...(antiga ? [{ text: antiga }] : []), ...ns] as { titol?: string; text: string }[];
    if (!totes.length) return '';
    if (totes.length === 1 && !totes[0].titol) return `<p class="notes">${textHtml(totes[0].text)}</p>`;
    return `<ul class="notesll">${totes.map((n) => `<li>${n.titol ? `<b>${esc(n.titol)}</b>` : ''}${n.text ? `<span class="notes">${textHtml(n.text)}</span>` : ''}</li>`).join('')}</ul>`;
  }

  // ── Persones compartides (3.5) ──────────────────────────────────────────
  function compartidaHtml(): string {
    const c = sessio.compartida(persona);
    if (!c) return '';
    const nom = nomDe(persona);
    const enllac = (arbre: string, id: string, text: string) =>
      accions.arbres?.pot(arbre) ? `<button data-d="altrearbre" data-arbre="${esc(arbre)}" data-id="${esc(id)}">${esc(text)}</button>` : '';
    const llista = c.altres
      .map((m) => `<li>També a l'arbre <b>${esc(sessio.nomArbre(m.arbre))}</b>${m.canonica ? ' <small>(fitxa principal)</small>' : ''} ${enllac(m.arbre, m.persona, 'Obre-la allà')}</li>`)
      .join('');
    const canon = c.canonica;
    const nota = !canon
      ? ''
      : c.aqui
        ? `<p class="nota">Aquesta és la fitxa principal de ${esc(nom)}: les dades i les fotos que canviïs aquí es veuen també ${c.altres.length > 1 ? 'als altres arbres' : `a l'arbre «${esc(sessio.nomArbre(c.altres[0].arbre))}»`}.</p>`
        : `<p class="nota">Les dades i les fotos de ${esc(nom)} són les de la seva fitxa principal, a l'arbre «${esc(sessio.nomArbre(canon.arbre))}», i s'editen allà. Els parents d'aquest arbre sí que es poden afegir aquí.</p>` +
          (sessio.editor && accions.arbres?.pot(canon.arbre) ? `<div class="accions">${enllac(canon.arbre, canon.persona, 'Edita-la allà').replace('<button ', '<button class="principal" ')}</div>` : '');
    return `<section class="compartida"><ul>${llista}</ul>${nota}</section>`;
  }

  const quan = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('ca', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  function canviHtml(c: OperacioHistorial['canvis'][number]): string {
    if (c.entitat === 'compartida') {
      const [, arbre] = c.id_entitat.split('/');
      if (c.camp === '(fila)' || (c.camp === 'eliminada' && !/^true$/i.test(c.valor_nou))) return arbre === sessio.arbre ? 'Enllaçada amb un altre arbre' : `Enllaçada amb l'arbre «${esc(sessio.nomArbre(arbre))}»`;
      if (c.camp === 'eliminada') return 'Enllaç amb un altre arbre desfet';
      return 'Enllaç entre arbres';
    }
    if (c.entitat === 'lloc') return `Lloc ${c.camp === '(fila)' ? 'nou' : ''} «${esc(c.id_entitat)}»`;
    if (c.entitat === 'adreca' || c.entitat === 'nota') {
      const que = c.entitat === 'adreca' ? 'Adreça' : 'Nota';
      if (c.camp === '(fila)') return `${que} afegida`;
      if (c.camp === 'eliminada') return /^true$/i.test(c.valor_nou) ? `${que} treta` : `${que} recuperada`;
    }
    if (c.entitat === 'foto') {
      if (c.camp === '(fila)') return 'Foto afegida';
      if (c.camp === 'miniatura') return 'Foto: miniatura retallada de nou';
      if (c.camp === 'eliminada') return /^true$/i.test(c.valor_nou) ? 'Foto treta' : 'Foto recuperada';
      if (c.camp === 'principal') return /^true$/i.test(c.valor_nou) ? 'Foto: passa a ser la principal' : 'Foto: deixa de ser la principal';
    }
    const qui =
      c.entitat === 'persona' ? (c.id_entitat === persona ? '' : `${nomDe(c.id_entitat)}: `)
      : c.entitat === 'unio' ? `${unioNom(c.id_entitat)}: ` : c.entitat === 'foto' ? 'Foto: ' : c.entitat === 'adreca' ? 'Adreça: ' : c.entitat === 'nota' ? 'Nota: ' : 'Filiació: ';
    if (c.camp === '(fila)') return esc(`${qui}${c.entitat === 'persona' ? 'persona creada' : c.entitat === 'unio' ? 'unió creada' : 'fill afegit'}`);
    const llegible = (x: string) =>
      c.camp.endsWith('data') || c.camp === 'des_de' || c.camp === 'fins_a' ? gedcomACa(x)
      : c.camp === 'difunt' || c.camp === 'eliminada' || c.camp === 'divorci' ? (/^true$/i.test(x) ? 'sí' : 'no')
      : c.camp === 'sexe' ? ({ M: 'home', F: 'dona' }[x] ?? 'desconegut')
      : c.camp.startsWith('parella') ? nomDe(x)
      : x.length > 80 ? `${x.slice(0, 80)}…` : x;
    const v = (x: string) => (x === '' ? '<i>buit</i>' : `«${esc(llegible(x))}»`);
    return `${esc(qui)}${CAMPS[c.camp] ?? esc(c.camp)}: ${v(c.valor_antic)} → ${v(c.valor_nou)}`;
  }
  function unioNom(id: string) {
    const altra = sessio.tree.unions[id]?.parella.find((x) => x !== persona);
    return altra ? `Unió amb ${nomDe(altra)}` : 'Unió';
  }
  function historialHtml(): string {
    const h = historial?.persona === persona ? historial : null;
    if (!h) return `<h3>Historial</h3><div class="accions"><button data-d="historial">Mostra els canvis</button></div>`;
    if (h.error) return `<h3>Historial</h3><p class="estat error">${esc(h.error)}</p><div class="accions"><button data-d="historial">Torna-ho a provar</button></div>`;
    if (!h.ops) return `<h3>Historial</h3><p class="nota">Carregant…</p>`;
    if (!h.ops.length) return `<h3>Historial</h3><p class="nota">Encara no s’ha canviat res d’aquesta persona.</p>`;
    return `<h3>Historial</h3><ol class="historial">${h.ops
      .map(
        (o) =>
          `<li class="${o.desfeta ? 'desfeta' : ''}"><p><b>${esc(o.usuari)}</b> <small>${esc(quan(o.data_hora))}${o.desfer ? ' · va desfer un canvi' : ''}${o.desfeta ? ' · desfet' : ''}</small></p>` +
          `<ul>${o.canvis.filter((c) => !(c.entitat === 'foto' && (c.camp === 'mini_v' || c.camp === 'retall'))).map((c) => `<li>${canviHtml(c)}</li>`).join('')}</ul>` +
          (o.desfeta ? '' : `<button data-d="desfes" data-op="${esc(o.op)}"${sessio.desant ? ' disabled' : ''}>${o.desfer ? 'Torna-ho a fer' : 'Desfés'}</button>`) +
          `</li>`,
      )
      .join('')}</ol>`;
  }

  // ── Afegir i eliminar (3.3) ─────────────────────────────────────────────
  function botonsAfegir(): string {
    const rs = relacionsPossibles(sessio.tree, persona);
    return `<div class="accions afegir" aria-label="Afegeix"><span>Afegeix:</span>${rs
      .map((r) => `<button data-d="afegeix" data-rel="${r.rel}"${r.motiu || sessio.desant ? ' disabled' : ''}${r.motiu ? ` title="${esc(r.motiu)}"` : ''}>${esc(NOM_RELACIO[r.rel])}</button>`)
      .join('')}</div>`;
  }
  const llistaNoms = (ids: string[], max = 8) => {
    const ns = ids.map(nomDe);
    return esc(ns.slice(0, max).join(', ') + (ns.length > max ? ` i ${ns.length - max} més` : ''));
  };
  function confirmacioEliminar(): string {
    const e = eliminant!;
    const a = analitzaEliminacio(sessio.tree, sessio.arrel, [e.persona], e.amb);
    if (a.error) return `<div class="estat error"><p>${esc(a.error)}</p></div><div class="accions"><button data-d="cancelaelimina">D’acord</button></div>`;
    const altres = (u: string) => sessio.tree.unions[u]?.parella.filter((x) => x !== e.persona) ?? [];
    const punts: string[] = [`<li><b>${esc(nomDe(e.persona))}</b> deixa de sortir a l’arbre. No s’esborra res: queda a la llista d’«Eliminades» i es pot recuperar.</li>`];
    for (const u of a.unionsUnMembre)
      punts.push(`<li>La unió amb ${esc(nomDe(u.membre))} es queda amb un sol membre (${esc(nomDe(u.membre))}) i els fills: ${llistaNoms(u.fills)}.</li>`);
    for (const u of a.unionsEliminades) {
      const o = altres(u.id);
      punts.push(`<li>S’elimina també la unió${o.length ? ` amb ${esc(o.map(nomDe).join(' i '))}` : ''}: ${esc(u.motiu)}.</li>`);
    }
    if (a.fillsSensePares.length) punts.push(`<li>Es queden sense pares: ${llistaNoms(a.fillsSensePares)}.</li>`);
    const desc = a.desconnectades.length
      ? `<div class="avisos"><b>${a.desconnectades.length === 1 ? 'Una persona quedaria desconnectada' : `${a.desconnectades.length} persones quedarien desconnectades`} de l’arrel</b><p>${llistaNoms(a.desconnectades, 12)}</p>` +
        `<p>Si no es connecten amb ningú més, deixen de veure’s al mapa i no es poden trobar amb el cercador.</p>` +
        `<label class="marca"><input type="checkbox" data-e="amb"${e.amb ? ' checked' : ''}> Elimina-les també (es recuperen juntes)</label></div>`
      : '';
    return `<div class="elimina" role="alertdialog" aria-label="Confirma l’eliminació"><h2>Eliminar ${esc(nomDe(e.persona))}?</h2><ul>${punts.join('')}</ul>${desc}` +
      `<div class="accions"><button data-d="confirmaelimina" class="perill"${sessio.desant ? ' disabled' : ''}>Elimina${a.persones.length > 1 ? ` (${a.persones.length} persones)` : ''}</button><button data-d="cancelaelimina">Cancel·la</button></div></div>`;
  }
  async function elimina() {
    if (!eliminant || sessio.desant) return;
    const qui = eliminant.persona;
    const a = analitzaEliminacio(sessio.tree, sessio.arrel, [qui], eliminant.amb);
    if (a.error) return;
    // Al mapa queda quiet un parent que es manté.
    const t = sessio.tree, idx = indexTree(t), fora = new Set(a.persones);
    const veins = [...(t.unions[idx.origen.get(qui) ?? '']?.parella ?? []), ...(idx.unionsDe.get(qui) ?? []).flatMap((u) => [...t.unions[u].parella, ...t.unions[u].fills])];
    accions.ancora(veins.find((v) => !fora.has(v)) ?? sessio.arrel);
    const nom = nomDe(qui);
    eliminant = null;
    estat = { persona: qui, tipus: 'desant', text: 'Eliminant…' };
    const p = sessio.desa(opsElimina(a));
    pinta();
    const r = await p;
    if (r.ok) {
      estat = null;
      accions.avis(`${nom} s’ha eliminat${a.persones.length > 1 ? ` (amb ${a.persones.length - 1} ${a.persones.length === 2 ? 'persona' : 'persones'} més)` : ''}. Es pot recuperar a «Eliminades».`, r.op);
    } else {
      estat = { persona: qui, tipus: 'error', text: r.missatge };
      if (persona !== qui) obre(qui);
    }
    pinta();
  }
  function comencaAfegir(rel: Relacio) {
    const t = sessio.tree, p = t.persones[persona];
    const ara = buit();
    // Propostes raonables que es poden canviar: el sexe i els cognoms que se’n deriven.
    const u = indexTree(t).origen.get(persona);
    const pares = u ? t.unions[u].parella.map((x) => t.persones[x]) : [];
    if (rel === 'pare') Object.assign(ara, { sexe: 'M', cognom1: p.cognom1 });
    if (rel === 'mare') Object.assign(ara, { sexe: 'F', cognom1: p.cognom2 });
    if (rel === 'germa') Object.assign(ara, { cognom1: pares.find((x) => x?.sexe === 'M')?.cognom1 ?? p.cognom1, cognom2: pares.find((x) => x?.sexe === 'F')?.cognom1 ?? p.cognom2 });
    const opcionsUnio = rel === 'fill' ? unionsPerFill(t, persona) : [];
    if (rel === 'fill') {
      // primer cognom del pare i segon de la mare (si no se sap el pare, el de la mare primer)
      const u0 = opcionsUnio[0]?.id;
      const ps = u0 ? t.unions[u0].parella.map((x) => t.persones[x]) : [p];
      const pare = ps.find((x) => x?.sexe === 'M'), mare = ps.find((x) => x?.sexe === 'F');
      Object.assign(ara, pare ? { cognom1: pare.cognom1, cognom2: mare?.cognom1 ?? '' } : { cognom1: mare?.cognom1 ?? p.cognom1 });
    }
    comencaEdicio({ persona, inicial: buit(), proposta: structuredClone(ara), ara, nous: [], afegeix: { rel, mode: 'nova', unio: opcionsUnio[0]?.id ?? null, tipusUnio: 'desconegut', cerca: '' } });
  }
  /** Les operacions del formulari: editar (3.2) o afegir un parent (3.3). */
  function prepara(e: Edicio): Preparat {
    if (!e.afegeix) return operacions(e.persona, e.inicial, e.ara, sessio.llocs, e.nous);
    const a = e.afegeix;
    const opc = { unio: a.unio, tipusUnio: a.rel === 'parella' ? a.tipusUnio : undefined, ordres: (u: string) => sessio.ordres(u) };
    if (a.mode === 'existent') {
      if (!a.existent) return { ops: [], errors: { existent: 'Tria una persona de la llista.' } };
      return { ops: opsAfegeix(sessio.tree, a.rel, e.persona, { existent: a.existent }, opc), errors: {} };
    }
    if (a.mode === 'altre') {
      const t = a.altreArbre ? altres.get(a.altreArbre) : undefined;
      const p = t && typeof t === 'object' && 'persones' in t && a.externa ? t.persones[a.externa] : undefined;
      if (!p) return { ops: [], errors: { existent: 'Tria una persona de la llista.' } };
      return { ops: opsAfegeix(sessio.tree, a.rel, e.persona, { externa: { arbre: a.altreArbre!, id: p.id, camps: campsCopia(p) } }, opc), errors: {} };
    }
    const pr = operacions('$p', e.inicial, e.ara, sessio.llocs, e.nous);
    const ed = pr.ops.find((o) => o.tipus === 'editaPersona') as { camps: CampsPersona } | undefined;
    const camps = ed?.camps ?? {};
    const errors = { ...pr.errors };
    if (!String(camps.noms ?? '').trim() && !String(camps.cognom1 ?? '').trim()) errors.noms = 'Escriu com a mínim el nom o el primer cognom.';
    // 4.7: les adreces i les notes de la persona nova van després de crear-la (persona «$p»).
    const llistes = pr.ops.filter((o) => o.tipus === 'creaAdreca' || o.tipus === 'creaNota');
    return { ops: [...pr.ops.filter((o) => o.tipus === 'creaLloc'), ...opsAfegeix(sessio.tree, a.rel, e.persona, { nova: camps }, opc), ...llistes], errors };
  }
  const anys = (id: string) => {
    const p = sessio.tree.persones[id];
    return p && (p.naixement.year || p.defuncio.year) ? `${p.naixement.year ?? '?'}–${p.defuncio.year ?? ''}` : '';
  };
  function trobats(q: string): string[] {
    const ws = pla(q).split(/\s+/).filter(Boolean);
    if (!ws.length) return [];
    return Object.values(sessio.tree.persones)
      .filter((p) => p.id !== persona)
      .filter((p) => ws.every((w) => pla(`${p.noms} ${p.cognom1} ${p.cognom2} ${p.naixement.year ?? ''}`).includes(w)))
      .slice(0, 8)
      .map((p) => p.id);
  }
  const htmlTrobats = (q: string) => {
    const ids = trobats(q);
    if (!q.trim()) return '<p class="nota">Escriu el nom, els cognoms o l’any de naixement.</p>';
    if (!ids.length) return '<p class="nota">No hi ha ningú amb aquest nom a l’arbre.</p>';
    return ids.map((id) => `<button type="button" data-d="tria" data-id="${esc(id)}">${esc(nomDe(id))} <small>${esc(anys(id))}</small></button>`).join('');
  };
  function formulariAfegeix(): string {
    const e = edicio!, a = e.afegeix!, v = e.ara;
    const de = nomDe(e.persona);
    const titol = { pare: `Afegeix el pare de ${de}`, mare: `Afegeix la mare de ${de}`, parella: `Afegeix una parella a ${de}`, fill: `Afegeix un fill o una filla a ${de}`, germa: `Afegeix un germà o una germana a ${de}` }[a.rel];
    const radio = (val: string, txt: string) => `<label><input type="radio" name="mode" data-a="mode" value="${val}"${a.mode === val ? ' checked' : ''}> ${txt}</label>`;
    const arbresAltres = accions.arbres?.altres() ?? [];
    let h = capForm(titol, 'edita afegeix') + `<div class="cosf"><div class="dalt"><div class="modes" role="radiogroup">${radio('nova', 'Persona nova')}${radio('existent', 'Ja és a l’arbre')}${arbresAltres.length ? radio('altre', 'És a un altre arbre') : ''}</div>`;
    if (a.rel === 'fill')
      h += `<label class="camp"><span>Amb qui</span><select data-a="unio">${unionsPerFill(sessio.tree, e.persona).map((u) => `<option value="${esc(u.id ?? '')}"${(u.id ?? null) === (a.unio ?? null) ? ' selected' : ''}>${esc(u.text)}</option>`).join('')}</select></label>`;
    if (a.rel === 'parella') h += tria('tipusUnio', 'Tipus d’unió', a.tipusUnio, [['matrimoni', 'Matrimoni'], ['parella', 'Parella'], ['desconegut', 'No se sap']]).replace('data-k=', 'data-a=');
    h += '</div>';
    if (a.mode === 'altre') h += formulariAltre(a, arbresAltres);
    else if (a.mode === 'existent') {
      h += a.existent
        ? `<p class="triada">Persona triada: <b>${esc(nomDe(a.existent))}</b> <small>${esc(anys(a.existent))}</small> <button type="button" data-d="treu">Canvia</button></p>`
        : `<label class="camp"><span>Cerca a l’arbre</span><input data-a="cerca" value="${esc(a.cerca)}" autocomplete="off" placeholder="Nom, cognoms o any"></label><div class="trobats">${htmlTrobats(a.cerca)}</div><p class="interp error" data-i="existent"></p>`;
    } else h += grupsPersona(v);
    return h + '</div>' + peuForm('Afegeix');
  }

  /** Mode «És a un altre arbre» (3.5): tria l'arbre i cerca-hi la persona. */
  function formulariAltre(a: Afegeix, arbresAltres: { id: string; nom: string }[]): string {
    if (!a.altreArbre || !arbresAltres.some((x) => x.id === a.altreArbre)) a.altreArbre = arbresAltres[0]?.id;
    const id = a.altreArbre!;
    let h = arbresAltres.length > 1
      ? `<label class="camp"><span>Arbre</span><select data-a="altreArbre">${arbresAltres.map((x) => `<option value="${esc(x.id)}"${x.id === id ? ' selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></label>`
      : `<p class="nota">Es busca a l’arbre <b>${esc(arbresAltres[0].nom)}</b>.</p>`;
    const t = altres.get(id);
    if (!t) {
      altres.set(id, 'carregant');
      accions.arbres!.persones(id).then(
        (tree) => (altres.set(id, tree), pinta()),
        (e) => (altres.set(id, { error: e instanceof Error ? e.message : 'No s’ha pogut obrir l’arbre.' }), pinta()),
      );
    }
    if (!t || t === 'carregant') return h + '<p class="nota">Obrint l’arbre…</p>';
    if ('error' in t) return h + `<p class="estat error">${esc(t.error)}</p>`;
    const nomA = (p: Tree['persones'][string]) => [p.noms || '?', p.cognom1, p.cognom2].filter(Boolean).join(' ');
    const anysA = (p: Tree['persones'][string]) => (p.naixement.year || p.defuncio.year ? `${p.naixement.year ?? '?'}–${p.defuncio.year ?? ''}` : '');
    if (a.externa && t.persones[a.externa]) {
      const p = t.persones[a.externa];
      return h + `<p class="triada">Persona triada: <b>${esc(nomA(p))}</b> <small>${esc(anysA(p))}</small> <button type="button" data-d="treualtre">Canvia</button></p>` +
        `<p class="nota">Es crearà en aquest arbre i quedarà enllaçada amb la de l’arbre «${esc(sessio.nomArbre(id))}», que serà la seva fitxa principal: les dades i les fotos s’editaran allà i es veuran a tots dos arbres.</p>`;
    }
    const ws = pla(a.cerca).split(/\s+/).filter(Boolean);
    const ps = ws.length ? Object.values(t.persones).filter((p) => ws.every((w) => pla(`${p.noms} ${p.cognom1} ${p.cognom2} ${p.naixement.year ?? ''}`).includes(w))).slice(0, 8) : [];
    const llista = !ws.length
      ? '<p class="nota">Escriu el nom, els cognoms o l’any de naixement.</p>'
      : !ps.length
        ? '<p class="nota">No hi ha ningú amb aquest nom en aquell arbre.</p>'
        : ps
            .map((p) => {
              const aqui = sessio.enllacada(id, p.id);
              return aqui && sessio.tree.persones[aqui]
                ? `<button type="button" data-d="tria" data-id="${esc(aqui)}" data-mode="existent">${esc(nomA(p))} <small>${esc(anysA(p))} · ja és en aquest arbre</small></button>`
                : `<button type="button" data-d="triaaltre" data-id="${esc(p.id)}">${esc(nomA(p))} <small>${esc(anysA(p))}</small></button>`;
            })
            .join('');
    return h + `<label class="camp"><span>Cerca a l’arbre «${esc(sessio.nomArbre(id))}»</span><input data-a="cerca" value="${esc(a.cerca)}" autocomplete="off" placeholder="Nom, cognoms o any"></label><div class="trobats">${llista}</div><p class="interp error" data-i="existent"></p>`;
  }

  // ── Formulari ───────────────────────────────────────────────────────────
  const camp = (k: string, etiqueta: string, valor: string, extra = '') =>
    `<label class="camp"><span>${etiqueta}</span><input data-k="${k}" value="${esc(valor)}" autocomplete="off" ${extra}></label>`;
  const campData = (k: string, etiqueta: string, valor: string) =>
    `<label class="camp"><span>${etiqueta}</span><input data-k="${k}" data-data value="${esc(valor)}" autocomplete="off" autocapitalize="off" placeholder="p. ex. cap a 1900"></label><p class="interp" data-i="${k}"></p>`;
  const campLloc = (k: string, etiqueta: string, valor: string) =>
    `<div class="camp lloc"><label><span>${etiqueta}</span><input data-k="${k}" data-lloc value="${esc(valor)}" autocomplete="off" role="combobox" aria-expanded="false" placeholder="Escriu per cercar"></label><div class="opcions" data-o="${k}" hidden></div><p class="interp" data-i="${k}"></p></div>`;
  const area = (k: string, etiqueta: string, valor: string, files = 3) =>
    `<label class="camp"><span>${etiqueta}</span><textarea data-k="${k}" rows="${files}">${esc(valor)}</textarea></label>`;
  const tria = (k: string, etiqueta: string, valor: string, ops: [string, string][]) =>
    `<label class="camp"><span>${etiqueta}</span><select data-k="${k}">${ops.map(([v, t]) => `<option value="${v}"${v === valor ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const marca = (k: string, etiqueta: string, v: boolean) => `<label class="marca"><input type="checkbox" data-k="${k}"${v ? ' checked' : ''}> ${etiqueta}</label>`;

  // 4.2: la finestra d'edició gran. Capçalera amb el títol i ×, cos amb els grups de camps i peu amb els botons.
  const capForm = (titol: string, classe = 'edita') =>
    `<form class="${classe}" novalidate><div class="capf"><h2 id="editor-titol">${esc(titol)}</h2><button type="button" class="tancaf" data-d="tancaf" aria-label="Tanca" title="Tanca (Esc)">×</button></div>`;
  const peuForm = (boto: string) =>
    `<div class="peu"><div class="resum" aria-live="polite"></div><div class="accions"><button type="submit" class="principal" title="Ctrl+Retorn">${boto}</button><button type="button" data-d="cancela">Cancel·la</button><small class="dreceres">Ctrl+Retorn desa · Esc tanca</small></div></div></form>`;
  const grup = (titol: string, html: string, classe = '') => `<fieldset class="grup ${classe}"><legend>${titol}</legend>${html}</fieldset>`;
  /** 4.7: una targeta d'adreça (la buida del final, per afegir-ne una de nova). Les tretes no es pinten. */
  const targetaAdreca = (a: ValorsAdreca, i: number) => {
    if (a.treta) return '';
    const k = (c: string) => `adr.${i}.${c}`;
    const nova = !a.id && !(a.lloc || a.carrer || a.des_de || a.fins_a || a.nota);
    return `<div class="targeta${nova ? ' nova' : ''}" data-t="adr.${i}"><span class="num">${nova ? 'Afegeix una casa' : 'Casa'}</span>` +
      (nova ? '' : `<button type="button" class="treu" data-d="treutargeta" data-t="adr.${i}" aria-label="Treu aquesta adreça" title="Treu aquesta adreça">×</button>`) +
      `<div class="tres"><div>${campLloc(k('lloc'), 'Lloc', a.lloc)}</div><div>${campData(k('des_de'), 'Des de', a.des_de)}</div><div>${campData(k('fins_a'), 'Fins a', a.fins_a)}</div></div>` +
      `<div class="parell">${camp(k('carrer'), 'Carrer i número <small>(opcional)</small>', a.carrer, 'placeholder="p. ex. c/ Major, 3"')}${camp(k('nota'), 'Nota', a.nota, 'placeholder="p. ex. la casa dels avis"')}</div></div>`;
  };
  /** 4.7: una targeta de nota (la d'abans, si n'hi ha, és la primera; la buida del final, per afegir-ne una). */
  const targetaNota = (n: ValorsNota, i: number) => {
    if (n.treta) return '';
    const k = (c: string) => `nota.${i}.${c}`;
    const nova = !n.id && !(n.titol || n.text);
    return `<div class="targeta${nova ? ' nova' : ''}" data-t="nota.${i}"><span class="num">${nova ? 'Afegeix una nota' : n.id === NOTA_ANTIGA ? 'Nota de la fitxa' : 'Nota'}</span>` +
      (nova ? '' : `<button type="button" class="treu" data-d="treutargeta" data-t="nota.${i}" aria-label="Treu aquesta nota" title="Treu aquesta nota">×</button>`) +
      camp(k('titol'), 'Títol <small>(opcional)</small>', n.titol) + area(k('text'), 'Text', n.text, 3) +
      (n.id === NOTA_ANTIGA ? `<p class="interp">Si la canvies, passarà a la llista de notes.</p>` : '') + `</div>`;
  };
  /** Els camps d'una persona, agrupats: Nom i sexe · Naixement · Defunció · Vida · Biografia · Cases · Notes de recerca · Fonts. */
  const grupsPersona = (v: Valors) =>
    `<div class="grups persona">` +
    grup('Nom i sexe', camp('noms', 'Noms', v.noms) + `<p class="interp error" data-i="noms"></p>` + `<div class="parell">${camp('cognom1', 'Primer cognom', v.cognom1)}${camp('cognom2', 'Segon cognom', v.cognom2)}</div>` +
      tria('sexe', 'Sexe', v.sexe, [['M', 'Home'], ['F', 'Dona'], ['U', 'Desconegut']]), 'g-nom') +
    grup('Naixement', campData('naix_data', 'Data', v.naix_data) + campLloc('naix_lloc', 'Lloc', v.naix_lloc), 'g-naix') +
    grup('Defunció', marca('difunt', 'És difunt', v.difunt) + campData('mort_data', 'Data', v.mort_data) + campLloc('mort_lloc', 'Lloc', v.mort_lloc) +
      camp('mort_causa', 'Causa de la mort', v.mort_causa, 'placeholder="p. ex. pulmonia, accident"'), 'g-mort') +
    grup('Vida', camp('professio', 'Professió', v.professio, 'placeholder="p. ex. pagès; teixidor"') + `<p class="interp">Si en va tenir diverses, separa-les amb «;».</p>`, 'g-vida') +
    grup('Biografia', `<label class="camp"><textarea data-k="biografia" rows="7" aria-label="Biografia" placeholder="La seva vida, explicada: d’on era, què feia, anècdotes…">${esc(v.biografia)}</textarea></label><p class="interp">Les pistes i els dubtes van a «Notes de recerca».</p>`, 'ample g-bio') +
    grup('Cases on ha viscut', `<div class="llista" data-llista="adr">${v.adreces.map((a, i) => targetaAdreca(a, i)).join('')}</div>`, 'ample g-adreces') +
    grup('Notes de recerca', `<div class="llista" data-llista="nota">${v.notesLl.map((n, i) => targetaNota(n, i)).join('')}</div>`, 'ample g-notesll') +
    grup('Fonts i revisió', `<div class="parell">${area('fonts', 'Fonts (una per línia)', v.fonts, 3)}<div class="revisio">${marca('marcaRevisar', 'Marcada «per revisar»', v.marcaRevisar)}${area('revisar', 'Motius (un per línia)', v.revisar, 1)}</div></div>`, 'ample g-notes') +
    `</div>`;

  function formulari(): string {
    if (edicio!.afegeix) return formulariAfegeix();
    const v = edicio!.ara;
    if (edicio!.unio) {
      const u = v.unions.find((x) => x.id === edicio!.unio);
      if (!u) return capForm('Unió') + '<div class="cosf"><p class="nota">Aquesta unió ja no hi és.</p></div>' + peuForm('Desa');
      const altra = sessio.tree.unions[u.id]?.parella.find((x) => x !== persona);
      return (
        capForm(`Unió de ${nomDe(persona)} i ${altra ? nomDe(altra) : 'parella desconeguda'}`, 'edita unioform') +
        `<div class="cosf"><div class="grups">` +
        grup('Unió', tria(`${u.id}.tipus`, 'Tipus', u.tipus, [['matrimoni', 'Matrimoni'], ['parella', 'Parella'], ['desconegut', 'No se sap']]) + campData(`${u.id}.data`, 'Data', u.data) + campLloc(`${u.id}.lloc`, 'Lloc', u.lloc)) +
        grup('Divorci', marca(`${u.id}.divorci`, 'Es van divorciar', u.divorci) + campData(`${u.id}.div_data`, 'Data del divorci', u.div_data) + campLloc(`${u.id}.div_lloc`, 'Lloc del divorci', u.div_lloc)) +
        grup('Notes', area(`${u.id}.notes`, 'Notes de la unió', u.notes, 4), 'ample') +
        `</div></div>` + peuForm('Desa')
      );
    }
    return capForm(`Edita ${nomDe(persona)}`) + `<div class="cosf">${grupsPersona(v)}</div>` + peuForm('Desa');
  }

  // Lectura i escriptura d'un camp dels valors del formulari (els de les unions: «U3.data»).
  function desti(v: Valors, k: string): [Record<string, unknown>, string] {
    const [a, b, c] = k.split('.');
    if (c && (a === 'adr' || a === 'nota')) return [(a === 'adr' ? v.adreces : v.notesLl)[Number(b)] as unknown as Record<string, unknown>, c];
    return b ? [v.unions.find((u) => u.id === a) as unknown as Record<string, unknown>, b] : [v as unknown as Record<string, unknown>, a];
  }
  const llegeixCamp = (v: Valors, k: string) => {
    const [o, c] = desti(v, k);
    return (o?.[c] as string) ?? '';
  };
  function posaCamp(v: Valors, k: string, x: string | boolean) {
    const [o, c] = desti(v, k);
    if (o) o[c] = x;
  }

  /**
   * 4.7: s'ha escrit en una targeta. Si era la buida del final, deixa de ser «nova» (títol, ×) i se n'afegeix una
   * altra de buida a sota, sense repintar el formulari (el focus es queda on és).
   */
  function targetaNova(i: HTMLInputElement) {
    if (!edicio) return;
    const t = i.closest<HTMLElement>('.targeta');
    const [ll, n] = (t?.dataset.t ?? '').split('.');
    if (t?.classList.contains('nova')) {
      t.classList.remove('nova');
      t.querySelector('.num')!.textContent = ll === 'adr' ? 'Casa' : 'Nota';
      t.querySelector('.num')!.insertAdjacentHTML('afterend', `<button type="button" class="treu" data-d="treutargeta" data-t="${ll}.${n}" aria-label="Treu-la" title="Treu-la">×</button>`);
    }
    const abans = { adr: edicio.ara.adreces.length, nota: edicio.ara.notesLl.length };
    completaBuides(edicio.ara);
    const llista = q(`[data-llista="${ll}"]`);
    if (ll === 'adr' && edicio.ara.adreces.length > abans.adr) llista?.insertAdjacentHTML('beforeend', targetaAdreca(edicio.ara.adreces.at(-1)!, edicio.ara.adreces.length - 1));
    if (ll === 'nota' && edicio.ara.notesLl.length > abans.nota) llista?.insertAdjacentHTML('beforeend', targetaNota(edicio.ara.notesLl.at(-1)!, edicio.ara.notesLl.length - 1));
  }

  /** Mentre s'edita, el formulari és a la finestra gran; si no, la fitxa és al panell. */
  const arrel = (): HTMLElement | null => (edicio ? caixa() : el);
  const q = <T extends HTMLElement>(s: string) => arrel()?.querySelector(s) as T | null;
  const llocsTots = () => [...sessio.llocs, ...edicio!.nous.map((n) => ({ nom: nomLlocNou(n), nomLocal: n.nomLocal, ambit: n.ambit, pais: n.pais }))];

  let assaigT = 0;
  /** Interpretacions sota cada camp, errors, avisos i estat del botó «Desa». */
  function revisa() {
    const el = arrel();
    if (!edicio || !el) return;
    const prep = prepara(edicio);
    for (const k of ['noms', 'existent']) {
      const i = q(`[data-i="${k}"]`);
      if (i) i.textContent = prep.errors[k] && (k === 'existent' || edicio.ara.cognom1 !== edicio.inicial.cognom1 || edicio.ara.noms !== edicio.inicial.noms || edicio.error) ? prep.errors[k] : '';
    }
    el.querySelectorAll<HTMLInputElement>('input[data-data]').forEach((inp) => {
      const k = inp.dataset.k!, i = q(`[data-i="${k}"]`)!;
      const r = parseDataCa(inp.value);
      const canviat = inp.value.trim() !== llegeixCamp(edicio!.inicial, k).trim();
      i.classList.toggle('error', canviat && !r.ok);
      if (!inp.value.trim()) i.textContent = canviat ? 'S’esborrarà la data.' : '';
      else if (r.ok) i.innerHTML = `Entès: <b>${esc(r.text)}</b> (${precisioCa(r.gedcom)}) · al full: <code>${esc(r.gedcom)}</code>`;
      else i.textContent = canviat ? r.error : 'Data tal com és al full (no la toco si no la canvies).';
    });
    el.querySelectorAll<HTMLInputElement>('input[data-lloc]').forEach((inp) => {
      const k = inp.dataset.k!, i = q(`[data-i="${k}"]`)!;
      const nou = edicio!.nous.some((n) => nomLlocNou(n) === inp.value.trim());
      i.classList.toggle('error', !!prep.errors[k]);
      i.textContent = prep.errors[k] ?? (nou ? 'Lloc nou: es crearà en desar.' : '');
    });
    const resum = q('.resum')!;
    const boto = q<HTMLButtonElement>('button[type=submit]')!;
    const nErr = Object.keys(prep.errors).length;
    boto.disabled = !!nErr || !prep.ops.length || sessio.desant;
    const missatges = (extra: string) => {
      resum.innerHTML =
        (edicio!.error ? `<p class="estat error">${esc(edicio!.error)}</p>` : '') +
        (edicio!.avisaSortida && brut() ? '<p class="estat error">Tens canvis sense desar: prem «Desa», o torna a prémer Esc o «Cancel·la» per sortir sense desar-los.</p>' : '') +
        (nErr ? `<p class="estat error">${prep.errors.noms && nErr === 1 ? esc(prep.errors.noms) : prep.errors.existent ? esc(prep.errors.existent) : `Hi ha ${nErr === 1 ? 'un camp' : `${nErr} camps`} per corregir.`}</p>` : !prep.ops.length ? '<p class="nota">No has canviat res.</p>' : '') +
        extra;
    };
    missatges('');
    clearTimeout(assaigT);
    if (nErr || !prep.ops.length) return;
    assaigT = window.setTimeout(() => {
      if (!edicio || !resum.isConnected) return;
      const a = sessio.assaja(prep.ops);
      if (a.error) {
        boto.disabled = true;
        missatges(a.error === edicio.error ? '' : `<p class="estat error">${esc(a.error)}</p>`);
      } else if (a.avisos.length) missatges(`<div class="avisos"><b>Revisa-ho (es pot desar igualment)</b><ul>${a.avisos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`);
    }, 250);
  }

  // ── Llocs: autocompletat i lloc nou ─────────────────────────────────────
  function opcionsLloc(inp: HTMLInputElement) {
    const k = inp.dataset.k!, o = q(`[data-o="${k}"]`)!;
    const text = inp.value.trim();
    const trobats = cercaLlocs(llocsTots(), text);
    const exacte = llocsTots().some((l) => l.nom === text);
    o.innerHTML =
      trobats.map((l) => `<button type="button" data-d="lloc" data-k="${k}" data-v="${esc(l.nom)}">${esc(l.nom)}</button>`).join('') +
      (text && !exacte ? `<button type="button" class="nou" data-d="nou" data-k="${k}">+ Crea el lloc «${esc(text)}»</button>` : '');
    o.hidden = !o.innerHTML || (exacte && trobats.length <= 1);
    inp.setAttribute('aria-expanded', String(!o.hidden));
  }
  function tancaOpcions(k: string) {
    const o = q(`[data-o="${k}"]`);
    if (o && !o.querySelector('.nouform')) o.hidden = true;
  }
  function formLlocNou(k: string) {
    const o = q(`[data-o="${k}"]`)!;
    const text = q<HTMLInputElement>(`input[data-k="${k}"]`)!.value.trim();
    const ordena = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'ca'));
    const ambits = ordena(sessio.llocs.map((l) => l.ambit));
    const paisos = ordena(['Espanya', 'França', 'Andorra', 'Itàlia', 'Portugal', 'Alemanya', 'Argentina', 'Cuba', 'Mèxic', ...sessio.llocs.map((l) => l.pais)]);
    const m = parteixLloc(text, paisos);
    o.innerHTML =
      `<div class="nouform"><label class="camp"><span>Nom del lloc (forma local)</span><input data-nl="nom" value="${esc(m.nomLocal)}" autocomplete="off"></label>` +
      `<label class="camp"><span>Comarca o província <small>(opcional)</small></span><input data-nl="ambit" value="${esc(m.ambit)}" list="ambits" autocomplete="off"></label>` +
      `<label class="camp"><span>País <small>(opcional, per als de fora)</small></span><input data-nl="pais" value="${esc(m.pais ?? '')}" list="paisos" autocomplete="off"></label>` +
      `<datalist id="ambits">${ambits.map((a) => `<option value="${esc(a)}">`).join('')}</datalist><datalist id="paisos">${paisos.map((a) => `<option value="${esc(a)}">`).join('')}</datalist>` +
      `<p class="interp" data-nl="previ"></p><p class="interp error" data-nl="error"></p>` +
      `<div class="accions"><button type="button" data-d="afegeixlloc" data-k="${k}" class="principal">Afegeix</button><button type="button" data-d="cancelalloc" data-k="${k}">Cancel·la</button></div></div>`;
    o.hidden = false;
    previLloc(o);
    o.querySelector<HTMLInputElement>('[data-nl=nom]')!.focus();
  }
  /** Com quedarà el nom del lloc nou. */
  function previLloc(o: HTMLElement) {
    const v = (x: string) => o.querySelector<HTMLInputElement>(`[data-nl=${x}]`)!.value.trim();
    o.querySelector('[data-nl=previ]')!.textContent = v('nom') ? `Es desarà com a «${nomLlocNou({ nomLocal: v('nom'), ambit: v('ambit'), pais: v('pais') })}».` : '';
  }
  function posaLloc(k: string, nom: string) {
    const inp = q<HTMLInputElement>(`input[data-k="${k}"]`)!;
    inp.value = nom;
    posaCamp(edicio!.ara, k, nom);
    const o = q(`[data-o="${k}"]`)!;
    o.innerHTML = '';
    o.hidden = true;
    revisa();
  }
  function afegeixLloc(k: string) {
    const o = q(`[data-o="${k}"]`)!;
    const nomLocal = o.querySelector<HTMLInputElement>('[data-nl=nom]')!.value.trim();
    const ambit = o.querySelector<HTMLInputElement>('[data-nl=ambit]')!.value.trim();
    const pais = o.querySelector<HTMLInputElement>('[data-nl=pais]')!.value.trim();
    const error = !nomLocal ? 'Cal com a mínim el nom del lloc.' : /[;(),]/.test(nomLocal) || /[;(),]/.test(ambit + pais) ? 'Sense «;», comes ni parèntesis: la comarca o província i el país van als seus camps.' : '';
    if (error) {
      o.querySelector('[data-nl=error]')!.textContent = error;
      return;
    }
    const n: LlocNou = { nomLocal, ambit, ...(pais ? { pais } : {}) };
    const nom = nomLlocNou(n);
    const ja = llocExacte(llocsTots(), nom);
    if (!ja) edicio!.nous.push(n);
    posaLloc(k, ja?.nom ?? nom);
  }

  // ── Accions ─────────────────────────────────────────────────────────────
  // ── Finestra d'edició gran (4.2) ────────────────────────────────────────
  // Una capa a tota la pantalla amb una caixa centrada (pantalla sencera al mòbil). Hi van «Edita les dades»,
  // totes les persones noves d'«Afegeix» i «Edita la unió». La fitxa del panell queda a sota, sense canvis.
  let capa: HTMLDivElement | null = null;
  let focusAbans: Element | null = null;
  function caixa(): HTMLDivElement {
    if (capa) return capa.firstElementChild as HTMLDivElement;
    capa = document.createElement('div');
    capa.id = 'editor';
    capa.hidden = true;
    capa.innerHTML = '<div class="caixa" role="dialog" aria-modal="true" aria-labelledby="editor-titol"></div>';
    document.body.append(capa);
    const c = capa.firstElementChild as HTMLDivElement;
    enllaca(c);
    // Tocar fora de la caixa és com prémer Esc.
    capa.addEventListener('pointerdown', (ev) => ev.target === capa && (ev.preventDefault(), surt()));
    // Esc i Ctrl+Retorn, encara que el focus no sigui dins de la caixa (captura: abans que el visor tanqui el panell).
    document.addEventListener(
      'keydown',
      (ev) => {
        if (!edicio || capa!.hidden) return;
        if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
          ev.preventDefault();
          ev.stopPropagation();
          // El valor del camp on s'escriu potser encara no ha arribat (IME): es llegeix abans de desar.
          (document.activeElement as HTMLElement | null)?.dispatchEvent(new Event('input', { bubbles: true }));
          return desa();
        }
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopPropagation();
        // Primer es tanca el desplegable de llocs o el formulari d'un lloc nou, si n'hi ha un d'obert.
        const obert = [...c.querySelectorAll<HTMLElement>('.lloc .opcions')].find((o) => !o.hidden);
        if (obert) {
          if (obert.querySelector('.nouform')) (obert.innerHTML = ''), (obert.hidden = true), c.querySelector<HTMLInputElement>(`input[data-k="${obert.dataset.o}"]`)?.focus();
          else tancaOpcions(obert.dataset.o!);
          return;
        }
        surt();
      },
      true,
    );
    return c;
  }
  /** Esc, × o tocar fora: si hi ha canvis, primer avisa; la segona vegada surt sense desar. */
  function surt() {
    if (!edicio) return;
    if (brut() && !edicio.avisaSortida) {
      edicio.avisaSortida = true;
      revisa();
      q('.resum')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    plegaEdicio();
    pinta();
  }
  function pinta() {
    if (edicio) {
      const c = caixa();
      const obrint = capa!.hidden;
      c.innerHTML = formulari();
      capa!.hidden = false;
      document.body.classList.add('ambeditor');
      revisa();
      if (obrint) {
        focusAbans = document.activeElement;
        c.querySelector<HTMLElement>('.cosf')?.scrollTo({ top: 0 });
        c.querySelector<HTMLElement>('input[data-k]:not([type=checkbox]), select[data-k], input[data-a]')?.focus({ preventScroll: true });
      }
    } else if (capa && !capa.hidden) {
      capa.hidden = true;
      capa.firstElementChild!.innerHTML = '';
      document.body.classList.remove('ambeditor');
      if (focusAbans instanceof HTMLElement && focusAbans.isConnected) focusAbans.focus({ preventScroll: true });
    }
    if (!el?.isConnected) return;
    el.innerHTML = lectura();
  }
  function comencaEdicio(e?: Edicio) {
    const v = valors(persona);
    edicio = e ?? { persona, inicial: v, ara: structuredClone(v), nous: [] };
    estat = null;
    pinta();
  }
  /** Focus al camp que es vol omplir; «adr» i «nota», a la targeta buida del final. */
  function vesA(camp: string) {
    const c = camp === 'adr' ? q<HTMLInputElement>('[data-llista=adr] .targeta.nova input') : camp === 'nota' ? q<HTMLInputElement>('[data-llista=nota] .targeta.nova input') : q<HTMLInputElement>(`[data-k="${camp}"]`);
    if (!c) return;
    c.focus({ preventScroll: true });
    if (c instanceof HTMLTextAreaElement) {
      // a les fonts, una per línia: a punt per enganxar-ne una altra
      if (c.value.trim() && !c.value.endsWith('\n')) c.value += '\n';
      c.setSelectionRange(c.value.length, c.value.length);
    }
    (c.closest('.targeta') ?? c.closest('.grup') ?? c).scrollIntoView({ block: 'center' });
  }
  function comencaUnio(u: string) {
    const v = valors(persona);
    if (!v.unions.some((x) => x.id === u)) return;
    comencaEdicio({ persona, inicial: v, ara: structuredClone(v), nous: [], unio: u });
  }
  function plegaEdicio() {
    edicio = null;
    // Ja no s'edita: sense això, el canvi optimista de «Desa» no refeia la capçalera del panell.
    document.body.classList.remove('ambeditor');
  }

  async function desa() {
    if (!edicio || sessio.desant) return;
    const e = edicio;
    const prep = prepara(e);
    if (Object.keys(prep.errors).length || !prep.ops.length) return revisa();
    const a = e.afegeix;
    const externa = a?.mode === 'altre' ? (altres.get(a.altreArbre!) as Tree | undefined)?.persones?.[a.externa!] : undefined;
    const nomNou = a ? (a.mode === 'existent' ? nomDe(a.existent!) : externa ? [externa.noms || '?', externa.cognom1].filter(Boolean).join(' ') : [e.ara.noms || '?', e.ara.cognom1].filter(Boolean).join(' ')) : '';
    if (a) accions.ancora(e.persona);
    estat = { persona: e.persona, tipus: 'desant', text: a ? 'Afegint…' : 'Desant al full…' };
    plegaEdicio();
    const p = sessio.desa(prep.ops); // el canvi es veu a l'instant
    pinta();
    el?.closest('#panelcos')?.scrollTo({ top: 0 });
    const r = await p;
    if (r.ok) {
      const nou = a ? (a.mode === 'existent' ? a.existent : r.ids?.p) : undefined;
      const que = a
        ? `${nomNou} ${a.mode === 'existent' ? 'ara consta' : 's’ha afegit'} com a ${({ pare: 'pare', mare: 'mare', parella: 'parella', fill: 'fill o filla', germa: 'germà o germana' })[a.rel]} de ${nomDe(e.persona)}${a.mode === 'altre' ? `, enllaçada amb l’arbre «${sessio.nomArbre(a.altreArbre!)}»` : ''}.`
        : '';
      estat = { persona: e.persona, tipus: 'fet', text: a ? que : r.op ? 'Desat al full.' : 'Al full ja era així: no hi havia res a canviar.', op: r.op || undefined, avisos: r.avisos, obre: nou };
      if (historial?.persona === e.persona) historial = null;
      pinta();
      // Amb la fitxa gran a sobre, el missatge del panell no es veu.
      if (document.body.classList.contains('ambfitxagran')) accions.avis([estat.text, ...(r.avisos ?? [])].join(' '), r.op || undefined);
    } else if (!edicio) {
      // Marxa enrere: es torna al formulari amb el que s'havia escrit.
      estat = { persona: e.persona, tipus: 'error', text: r.missatge };
      if (persona !== e.persona) obre(e.persona);
      if (persona === e.persona) comencaEdicio({ ...e, error: r.missatge, avisaSortida: false });
    } else {
      edicio.error = r.missatge;
      revisa();
    }
  }

  /** `refent`: el botó era «Torna-ho a fer», és a dir, es desfà un «desfer». */
  async function desfes(op: string, refent: boolean) {
    if (sessio.desant) return;
    const qui = persona;
    accions.ancora(qui);
    estat = { persona: qui, tipus: 'desant', text: refent ? 'Tornant-ho a fer…' : 'Desfent…' };
    const p = sessio.desfes(op);
    pinta();
    const r: Resultat = await p;
    estat = r.ok
      ? { persona: qui, tipus: 'fet', text: `${refent ? 'Refet' : 'Desfet'}.`, desfet: !refent, op: r.op || undefined, avisos: r.avisos }
      : { persona: qui, tipus: 'error', text: r.missatge };
    if (r.ok && historial?.persona === qui) carregaHistorial();
    else pinta();
    el?.closest('#panelcos')?.scrollTo({ top: 0 });
  }

  async function carregaHistorial() {
    const qui = persona;
    historial = { persona: qui };
    pinta();
    try {
      historial = { persona: qui, ops: await sessio.historial(qui) };
    } catch (err) {
      historial = { persona: qui, error: err instanceof Error && !/fetch|HTTP|network/i.test(err.message) ? err.message : 'No s’ha pogut carregar l’historial (connexió).' };
    }
    if (persona === qui && !edicio) pinta();
  }

  function enllaca(c: HTMLElement) {
    c.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-d]');
      if (!b) return;
      const d = b.dataset.d, k = b.dataset.k!;
      if (d === 'edita') comencaEdicio();
      if (d === 'editaunio') comencaUnio(b.dataset.u!);
      if (d === 'tancaf') surt();
      if (d === 'treutargeta' && edicio) {
        const [ll, i] = b.dataset.t!.split('.');
        const x = (ll === 'adr' ? edicio.ara.adreces : edicio.ara.notesLl)[Number(i)];
        if (x) {
          // una de nova es pot treure del tot; una que ja existeix es marca i s'elimina en desar (es pot desfer)
          x.treta = true;
          completaBuides(edicio.ara);
          const cos = q<HTMLElement>('.cosf'), top = cos?.scrollTop ?? 0;
          pinta();
          q<HTMLElement>('.cosf')?.scrollTo({ top });
        }
      }
      if (d === 'afegeix') comencaAfegir(b.dataset.rel as Relacio);
      if (d === 'elimina') ((eliminant = { persona, amb: true }), (estat = null), pinta(), el?.closest('#panelcos')?.scrollTo({ top: 0 }));
      if (d === 'cancelaelimina') ((eliminant = null), pinta());
      if (d === 'confirmaelimina') elimina();
      if (d === 'obre') obre(b.dataset.id!);
      if (d === 'tria' && edicio?.afegeix) {
        if (b.dataset.mode === 'existent') edicio.afegeix.mode = 'existent';
        edicio.afegeix.existent = b.dataset.id;
        edicio.error = undefined;
        pinta();
      }
      if (d === 'triaaltre' && edicio?.afegeix) ((edicio.afegeix.externa = b.dataset.id), (edicio.error = undefined), pinta());
      if (d === 'treualtre' && edicio?.afegeix) ((edicio.afegeix.externa = undefined), pinta(), q<HTMLInputElement>('input[data-a=cerca]')?.focus());
      if (d === 'altrearbre') accions.arbres?.obre(b.dataset.arbre!, b.dataset.id!);
      if (d === 'treu' && edicio?.afegeix) ((edicio.afegeix.existent = undefined), pinta(), q<HTMLInputElement>('input[data-a=cerca]')?.focus());
      if (d === 'cancela') (plegaEdicio(), pinta());
      if (d === 'historial') carregaHistorial();
      if (d === 'desfes') desfes(b.dataset.op!, b.textContent === 'Torna-ho a fer');
      if (d === 'lloc') posaLloc(k, b.dataset.v!);
      if (d === 'nou') formLlocNou(k);
      if (d === 'afegeixlloc') afegeixLloc(k);
      if (d === 'cancelalloc') {
        q(`[data-o="${k}"]`)!.innerHTML = '';
        q(`[data-o="${k}"]`)!.hidden = true;
      }
    });
    const escrit = (ev: Event) => {
      const i = ev.target as HTMLInputElement;
      if (i.dataset.e === 'amb' && eliminant) return ((eliminant.amb = i.checked), pinta());
      if (edicio?.afegeix && i.dataset.a) {
        const a = edicio.afegeix;
        if (i.dataset.a === 'cerca') {
          // el «change» arriba en perdre el focus, quan el formulari potser ja s'està repintant
          if (ev.type === 'change') return;
          a.cerca = i.value;
          if (a.mode === 'altre') {
            const fi = i.selectionStart;
            pinta();
            const n = q<HTMLInputElement>('input[data-a=cerca]');
            n?.focus();
            n?.setSelectionRange(fi, fi);
            return;
          }
          q('.trobats')!.innerHTML = htmlTrobats(i.value);
          return revisa();
        }
        if (ev.type !== 'change') return;
        if (i.dataset.a === 'mode') a.mode = i.value as Afegeix['mode'];
        if (i.dataset.a === 'unio') a.unio = i.value || null;
        if (i.dataset.a === 'tipusUnio') a.tipusUnio = i.value;
        if (i.dataset.a === 'altreArbre') ((a.altreArbre = i.value), (a.externa = undefined));
        edicio.error = undefined;
        pinta();
        if (i.dataset.a === 'mode') q<HTMLInputElement>(a.mode !== 'nova' ? 'input[data-a=cerca]' : 'input[data-k=noms]')?.focus();
        return;
      }
      if (i.dataset?.nl) return previLloc(i.closest<HTMLElement>('.nouform')!);
      if (!edicio || !i.dataset.k) return;
      // Els camps de text ja avisen amb «input». El «change» que fan en perdre el focus repintaria les opcions
      // just entre prémer i deixar anar un botó, i el clic es perdria.
      if (ev.type === 'change' && i.type !== 'checkbox' && i.tagName !== 'SELECT') return;
      posaCamp(edicio.ara, i.dataset.k, i.type === 'checkbox' ? i.checked : i.value);
      edicio.error = undefined;
      if (/^(adr|nota)\./.test(i.dataset.k)) targetaNova(i);
      // Escriure una data o un lloc de defunció marca la persona com a difunta.
      if ((i.dataset.k === 'mort_data' || i.dataset.k === 'mort_lloc') && i.value.trim() && !edicio.ara.difunt) {
        edicio.ara.difunt = true;
        q<HTMLInputElement>('input[data-k=difunt]')!.checked = true;
      }
      // I la causa de la mort, també.
      if (i.dataset.k === 'mort_causa' && i.value.trim() && !edicio.ara.difunt) {
        edicio.ara.difunt = true;
        q<HTMLInputElement>('input[data-k=difunt]')!.checked = true;
      }
      // Una data o un lloc de divorci marquen «Es van divorciar».
      const div = i.dataset.k.match(/^(.+)\.div_(data|lloc)$/);
      if (div && i.value.trim() && !llegeixCamp(edicio.ara, `${div[1]}.divorci`)) {
        posaCamp(edicio.ara, `${div[1]}.divorci`, true);
        const m = q<HTMLInputElement>(`input[data-k="${div[1]}.divorci"]`);
        if (m) m.checked = true;
      }
      if (i.dataset.k === 'revisar' && i.value.trim() && !edicio.ara.marcaRevisar) {
        edicio.ara.marcaRevisar = true;
        q<HTMLInputElement>('input[data-k=marcaRevisar]')!.checked = true;
      }
      if (i.hasAttribute('data-lloc')) opcionsLloc(i);
      revisa();
    };
    c.addEventListener('input', escrit);
    c.addEventListener('change', escrit);
    c.addEventListener('focusin', (ev) => {
      const i = ev.target as HTMLInputElement;
      if (i.hasAttribute('data-lloc')) opcionsLloc(i);
    });
    c.addEventListener('focusout', (ev) => {
      const i = ev.target as HTMLInputElement;
      if (!i.hasAttribute?.('data-lloc')) return;
      const k = i.dataset.k!;
      setTimeout(() => {
        const dins = q(`[data-o="${k}"]`)?.contains(document.activeElement);
        if (!edicio || dins || document.activeElement === i) return;
        const ex = llocExacte(llocsTots(), i.value);
        if (ex && ex.nom !== i.value) posaLloc(k, ex.nom);
        else tancaOpcions(k);
      }, 200);
    });
    // En alguns navegadors tocar una opció treu el focus abans del clic: s'evita.
    c.addEventListener('pointerdown', (ev) => {
      if ((ev.target as HTMLElement).closest('.opcions button[data-d=lloc]')) ev.preventDefault();
    });
    c.addEventListener('submit', (ev) => (ev.preventDefault(), desa()));
    c.addEventListener('keydown', (ev) => {
      const i = ev.target as HTMLInputElement;
      if (i.dataset.a === 'cerca' && ev.key === 'Enter') {
        ev.preventDefault();
        q<HTMLButtonElement>('.trobats button')?.click();
      } else if (i.dataset.nl && ev.key === 'Enter') {
        ev.preventDefault();
        afegeixLloc(i.closest<HTMLElement>('.opcions')!.dataset.o!);
      } else if (i.hasAttribute('data-lloc') && ev.key === 'Enter') {
        ev.preventDefault();
        const primer = q(`[data-o="${i.dataset.k}"]`)!.querySelector<HTMLButtonElement>('button');
        if (primer && !primer.parentElement!.hidden) primer.click();
      }
    });
  }

  addEventListener('beforeunload', (ev) => {
    if (brut() || sessio.desant) ev.preventDefault();
  });

  return {
    potSortir() {
      if (!brut()) return true;
      edicio!.avisaSortida = true;
      revisa();
      q('.resum')?.scrollIntoView({ block: 'nearest' });
      return false;
    },
    pinta(contenidor, id, e) {
      eines = e;
      if (id !== persona) {
        plegaEdicio();
        eliminant = null;
        if (historial?.persona !== id) historial = null;
        if (estat && estat.persona !== id && estat.tipus !== 'desant') estat = null;
      }
      persona = id;
      el = contenidor;
      enllaca(contenidor);
      accions.fotos?.enllaca(contenidor, () => persona);
      pinta();
    },
    tanca() {
      plegaEdicio();
      eliminant = null;
      if (estat?.tipus !== 'desant') estat = null;
      historial = null;
      persona = '';
      el = null;
    },
    refresca() {
      if (!edicio) pinta();
    },
    edita(camp) {
      if (!persona || edicio || !sessio.editor || !sessio.dadesEditables(persona) || sessio.desant) return;
      comencaEdicio();
      if (camp) vesA(camp);
    },
    afegeix(rel) {
      if (persona && !edicio && sessio.editor && !sessio.desant && !relacionsPossibles(sessio.tree, persona).find((r) => r.rel === rel)?.motiu) comencaAfegir(rel);
    },
    editaUnio(id) {
      if (persona && !edicio && sessio.editor && !sessio.desant) comencaUnio(id);
    },
    esborrany: () =>
      brut() ? { persona, inicial: edicio!.inicial, ara: edicio!.ara, nous: edicio!.nous, ...(edicio!.afegeix ? { afegeix: edicio!.afegeix } : {}), ...(edicio!.unio ? { unio: edicio!.unio } : {}) } : undefined,
    recupera(b) {
      if (b.persona !== persona || !sessio.editor) return;
      if (b.afegeix) return comencaEdicio({ ...b });
      const v = valors(persona);
      const ara = structuredClone(v);
      // Només es tornen a posar els camps que s'havien tocat; la resta, amb les dades acabades de carregar.
      const claus = [
        ...(Object.keys(b.ara) as (keyof Valors)[]).filter((k) => k !== 'unions' && k !== 'adreces' && k !== 'notesLl'),
        ...b.ara.unions.flatMap((u) => (Object.keys(u) as (keyof ValorsUnio)[]).filter((k) => k !== 'id').map((k) => `${u.id}.${k}`)),
      ];
      for (const k of claus) {
        const x = llegeixCamp(b.ara, k);
        if (x !== llegeixCamp(b.inicial, k)) posaCamp(ara, k, x);
      }
      // 4.7: les adreces i les notes es recuperen senceres si s'havien tocat.
      for (const k of ['adreces', 'notesLl'] as const)
        if (b.ara[k] && JSON.stringify(senseBuides(b.ara)[k]) !== JSON.stringify(senseBuides(b.inicial)[k])) (ara as unknown as Record<string, unknown>)[k] = structuredClone(b.ara[k]);
      completaBuides(ara);
      comencaEdicio({ persona, inicial: v, ara, nous: b.nous, ...(b.unio ? { unio: b.unio } : {}) });
    },
  };
}
