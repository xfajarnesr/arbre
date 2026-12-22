// Pantalla «Mapa» (4.9): on van néixer, morir, unir-se i viure les persones de l'arbre. Un «formatget» per lloc
// (color per llinatge o per generació), agrupats quan es taparien; filtres a la columna de l'esquerra (al mòbil, un
// full des de baix) i la gent d'un lloc en un panell a la dreta (al mòbil, a baix). Només llegeix.
// 4.10: segona vista, «Migracions» (mateixos filtres): fletxes de pares a fills, trasllats d'una vida i línia del temps.
// 4.11: tercera vista, «Metro»: el plànol dels orígens d'una persona (metroDades.ts i metro.ts), sense Leaflet.
// Leaflet (mapa.js) es baixa en obrir-la, com a «Llocs».
import type * as Lf from 'leaflet';
import type { Tree } from '../model/types';
import { esc, genNom, PALETTE } from '../viz/theme';
import { carregaLeaflet } from './llocs';
import {
  agrupa, colorGeneracio, dadesMapa, filtresInicials, NOM_FET, radiMigracions, talls, TIPUS_FET,
  type DadesMapa, type Filtres, type Grup, type ModeColor, type PosicioPersona, type Punt, type Tall,
} from './mapaDades';
import {
  anysNaixement, arc, decades, fletxes, gruix, migracions, opacitat, parts, visibles,
  type Enllac, type Fletxa, type Migracions, type Moviment,
} from './migracionsDades';
import { dibuixaMetro, nomColumna } from './metro';
import { camins, metro, type Metro } from './metroDades';
import { distanciaKm } from '../edit/llocs';
import type { TipusLloc } from './fitxaGranDades';

type L = typeof Lf;

export interface EntradaMapa {
  tree: Tree;
  llocs: { nom: string; nomLocal?: string; ambit?: string; pais?: string; lat?: number; lon?: number; perRevisar?: boolean }[];
  posicio: Map<string, PosicioPersona>;
  /** Per número de generació: la generació relativa a l'arrel (per al nom: Pares, Avis…). */
  gens: { num: number; g: number }[];
  llinatges: string[];
  arrel: string;
  arbre: string;
  titol: string;
}

export interface OpcionsMapa {
  dades(): EntradaMapa;
  /** «Mostra-la a l'arbre». */
  obre(persona: string): void;
  fitxa(persona: string): void;
}

export interface PantallaMapa {
  /** Amb `persona`, només els seus llocs («Obre al mapa» de la fitxa gran). */
  obre(persona?: string): void;
  tanca(): void;
  refresca(): void;
}

const TESSELLES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATRIBUCIO = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const ICONA =
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>';
const MAX_ZOOM_GRUP = 13;
type Vista = 'llocs' | 'migracions' | 'metro';
const NOM_MOV: Record<Moviment, string> = { pares: 'De pares a fills', vida: 'Dins d’una vida' };
/** Mil·lisegons per dècada de la línia del temps. */
const PAS = 1000;
const PLAY = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>';
const PAUSA = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/></svg>';
const persones = (n: number) => `${n} ${n === 1 ? 'persona' : 'persones'}`;
const llocsN = (n: number) => `${n} ${n === 1 ? 'lloc' : 'llocs'}`;
const pla = (s: string) => s.toLocaleLowerCase('ca').normalize('NFD').replace(/\p{M}/gu, '');

/** El cercle d'un punt o d'un grup: formatgets, vora taronja si hi ha llocs per revisar i, als grups, el nombre. */
export function svgPunt(ts: Tall[], r: number, revisar: boolean, etiqueta?: number): string {
  const m = r + 3, total = ts.reduce((a, t) => a + t.n, 0);
  let cos = '';
  if (ts.length === 1) cos = `<circle cx="${m}" cy="${m}" r="${r}" fill="${ts[0].color}"/>`;
  else {
    let a = -Math.PI / 2;
    const p = (x: number) => `${(m + r * Math.cos(x)).toFixed(2)} ${(m + r * Math.sin(x)).toFixed(2)}`;
    for (const t of ts) {
      const b = a + (t.n / total) * 2 * Math.PI;
      cos += `<path d="M${m} ${m}L${p(a)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${p(b)}Z" fill="${t.color}" stroke="#fff" stroke-width="1"/>`;
      a = b;
    }
  }
  const vora = revisar ? `stroke="#E8710A" stroke-width="3"` : `stroke="#2E2744" stroke-width="1.2"`;
  const nombre = etiqueta === undefined ? '' : `<circle cx="${m}" cy="${m}" r="${(r * 0.62).toFixed(1)}" fill="#fff"/><text x="${m}" y="${m + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#222">${etiqueta}</text>`;
  return `<svg width="${m * 2}" height="${m * 2}" viewBox="0 0 ${m * 2} ${m * 2}" aria-hidden="true">${cos}<circle cx="${m}" cy="${m}" r="${r + 1}" fill="none" ${vora}/>${nombre}</svg>`;
}

export function creaMapaGran(o: OpcionsMapa): PantallaMapa {
  const capa = document.createElement('div');
  capa.id = 'mapagran';
  capa.hidden = true;
  capa.setAttribute('role', 'dialog');
  capa.setAttribute('aria-modal', 'true');
  capa.setAttribute('aria-labelledby', 'mgtitol');
  capa.innerHTML =
    `<div class="cap"><h2 id="mgtitol">Mapa</h2><div class="vistes" role="group" aria-label="Vista"><button data-vista="llocs">Llocs</button><button data-vista="migracions">Migracions</button><button data-vista="metro">Metro</button></div><p class="compte" aria-live="polite"></p><button class="tanca" data-tanca aria-label="Tanca" title="Tanca">×</button></div>` +
    `<div class="cos"><aside class="filtresm" aria-label="Filtres"></aside>` +
    `<div class="zona"><div class="mapa"><p class="carregant">Carregant el mapa…</p></div><div class="metro" hidden tabindex="0" aria-label="Plànol: es desplaça de costat i amunt i avall"></div><div class="xippersona" hidden></div>` +
    `<div class="temps" role="group" aria-label="Línia del temps" hidden><button data-play aria-label="Reprodueix">${PLAY}</button><input type="range" step="10" aria-label="Dècada"><output></output><button data-rapid aria-pressed="false" title="El doble de ràpid">×2</button></div>` +
    `<button class="boto obrefiltres" aria-expanded="false">Filtres</button><aside class="panellm" hidden></aside></div></div>`;
  document.body.append(capa);
  const $ = <T extends HTMLElement>(s: string) => capa.querySelector<T>(s)!;
  const filtresEl = $('.filtresm');
  const panellEl = $('.panellm');
  const mapaEl = $<HTMLDivElement>('.mapa');
  const xipEl = $('.xippersona');
  const obreFiltres = $<HTMLButtonElement>('.obrefiltres');

  let f: Filtres = filtresInicials();
  let color: ModeColor = 'llinatge';
  /** La persona de «només els avantpassats de» (per defecte, l'arrel), encara que el filtre estigui apagat. */
  let de: string | undefined;
  let arbre = '';
  let entrada: EntradaMapa;
  let dades: DadesMapa = { punts: [], sense: [], persones: 0 };
  /** Llocs oberts al panell (un, o els d'un grup que ja no se separa). */
  let sel: string[] = [];
  let Lfl: L | null = null;
  let mapa: Lf.Map | null = null;
  let capaPunts: Lf.LayerGroup | null = null;
  let abans: Element | null = null;
  /** Cal enquadrar els punts quan el mapa estigui a punt. */
  let enquadrar = true;
  // 4.10: migracions
  let vista: Vista = 'llocs';
  let mov = new Set<Moviment>(['pares']);
  let mig: Migracions = { enllacos: [], fets: [], sense: [], senseOrigen: 0 };
  let enllacosVis: Enllac[] = [];
  let rang: [number, number] | null = null;
  /** Dècada de la línia del temps; null = tot. */
  let dec: number | null = null;
  let rellotge = 0;
  let rapid = false;
  /** Parelles de llocs de la fletxa oberta («tipus|de|a»): sobreviuen al zoom, que torna a agrupar. */
  let selFletxa = new Set<string>();
  let svgFletxes: SVGSVGElement | null = null;
  const tempsEl = $('.temps');
  const lliscador = $<HTMLInputElement>('.temps input');
  // 4.11: metro
  let pla11: Metro | null = null;
  /** Línies triades d'una persona que no és l'arrel (els seus besavis no són els llinatges de l'arbre). */
  const liniesAltres = new Set<number>();
  /** Estació (clau) o línia (índex) oberta al panell. */
  let selMetro: { estacio: string } | { linia: number } | null = null;
  /** Cal ensenyar la persona (a la dreta) en pintar. */
  let aLaDreta = true;
  const metroEl = $('.metro');
  const esArrel = () => de === entrada.arrel;
  const liniesTriades = () => (esArrel() ? f.llinatges : liniesAltres);
  const clauEnllac = (e: Enllac) => `${e.tipus}|${e.de}|${e.a}`;
  const buidaSel = () => ((sel = []), selFletxa.clear(), (selMetro = null));

  const nomDe = (id: string) => {
    const p = entrada.tree.persones[id];
    return p ? [p.noms || '?', p.cognom1, p.cognom2].filter(Boolean).join(' ') : '?';
  };
  const maxGen = () => Math.max(1, ...entrada.gens.map((g) => g.num));
  const nomGen = (g: number) => (g <= -5 || g > 2 ? '' : genNom(g).replace(' i cosins', ''));
  const colorDe = (p: { ll: number; num: number }) => (color === 'llinatge' ? (PALETTE[p.ll] ?? '#888888') : colorGeneracio(p.num, maxGen()));

  // ── Filtres ─────────────────────────────────────────────────────────────
  function pintaFiltres() {
    const xip = (grup: string, k: string | number, text: string, actiu: boolean, mostra?: string, titol?: string) =>
      `<button class="xm${actiu ? ' actiu' : ''}" data-${grup}="${k}" aria-pressed="${actiu}"${titol ? ` title="${esc(titol)}"` : ''}>${mostra ? `<i style="background:${mostra}"></i>` : ''}${esc(text)}</button>`;
    const nTriats = [f.gens.size, f.llinatges.size, (vista === 'llocs' ? f.tipus.size < TIPUS_FET.length : mov.size !== 1 || !mov.has('pares')) ? 1 : 0, f.avantpassatsDe ? 1 : 0].filter(Boolean).length;
    obreFiltres.innerHTML = nTriats ? `Filtres <b>${nTriats}</b>` : 'Filtres';
    if (vista === 'metro') return pintaFiltresMetro(xip);
    const sense = vista === 'llocs' ? dades.sense : mig.sense;
    const detObert = filtresEl.querySelector('details')?.open;
    const ara = document.activeElement instanceof HTMLElement && filtresEl.contains(document.activeElement) ? document.activeElement : null;
    const focus = ara && Object.entries(ara.dataset)[0];
    filtresEl.innerHTML =
      `<div class="capfull"><h3>Filtres</h3><button class="boto" data-tancafiltres>Fet</button></div>` +
      `<fieldset><legend>Color</legend><div class="segment">${xip('color', 'llinatge', 'Llinatge', color === 'llinatge')}${xip('color', 'generacio', 'Generació', color === 'generacio')}</div></fieldset>` +
      (vista === 'llocs'
        ? `<fieldset><legend>Què s’hi mostra</legend><div class="xips">${TIPUS_FET.map((t) => xip('tipus', t, NOM_FET[t], f.tipus.has(t))).join('')}</div></fieldset>`
        : `<fieldset><legend>Moviments</legend><div class="xips">${(['pares', 'vida'] as const).map((t) => xip('mov', t, NOM_MOV[t], mov.has(t))).join('')}</div>` +
          `<ul class="llegenda"><li><svg width="34" height="10" aria-hidden="true"><path d="M1 5H33" stroke="#555" stroke-width="5"/></svg>Més gruix, més persones</li>` +
          `<li><svg width="34" height="10" aria-hidden="true"><path d="M1 5H33" stroke="#555" stroke-width="3" stroke-dasharray="7 5"/></svg>Salta alguna generació</li>` +
          (mov.has('vida') ? `<li><svg width="34" height="10" aria-hidden="true"><path d="M1 5H33" stroke="#555" stroke-width="2.5" stroke-dasharray="1 5" stroke-linecap="round"/></svg>Trasllat dins d’una vida</li>` : '') +
          `</ul></fieldset>`) +
      `<fieldset><legend>Generació</legend><div class="xips">${entrada.gens
        .map((g) => xip('gen', g.num, [g.num, nomGen(g.g)].filter(Boolean).join(' '), f.gens.has(g.num), color === 'generacio' ? colorGeneracio(g.num, maxGen()) : undefined, genNom(g.g)))
        .join('')}</div></fieldset>` +
      `<fieldset><legend>Llinatge</legend><div class="xips">${entrada.llinatges
        .map((n, i) => xip('ll', i, n, f.llinatges.has(i), color === 'llinatge' ? PALETTE[i] : undefined))
        .join('')}</div></fieldset>` +
      `<fieldset class="avant"><legend>Avantpassats</legend><label class="marca"><input type="checkbox" data-avant${f.avantpassatsDe ? ' checked' : ''}> <span>Només els avantpassats de <b>${esc(de ? nomDe(de) : '—')}</b></span></label>` +
      `<input type="search" data-cercade placeholder="Tria una altra persona" aria-label="Tria de qui mostrar els avantpassats" autocomplete="off"><div class="sugg"></div></fieldset>` +
      `<button class="neteja" data-neteja>Treu els filtres</button>` +
      (sense.length
        ? `<details class="sense"${detObert ? ' open' : ''}><summary>${llocsN(sense.length)} sense coordenades</summary><ul>${sense.map((s) => `<li>${esc(s.nom)} <small>${persones(s.persones)}</small></li>`).join('')}</ul></details>`
        : '<p class="nota">Tots els llocs que surten tenen coordenades.</p>') +
      (vista === 'migracions' && mov.has('pares') && mig.senseOrigen ? `<p class="nota">En ${mig.senseOrigen} ${mig.senseOrigen === 1 ? 'cas' : 'casos'} no sabem d’on venien el pare o la mare: no hi ha fletxa.</p>` : '');
    if (focus) filtresEl.querySelector<HTMLElement>(`[data-${focus[0]}="${focus[1]}"]`)?.focus({ preventScroll: true });
  }

  /** 4.11: al plànol només tenen sentit la persona i les línies; el color, els moviments i la generació no hi surten. */
  function pintaFiltresMetro(xip: (grup: string, k: string | number, text: string, actiu: boolean, mostra?: string, titol?: string) => string) {
    const m = pla11!, triades = liniesTriades();
    const n = [!esArrel(), triades.size].filter(Boolean).length;
    obreFiltres.innerHTML = n ? `Filtres <b>${n}</b>` : 'Filtres';
    const mostra = (cos: string) => `<svg width="34" height="14" aria-hidden="true">${cos}</svg>`;
    const falten = [
      m.sense.length ? `No sabem cap lloc de ${m.sense.length === 1 ? 'la branca' : 'les branques'} ${m.sense.map(esc).join(', ')}.` : '',
      m.besavisFora ? `${m.besavisFora} ${m.besavisFora === 1 ? 'besavi no és' : 'besavis no són'} a l’arbre.` : '',
    ].filter(Boolean);
    const ara = document.activeElement instanceof HTMLElement && filtresEl.contains(document.activeElement) ? Object.entries(document.activeElement.dataset)[0] : undefined;
    filtresEl.innerHTML =
      `<div class="capfull"><h3>Filtres</h3><button class="boto" data-tancafiltres>Fet</button></div>` +
      `<fieldset class="avant"><legend>Avantpassats de</legend><p class="qui"><b>${esc(de ? nomDe(de) : '—')}</b></p>` +
      `<input type="search" data-cercade placeholder="Tria una altra persona" aria-label="Tria de qui mostrar els orígens" autocomplete="off"><div class="sugg"></div>` +
      (esArrel() ? '' : `<button class="neteja" data-de="${esc(entrada.arrel)}">Torna a ${esc(nomDe(entrada.arrel))}</button>`) +
      `</fieldset>` +
      (m.totes.length ? `<fieldset><legend>Llinatge</legend><div class="xips">${m.totes.map((l) => xip('ll', l.ll, l.nom, triades.has(l.ll), PALETTE[l.ll] ?? '#888888')).join('')}</div></fieldset>` : '') +
      `<ul class="llegenda"><li>${mostra('<path d="M1 7H33" stroke="#555" stroke-width="4"/><rect x="11.5" y="1.5" width="11" height="11" rx="5.5" fill="#fff" stroke="#222" stroke-width="2"/>')}Un poble en una generació</li>` +
      `<li>${mostra('<path d="M1 7H33" stroke="#555" stroke-width="4" stroke-dasharray="5 4"/><rect x="11.5" y="1.5" width="11" height="11" rx="5.5" fill="#fff" stroke="#767385" stroke-width="1.5" stroke-dasharray="2.5 2"/>')}No en sabem el lloc</li></ul>` +
      (n ? `<button class="neteja" data-neteja>Treu els filtres</button>` : '') +
      falten.map((t) => `<p class="nota">${t}</p>`).join('');
    if (ara) filtresEl.querySelector<HTMLElement>(`[data-${ara[0]}="${ara[1]}"]`)?.focus({ preventScroll: true });
  }

  function suggereix(q: string) {
    const el = filtresEl.querySelector('.sugg');
    if (!el) return;
    const t = pla(q.trim());
    const ids = t.length < 2 ? [] : [...entrada.posicio.keys()].filter((id) => entrada.tree.persones[id] && pla(nomDe(id)).includes(t)).slice(0, 8);
    el.innerHTML = ids.map((id) => `<button data-de="${esc(id)}">${esc(nomDe(id))} <small>${esc(String(entrada.tree.persones[id].naixement.year ?? ''))}</small></button>`).join('');
  }

  // ── Mapa ────────────────────────────────────────────────────────────────
  function calcula() {
    entrada = o.dades();
    if (!de || !entrada.tree.persones[de]) de = entrada.arrel;
    if (vista === 'metro') calculaMetro();
    else if (vista === 'llocs') dades = dadesMapa(entrada.tree, entrada.llocs, entrada.posicio, f);
    else {
      mig = migracions(entrada.tree, entrada.llocs, entrada.posicio, f, mov);
      rang = decades(mig);
      if (dec !== null) dec = rang ? Math.max(rang[0], Math.min(rang[1], dec)) : null;
      ara();
    }
    capa.dataset.vista = vista;
    for (const b of capa.querySelectorAll<HTMLElement>('[data-vista]')) if (b !== capa) b.setAttribute('aria-pressed', String(b.dataset.vista === vista));
    tempsEl.hidden = vista !== 'migracions' || !rang;
    $('#mgtitol').innerHTML = `Mapa <span class="de">${esc(entrada.titol)}</span>`;
    if (vista === 'llocs') $('.compte').textContent = `${persones(dades.persones)} · ${llocsN(dades.punts.length)}`;
    metroEl.hidden = vista !== 'metro';
    xipEl.hidden = !f.persona || vista === 'metro';
    xipEl.innerHTML = f.persona ? `<span>Llocs de <b>${esc(nomDe(f.persona))}</b></span><button data-tothom>Mostra’ls tots</button>` : '';
    const vius = new Set(dades.punts.map((p) => p.nom));
    sel = sel.filter((n) => vius.has(n));
  }

  // ── Metro (4.11) ────────────────────────────────────────────────────────
  function calculaMetro() {
    const { tree, llocs, posicio } = entrada;
    pla11 = metro(tree, llocs, de!, liniesTriades(), esArrel() ? (id) => posicio.get(id)?.ll : undefined);
    const s = selMetro;
    if (s && !('estacio' in s ? pla11.estacions.some((e) => e.clau === s.estacio) : pla11.linies.some((l) => l.ll === s.linia))) selMetro = null;
    const n = pla11.files.length;
    $('.compte').textContent = `Orígens de ${nomDe(de!)}: ${pla11.coneguts} ${pla11.coneguts === 1 ? 'avantpassat' : 'avantpassats'} amb lloc · ${n} ${n === 1 ? 'poble' : 'pobles'}`;
  }
  function pintaMetro() {
    const m = pla11!, { left, top } = { left: metroEl.scrollLeft, top: metroEl.scrollTop };
    if (!m.linies.length) {
      metroEl.innerHTML =
        `<div class="senseplanol"><h3>Encara no hi ha plànol de ${esc(nomDe(de!))}</h3><p>No sabem el lloc de naixement de cap dels seus avantpassats${m.besavisFora === 8 && !m.sense.length ? ', o no en té cap a l’arbre' : ''}. Quan n’hi hagi algun a les fitxes, aquí en sortirà la línia.</p>` +
        (esArrel() ? '' : `<button class="boto" data-de="${esc(entrada.arrel)}">Torna a ${esc(nomDe(entrada.arrel))}</button>`) +
        `</div>`;
      return;
    }
    const s = selMetro;
    const viu = !s
      ? null
      : 'estacio' in s
        ? camins(m, s.estacio)
        : { estacions: new Set(m.estacions.filter((e) => e.linies.includes(s.linia)).map((e) => e.clau)), trams: new Set<unknown>(m.trams.filter((t) => t.ll === s.linia)) };
    const focus = document.activeElement instanceof SVGElement && metroEl.contains(document.activeElement) ? Object.entries(document.activeElement.dataset)[0] : undefined;
    const noms = matchMedia('(max-width: 760px)').matches ? 116 : 176;
    metroEl.innerHTML = dibuixaMetro(m, {
      tree: entrada.tree, persona: de!, num: entrada.posicio.get(de!)?.num ?? 1, ample: metroEl.clientWidth - noms - 2,
      color: (ll) => PALETTE[ll] ?? '#888888', viu, ...(s && 'estacio' in s ? { triada: s.estacio } : {}),
    });
    metroEl.scrollLeft = aLaDreta ? metroEl.scrollWidth : left;
    // De sortida es veu la persona, que pot ser a les files de baix
    const ella = m.estacions.find((e) => !e.col)!;
    metroEl.scrollTop = aLaDreta ? ella.y1 + 60 - metroEl.clientHeight * 0.75 : top;
    aLaDreta = false;
    if (focus) [...metroEl.querySelectorAll<SVGElement>(`[data-${focus[0]}]`)].find((x) => x.dataset[focus[0]] === focus[1])?.focus({ preventScroll: true });
  }
  function tocaMetro(el: SVGElement) {
    selMetro = el.dataset.estacio !== undefined ? { estacio: el.dataset.estacio } : { linia: Number(el.dataset.linia) };
    pintaPanell();
    pintaMetro();
    if (!('estacio' in selMetro)) return;
    // Que el panell (o la columna de noms) no tapi l'estació
    const e = metroEl.querySelector('.es.triada .ca')?.getBoundingClientRect(), z = metroEl.getBoundingClientRect(), p = panellEl.getBoundingClientRect();
    if (!e) return;
    const baix = matchMedia('(max-width: 760px)').matches;
    const fons = baix ? p.top : z.bottom, dreta = baix ? z.right : p.left;
    if (e.bottom > fons - 20) metroEl.scrollTop += e.bottom - fons + 60;
    if (e.right > dreta - 20) metroEl.scrollLeft += e.right - dreta + 60;
  }
  /** Qui va néixer a l'estació, o el recorregut d'una línia des dels orígens fins a la persona. */
  function blocMetro(): string {
    const m = pla11!, s = selMetro!, { tree, posicio } = entrada;
    const anys = anysNaixement(tree, posicio);
    const ctx = { tree, persona: de!, num: posicio.get(de!)?.num ?? 1 };
    const colorLl = (ll: number) => PALETTE[ll] ?? '#888888';
    const li = (id: string, ll: number, col: number, lloc?: string) => {
      const a = anys.get(id), [g] = nomColumna(ctx, col);
      return (
        `<li><i style="background:${colorLl(ll)}"></i><div><b>${esc(nomDe(id))}</b><small>${esc(col ? (col <= 4 ? `${g} · generació ${ctx.num + col}` : `Generació ${ctx.num + col}`) : `Generació ${ctx.num}`)}${a ? ` · n. ${a.est ? 'c. ' : ''}${a.any}` : ''}</small>` +
        (lloc ? `<span>${lloc}</span>` : '') +
        `<p><button data-arbre="${esc(id)}">Mostra-la a l’arbre</button><button data-fitxa="${esc(id)}">Fitxa</button></p></div></li>`
      );
    };
    const fila = new Map(m.files.map((x) => [x.lloc, x]));
    const perAny = (a: string, b: string) => (anys.get(a)?.any ?? 9999) - (anys.get(b)?.any ?? 9999);
    if ('estacio' in s) {
      const e = m.estacions.find((x) => x.clau === s.estacio)!;
      const linia = m.linies.filter((l) => e.linies.includes(l.ll)).map((l) => `<span><i style="background:${colorLl(l.ll)}"></i>${esc(l.nom)}</span>`).join('');
      return (
        `<p class="parts">${linia}</p><section><h3>${esc(e.lloc ?? 'Lloc desconegut')}</h3><p class="nota">${e.lloc ? `${persones(e.ids.length)} ${e.ids.length === 1 ? 'nascuda' : 'nascudes'} en aquesta generació` : 'No en sabem el lloc de naixement'}</p>` +
        `<ul>${[...e.ids].sort(perAny).map((id) => li(id, m.linies.find((l) => m.perLinia.get(l.ll)?.get(e.clau)?.includes(id))?.ll ?? e.linies[0], e.col)).join('')}</ul></section>`
      );
    }
    const l = m.linies.find((x) => x.ll === s.linia)!;
    const es = m.estacions.filter((e) => e.linies.includes(l.ll));
    // Dels orígens cap a la persona; a les estacions compartides amb altres línies, només qui hi ha de baix d'aquesta
    const pobles = [...new Set(es.filter((e) => e.lloc).map((e) => fila.get(e.lloc!)!.nom))];
    const gent = new Set(es.filter((e) => e.col && e.lloc).flatMap((e) => m.perLinia.get(l.ll)!.get(e.clau) ?? []));
    return (
      `<section><h3>Línia ${esc(l.nom)}</h3><p class="nota">${gent.size} ${gent.size === 1 ? 'avantpassat' : 'avantpassats'} amb lloc · ${pobles.length} ${pobles.length === 1 ? 'poble' : 'pobles'}: ${pobles.map(esc).join(', ')}</p><ul>` +
      es.flatMap((e) => [...(m.perLinia.get(l.ll)!.get(e.clau) ?? [])].sort(perAny).map((id) => li(id, l.ll, e.col, e.lloc ? esc(e.lloc) : '<em>Lloc desconegut</em>'))).join('') +
      `</ul></section>`
    );
  }

  // ── Línia del temps ─────────────────────────────────────────────────────
  /** El que es veu a la dècada triada: punts i enllaços (els filtres ja hi són aplicats), comptador i lliscador. */
  function ara() {
    const v = visibles(entrada.tree, mig, entrada.llocs, entrada.posicio, dec);
    dades = { punts: v.punts, sense: mig.sense, persones: new Set(v.punts.flatMap((p) => p.persones.map((x) => x.id))).size };
    enllacosVis = v.enllacos;
    const vives = new Set(enllacosVis.map(clauEnllac));
    selFletxa = new Set([...selFletxa].filter((k) => vives.has(k)));
    const ids = (es: Enllac[]) => new Set(es.map((e) => e.id));
    const deFora = ids(enllacosVis.filter((e) => e.tipus === 'pares' && e.de !== e.a));
    const delPoble = [...ids(enllacosVis.filter((e) => e.tipus === 'pares' && e.de === e.a))].filter((x) => !deFora.has(x)).length;
    const vida = ids(enllacosVis.filter((e) => e.tipus === 'vida')).size;
    $('.compte').textContent =
      [mov.has('pares') ? `Nascuts en un altre poble que els pares: ${deFora.size} · al mateix: ${delPoble}` : '', mov.has('vida') ? `es van traslladar: ${vida}` : ''].filter(Boolean).join(' · ') || 'Tria algun moviment als filtres';
    if (!rang) return;
    lliscador.min = String(rang[0]);
    lliscador.max = String(rang[1] + 10);
    lliscador.value = String(dec ?? rang[1] + 10);
    const text = dec === null ? 'Tot' : `${dec}–${String(dec + 9).slice(2)}`;
    $('.temps output').textContent = text;
    lliscador.setAttribute('aria-valuetext', text);
  }
  /** Un pas de la línia del temps: no torna a calcular ni a pintar els filtres. */
  function posaDecada(d: number | null) {
    dec = d;
    ara();
    const vius = new Set(dades.punts.map((p) => p.nom));
    sel = sel.filter((n) => vius.has(n));
    pintaPanell();
    pintaPunts();
  }
  function atura() {
    clearInterval(rellotge);
    rellotge = 0;
    const b = $('[data-play]');
    b.innerHTML = PLAY;
    b.setAttribute('aria-label', 'Reprodueix');
  }
  function reprodueix() {
    if (!rang) return;
    clearInterval(rellotge);
    const b = $('[data-play]');
    b.innerHTML = PAUSA;
    b.setAttribute('aria-label', 'Pausa');
    rellotge = window.setInterval(() => {
      if (!rang || dec === null) return atura();
      // després de l'última dècada, tot
      if (dec >= rang[1]) return atura(), posaDecada(null);
      posaDecada(dec + 10);
    }, PAS / (rapid ? 2 : 1));
  }

  function enquadra() {
    if (!mapa || !Lfl) return;
    const ps = dades.punts;
    if (!ps.length) return void mapa.setView([41.7, 1.9], 6, { animate: false });
    if (ps.length === 1) return void mapa.setView([ps[0].lat, ps[0].lon], 10, { animate: false });
    // El Marroc o París allunyen massa: de sortida s'enquadra on hi ha el 95 % de la gent
    const tall = (xs: { v: number; n: number }[], q: number) => {
      xs.sort((a, b) => a.v - b.v);
      const tot = xs.reduce((a, x) => a + x.n, 0);
      let s = 0;
      return xs.find((x) => (s += x.n) >= tot * q)!.v;
    };
    const eix = (k: 'lat' | 'lon') => ps.map((p) => ({ v: p[k], n: p.persones.length }));
    const retalla = !f.persona && ps.length > 8;
    const a = retalla ? 0.025 : 0, b = retalla ? 0.975 : 1;
    mapa.fitBounds(
      Lfl.latLngBounds([tall(eix('lat'), a), tall(eix('lon'), a)], [tall(eix('lat'), b), tall(eix('lon'), b)]),
      { padding: [36, 36], maxZoom: 11, animate: false },
    );
  }

  function pintaPunts() {
    if (vista === 'metro') return pintaMetro();
    if (!mapa || !Lfl || !capaPunts) return;
    capaPunts.clearLayers();
    const migra = vista === 'migracions';
    const gs = migra ? agrupa(dades.punts, mapa.getZoom() ?? 6, radiMigracions, 11, true) : agrupa(dades.punts, mapa.getZoom() ?? 6);
    const interns = pintaFletxes(gs);
    // els grans a sota perquè no tapin els petits
    for (const g of [...gs].sort((a, b) => b.r - a.r)) {
      const grup = g.punts.length > 1;
      const triat = g.punts.some((p) => sel.includes(p.nom));
      const mida = Math.max(migra ? 28 : 32, (g.r + 3) * 2);
      const dins = interns[gs.indexOf(g)] || 0;
      const nom = grup ? `${llocsN(g.punts.length)}: ${g.punts.slice(0, 4).map((p) => p.nom).join(', ')}${g.punts.length > 4 ? '…' : ''}` : g.punts[0].nom;
      const text = `${nom} — ${persones(g.persones.length)}${dins ? `, ${dins} amb trasllats a dins del grup` : ''}`;
      const m = Lfl.marker([g.lat, g.lon], {
        icon: Lfl.divIcon({ className: `puntm${triat ? ' triat' : ''}${grup ? ' grup' : ''}`, html: migra ? svgPunt([{ color: grup ? '#EFEBF8' : '#fff', n: 1 }], g.r, g.perRevisar, dins || undefined) : svgPunt(talls(g.persones, color, PALETTE, maxGen()), g.r, g.perRevisar, grup ? g.persones.length : undefined), iconSize: [mida, mida], iconAnchor: [mida / 2, mida / 2] }),
        title: text,
        alt: text,
        keyboard: true,
        riseOnHover: true,
      });
      m.on('click', () => toca(g));
      m.addTo(capaPunts);
    }
  }

  /** 4.10: les fletxes, en un SVG propi sota els punts. Torna, per grup, la gent que s'ha mogut entre els seus llocs. */
  function pintaFletxes(gs: Grup[]): number[] {
    if (!mapa || !svgFletxes) return [];
    if (vista !== 'migracions') return (svgFletxes.innerHTML = ''), [];
    const { fletxes: fs, interns } = fletxes(enllacosVis, gs);
    const pos = gs.map((g) => ({ ...mapa!.latLngToLayerPoint([g.lat, g.lon]), r: g.r + 1 }));
    const triada = (x: Fletxa) => x.enllacos.some((e) => selFletxa.has(clauEnllac(e)));
    const focus = document.activeElement?.getAttribute('data-fletxa');
    svgFletxes.innerHTML = fs
      .map((x) => {
        const vida = x.tipus === 'vida';
        const w = vida ? 2.4 : gruix(x.n);
        const a = arc({ ...pos[x.i] }, { ...pos[x.j] }, w, vida ? 0.34 : 0.18);
        const k = parts(x.enllacos, color)[0].k;
        const c = colorDe({ ll: k, num: k });
        const tr = triada(x);
        const o = tr ? 1 : selFletxa.size ? Math.min(0.25, opacitat(x.enllacos, dec)) : opacitat(x.enllacos, dec);
        const ratlles = vida ? ' stroke-dasharray="1 6" stroke-linecap="round"' : x.pont ? ` stroke-dasharray="${8 + w} 6"` : '';
        const nom = (i: number) => gs[i].punts[0].nom + (gs[i].punts.length > 1 ? ` i ${gs[i].punts.length - 1} més` : '');
        const t = esc(`${nom(x.i)} → ${nom(x.j)}: ${persones(x.n)}`);
        return (
          `<g class="fletxa${tr ? ' triada' : ''}" opacity="${o.toFixed(2)}"><path class="halo" d="${a.cami}" stroke-width="${w + 2.5}"/>` +
          `<path d="${a.cami}" stroke="${c}" stroke-width="${w}"${ratlles}/><path d="${a.punta}" class="punta" fill="${c}"/></g>` +
          `<path class="toc" d="${a.cami}" data-fletxa="${x.clau}" data-claus="${esc([...new Set(x.enllacos.map(clauEnllac))].join('\n'))}" role="button" tabindex="0" aria-label="${t}"><title>${t}</title></path>`
        );
      })
      .join('');
    if (focus) svgFletxes.querySelector<SVGElement>(`[data-fletxa="${focus}"]`)?.focus({ preventScroll: true });
    return interns;
  }

  function tocaFletxa(el: Element) {
    atura();
    sel = [];
    selFletxa = new Set(el.getAttribute('data-claus')!.split('\n'));
    const cami = el as SVGPathElement;
    const mig0 = cami.getPointAtLength(cami.getTotalLength() / 2);
    pintaPanell();
    pintaPunts();
    if (mapa) mostra(mapa.layerPointToLatLng([mig0.x, mig0.y]));
  }

  /** Tocar un grup fa zoom fins que se separa; si ja no es pot (mateix punt), n'obre la gent. */
  function toca(g: Grup) {
    if (g.punts.length > 1 && mapa && Lfl) {
      const b = Lfl.latLngBounds(g.punts.map((p) => [p.lat, p.lon] as [number, number]));
      const z = Math.min(MAX_ZOOM_GRUP, mapa.getBoundsZoom(b, false, Lfl.point(80, 80)));
      if (mapa.getZoom() < MAX_ZOOM_GRUP) {
        buidaSel();
        pintaPanell();
        return void mapa.setView(b.getCenter(), Math.max(z, mapa.getZoom() + 1));
      }
    }
    atura();
    selFletxa.clear();
    sel = g.punts.map((p) => p.nom);
    pintaPanell();
    pintaPunts();
    mostra([g.lat, g.lon]);
  }
  /** Que el panell no tapi el que s'acaba de tocar. */
  function mostra(p: Lf.LatLngExpression) {
    const baix = matchMedia('(max-width: 760px)').matches;
    mapa?.panInside(p, { paddingTopLeft: [60, 60], paddingBottomRight: baix ? [60, panellEl.offsetHeight + 60] : [panellEl.offsetWidth + 60, 60] });
  }

  // ── Panell ──────────────────────────────────────────────────────────────
  function pintaPanell() {
    const ps: Punt[] = vista === 'metro' ? [] : sel.map((n) => dades.punts.find((p) => p.nom === n)!).filter(Boolean);
    const es = vista === 'migracions' ? enllacosVis.filter((e) => selFletxa.has(clauEnllac(e))) : [];
    const ambMetro = vista === 'metro' && !!selMetro;
    panellEl.hidden = !ps.length && !es.length && !ambMetro;
    capa.classList.toggle('ambpanell', !panellEl.hidden);
    if (panellEl.hidden) return void (panellEl.innerHTML = '');
    const bloc = (p: Punt) =>
      `<section><h3>${esc(p.nom)}</h3><p class="nota">${persones(p.persones.length)}${p.perRevisar ? ' · <span class="perrev">lloc per revisar</span>' : ''}</p><ul>${p.persones
        .map(
          (x) =>
            `<li><i style="background:${colorDe(x)}"></i><div><b>${esc(x.nom)}</b><small>Generació ${x.num}${x.anys ? ` · ${esc(x.anys)}` : ''}</small>` +
            `<span>${x.fets.map((y) => esc(y.text)).join('<br>')}</span>` +
            `<p><button data-arbre="${esc(x.id)}">Mostra-la a l’arbre</button><button data-fitxa="${esc(x.id)}">Fitxa</button></p></div></li>`,
        )
        .join('')}</ul></section>`;
    const dalt = panellEl.scrollTop;
    panellEl.innerHTML = `<button class="tancap" data-tancapanell aria-label="Tanca la llista">×</button>${ambMetro ? blocMetro() : es.length ? blocFletxa(es) : ps.map(bloc).join('')}`;
    panellEl.scrollTop = ambMetro ? 0 : dalt;
  }

  /** La gent d'una fletxa, per parelles de llocs: qui va arribar i de qui venia. */
  function blocFletxa(es: Enllac[]) {
    const { tree, posicio, llocs } = entrada;
    const anys = anysNaixement(tree, posicio);
    const any = (id: string) => (anys.has(id) ? `${anys.get(id)!.est ? 'c. ' : ''}${anys.get(id)!.any}` : '');
    const lloc = new Map(llocs.map((l) => [l.nom, l]));
    const grups = new Map<string, Enllac[]>();
    for (const e of es) grups.set(clauEnllac(e), [...(grups.get(clauEnllac(e)) ?? []), e]);
    const n = (xs: Enllac[]) => new Set(xs.map((e) => e.id)).size;
    const nomPart = (k: number) => (color === 'llinatge' ? entrada.llinatges[k] : `Generació ${k}`) ?? '';
    const ps = parts(es, color);
    const resum = ps.length > 1 ? `<p class="parts">${ps.map((p) => `<span><i style="background:${colorDe({ ll: p.k, num: p.k })}"></i>${esc(nomPart(p.k))} ${p.n}</span>`).join('')}</p>` : '';
    return (
      resum +
      [...grups.values()]
        .sort((a, b) => n(b) - n(a))
        .map((g) => {
          const { de, a, tipus } = g[0];
          const km = distanciaKm(lloc.get(de) as { lat: number; lon: number }, lloc.get(a) as { lat: number; lon: number });
          const per = new Map<string, Enllac[]>();
          for (const e of g) per.set(e.id, [...(per.get(e.id) ?? []), e]);
          const files = [...per].sort((x, y) => (x[1][0].any ?? 9999) - (y[1][0].any ?? 9999));
          return (
            `<section><h3>${esc(de)} → ${esc(a)}</h3><p class="nota">${persones(per.size)} · ${km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km en línia recta${tipus === 'vida' ? ' · trasllats dins d’una vida' : ''}</p><ul>` +
            files
              .map(([id, xs]) => {
                const text =
                  tipus === 'vida'
                    ? xs.map((e) => esc(e.text ?? '')).join('<br>')
                    : xs.map((e) => `${e.salt ? `Descendent de <b>${esc(nomDe(e.pare!))}</b>` : `De <b>${esc(nomDe(e.pare!))}</b>`}${any(e.pare!) ? ` (${any(e.pare!)})` : ''}${e.salt ? ` <em>· salta ${e.salt} ${e.salt === 1 ? 'generació' : 'generacions'}</em>` : ''}`).join('<br>');
                return (
                  `<li><i style="background:${colorDe(xs[0])}"></i><div><b>${esc(nomDe(id))}</b><small>Generació ${xs[0].num}${any(id) ? ` · n. ${any(id)}` : ''}</small><span>${text}</span>` +
                  `<p><button data-arbre="${esc(id)}">Mostra-la a l’arbre</button><button data-fitxa="${esc(id)}">Fitxa</button></p></div></li>`
                );
              })
              .join('') +
            `</ul></section>`
          );
        })
        .join('')
    );
  }

  function pinta() {
    calcula();
    pintaFiltres();
    pintaPanell();
    pintaPunts();
  }
  /** Un filtre ha canviat: es torna a calcular i a pintar, sense moure el mapa. */
  const canvi = () => pinta();

  async function munta() {
    try {
      Lfl = await carregaLeaflet();
    } catch (e) {
      mapaEl.innerHTML = `<p class="estat error">${esc(e instanceof Error ? e.message : 'No s’ha pogut carregar el mapa.')}</p>`;
      return;
    }
    if (mapa || capa.hidden) return;
    mapaEl.innerHTML = '';
    mapa = Lfl.map(mapaEl, { zoomControl: false, attributionControl: true });
    Lfl.control.zoom({ position: 'topleft', zoomInTitle: 'Apropa', zoomOutTitle: 'Allunya' }).addTo(mapa);
    Lfl.tileLayer(TESSELLES, { maxZoom: 18, attribution: ATRIBUCIO, className: 'fonsclar', referrerPolicy: 'strict-origin' } as never).addTo(mapa);
    capaPunts = Lfl.layerGroup().addTo(mapa);
    const pane = mapa.createPane('fletxes');
    pane.style.zIndex = '450';
    svgFletxes = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgFletxes.setAttribute('class', 'fletxes leaflet-zoom-hide');
    pane.append(svgFletxes);
    svgFletxes.addEventListener('click', (e) => {
      const el = (e.target as Element).closest('[data-fletxa]');
      if (el) tocaFletxa(el);
    });
    svgFletxes.addEventListener('keydown', (e) => {
      const el = (e.target as Element).closest('[data-fletxa]');
      if (el && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(), e.stopPropagation(), tocaFletxa(el);
    });
    mapa.setView([41.7, 1.9], 6);
    mapa.on('zoomend viewreset', () => vista !== 'metro' && pintaPunts());
    if (vista !== 'metro') enquadra(), (enquadrar = false);
    pintaPunts();
  }

  function obre(persona?: string) {
    if (capa.hidden) abans = document.activeElement;
    entrada = o.dades();
    if (entrada.arbre !== arbre) {
      arbre = entrada.arbre;
      f = filtresInicials();
      de = undefined;
      liniesAltres.clear();
      aLaDreta = true;
      mov = new Set(['pares']);
      dec = null;
      buidaSel();
      enquadrar = true;
    }
    if (!de || !entrada.tree.persones[de]) de = entrada.arrel;
    if (persona) (f.persona = persona), (vista = 'llocs'), buidaSel(), (enquadrar = true);
    else if (f.persona) delete f.persona, (enquadrar = true);
    capa.hidden = false;
    capa.classList.remove('ambfiltres');
    obreFiltres.setAttribute('aria-expanded', 'false');
    document.body.classList.add('ambmapagran');
    pinta();
    if (mapa) {
      mapa.invalidateSize({ animate: false });
      if (enquadrar && vista !== 'metro') enquadra(), (enquadrar = false);
      pintaPunts();
    } else void munta();
    $<HTMLButtonElement>('[data-tanca]').focus({ preventScroll: true });
  }
  function triaPersona(id: string) {
    if (id !== de) liniesAltres.clear();
    de = id;
  }
  function tanca() {
    if (capa.hidden) return;
    atura();
    capa.hidden = true;
    document.body.classList.remove('ambmapagran');
    if (abans instanceof HTMLElement && abans.isConnected) abans.focus({ preventScroll: true });
  }

  // A tot el document (en repintar, el focus es pot perdre) i abans que ningú; si hi ha res a sobre del mapa, no fa res.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || capa.hidden || document.getElementById('visorfoto') || document.body.classList.contains('ambeditor') || document.body.classList.contains('ambfitxagran')) return;
    e.stopPropagation();
    if (capa.classList.contains('ambfiltres')) capa.classList.remove('ambfiltres');
    else if (sel.length || selFletxa.size || selMetro) buidaSel(), pintaPanell(), pintaPunts();
    else tanca();
  }, true);
  capa.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.hasAttribute('data-cercade')) suggereix(t.value);
    if (t === lliscador && rang) atura(), posaDecada(+t.value > rang[1] ? null : +t.value);
  });
  capa.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.hasAttribute('data-avant')) return;
    f.avantpassatsDe = t.checked ? de : undefined;
    canvi();
  });
  capa.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    const d = b.dataset;
    const alterna = <T>(s: Set<T>, k: T) => void (s.has(k) ? s.delete(k) : s.add(k));
    if ('tanca' in d) return tanca();
    if (b === obreFiltres) {
      buidaSel();
      pintaPanell();
      pintaPunts();
      capa.classList.add('ambfiltres');
      return b.setAttribute('aria-expanded', 'true');
    }
    if ('tancafiltres' in d) {
      capa.classList.remove('ambfiltres');
      return obreFiltres.setAttribute('aria-expanded', 'false');
    }
    if ('tancapanell' in d) return buidaSel(), pintaPanell(), pintaPunts();
    if (d.vista) {
      if (d.vista === vista) return;
      atura();
      vista = d.vista as Vista;
      buidaSel();
      // «Obre al mapa» d'una persona i després «Metro»: els seus orígens
      if (vista === 'metro') triaPersona(f.persona ?? de!), (aLaDreta = true);
      pinta();
      if (vista !== 'metro' && enquadrar && mapa) enquadra(), (enquadrar = false), pintaPunts();
      return;
    }
    if ('play' in d) {
      if (rellotge) return atura();
      if (!rang) return;
      if (dec === null || dec >= rang[1]) posaDecada(rang[0]);
      return reprodueix();
    }
    if ('rapid' in d) {
      rapid = !rapid;
      b.setAttribute('aria-pressed', String(rapid));
      return void (rellotge && reprodueix());
    }
    if ('tothom' in d) return delete f.persona, canvi();
    if (d.arbre !== undefined) return tanca(), o.obre(d.arbre);
    if (d.fitxa !== undefined) return o.fitxa(d.fitxa);
    if (d.color) color = d.color as ModeColor;
    else if (d.tipus) alterna(f.tipus, d.tipus as TipusLloc);
    else if (d.mov) alterna(mov, d.mov as Moviment);
    else if (d.gen !== undefined) alterna(f.gens, Number(d.gen));
    else if (d.ll !== undefined) alterna(vista === 'metro' ? liniesTriades() : f.llinatges, Number(d.ll));
    else if (d.de !== undefined && vista === 'metro') buidaSel(), triaPersona(d.de), (aLaDreta = true), f.avantpassatsDe && (f.avantpassatsDe = d.de);
    else if (d.de !== undefined) (de = d.de), (f.avantpassatsDe = d.de);
    else if ('neteja' in d) (f = filtresInicials()), (mov = new Set(['pares'])), triaPersona(entrada.arrel), buidaSel(), (aLaDreta = true);
    else return;
    // triar un filtre surt del mode «llocs d'una persona»
    delete f.persona;
    canvi();
  });

  metroEl.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<SVGElement>('[data-estacio], [data-linia]');
    if (el) tocaMetro(el);
    else if (selMetro && (e.target as Element).closest('.planol')) buidaSel(), pintaPanell(), pintaMetro();
  });
  metroEl.addEventListener('keydown', (e) => {
    const el = (e.target as Element).closest<SVGElement>('[data-estacio], [data-linia]');
    if (el && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(), e.stopPropagation(), tocaMetro(el);
  });
  let mida = 0;
  new ResizeObserver(() => {
    if (capa.hidden || vista !== 'metro' || metroEl.clientWidth === mida) return;
    mida = metroEl.clientWidth;
    pintaMetro();
  }).observe(metroEl);

  // Botó de la capçalera (a les pantalles estretes, l'opció és al menú «⋯»).
  const eines = document.querySelector('header .eines');
  if (eines && !document.getElementById('botmapa')) {
    const boto = document.createElement('button');
    boto.className = 'boto amb-icona';
    boto.id = 'botmapa';
    boto.title = 'On van néixer, viure i morir';
    boto.innerHTML = `${ICONA}<span>Mapa</span>`;
    boto.addEventListener('click', () => obre());
    eines.prepend(boto);
  }

  return { obre, tanca, refresca: () => !capa.hidden && pinta() };
}
