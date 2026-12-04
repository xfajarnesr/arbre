// La fitxa completa d'una persona dins del panell del visor, i el formulari d'edició (3.2).
import { gedcomACa, parseDataCa, precisioCa } from '../edit/datesCa';
import { nomLloc, type OperacioHistorial } from '../edit/protocol';
import type { Detall, EinesDetall } from '../viewer/main';
import { esc } from '../viz/theme';
import { cercaLlocs, llocExacte, operacions, valorsDe, type LlocNou, type Valors, type ValorsUnio } from './formulari';
import type { Resultat, Sessio } from './sessio';

/** Edició a mitges, per no perdre-la si cal recarregar. */
export interface Esborrany {
  persona: string;
  inicial: Valors;
  ara: Valors;
  nous: LlocNou[];
}

interface Edicio extends Esborrany {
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
}

const TIPUS: Record<string, string> = { matrimoni: 'Matrimoni', parella: 'Parella', desconegut: 'Unió' };
const CAMPS: Record<string, string> = {
  noms: 'Noms', cognom1: 'Primer cognom', cognom2: 'Segon cognom', sexe: 'Sexe', naix_data: 'Data de naixement', naix_lloc: 'Lloc de naixement',
  mort_data: 'Data de defunció', mort_lloc: 'Lloc de defunció', difunt: 'Difunt', notes: 'Notes', fonts: 'Fonts', revisar: 'Per revisar',
  tipus: 'Tipus', subtipus: 'Subtipus', data: 'Data', lloc: 'Lloc', eliminada: 'Eliminada', parella1: 'Parella', parella2: 'Parella', ordre: 'Ordre',
};

export interface Fitxa extends Detall {
  /** Torna a pintar la fitxa oberta (les dades han canviat). */
  refresca(): void;
  esborrany(): Esborrany | undefined;
  /** Reobre una edició a mitges sobre les dades actuals. */
  recupera(e: Esborrany): void;
}

export function creaFitxa(sessio: Sessio, obre: (id: string) => void, nomDe: (id: string) => string, enrere: () => void): Fitxa {
  let el: HTMLElement | null = null;
  let eines: EinesDetall;
  let persona = '';
  let edicio: Edicio | null = null;
  let estat: Estat | null = null;
  let historial: { persona: string; ops?: OperacioHistorial[]; error?: string } | null = null;

  const brut = () => !!edicio && JSON.stringify(edicio.ara) !== JSON.stringify(edicio.inicial);
  const panell = () => document.getElementById('panel')!;

  // ── Lectura ─────────────────────────────────────────────────────────────
  const dataLloc = (data?: string, lloc?: string) => [data ? gedcomACa(data) : '', lloc ?? ''].filter(Boolean).map(esc).join('<br>');
  const bloc = (t: string, html: string) => (html ? `<h3>${t}</h3>${html}` : '');

  function lectura(): string {
    const t = sessio.tree, p = t.persones[persona];
    const naix = dataLloc(p.naixement.date, p.naixement.place);
    const mort = dataLloc(p.defuncio.date, p.defuncio.place);
    const sexe = p.sexe === 'M' ? 'Home' : p.sexe === 'F' ? 'Dona' : 'Sexe desconegut';
    const parelles = Object.values(t.unions)
      .filter((u) => u.parella.includes(persona))
      .map((u) => {
        const altra = u.parella.find((x) => x !== persona);
        const d = [TIPUS[u.tipus], u.data?.date ? gedcomACa(u.data.date) : '', u.data?.place ?? ''].filter(Boolean).map(esc).join(' · ');
        return `<div class="unio">${altra ? eines.chip(altra) : '<p class="nota">Parella desconeguda</p>'}<p>${d}</p>${u.notes ? `<p class="notes">${esc(u.notes)}</p>` : ''}</div>`;
      })
      .join('');
    const s = estat?.persona === persona ? estat : null;
    return (
      (s
        ? `<div class="estat ${s.tipus}" role="status"><p>${esc(s.text)}</p>${s.avisos?.length ? `<ul>${s.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}${s.op ? `<button data-d="desfes" data-op="${esc(s.op)}">${s.desfet ? 'Torna-ho a fer' : 'Desfés'}</button>` : ''}</div>`
        : '') +
      (sessio.editor ? `<div class="accions"><button data-d="edita" class="principal"${sessio.desant ? ' disabled' : ''}>Edita les dades</button></div>` : '') +
      (p.revisar?.length ? `<div class="revisar"><b>Per revisar</b>${p.revisar.map((r) => `<p>${esc(r)}</p>`).join('')}</div>` : '') +
      `<dl><dt>Nom complet</dt><dd>${esc([p.noms || '?', p.cognom1 || '?', p.cognom2].filter(Boolean).join(' '))}<br><small>${sexe}</small></dd>` +
      `<dt>Naixement</dt><dd>${naix || '<small>No se sap</small>'}</dd>` +
      `<dt>Defunció</dt><dd>${mort || `<small>${p.defuncio.isDead ? 'Difunt, sense data ni lloc' : 'No consta'}</small>`}</dd></dl>` +
      bloc('Parelles', parelles) +
      eines.llista('Pares', eines.pares(persona)) +
      eines.llista('Germans', eines.germans(persona)) +
      eines.llista('Fills', eines.fills(persona)) +
      bloc('Notes', p.notes ? `<p class="notes">${esc(p.notes)}</p>` : '') +
      bloc('Fonts', p.fonts.length ? `<ul class="fonts">${p.fonts.map((f) => `<li>${esc(sessio.font(f))}</li>`).join('')}</ul>` : '') +
      (sessio.editor ? historialHtml() : '')
    );
  }

  const quan = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('ca', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  function canviHtml(c: OperacioHistorial['canvis'][number]): string {
    if (c.entitat === 'lloc') return `Lloc ${c.camp === '(fila)' ? 'nou' : ''} «${esc(c.id_entitat)}»`;
    const qui =
      c.entitat === 'persona' ? (c.id_entitat === persona ? '' : `${nomDe(c.id_entitat)}: `)
      : c.entitat === 'unio' ? `${unioNom(c.id_entitat)}: ` : 'Filiació: ';
    if (c.camp === '(fila)') return esc(`${qui}${c.entitat === 'persona' ? 'persona creada' : c.entitat === 'unio' ? 'unió creada' : 'fill afegit'}`);
    const llegible = (x: string) =>
      c.camp.endsWith('data') ? gedcomACa(x)
      : c.camp === 'difunt' || c.camp === 'eliminada' ? (/^true$/i.test(x) ? 'sí' : 'no')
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
          `<ul>${o.canvis.map((c) => `<li>${canviHtml(c)}</li>`).join('')}</ul>` +
          (o.desfeta ? '' : `<button data-d="desfes" data-op="${esc(o.op)}"${sessio.desant ? ' disabled' : ''}>${o.desfer ? 'Torna-ho a fer' : 'Desfés'}</button>`) +
          `</li>`,
      )
      .join('')}</ol>`;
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

  function formulari(): string {
    const v = edicio!.ara;
    return (
      `<form class="edita" novalidate><h2>Edita ${esc(nomDe(persona))}</h2>` +
      camp('noms', 'Noms', v.noms) + camp('cognom1', 'Primer cognom', v.cognom1) + camp('cognom2', 'Segon cognom', v.cognom2) +
      tria('sexe', 'Sexe', v.sexe, [['M', 'Home'], ['F', 'Dona'], ['U', 'Desconegut']]) +
      `<fieldset><legend>Naixement</legend>${campData('naix_data', 'Data', v.naix_data)}${campLloc('naix_lloc', 'Lloc', v.naix_lloc)}</fieldset>` +
      `<fieldset><legend>Defunció</legend>${marca('difunt', 'És difunt', v.difunt)}${campData('mort_data', 'Data', v.mort_data)}${campLloc('mort_lloc', 'Lloc', v.mort_lloc)}</fieldset>` +
      v.unions
        .map((u) => {
          const altra = sessio.tree.unions[u.id]?.parella.find((x) => x !== persona);
          return `<fieldset><legend>Unió amb ${esc(altra ? nomDe(altra) : 'parella desconeguda')}</legend>` +
            tria(`${u.id}.tipus`, 'Tipus', u.tipus, [['matrimoni', 'Matrimoni'], ['parella', 'Parella'], ['desconegut', 'No se sap']]) +
            campData(`${u.id}.data`, 'Data', u.data) + campLloc(`${u.id}.lloc`, 'Lloc', u.lloc) + area(`${u.id}.notes`, 'Notes de la unió', u.notes, 2) + `</fieldset>`;
        })
        .join('') +
      area('notes', 'Notes', v.notes, 5) + area('fonts', 'Fonts (una per línia)', v.fonts, 2) +
      `<fieldset><legend>Revisió</legend>${marca('marcaRevisar', 'Marcada «per revisar»', v.marcaRevisar)}${area('revisar', 'Motius (un per línia)', v.revisar, 2)}</fieldset>` +
      `<div class="peu"><div class="resum" aria-live="polite"></div><div class="accions"><button type="submit" class="principal">Desa</button><button type="button" data-d="cancela">Cancel·la</button></div></div></form>`
    );
  }

  // Lectura i escriptura d'un camp dels valors del formulari (els de les unions: «U3.data»).
  function desti(v: Valors, k: string): [Record<string, unknown>, string] {
    const [a, b] = k.split('.');
    return b ? [v.unions.find((u) => u.id === a) as unknown as Record<string, unknown>, b] : [v as unknown as Record<string, unknown>, a];
  }
  const llegeixCamp = (v: Valors, k: string) => {
    const [o, c] = desti(v, k);
    return o?.[c] as string;
  };
  function posaCamp(v: Valors, k: string, x: string | boolean) {
    const [o, c] = desti(v, k);
    if (o) o[c] = x;
  }

  const q = <T extends HTMLElement>(s: string) => el!.querySelector(s) as T | null;
  const llocsTots = () => [...sessio.llocs, ...edicio!.nous.map((n) => ({ nom: nomLloc(n.nomLocal, n.ambit), nomLocal: n.nomLocal, ambit: n.ambit }))];

  let assaigT = 0;
  /** Interpretacions sota cada camp, errors, avisos i estat del botó «Desa». */
  function revisa() {
    if (!edicio || !el) return;
    const prep = operacions(persona, edicio.inicial, edicio.ara, sessio.llocs, edicio.nous);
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
      const nou = edicio!.nous.some((n) => nomLloc(n.nomLocal, n.ambit) === inp.value.trim());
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
        (edicio!.avisaSortida && brut() ? '<p class="estat error">Tens canvis sense desar: prem «Desa» o «Cancel·la».</p>' : '') +
        (nErr ? `<p class="estat error">Hi ha ${nErr === 1 ? 'un camp' : `${nErr} camps`} per corregir.</p>` : !prep.ops.length ? '<p class="nota">No has canviat res.</p>' : '') +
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
        missatges(`<p class="estat error">${esc(a.error)}</p>`);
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
    const m = text.match(/^(.*?)\s*\((.*?)\)?$/);
    const ambits = [...new Set(sessio.llocs.map((l) => l.ambit).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ca'));
    o.innerHTML =
      `<div class="nouform"><label class="camp"><span>Nom del lloc (forma local)</span><input data-nl="nom" value="${esc(m ? m[1] : text)}" autocomplete="off"></label>` +
      `<label class="camp"><span>Comarca (Catalunya) o província</span><input data-nl="ambit" value="${esc(m ? m[2] : '')}" list="ambits" autocomplete="off"></label>` +
      `<datalist id="ambits">${ambits.map((a) => `<option value="${esc(a)}">`).join('')}</datalist><p class="interp error" data-nl="error"></p>` +
      `<div class="accions"><button type="button" data-d="afegeixlloc" data-k="${k}" class="principal">Afegeix</button><button type="button" data-d="cancelalloc" data-k="${k}">Cancel·la</button></div></div>`;
    o.hidden = false;
    o.querySelector<HTMLInputElement>(m && m[2] ? '[data-nl=nom]' : m || text ? '[data-nl=ambit]' : '[data-nl=nom]')!.focus();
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
    if (!nomLocal || !ambit) {
      o.querySelector('[data-nl=error]')!.textContent = 'Calen el nom i la comarca o província.';
      return;
    }
    const nom = nomLloc(nomLocal, ambit);
    const ja = llocExacte(llocsTots(), nom);
    if (!ja) edicio!.nous.push({ nomLocal, ambit });
    posaLloc(k, ja?.nom ?? nom);
  }

  // ── Accions ─────────────────────────────────────────────────────────────
  function pinta() {
    if (!el?.isConnected) return;
    panell().classList.toggle('editant', !!edicio);
    el.innerHTML = edicio ? formulari() : lectura();
    if (edicio) revisa();
  }
  function comencaEdicio(e?: Edicio) {
    const v = valorsDe(sessio.tree, persona);
    edicio = e ?? { persona, inicial: v, ara: structuredClone(v), nous: [] };
    estat = null;
    // En una pantalla amb el panell a sota, el formulari s'obre a pantalla sencera.
    if (matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1400px)').matches) eines.amplia(true);
    pinta();
    el!.closest('#panelcos')!.scrollTop = 0;
  }
  function plegaEdicio() {
    edicio = null;
    panell().classList.remove('editant');
  }

  async function desa() {
    if (!edicio || sessio.desant) return;
    const e = edicio;
    const prep = operacions(e.persona, e.inicial, e.ara, sessio.llocs, e.nous);
    if (Object.keys(prep.errors).length || !prep.ops.length) return revisa();
    estat = { persona: e.persona, tipus: 'desant', text: 'Desant al full…' };
    plegaEdicio();
    const p = sessio.desa(prep.ops); // el canvi es veu a l'instant
    pinta();
    el!.closest('#panelcos')!.scrollTop = 0;
    const r = await p;
    if (r.ok) {
      estat = { persona: e.persona, tipus: 'fet', text: r.op ? 'Desat al full.' : 'Al full ja era així: no hi havia res a canviar.', op: r.op || undefined, avisos: r.avisos };
      if (historial?.persona === e.persona) historial = null;
      pinta();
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
    estat = { persona: qui, tipus: 'desant', text: refent ? 'Tornant-ho a fer…' : 'Desfent…' };
    const p = sessio.desfes(op);
    pinta();
    const r: Resultat = await p;
    estat = r.ok
      ? { persona: qui, tipus: 'fet', text: `${refent ? 'Refet' : 'Desfet'}.${r.estructura ? ' El canvi mou parentius: recarregant el mapa…' : ''}`, desfet: !refent, op: r.op || undefined, avisos: r.avisos }
      : { persona: qui, tipus: 'error', text: r.missatge };
    if (r.ok && historial?.persona === qui) carregaHistorial();
    else pinta();
    el?.closest('#panelcos')?.scrollTo({ top: 0 });
    if (r.ok && r.estructura) setTimeout(enrere, 900);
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
      if (!edicio || !i.dataset.k) return;
      // Els camps de text ja avisen amb «input». El «change» que fan en perdre el focus repintaria les opcions
      // just entre prémer i deixar anar un botó, i el clic es perdria.
      if (ev.type === 'change' && i.type !== 'checkbox' && i.tagName !== 'SELECT') return;
      posaCamp(edicio.ara, i.dataset.k, i.type === 'checkbox' ? i.checked : i.value);
      edicio.error = undefined;
      // Escriure una data o un lloc de defunció marca la persona com a difunta.
      if ((i.dataset.k === 'mort_data' || i.dataset.k === 'mort_lloc') && i.value.trim() && !edicio.ara.difunt) {
        edicio.ara.difunt = true;
        q<HTMLInputElement>('input[data-k=difunt]')!.checked = true;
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
      if (i.dataset.nl && ev.key === 'Enter') {
        ev.preventDefault();
        afegeixLloc(i.closest<HTMLElement>('.opcions')!.dataset.o!);
      } else if (i.hasAttribute('data-lloc') && ev.key === 'Enter') {
        ev.preventDefault();
        const primer = q(`[data-o="${i.dataset.k}"]`)!.querySelector<HTMLButtonElement>('button');
        if (primer && !primer.parentElement!.hidden) primer.click();
      } else if (i.hasAttribute('data-lloc') && ev.key === 'Escape') tancaOpcions(i.dataset.k!);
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
        if (historial?.persona !== id) historial = null;
        if (estat && estat.persona !== id && estat.tipus !== 'desant') estat = null;
      }
      persona = id;
      el = contenidor;
      enllaca(contenidor);
      pinta();
    },
    tanca() {
      plegaEdicio();
      if (estat?.tipus !== 'desant') estat = null;
      historial = null;
      persona = '';
      el = null;
    },
    refresca() {
      if (!edicio) pinta();
    },
    esborrany: () => (brut() ? { persona, inicial: edicio!.inicial, ara: edicio!.ara, nous: edicio!.nous } : undefined),
    recupera(b) {
      if (b.persona !== persona || !sessio.editor) return;
      const v = valorsDe(sessio.tree, persona);
      const ara = structuredClone(v);
      // Només es tornen a posar els camps que s'havien tocat; la resta, amb les dades acabades de carregar.
      const claus = [
        ...(Object.keys(b.ara) as (keyof Valors)[]).filter((k) => k !== 'unions'),
        ...b.ara.unions.flatMap((u) => (Object.keys(u) as (keyof ValorsUnio)[]).filter((k) => k !== 'id').map((k) => `${u.id}.${k}`)),
      ];
      for (const k of claus) {
        const x = llegeixCamp(b.ara, k);
        if (x !== llegeixCamp(b.inicial, k)) posaCamp(ara, k, x);
      }
      comencaEdicio({ persona, inicial: v, ara, nous: b.nous });
    },
  };
}
