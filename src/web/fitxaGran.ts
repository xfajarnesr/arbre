// 4.8: fitxa gran de la persona — una capa de lectura, bonica i molt visual, com la finestra d'edició gran.
// S'obre amb el botó «Fitxa» del panell o amb un doble clic a la fitxa del mapa. Les relacions porten a la
// fitxa gran de l'altra persona (i el mapa la segueix); «Edita» obre la finestra d'edició a sobre.
import type { InfoPersona } from '../viewer/main';
import { esc } from '../viz/theme';
import { fontsHtml } from './enllacos';
import { dadesFitxaGran, type DadesFG, type LlocFG, type TipusLloc } from './fitxaGranDades';
import type { FotosUi } from './fotos';
import { carregaLeaflet } from './llocs';
import type { Sessio } from './sessio';

export interface OpcionsFitxaGran {
  sessio(): Sessio;
  fotos(): FotosUi | undefined;
  info(id: string): InfoPersona | null;
  /** Selecciona la persona al mapa (i al panell). */
  selecciona(id: string): void;
  /** Obre la finestra d'edició gran de la persona (ja seleccionada al panell). */
  edita(id: string): void;
  /** Canvia a l'arbre de la fitxa principal (persones compartides). */
  obreArbre?(arbre: string, persona: string): void;
  potArbre?(arbre: string): boolean;
  /** 4.9: «Obre al mapa», amb els llocs de la persona. */
  obreMapa?(id: string): void;
}

export interface FitxaGran {
  /** `dobleToc`: s'obre amb un doble toc al mapa (s'ignora el clic «fantasma» que ve just després). */
  obre(id: string, dobleToc?: boolean): void;
  tanca(): void;
  refresca(): void;
  oberta(): string | null;
}

const TESSELLES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATRIBUCIO = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
export const COLOR_LLOC: Record<TipusLloc, string> = { naixement: '#5B2BB5', casa: '#8E6AD8', unio: '#C2410C', defuncio: '#2E2744' };
const NOM_LLOC: Record<TipusLloc, string> = { naixement: 'Naixement', casa: 'Cases', unio: 'Unions', defuncio: 'Defunció' };

export function creaFitxaGran(o: OpcionsFitxaGran): FitxaGran {
  const capa = document.createElement('div');
  capa.id = 'fitxagran';
  capa.hidden = true;
  capa.innerHTML = '<div class="caixa" role="dialog" aria-modal="true" aria-labelledby="fgnom"></div>';
  document.body.append(capa);
  const caixa = capa.querySelector<HTMLDivElement>('.caixa')!;
  let persona: string | null = null;
  let abans: Element | null = null;
  let mapa: { remove(): void } | null = null;

  // ── Peces ───────────────────────────────────────────────────────────────
  const nomDe = (id: string) => {
    const p = o.sessio().tree.persones[id];
    return p ? [p.noms || '?', p.cognom1, p.cognom2].filter(Boolean).join(' ') : '?';
  };
  function chip(id: string, extra = '') {
    const i = o.info(id), p = o.sessio().tree.persones[id];
    if (!p) return '';
    return `<button class="chip" data-fg="${esc(id)}"><i style="background:${i?.color ?? '#bbb'}" class="${p.sexe === 'F' ? 'f' : ''}"></i>${esc(nomDe(id))}<small>${esc([i?.anys, extra].filter(Boolean).join(' · '))}</small></button>`;
  }
  const grup = (titol: string, ids: string[], extra?: (id: string) => string) =>
    ids.length ? `<div class="rel"><h4>${titol} <small>${ids.length}</small></h4><div class="chips">${ids.map((id) => chip(id, extra?.(id))).join('')}</div></div>` : '';
  const bloc = (classe: string, titol: string, html: string) => (html ? `<section class="bl bl-${classe}"><h3>${titol}</h3>${html}</section>` : '');

  function capcalera(d: DadesFG, i: InfoPersona | null) {
    const s = o.sessio();
    const foto = o.fotos()?.vistes(d.id).find((f) => f.principal) ?? o.fotos()?.vistes(d.id).find((f) => f.tipus === 'carnet');
    const lloc = d.naixement.lloc ?? d.defuncio.lloc;
    const linia = [d.anys, d.edat, lloc].filter((x): x is string => !!x).map(esc).join(' · ');
    const marques = [
      i ? `<span class="marca mgen">Generació ${i.num}${i.epoca ? ` · ${esc(i.epoca)}` : ''} · ${esc(i.gen)}</span>` : '',
      i?.llinatge ? `<span class="marca llin" style="--c:${i.color}"><i></i>Llinatge ${esc(i.llinatge)}${i.avantpassat ? ' · avantpassat directe' : ''}</span>` : '',
      ...d.professions.map((x) => `<span class="marca prof">${esc(x)}</span>`),
    ].join('');
    const edita = s.editor && s.dadesEditables(d.id) ? `<button class="principal" data-fga="edita"${s.desant ? ' disabled' : ''}>Edita</button>` : '';
    return (
      `<div class="capg" style="--c:${i?.color ?? '#5B2BB5'}">` +
      `<div class="retrat${foto?.src ? '' : ' buit'}">${foto?.src ? `<img src="${esc(foto.src)}" alt=""${foto.borrosa ? ' class="borrosa"' : ''}>` : `<span>${esc((d.noms || '?').slice(0, 1))}${esc(d.cognoms.slice(0, 1))}</span>`}</div>` +
      `<div class="qui"><h2 id="fgnom">${esc(d.noms || '?')} <span>${esc(d.cognoms || 'Cognoms desconeguts')}</span></h2>` +
      (linia ? `<p class="vida">${linia}</p>` : '') +
      (marques ? `<p class="marques">${marques}</p>` : '') +
      `</div><div class="botsg">${edita}<button class="tancag" data-fga="tanca" aria-label="Tanca">×</button></div></div>`
    );
  }

  function fotos(d: DadesFG) {
    const vs = o.fotos()?.vistes(d.id) ?? [];
    if (!vs.length) return '';
    return bloc(
      'fotos',
      'Fotos',
      `<div class="tira">${vs
        .map(
          (f) =>
            `<figure class="${f.tipus}${f.principal ? ' principal' : ''}"><button data-fgfoto="${esc(f.id)}" aria-label="Mostra la foto a pantalla sencera">${f.src ? `<img src="${esc(f.src)}" alt=""${f.borrosa ? ' class="borrosa"' : ''}>` : '<span class="buit"></span>'}</button>` +
            `<figcaption>${esc(f.text || (f.tipus === 'cos' ? 'Cos sencer' : 'Carnet'))}</figcaption></figure>`,
        )
        .join('')}</div>`,
    );
  }

  function xifres(d: DadesFG, i: InfoPersona | null) {
    const t = (n: number | string, nom: string) => `<div class="xifra"><b>${n}</b><span>${nom}</span></div>`;
    const xs = [
      d.edatAnys !== undefined ? t(d.edatAnys, d.viva ? 'anys' : 'anys en morir') : '',
      t(d.fills.length, d.fills.length === 1 ? 'fill' : 'fills'),
      t(d.nets.length, d.nets.length === 1 ? 'nét' : 'néts'),
      d.besnets.length ? t(d.besnets.length, 'besnéts') : '',
      t(d.germans.length, d.germans.length === 1 ? 'germà' : 'germans'),
      i ? t(i.num, 'generació') : '',
      d.cases.length ? t(d.cases.length, d.cases.length === 1 ? 'casa' : 'cases') : '',
    ].join('');
    return bloc('xifres', 'Xifres', `<div class="graella">${xs}</div>`);
  }

  function vida(d: DadesFG) {
    const dl = (t: string, v: string) => (v ? `<dt>${t}</dt><dd>${v}</dd>` : '');
    const dataLloc = (x: { data?: string; lloc?: string }) => [x.data, x.lloc].filter(Boolean).map((y) => esc(y!)).join('<br>');
    const p = o.sessio().tree.persones[d.id]!;
    return bloc(
      'vida',
      'Vida',
      `<dl>` +
        dl('Naixement', dataLloc(d.naixement) || '<small>No se sap</small>') +
        dl('Defunció', dataLloc(d.defuncio) || (d.defuncio.difunta ? '<small>Difunt, sense data ni lloc</small>' : '<small>No consta</small>')) +
        dl('Causa de la mort', esc(d.defuncio.causa ?? '')) +
        dl(d.professions.length > 1 ? 'Professions' : 'Professió', d.professions.map(esc).join('<br>')) +
        dl('Sexe', p.sexe === 'M' ? 'Home' : p.sexe === 'F' ? 'Dona' : 'Desconegut') +
        `</dl>`,
    );
  }

  function cases(d: DadesFG) {
    if (!d.cases.length) return '';
    return bloc(
      'cases',
      'Cases on ha viscut',
      `<ol class="linia">${d.cases
        .map((c) => `<li><span class="quan">${esc(c.periode || 'Sense dates')}</span><b>${esc(c.lloc ?? 'Lloc desconegut')}</b>${c.carrer ? `<span>${esc(c.carrer)}</span>` : ''}${c.nota ? `<p class="notes">${esc(c.nota)}</p>` : ''}</li>`)
        .join('')}</ol>`,
    );
  }

  function fonts(d: DadesFG) {
    const s = o.sessio(), f = s.tree.persones[d.id]!.fonts;
    return f.length ? bloc('fonts', 'Fonts', `<ul class="fonts">${fontsHtml(f.map((x) => s.font(x)))}</ul>`) : '';
  }
  function notes(d: DadesFG) {
    if (!d.notes.length) return '';
    return bloc('notes', 'Notes', d.notes.map((n) => `<article class="notag">${n.titol ? `<h4>${esc(n.titol)}</h4>` : ''}<p class="notes">${esc(n.text)}</p></article>`).join(''));
  }

  function familia(d: DadesFG) {
    const parelles = d.parelles
      .map(
        (u) =>
          `<div class="unio${u.divorci ? ' divorciada' : ''}">${u.id ? chip(u.id) : '<p class="nota">Parella desconeguda</p>'}` +
          `<p>${[u.tipus, u.data, u.lloc].filter(Boolean).map((x) => esc(x!)).join(' · ')}</p>${u.divorci ? `<p class="div">${esc(u.divorci)}</p>` : ''}</div>`,
      )
      .join('');
    const html =
      grup('Pares', d.pares) +
      (parelles ? `<div class="rel"><h4>${d.parelles.length > 1 ? 'Parelles' : 'Parella'}</h4>${parelles}</div>` : '') +
      grup('Germans', d.germans.map((g) => g.id), (id) => (d.germans.find((g) => g.id === id)?.mig ? 'mig germà' : '')) +
      grup('Fills', d.fills) +
      grup('Avis', d.avis) +
      grup('Néts', d.nets);
    return bloc('familia', 'Família', html || '<p class="nota">No té cap parent a l’arbre.</p>');
  }

  function llocs(d: DadesFG) {
    if (!d.llocs.length && !d.senseCoordenades.length) return '';
    const tipus = [...new Set(d.llocs.flatMap((l) => l.fets.map((f) => f.tipus)))];
    return bloc(
      'llocs',
      'Llocs',
      (d.llocs.length ? `<div class="minimapa" role="img" aria-label="Mapa dels llocs de ${esc(d.noms)}"></div><p class="llegendag">${tipus.map((t) => `<span><i style="background:${COLOR_LLOC[t]}"></i>${NOM_LLOC[t]}</span>`).join('')}</p>` : '') +
        `<ul class="llistallocs">${d.llocs.map((l) => `<li><b>${esc(l.nom)}</b> ${l.fets.map((f) => esc(f.text)).join(' · ')}</li>`).join('')}</ul>` +
        (d.llocs.length && o.obreMapa ? '<p class="accionsg"><button class="boto" data-fga="mapa">Obre al mapa</button></p>' : '') +
        (d.senseCoordenades.length ? `<p class="nota">Sense coordenades: ${d.senseCoordenades.map(esc).join(', ')}.</p>` : ''),
    );
  }

  function compartida(id: string) {
    const s = o.sessio();
    const c = s.compartida(id);
    if (!c?.canonica || c.aqui) return '';
    const pot = o.potArbre?.(c.canonica.arbre);
    return `<p class="nota compartidag">Les dades i les fotos són les de la fitxa principal, a l'arbre «${esc(s.nomArbre(c.canonica.arbre))}».${pot ? ` <button data-fga="altrearbre" data-arbre="${esc(c.canonica.arbre)}" data-id="${esc(c.canonica.persona)}">Obre-la allà</button>` : ''}</p>`;
  }

  // ── Pintar ──────────────────────────────────────────────────────────────
  function pinta() {
    if (!persona) return;
    mapa?.remove();
    mapa = null;
    const d = dadesFitxaGran(o.sessio().tree, persona, o.sessio().llocs);
    if (!d) {
      caixa.innerHTML = `<div class="capg"><div class="qui"><h2 id="fgnom">Persona no trobada</h2></div><div class="botsg"><button class="tancag" data-fga="tanca" aria-label="Tanca">×</button></div></div><p class="nota" style="padding:16px">Aquesta persona ja no és a l’arbre.</p>`;
      return;
    }
    const i = o.info(persona);
    const dalt = caixa.querySelector('.cosg')?.scrollTop ?? 0;
    caixa.innerHTML =
      capcalera(d, i) +
      `<div class="cosg">${compartida(d.id)}${fotos(d)}<div class="cols"><div class="col esq">${vida(d)}${cases(d)}${notes(d)}${fonts(d)}</div>` +
      `<div class="col dre">${xifres(d, i)}${familia(d)}${llocs(d)}</div></div></div>`;
    const cos = caixa.querySelector('.cosg');
    if (cos) cos.scrollTop = dalt;
    if (d.llocs.length) pintaMapa(d.llocs);
  }

  async function pintaMapa(ls: LlocFG[]) {
    const el = caixa.querySelector<HTMLElement>('.minimapa');
    if (!el) return;
    const per = persona;
    let L;
    try {
      L = await carregaLeaflet();
    } catch (e) {
      el.innerHTML = `<p class="estat error">${esc(e instanceof Error ? e.message : 'No s’ha pogut carregar el mapa.')}</p>`;
      return;
    }
    if (per !== persona || !el.isConnected) return;
    // sense animacions: la fitxa es repinta (i el mapa es treu) sovint, i Leaflet falla si se'l treu a mig zoom
    const m = L.map(el, { zoomControl: true, attributionControl: true, scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false });
    L.tileLayer(TESSELLES, { maxZoom: 19, attribution: ATRIBUCIO, className: 'fonsclar', referrerPolicy: 'strict-origin' } as never).addTo(m);
    for (const l of ls) {
      const c = COLOR_LLOC[l.fets[0].tipus];
      L.circleMarker([l.lat, l.lon], { radius: 7 + Math.min(5, l.fets.length - 1) * 2, color: '#fff', weight: 2, fillColor: c, fillOpacity: 0.9 })
        .bindTooltip(`<b>${esc(l.nom)}</b><br>${l.fets.map((f) => esc(f.text)).join('<br>')}`)
        .addTo(m);
    }
    if (ls.length === 1) m.setView([ls[0].lat, ls[0].lon], 10, { animate: false });
    else m.fitBounds(L.latLngBounds(ls.map((l) => [l.lat, l.lon] as [number, number])), { padding: [28, 28], maxZoom: 11, animate: false });
    mapa = m;
    // la capa s'acaba de mostrar: Leaflet ha de tornar a mesurar
    requestAnimationFrame(() => mapa === m && m.invalidateSize({ animate: false }));
  }

  // ── Obrir, tancar i clics ───────────────────────────────────────────────
  /** Quan s'ha obert: el clic «fantasma» d'un doble toc al mapa cau a sobre de la capa i no ha de fer res. */
  let obertaEl = 0;
  const fantasma = () => performance.now() - obertaEl < 450;
  function obre(id: string, dobleToc = false) {
    if (capa.hidden) abans = document.activeElement;
    obertaEl = dobleToc ? performance.now() : 0;
    const canvi = id !== persona;
    persona = id;
    capa.hidden = false;
    document.body.classList.add('ambfitxagran');
    if (canvi) caixa.querySelector('.cosg')?.scrollTo({ top: 0 });
    pinta();
    if (canvi) caixa.querySelector('.cosg')?.scrollTo({ top: 0 });
    caixa.querySelector<HTMLElement>('[data-fga=tanca]')?.focus({ preventScroll: true });
  }
  function tanca() {
    if (capa.hidden) return;
    mapa?.remove();
    mapa = null;
    capa.hidden = true;
    caixa.innerHTML = '';
    persona = null;
    document.body.classList.remove('ambfitxagran');
    if (abans instanceof HTMLElement && abans.isConnected) abans.focus({ preventScroll: true });
  }
  capa.addEventListener('pointerdown', (e) => e.target === capa && !fantasma() && tanca());
  capa.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || document.getElementById('visorfoto') || document.body.classList.contains('ambeditor')) return;
    e.stopPropagation();
    tanca();
  });
  caixa.addEventListener('click', (e) => {
    if (fantasma()) return;
    const t = e.target as HTMLElement;
    const go = t.closest<HTMLElement>('[data-fg]');
    if (go) {
      o.selecciona(go.dataset.fg!);
      return obre(go.dataset.fg!);
    }
    const f = t.closest<HTMLElement>('[data-fgfoto]');
    if (f && persona) return o.fotos()?.mostra(persona, f.dataset.fgfoto!);
    const a = t.closest<HTMLElement>('[data-fga]')?.dataset;
    if (!a) return;
    if (a.fga === 'tanca') tanca();
    if (a.fga === 'mapa' && persona) return o.obreMapa?.(persona);
    if (a.fga === 'edita' && persona) o.edita(persona);
    if (a.fga === 'altrearbre') {
      tanca();
      o.obreArbre?.(a.arbre!, a.id!);
    }
  });

  return {
    obre,
    tanca,
    refresca: () => !capa.hidden && pinta(),
    oberta: () => (capa.hidden ? null : persona),
  };
}
