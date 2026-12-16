// Pantalla «Llocs» (4.6, només editors; s'obre des del menú ⋯): els llocs de l'arbre amb quantes persones en fan
// servir cada un, filtres «sense coordenades» i «per revisar», un mapa petit amb el pin arrossegable i «Correcte»
// per marcar-lo com a revisat; i les parelles de llocs que podrien ser el mateix, per fusionar-les veient abans
// què canviarà. Leaflet (mapa.js) es baixa només en obrir-la. Tot es desa amb el motor (editaLloc, fusionaLlocs)
// i es pot desfer des de l'avís.
import type * as Lf from 'leaflet';
import { clauParella, duplicatsProbables, type Duplicat } from '../edit/llocs';
import { nomLloc, type Canvi, type CampsLloc, type Op } from '../edit/protocol';
import { esc } from '../viz/theme';
import type { Lloc, Sessio, UsosLloc } from './sessio';

type L = typeof Lf;
type Filtre = 'tots' | 'sense' | 'revisar' | 'repetits';

/**
 * Fons: tessel·les d'OpenStreetMap passades a gris clar amb CSS (.fonsclar), sense clau. (CARTO Positron, el previst,
 * des del desembre del 2026 demana clau d'API.) La política d'ús d'OSM demana un Referer: només s'hi envia l'origen,
 * mai l'adreça sencera (que porta ?api=).
 */
const TESSELLES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATRIBUCIO = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const INICI: [number, number] = [41.7, 1.9];
const PIN =
  '<svg viewBox="0 0 28 40" width="28" height="40" aria-hidden="true"><path d="M14 39C14 39 2 23 2 14a12 12 0 0 1 24 0c0 9-12 25-12 25z" fill="#5B2BB5" stroke="#fff" stroke-width="2"/><circle cx="14" cy="14" r="5" fill="#fff"/></svg>';

let promesa: Promise<L> | null = null;
/** Carrega mapa.js (Leaflet) un sol cop. */
export function carregaLeaflet(): Promise<L> {
  const w = window as unknown as { ArbreLeaflet?: L };
  if (w.ArbreLeaflet) return Promise.resolve(w.ArbreLeaflet);
  promesa ??= new Promise<L>((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'mapa.js';
    s.onload = () => (w.ArbreLeaflet ? ok(w.ArbreLeaflet) : ko(new Error('mapa.js no ha definit Leaflet')));
    s.onerror = () => {
      promesa = null;
      ko(new Error('No s’ha pogut baixar el mapa (mapa.js).'));
    };
    document.head.append(s);
  });
  return promesa;
}

export interface OpcionsLlocs {
  sessio(): Sessio | undefined;
  titol(): string;
  avis(text: string, op?: string, error?: boolean): void;
  obre(persona: string): void;
  /** Amaga l'avís que hi pugui haver d'abans (en obrir la pantalla). */
  amagaAvis?(): void;
}

const te = (l: Lloc) => l.lat !== undefined && l.lon !== undefined;
const fmt = (x: number) => x.toFixed(5);
const num = (s: string) => (s.trim() === '' ? NaN : Number(s.trim().replace(',', '.')));
const persones = (n: number) => `${n} ${n === 1 ? 'persona' : 'persones'}`;

const CLAU_DIFERENTS = 'arbre.llocsDiferents';
function diferents(arbre: string): Set<string> {
  try {
    return new Set((JSON.parse(localStorage.getItem(`${CLAU_DIFERENTS}|${arbre}`) || '[]') as string[]).filter((x) => typeof x === 'string'));
  } catch {
    return new Set();
  }
}
function desaDiferents(arbre: string, s: Set<string>) {
  try {
    localStorage.setItem(`${CLAU_DIFERENTS}|${arbre}`, JSON.stringify([...s]));
  } catch {
    /* sense emmagatzematge: només dura la sessió */
  }
}

/** Text curt d'un canvi de la previsió d'una fusió: «Naixement de Joan Prat». */
export function textCanvi(c: Canvi, nomPersona: (id: string) => string, parella: (unio: string) => string, adreca?: (id: string) => string): string {
  if (c.entitat === 'adreca') return `Adreça de ${adreca?.(c.id_entitat) ?? c.id_entitat}`;
  if (c.entitat === 'persona') return `${({ naix_lloc: 'Naixement', mort_lloc: 'Defunció' } as Record<string, string>)[c.camp] ?? c.camp} de ${nomPersona(c.id_entitat)}`;
  if (c.entitat === 'unio') return `${c.camp === 'div_lloc' ? 'Divorci' : 'Unió'} de ${parella(c.id_entitat)}`;
  return '';
}

export function creaLlocs(o: OpcionsLlocs) {
  const capa = document.createElement('div');
  capa.id = 'llocs';
  capa.hidden = true;
  capa.setAttribute('role', 'dialog');
  capa.setAttribute('aria-modal', 'true');
  capa.setAttribute('aria-labelledby', 'llocstitol');
  capa.innerHTML =
    `<div class="cap"><h2 id="llocstitol">Llocs</h2><button class="tanca" data-tanca aria-label="Tanca" title="Tanca">×</button></div>` +
    `<div class="barra"><div class="filtres" role="group" aria-label="Filtre"></div><input type="search" class="cercall" placeholder="Cerca un lloc" aria-label="Cerca un lloc" autocomplete="off"></div>` +
    `<div class="cos"><div class="llista" aria-live="polite"></div><div class="costat"><div class="mapa"><p class="carregant">Carregant el mapa…</p></div><div class="detall"></div></div></div>`;
  document.body.append(capa);
  const $ = <T extends HTMLElement>(s: string) => capa.querySelector<T>(s)!;
  const filtresEl = $('.filtres');
  const llistaEl = $('.llista');
  const detallEl = $('.detall');
  const mapaEl = $<HTMLDivElement>('.mapa');
  const cercaEl = $<HTMLInputElement>('.cercall');

  let filtre: Filtre = 'tots';
  let sel: string | null = null;
  let parella: Duplicat | null = null;
  let fusio: { queda: string; elimina: string; canvis: Canvi[]; error?: string } | null = null;
  /** Coordenades del pin si s'ha mogut i encara no s'ha desat. */
  let pin: { lat: number; lon: number } | null = null;
  let missatge: { text: string; error?: boolean } | null = null;

  let Lfl: L | null = null;
  let mapa: Lf.Map | null = null;
  let capaPunts: Lf.LayerGroup | null = null;
  let marcador: Lf.Marker | null = null;

  const s = () => o.sessio();
  const llocs = () => s()?.llocs ?? [];
  const lloc = (nom: string | null) => llocs().find((l) => l.nom === nom);
  let usos = new Map<string, UsosLloc>();
  const nPersones = (nom: string) => usos.get(nom)?.persones.size ?? 0;
  const nomPersona = (id: string) => {
    const p = s()?.tree.persones[id];
    return p ? [p.noms || '?', p.cognom1].filter(Boolean).join(' ') : id;
  };
  const parellaDe = (u: string) => (s()?.tree.unions[u]?.parella ?? []).map(nomPersona).join(' i ') || u;
  const duplicats = () => {
    const ss = s();
    return ss ? duplicatsProbables(llocs(), diferents(ss.arbre)) : [];
  };

  // ── Llista ───────────────────────────────────────────────────────────────
  function filtrats(): Lloc[] {
    const q = cercaEl.value.trim().toLocaleLowerCase('ca').normalize('NFD').replace(/\p{M}/gu, '');
    return llocs()
      .filter((l) => (filtre === 'sense' ? !te(l) : filtre === 'revisar' ? te(l) && l.perRevisar : true))
      .filter((l) => !q || l.nom.toLocaleLowerCase('ca').normalize('NFD').replace(/\p{M}/gu, '').includes(q))
      .sort((a, b) => nPersones(b.nom) - nPersones(a.nom) || a.nom.localeCompare(b.nom, 'ca'));
  }
  function estat(l: Lloc): string {
    if (!te(l)) return '<span class="marca sense">Sense coordenades</span>';
    if (l.perRevisar) return '<span class="marca revisar">Per revisar</span>';
    return '<span class="marca ok">✓</span>';
  }
  function pintaFiltres() {
    const ls = llocs();
    const n: Record<Filtre, number> = { tots: ls.length, sense: ls.filter((l) => !te(l)).length, revisar: ls.filter((l) => te(l) && l.perRevisar).length, repetits: duplicats().length };
    const nom: Record<Filtre, string> = { tots: 'Tots', sense: 'Sense coordenades', revisar: 'Per revisar', repetits: 'Possibles repetits' };
    filtresEl.innerHTML = (Object.keys(nom) as Filtre[])
      .map((f) => `<button class="xip${f === filtre ? ' actiu' : ''}" data-f="${f}" aria-pressed="${f === filtre}">${nom[f]} <b>${n[f]}</b></button>`)
      .join('');
  }
  function pintaLlista() {
    if (filtre === 'repetits') {
      const ds = duplicats();
      llistaEl.innerHTML = ds.length
        ? `<p class="nota">Parelles de llocs amb el nom semblant o el pin a menys de 2 km. Tria quin es queda: les fitxes de l’altre hi passaran.</p>` +
          ds
            .map((d) => {
              const motiu = [d.semblants ? 'noms semblants' : '', d.km !== undefined ? `${d.km.toLocaleString('ca')} km` : ''].filter(Boolean).join(' · ');
              const act = parella && clauParella(parella.a, parella.b) === clauParella(d.a, d.b);
              return `<div class="parella${act ? ' actiu' : ''}"><button class="tria" data-pa="${esc(d.a)}" data-pb="${esc(d.b)}"><b>${esc(d.a)}</b> <small>${persones(nPersones(d.a))}</small><br><b>${esc(d.b)}</b> <small>${persones(nPersones(d.b))}</small><br><small>${motiu}</small></button></div>`;
            })
            .join('')
        : '<p class="nota">No hi ha cap parella de llocs que sembli repetida.</p>';
      return;
    }
    const ls = filtrats();
    llistaEl.innerHTML = ls.length
      ? `<ul>${ls.map((l) => `<li><button class="lloc${l.nom === sel ? ' actiu' : ''}" data-l="${esc(l.nom)}"><span class="nom">${esc(l.nom)}</span><small>${persones(nPersones(l.nom))}</small>${estat(l)}</button></li>`).join('')}</ul>`
      : `<p class="nota">${filtre === 'sense' ? 'Tots els llocs tenen coordenades.' : filtre === 'revisar' ? 'No queda cap lloc per revisar.' : 'Cap lloc.'}</p>`;
  }

  // ── Detall ───────────────────────────────────────────────────────────────
  function pintaDetall() {
    const ss = s();
    if (fusio) return pintaFusio();
    if (filtre === 'repetits' && parella) {
      detallEl.innerHTML =
        `<h3>Són el mateix lloc?</h3><p class="nota">Tria quin nom es queda. Abans de fusionar veuràs què canviarà; després es pot desfer.</p>` +
        `<div class="accions"><button data-queda="${esc(parella.a)}" data-elimina="${esc(parella.b)}">Queda «${esc(parella.a)}»</button>` +
        `<button data-queda="${esc(parella.b)}" data-elimina="${esc(parella.a)}">Queda «${esc(parella.b)}»</button>` +
        `<button class="sec" data-diferents>No són el mateix</button></div>` + avis();
      return;
    }
    const l = lloc(sel);
    if (!l || !ss) {
      detallEl.innerHTML = `<p class="nota">Tria un lloc de la llista o un punt del mapa. Els llocs <b>per revisar</b> els ha ubicat Google: mira que el pin sigui al lloc i prem «Correcte». Si no hi és, arrossega’l.</p>` + avis();
      return;
    }
    const u = usos.get(l.nom);
    const coords = pin ?? (te(l) ? { lat: l.lat!, lon: l.lon! } : null);
    const qui = u ? [...u.persones].map((id) => `<button class="persona" data-obre="${esc(id)}">${esc(nomPersona(id))}</button>`).join('') : '';
    const altres = llocs().filter((x) => x.nom !== l.nom).sort((a, b) => a.nom.localeCompare(b.nom, 'ca'));
    const estatText = !coords ? 'Sense coordenades: <b>toca el mapa</b> on és el lloc.' : pin ? 'Pin mogut: prem «Correcte» per desar-lo.' : l.perRevisar ? 'Ubicat automàticament: comprova el pin.' : 'Revisat.';
    detallEl.innerHTML =
      `<h3>${esc(l.nom)}</h3><p class="nota">${estatText}</p>` +
      `<div class="camps">` +
      `<label class="camp"><span>Nom (forma local)</span><input data-c="nom_local" value="${esc(l.nomLocal || l.nom)}" autocomplete="off"></label>` +
      `<label class="camp"><span>Comarca o província</span><input data-c="comarca_o_provincia" value="${esc(l.ambit || '')}" autocomplete="off"></label>` +
      `<label class="camp"><span>País</span><input data-c="pais" value="${esc(l.pais || '')}" autocomplete="off"></label>` +
      `<label class="camp curt"><span>Latitud</span><input data-c="lat" inputmode="decimal" value="${coords ? fmt(coords.lat) : ''}" autocomplete="off"></label>` +
      `<label class="camp curt"><span>Longitud</span><input data-c="lon" inputmode="decimal" value="${coords ? fmt(coords.lon) : ''}" autocomplete="off"></label>` +
      `</div><p class="previ" data-previ></p>` +
      `<div class="accions"><button class="principal" data-correcte>Correcte</button>${coords ? '<button data-treupin>Treu el pin</button>' : ''}</div>` +
      avis() +
      (u ? `<details class="qui"><summary>${persones(u.persones.size)} (${[u.naixements && `${u.naixements} naixements`, u.defuncions && `${u.defuncions} defuncions`, u.unions && `${u.unions} unions`, u.adreces && `${u.adreces} ${u.adreces === 1 ? "adreça" : "adreces"}`].filter(Boolean).join(', ')})</summary><div class="noms">${qui}</div></details>` : '<p class="nota">Cap fitxa el fa servir.</p>') +
      (altres.length
        ? `<div class="fusiona"><label class="camp"><span>És el mateix lloc que…</span><select data-amb><option value="">Tria’n un</option>${altres.map((x) => `<option>${esc(x.nom)}</option>`).join('')}</select></label><button data-mira disabled>Mira què canviarà</button></div>`
        : '');
    previNom();
  }
  const avis = () => (missatge ? `<p class="estat${missatge.error ? ' error' : ' fet'}">${esc(missatge.text)}</p>` : '');
  function pintaFusio() {
    const f = fusio!;
    const canvis = f.canvis.map((c) => textCanvi(c, nomPersona, parellaDe, (a) => nomPersona(s()?.personaAdreca(a) || a))).filter(Boolean);
    const coords = f.canvis.some((c) => c.entitat === 'lloc' && c.id_entitat === f.queda && c.camp === 'lat');
    detallEl.innerHTML =
      `<h3>Fusiona</h3>` +
      (f.error
        ? `<p class="estat error">${esc(f.error)}</p><div class="accions"><button data-cancela>Torna</button></div>`
        : `<p>Totes les fitxes de <b>«${esc(f.elimina)}»</b> passaran a <b>«${esc(f.queda)}»</b>, i «${esc(f.elimina)}» quedarà eliminat.${coords ? ` «${esc(f.queda)}» en prendrà les coordenades.` : ''} Es pot desfer.</p>` +
          (canvis.length ? `<p class="nota">Canviarà (${canvis.length}):</p><ul class="canvis">${canvis.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p class="nota">Cap fitxa no fa servir «' + esc(f.elimina) + '».</p>') +
          `<div class="accions"><button class="principal" data-fusiona>Fusiona</button><button data-cancela>Cancel·la</button></div>`);
  }
  /** Com quedarà el nom si es canvia el nom local, la comarca o el país. */
  function previNom() {
    const l = lloc(sel);
    const p = detallEl.querySelector<HTMLElement>('[data-previ]');
    if (!l || !p) return;
    const v = (c: string) => detallEl.querySelector<HTMLInputElement>(`[data-c=${c}]`)?.value.trim() ?? '';
    const nou = nomLloc(v('nom_local'), v('comarca_o_provincia'), v('pais'));
    const n = nPersones(l.nom);
    p.textContent = nou && nou !== l.nom ? `Es dirà «${nou}»${n ? ` (canviarà a ${persones(n)})` : ''}.` : '';
  }

  // ── Mapa ─────────────────────────────────────────────────────────────────
  async function muntaMapa() {
    if (mapa) return;
    try {
      Lfl = await carregaLeaflet();
    } catch (e) {
      mapaEl.innerHTML = `<p class="carregant">${esc((e as Error).message)}</p>`;
      return;
    }
    mapaEl.innerHTML = '';
    mapa = Lfl.map(mapaEl, { zoomControl: true, attributionControl: true }).setView(INICI, 7);
    Lfl.tileLayer(TESSELLES, { maxZoom: 19, attribution: ATRIBUCIO, className: 'fonsclar', referrerPolicy: 'strict-origin' }).addTo(mapa);
    capaPunts = Lfl.layerGroup().addTo(mapa);
    mapa.on('click', (e: Lf.LeafletMouseEvent) => {
      const l = lloc(sel);
      // Un lloc sense coordenades: tocar el mapa hi posa el pin.
      if (!l || marcador) return;
      pin = { lat: e.latlng.lat, lon: e.latlng.lng };
      pintaDetall();
      pintaMapa(false);
    });
    pintaMapa(true);
  }
  function pintaMapa(centra: boolean) {
    if (!mapa || !Lfl || !capaPunts) return;
    const L = Lfl;
    capaPunts.clearLayers();
    marcador?.remove();
    marcador = null;
    const marcats = new Set(filtre === 'repetits' && parella ? [parella.a, parella.b] : sel ? [sel] : []);
    for (const l of llocs()) {
      // El lloc triat (o la parella de possibles repetits) va amb un pin a part.
      if (!te(l) || marcats.has(l.nom)) continue;
      const r = 4 + Math.min(8, Math.sqrt(nPersones(l.nom)) * 1.6);
      L.circleMarker([l.lat!, l.lon!], { radius: r, color: l.perRevisar ? '#C2410C' : '#5B2BB5', weight: 2, fillColor: '#5B2BB5', fillOpacity: l.perRevisar ? 0.15 : 0.45 })
        .bindTooltip(`${l.nom} · ${persones(nPersones(l.nom))}`)
        .on('click', (e: Lf.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          tria(l.nom);
        })
        .addTo(capaPunts);
    }
    const icona = (classe = '') => L.divIcon({ className: `pinlloc${classe}`, html: PIN, iconSize: [28, 40], iconAnchor: [14, 39] });
    if (filtre === 'repetits' && parella) {
      const ps = [parella.a, parella.b].map(lloc).filter((x): x is Lloc => !!x && te(x));
      ps.forEach((p, k) =>
        L.marker([p.lat!, p.lon!], { icon: icona(' fix'), title: p.nom })
          .bindTooltip(p.nom, { permanent: true, direction: k ? 'right' : 'left', offset: [k ? 12 : -12, -20] })
          .addTo(capaPunts!),
      );
      if (centra && ps.length) mapa.fitBounds(L.latLngBounds(ps.map((p) => [p.lat!, p.lon!] as [number, number])).pad(0.6), { maxZoom: 17 });
      return;
    }
    const l = lloc(sel);
    const c = pin ?? (l && te(l) ? { lat: l.lat!, lon: l.lon! } : null);
    if (l && c) {
      marcador = L.marker([c.lat, c.lon], { draggable: true, icon: icona(), title: `${l.nom}: arrossega’l si no és al lloc`, autoPan: true }).addTo(mapa);
      marcador.on('dragend', () => {
        const p = marcador!.getLatLng();
        pin = { lat: p.lat, lon: p.lng };
        missatge = null;
        pintaDetall();
      });
      if (centra) mapa.setView([c.lat, c.lon], Math.max(mapa.getZoom(), 12));
    } else if (centra) {
      const tots = llocs().filter(te);
      if (tots.length) mapa.fitBounds(L.latLngBounds(tots.map((p) => [p.lat!, p.lon!] as [number, number])).pad(0.1), { maxZoom: 9 });
    }
  }

  // ── Accions ──────────────────────────────────────────────────────────────
  function tria(nom: string) {
    sel = nom;
    pin = null;
    fusio = null;
    missatge = null;
    if (filtre === 'repetits') filtre = 'tots';
    pinta(true);
  }
  async function desa(ops: Op[], ok: string, despres?: () => void) {
    const ss = s();
    if (!ss || ss.desant) return;
    detallEl.querySelectorAll('button').forEach((b) => (b.disabled = true));
    const r = await ss.desa(ops);
    if (r.ok) {
      despres?.();
      missatge = { text: ok };
      if (r.op) o.avis(ok, r.op);
    } else missatge = { text: r.missatge, error: true };
    pinta(r.ok);
  }
  function correcte() {
    const l = lloc(sel);
    if (!l) return;
    const v = (c: string) => detallEl.querySelector<HTMLInputElement>(`[data-c=${c}]`)!.value.trim();
    const camps: CampsLloc = {};
    if (v('nom_local') !== (l.nomLocal || l.nom)) camps.nom_local = v('nom_local');
    if (v('comarca_o_provincia') !== (l.ambit || '')) camps.comarca_o_provincia = v('comarca_o_provincia');
    if (v('pais') !== (l.pais || '')) camps.pais = v('pais');
    const lat = num(v('lat'));
    const lon = num(v('lon'));
    const buides = v('lat') === '' && v('lon') === '';
    if (!buides && (!Number.isFinite(lat) || !Number.isFinite(lon))) {
      missatge = { text: 'La latitud i la longitud han de ser números (per exemple 41.63267 i 2.16733).', error: true };
      return pintaDetall();
    }
    if (buides ? te(l) : !te(l) || Math.abs(lat - l.lat!) > 1e-6 || Math.abs(lon - l.lon!) > 1e-6) Object.assign(camps, buides ? { lat: null, lon: null } : { lat, lon });
    if (l.perRevisar || Object.keys(camps).length) camps.per_revisar = false;
    if (!Object.keys(camps).length) {
      missatge = { text: 'Ja estava revisat: no hi ha res per desar.' };
      return pintaDetall();
    }
    const nou = nomLloc(camps.nom_local !== undefined ? String(camps.nom_local) : l.nomLocal || l.nom, camps.comarca_o_provincia !== undefined ? String(camps.comarca_o_provincia) : l.ambit || '', camps.pais !== undefined ? String(camps.pais) : l.pais || '');
    const canviaNom = ['nom_local', 'comarca_o_provincia', 'pais'].some((k) => k in camps);
    void desa([{ tipus: 'editaLloc', nom: l.nom, camps }], canviaNom && nou !== l.nom ? `«${l.nom}» ara és «${nou}».` : `«${l.nom}» revisat.`, () => {
      if (canviaNom) sel = nou;
      pin = null;
    });
  }
  function miraFusio(queda: string, elimina: string) {
    const ss = s();
    if (!ss) return;
    const p = ss.previsio([{ tipus: 'fusionaLlocs', queda, elimina }]);
    fusio = { queda, elimina, canvis: p.canvis, ...(p.error ? { error: p.error } : {}) };
    missatge = null;
    pintaDetall();
  }

  function pinta(centra = false) {
    const ss = s();
    if (!ss || capa.hidden) return;
    usos = ss.usosLlocs();
    if (sel && !lloc(sel)) sel = null;
    if (parella && !(lloc(parella.a) && lloc(parella.b))) parella = null;
    capa.querySelector('h2')!.innerHTML = `Llocs <span class="de">${esc(o.titol())}</span>`;
    pintaFiltres();
    pintaLlista();
    pintaDetall();
    pintaMapa(centra);
  }

  // ── Esdeveniments ────────────────────────────────────────────────────────
  capa.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.hasAttribute('data-tanca')) return tanca();
    if (b.dataset.f) {
      filtre = b.dataset.f as Filtre;
      parella = null;
      fusio = null;
      missatge = null;
      return pinta(true);
    }
    if (b.dataset.l) return tria(b.dataset.l);
    if (b.dataset.pa) {
      parella = duplicats().find((d) => d.a === b.dataset.pa && d.b === b.dataset.pb) ?? null;
      fusio = null;
      missatge = null;
      return pinta(true);
    }
    if (b.dataset.obre) {
      tanca();
      return o.obre(b.dataset.obre);
    }
    if (b.hasAttribute('data-correcte')) return correcte();
    if (b.hasAttribute('data-treupin')) {
      pin = null;
      const l = lloc(sel);
      if (!l) return;
      if (!te(l)) return pinta();
      return void desa([{ tipus: 'editaLloc', nom: l.nom, camps: { lat: null, lon: null, per_revisar: false } }], `«${l.nom}» ja no té coordenades.`);
    }
    if (b.dataset.queda) return miraFusio(b.dataset.queda, b.dataset.elimina!);
    if (b.hasAttribute('data-mira')) {
      const amb = detallEl.querySelector<HTMLSelectElement>('[data-amb]')!.value;
      if (amb && sel) miraFusio(sel, amb);
      return;
    }
    if (b.hasAttribute('data-cancela')) {
      fusio = null;
      return pintaDetall();
    }
    if (b.hasAttribute('data-fusiona') && fusio) {
      const { queda, elimina } = fusio;
      fusio = null;
      return void desa([{ tipus: 'fusionaLlocs', queda, elimina }], `«${elimina}» fusionat amb «${queda}».`, () => {
        parella = null;
        if (filtre !== 'repetits') sel = queda;
      });
    }
    if (b.hasAttribute('data-diferents') && parella) {
      const ss = s()!;
      const d = diferents(ss.arbre);
      d.add(clauParella(parella.a, parella.b));
      desaDiferents(ss.arbre, d);
      parella = null;
      missatge = { text: 'D’acord: no tornaran a sortir com a repetits (en aquest aparell).' };
      return pinta();
    }
  });
  capa.addEventListener('input', (e) => {
    const t = e.target as HTMLElement;
    if (t === cercaEl) return pintaLlista();
    const c = (t as HTMLInputElement).dataset?.c;
    if (c === 'lat' || c === 'lon') {
      const lat = num(detallEl.querySelector<HTMLInputElement>('[data-c=lat]')!.value);
      const lon = num(detallEl.querySelector<HTMLInputElement>('[data-c=lon]')!.value);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        pin = { lat, lon };
        if (marcador) marcador.setLatLng([lat, lon]);
        else pintaMapa(false);
        mapa?.panTo([lat, lon]);
      }
    } else if (c) previNom();
  });
  capa.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.hasAttribute('data-amb')) detallEl.querySelector<HTMLButtonElement>('[data-mira]')!.disabled = !t.value;
  });
  capa.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (fusio) {
      fusio = null;
      return pintaDetall();
    }
    tanca();
  });

  function obre() {
    if (!s()?.editor) return;
    o.amagaAvis?.();
    capa.hidden = false;
    missatge = null;
    fusio = null;
    pinta(true);
    capa.querySelector<HTMLElement>('[data-tanca]')!.focus();
    void muntaMapa().then(() => {
      mapa?.invalidateSize();
      pintaMapa(true);
    });
  }
  function tanca() {
    capa.hidden = true;
    pin = null;
    fusio = null;
  }

  let boto: HTMLButtonElement | null = null;
  return {
    /** El botó (amagat a la capçalera; el menú ⋯ hi fa clic). */
    boto() {
      const ref = document.getElementById('boteliminades') ?? document.getElementById('plegatots');
      if (!ref || boto) return;
      boto = document.createElement('button');
      boto.className = 'boto nomes-menu';
      boto.id = 'botllocs';
      boto.textContent = 'Llocs';
      boto.addEventListener('click', obre);
      ref.after(boto);
    },
    /** Només els editors (depèn del codi de l'arbre que es veu). */
    mostra(si: boolean) {
      if (boto) boto.hidden = !si;
      if (!si) tanca();
    },
    /** La còpia local ha canviat (desar, desfer, recarregar o un altre arbre). */
    refresca() {
      if (!capa.hidden) pinta(false);
    },
    obre,
    tanca,
  };
}
