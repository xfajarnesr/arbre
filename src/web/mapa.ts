// Pantalla «Mapa» (4.9): on van néixer, morir, unir-se i viure les persones de l'arbre. Un «formatget» per lloc
// (color per llinatge o per generació), agrupats quan es taparien; filtres a la columna de l'esquerra (al mòbil, un
// full des de baix) i la gent d'un lloc en un panell a la dreta (al mòbil, a baix). Només llegeix.
// Leaflet (mapa.js) es baixa en obrir-la, com a «Llocs».
import type * as Lf from 'leaflet';
import type { Tree } from '../model/types';
import { esc, genNom, PALETTE } from '../viz/theme';
import { carregaLeaflet } from './llocs';
import {
  agrupa, colorGeneracio, dadesMapa, filtresInicials, NOM_FET, talls, TIPUS_FET,
  type DadesMapa, type Filtres, type Grup, type ModeColor, type PosicioPersona, type Punt, type Tall,
} from './mapaDades';
import type { TipusLloc } from './fitxaGranDades';

type L = typeof Lf;

export interface EntradaMapa {
  tree: Tree;
  llocs: { nom: string; lat?: number; lon?: number; perRevisar?: boolean }[];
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
    `<div class="cap"><h2 id="mgtitol">Mapa</h2><p class="compte" aria-live="polite"></p><button class="boto" data-tanca>Tanca</button></div>` +
    `<div class="cos"><aside class="filtresm" aria-label="Filtres"></aside>` +
    `<div class="zona"><div class="mapa"><p class="carregant">Carregant el mapa…</p></div><div class="xippersona" hidden></div>` +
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
    const nTriats = [f.gens.size, f.llinatges.size, f.tipus.size < TIPUS_FET.length ? 1 : 0, f.avantpassatsDe ? 1 : 0].filter(Boolean).length;
    obreFiltres.innerHTML = nTriats ? `Filtres <b>${nTriats}</b>` : 'Filtres';
    const sense = dades.sense;
    const detObert = filtresEl.querySelector('details')?.open;
    const ara = document.activeElement instanceof HTMLElement && filtresEl.contains(document.activeElement) ? document.activeElement : null;
    const focus = ara && Object.entries(ara.dataset)[0];
    filtresEl.innerHTML =
      `<div class="capfull"><h3>Filtres</h3><button class="boto" data-tancafiltres>Fet</button></div>` +
      `<fieldset><legend>Color</legend><div class="segment">${xip('color', 'llinatge', 'Llinatge', color === 'llinatge')}${xip('color', 'generacio', 'Generació', color === 'generacio')}</div></fieldset>` +
      `<fieldset><legend>Què s’hi mostra</legend><div class="xips">${TIPUS_FET.map((t) => xip('tipus', t, NOM_FET[t], f.tipus.has(t))).join('')}</div></fieldset>` +
      `<fieldset><legend>Generació</legend><div class="xips">${entrada.gens
        .map((g) => xip('gen', g.num, [g.num, nomGen(g.g)].filter(Boolean).join(' '), f.gens.has(g.num), color === 'generacio' ? colorGeneracio(g.num, maxGen()) : undefined, genNom(g.g)))
        .join('')}</div></fieldset>` +
      `<fieldset><legend>Llinatge</legend><div class="xips">${entrada.llinatges
        .map((n, i) => xip('ll', i, n, f.llinatges.has(i), color === 'llinatge' ? PALETTE[i] : undefined))
        .join('')}</div></fieldset>` +
      `<fieldset class="avant"><legend>Avantpassats</legend><label class="marca"><input type="checkbox" data-avant${f.avantpassatsDe ? ' checked' : ''}> Només els avantpassats de <b>${esc(de ? nomDe(de) : '—')}</b></label>` +
      `<input type="search" data-cercade placeholder="Tria una altra persona" aria-label="Tria de qui mostrar els avantpassats" autocomplete="off"><div class="sugg"></div></fieldset>` +
      `<button class="neteja" data-neteja>Treu els filtres</button>` +
      (sense.length
        ? `<details class="sense"${detObert ? ' open' : ''}><summary>${llocsN(sense.length)} sense coordenades</summary><ul>${sense.map((s) => `<li>${esc(s.nom)} <small>${persones(s.persones)}</small></li>`).join('')}</ul></details>`
        : '<p class="nota">Tots els llocs que surten tenen coordenades.</p>');
    if (focus) filtresEl.querySelector<HTMLElement>(`[data-${focus[0]}="${focus[1]}"]`)?.focus({ preventScroll: true });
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
    dades = dadesMapa(entrada.tree, entrada.llocs, entrada.posicio, f);
    $('#mgtitol').textContent = `Mapa — ${entrada.titol}`;
    $('.compte').textContent = `${persones(dades.persones)} · ${llocsN(dades.punts.length)}`;
    xipEl.hidden = !f.persona;
    xipEl.innerHTML = f.persona ? `<span>Llocs de <b>${esc(nomDe(f.persona))}</b></span><button data-tothom>Mostra’ls tots</button>` : '';
    const vius = new Set(dades.punts.map((p) => p.nom));
    sel = sel.filter((n) => vius.has(n));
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
    if (!mapa || !Lfl || !capaPunts) return;
    capaPunts.clearLayers();
    const gs = agrupa(dades.punts, mapa.getZoom() ?? 6);
    // els grans a sota perquè no tapin els petits
    for (const g of [...gs].sort((a, b) => b.r - a.r)) {
      const grup = g.punts.length > 1;
      const triat = g.punts.some((p) => sel.includes(p.nom));
      const mida = Math.max(32, (g.r + 3) * 2);
      const nom = grup ? `${llocsN(g.punts.length)}: ${g.punts.slice(0, 4).map((p) => p.nom).join(', ')}${g.punts.length > 4 ? '…' : ''}` : g.punts[0].nom;
      const text = `${nom} — ${persones(g.persones.length)}`;
      const m = Lfl.marker([g.lat, g.lon], {
        icon: Lfl.divIcon({ className: `puntm${triat ? ' triat' : ''}${grup ? ' grup' : ''}`, html: svgPunt(talls(g.persones, color, PALETTE, maxGen()), g.r, g.perRevisar, grup ? g.persones.length : undefined), iconSize: [mida, mida], iconAnchor: [mida / 2, mida / 2] }),
        title: text,
        alt: text,
        keyboard: true,
        riseOnHover: true,
      });
      m.on('click', () => toca(g));
      m.addTo(capaPunts);
    }
  }

  /** Tocar un grup fa zoom fins que se separa; si ja no es pot (mateix punt), n'obre la gent. */
  function toca(g: Grup) {
    if (g.punts.length > 1 && mapa && Lfl) {
      const b = Lfl.latLngBounds(g.punts.map((p) => [p.lat, p.lon] as [number, number]));
      const z = Math.min(MAX_ZOOM_GRUP, mapa.getBoundsZoom(b, false, Lfl.point(80, 80)));
      if (mapa.getZoom() < MAX_ZOOM_GRUP) {
        sel = [];
        pintaPanell();
        return void mapa.setView(b.getCenter(), Math.max(z, mapa.getZoom() + 1));
      }
    }
    sel = g.punts.map((p) => p.nom);
    pintaPanell();
    pintaPunts();
    // que el panell no tapi el punt
    const baix = matchMedia('(max-width: 760px)').matches;
    mapa?.panInside([g.lat, g.lon], { paddingTopLeft: [30, 30], paddingBottomRight: baix ? [30, panellEl.offsetHeight + 30] : [panellEl.offsetWidth + 30, 30] });
  }

  // ── Panell ──────────────────────────────────────────────────────────────
  function pintaPanell() {
    const ps: Punt[] = sel.map((n) => dades.punts.find((p) => p.nom === n)!).filter(Boolean);
    panellEl.hidden = !ps.length;
    capa.classList.toggle('ambpanell', !!ps.length);
    if (!ps.length) return void (panellEl.innerHTML = '');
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
    panellEl.innerHTML = `<button class="tancap" data-tancapanell aria-label="Tanca la llista">×</button>${ps.map(bloc).join('')}`;
    panellEl.scrollTop = dalt;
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
    mapa.setView([41.7, 1.9], 6);
    mapa.on('zoomend', pintaPunts);
    enquadra();
    enquadrar = false;
    pintaPunts();
  }

  function obre(persona?: string) {
    if (capa.hidden) abans = document.activeElement;
    entrada = o.dades();
    if (entrada.arbre !== arbre) {
      arbre = entrada.arbre;
      f = filtresInicials();
      de = undefined;
      sel = [];
      enquadrar = true;
    }
    if (!de || !entrada.tree.persones[de]) de = entrada.arrel;
    if (persona) (f.persona = persona), (sel = []), (enquadrar = true);
    else if (f.persona) delete f.persona, (enquadrar = true);
    capa.hidden = false;
    capa.classList.remove('ambfiltres');
    obreFiltres.setAttribute('aria-expanded', 'false');
    document.body.classList.add('ambmapagran');
    pinta();
    if (mapa) {
      mapa.invalidateSize({ animate: false });
      if (enquadrar) enquadra(), (enquadrar = false);
      pintaPunts();
    } else void munta();
    $<HTMLButtonElement>('[data-tanca]').focus({ preventScroll: true });
  }
  function tanca() {
    if (capa.hidden) return;
    capa.hidden = true;
    document.body.classList.remove('ambmapagran');
    if (abans instanceof HTMLElement && abans.isConnected) abans.focus({ preventScroll: true });
  }

  // A tot el document (en repintar, el focus es pot perdre) i abans que ningú; si hi ha res a sobre del mapa, no fa res.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || capa.hidden || document.getElementById('visorfoto') || document.body.classList.contains('ambeditor') || document.body.classList.contains('ambfitxagran')) return;
    e.stopPropagation();
    if (capa.classList.contains('ambfiltres')) capa.classList.remove('ambfiltres');
    else if (sel.length) (sel = []), pintaPanell(), pintaPunts();
    else tanca();
  }, true);
  capa.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.hasAttribute('data-cercade')) suggereix(t.value);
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
      sel = [];
      pintaPanell();
      pintaPunts();
      capa.classList.add('ambfiltres');
      return b.setAttribute('aria-expanded', 'true');
    }
    if ('tancafiltres' in d) {
      capa.classList.remove('ambfiltres');
      return obreFiltres.setAttribute('aria-expanded', 'false');
    }
    if ('tancapanell' in d) return (sel = []), pintaPanell(), pintaPunts();
    if ('tothom' in d) return delete f.persona, canvi();
    if (d.arbre !== undefined) return tanca(), o.obre(d.arbre);
    if (d.fitxa !== undefined) return o.fitxa(d.fitxa);
    if (d.color) color = d.color as ModeColor;
    else if (d.tipus) alterna(f.tipus, d.tipus as TipusLloc);
    else if (d.gen !== undefined) alterna(f.gens, Number(d.gen));
    else if (d.ll !== undefined) alterna(f.llinatges, Number(d.ll));
    else if (d.de !== undefined) (de = d.de), (f.avantpassatsDe = d.de);
    else if ('neteja' in d) (f = filtresInicials()), (de = entrada.arrel);
    else return;
    // triar un filtre surt del mode «llocs d'una persona»
    delete f.persona;
    canvi();
  });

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
