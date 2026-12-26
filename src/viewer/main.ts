// Visor del mapa (sessió 0.5). Rep MapData ja calculat (window.__MAP__) i només pinta i interactua:
// zoom semàntic de 3 nivells, mode focus, cercador, minimapa, plegar blocs, parentiu i exportació.
// Sessió 0.6: en plegar blocs, el mapa es recompacta al navegador (src/viz/refold.ts).
import type { Layout } from '../model/types';
import type { DadesFitxa, MapData, VPerson } from '../viz/mapData';
import { muntaConfiguracio } from './configuracio';
import { creaVentall } from './ventall';
import { uneixArbres, type Unio } from '../viz/arbresUnits';
import { muntaMenuMobil } from './menuMobil';
import { frase, KinshipIndex, type Kinship } from '../viz/kinship';
import { posterSvg } from '../viz/poster';
import { anysEtiqueta, etiquetesGeneracions, peuEtiqueta } from '../viz/generacions';
import { amagats, blocsPlegables, linkKey, posicions, snapshot, traca } from '../viz/refold';
import {
  anysPersona, bandColor, cardMid, cardNear, esc, genNom, linkColor, meta, nomComplet,
  ESTIL, PALETTE, roundPath, runs, textEdat, textOn, type Measure,
} from '../viz/theme';

export interface OpcionsVisor {
  /** CSS @font-face amb les fonts en base64, per incrustar-les al pòster SVG. */
  fontCss: string;
  /** Títol de la capçalera, del pòster i dels fulls A3 («Família …»). */
  titol: string;
  /** Fitxa completa (visor publicat, 3.2). Sense ella, el panell només ensenya els parents. */
  detall?: Detall;
  /** Fotos (3.4): les miniatures en data URL per al pòster, per persona (només si se'n demanen). */
  fotosPoster?: () => Promise<Map<string, string>>;
  /** 4.5: altres descàrregues del menú Exporta (còpia de les dades). */
  exportacions?: { titol: string; desc: string; fes(): void | Promise<void> }[];
  /** 4.8: fitxa gran de la persona (botó «Fitxa» del panell i doble clic a la fitxa del mapa). */
  fitxaGran?: (id: string, dobleToc?: boolean) => void;
  /** 26/12: el ventall de qui és en més d'un arbre (visor publicat). */
  ventall?: { unio(md: MapData): Unio; completa(md: MapData): Promise<Unio> | undefined; obre(arbre: string, persona: string): void };
}

/** 4.8: el que el mapa sap d'una persona (generació, llinatge, color) per a la fitxa gran. */
export interface InfoPersona {
  /** Generació comptada des de baix (1 = la fila més jove) i nom relatiu a l'arrel. */
  num: number;
  gen: string;
  epoca?: string;
  llinatge: string;
  color: string;
  anys: string;
  avantpassat: boolean;
}

/** El que el visor deixa fer servir a la fitxa completa. */
export interface EinesDetall {
  chip(id: string): string;
  llista(titol: string, ids: string[]): string;
  pares(id: string): string[];
  germans(id: string): string[];
  fills(id: string): string[];
  /** Panell de sota a pantalla sencera (tauleta i mòbil). */
  amplia(si: boolean): void;
}
export interface Detall {
  /** false = hi ha canvis sense desar: no es pot canviar de persona ni tancar. */
  potSortir(): boolean;
  pinta(contenidor: HTMLElement, id: string, eines: EinesDetall): void;
  tanca(): void;
}

export interface Visor {
  /** Es compleix quan el mapa ja és a la pantalla. */
  llest: Promise<void>;
  /** Obre la fitxa d'una persona i la centra. */
  obre(id: string): void;
  seleccionada(): string | null;
  /** Les dades d'algunes persones han canviat (sense canvis de parentiu): es refan les fitxes, no la disposició. */
  actualitza(canvis: Map<string, DadesFitxa>): void;
  /**
   * Mapa nou (3.3: s'ha afegit o eliminat algú). Les fitxes van de la posició antiga a la
   * nova amb una animació, i la vista es mou perquè `ancora` quedi al mateix lloc de la pantalla.
   */
  substitueix(md: MapData, opcions?: { ancora?: string }): void;
  /** Posicions plegades precalculades per al mapa actual (arriben després del mapa). */
  posaPlegats(plegats: MapData['plegats']): void;
  /** La disposició actual sense plegar (per al mode incremental del motor). */
  disposicio(): Layout;
  /** Tanca el panell si es pot (p. ex. la persona oberta s'ha eliminat). */
  tanca(): void;
  /**
   * Miniatures de les fotos (3.4): persona → adreça de la imatge. Substitueix les anteriors i refà només les fitxes
   * que canvien. Es veuen a les fitxes de prop (zoom «near»).
   */
  posaFotos(fotos: Map<string, string>): void;
  /** 4.2: les unions de divorciats (línia de la parella grisa a ratlles amb «//»). */
  posaDivorcis(unions: Set<string>): void;
  /**
   * 3.5: canvia a un altre arbre (selector d'arbre). Sense animació: es tanca el panell, es despleguen els blocs i
   * la vista va on era la darrera vegada en aquest arbre (o a l'arrel).
   */
  canviaArbre(md: MapData, o: { titol: string; vista?: Vista }): void;
  /** On mira ara el mapa (per tornar-hi en tornar a l'arbre). */
  vista(): Vista;
  /** 4.8: generació, llinatge i color d'una persona del mapa. */
  info(id: string): InfoPersona | null;
  /** 4.13: on és una persona ara mateix, en píxels de la finestra (encara que quedi fora de la vista). */
  aPantalla(id: string): [number, number];
}
export interface Vista {
  x: number;
  y: number;
  k: number;
}

/** Munta el visor sobre el document (page/visor.html o page/web.html) amb unes dades ja calculades. */
export function iniciaVisor(md: MapData, opts: OpcionsVisor): Visor {
  let TITOL = opts.titol;
  document.title = TITOL;
  document.getElementById('titol')!.textContent = TITOL;
  const CW = md.card.w, CH = md.card.h;
  const NS = 'http://www.w3.org/2000/svg';
  const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
  let byId = new Map(md.persones.map((p) => [p.id, p]));
  const band = (g: number) => md.bands.find((b) => b.g === g)!;
  let kin = new KinshipIndex(md);
  const cv = document.createElement('canvas').getContext('2d')!;
  const measure: Measure = (s, font) => ((cv.font = font), cv.measureText(s).width);
  const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

  // ---- Estat ---------------------------------------------------------------------------------
  const view = { x: 0, y: 0, k: 0.3 };
  let nivell: 'far' | 'mid' | 'near' = 'mid';
  let focus: string | null = null;
  let abast = 3;
  /** Quina de les fitxes d'una persona repetida s'està mirant. */
  let fitxaVista = '';
  let triantParentiu: string | null = null;
  let parentiu: { a: string; b: string; k: Kinship } | null = null;
  const plegats = new Set<string>();

  // Blocs plegables: col·laterals amb persones per sota de la primera fila.
  let blocs = blocsPlegables(md);
  let blocDe = new Map<string, (typeof blocs)[number]>();
  for (const b of blocs) for (const id of b.membres) blocDe.set(id, b);

  // ---- Construcció del mapa -----------------------------------------------------------------
  const svg = $<HTMLElement>('#map') as unknown as SVGSVGElement;
  const world = document.createElementNS(NS, 'g');
  world.id = 'world';
  svg.appendChild(world);

  // Les fitxes no canvien quan el mapa es recol·loca: el seu contingut es guarda (mesurar el text és car a la tauleta).
  const fitxesFetes = new Map<string, string>();
  let fotos = new Map<string, string>();
  const fotoDe = (p: VPerson) => fotos.get(p.pr ?? p.id);
  /** Fitxes repetides (la mateixa persona a dos llocs del mapa): persona → totes les seves fitxes. */
  let bessons = new Map<string, string[]>();
  const indexaBessons = () => {
    bessons = new Map();
    for (const p of md.persones) if (p.pr) bessons.set(p.pr, [...(bessons.get(p.pr) ?? [p.pr]), p.id]);
  };
  indexaBessons();
  const realDe = (id: string) => byId.get(id)?.pr ?? id;
  const fitxesDe = (id: string) => bessons.get(realDe(id)) ?? [id];
  function dinsFitxa(p: VPerson) {
    const k = JSON.stringify([p.n, p.c1, p.c2, p.s, p.a, p.b, p.d, p.l, p.ll, ESTIL.edat && textEdat(p), fotoDe(p), bessons.get(realDe(p.id))?.length]);
    let h = fitxesFetes.get(k);
    if (h === undefined) fitxesFetes.set(k, (h = dinsFitxaNova(p)));
    return h;
  }
  function dinsFitxaNova(p: VPerson) {
    return `<rect class="halo" x="${-CW / 2 - 6}" y="${-CH / 2 - 6}" width="${CW + 12}" height="${CH + 12}" rx="${p.s === 'F' ? 14 : 3}"/>` + `<g class="n">${cardNear(p, CW, CH, measure, fotoDe(p))}</g><g class="m">${cardMid(p, CW, measure)}</g>` + marcaBesso(p);
  }
  function marcaBesso(p: VPerson) {
    const n = bessons.get(realDe(p.id))?.length;
    return n ? `<g class="x2" transform="translate(${CW / 2 - 4},${-CH / 2})"><title>És la mateixa persona: surt ${n} cops al mapa</title><rect x="-16" y="-12" width="32" height="24" rx="12"/><text y="5" text-anchor="middle">×${n}</text></g>` : '';
  }

  function construeix() {
    const B = md.bounds;
    const h: string[] = [];
    h.push('<g id="bands">');
    for (const b of md.bands) h.push(`<rect x="${B.x0 - 4000}" y="${b.y0}" width="${B.x1 - B.x0 + 8000}" height="${b.y1 - b.y0}" fill="${bandColor(md, b.g)}"/>`);
    h.push('</g><g id="far"></g>');
    h.push('<g id="links" fill="none" stroke-linejoin="round" stroke-linecap="round">');
    md.links.forEach((l, i) => {
      h.push(`<path id="l${i}" d="${roundPath(l.pts, 8)}" stroke="${linkColor(md, l.t, byId.get(l.p))}"/>`);
    });
    h.push('</g><g id="people">');
    for (const p of md.persones) h.push(`<g class="p" id="p-${esc(p.id)}" data-id="${esc(p.id)}" style="transform:translate(${p.x}px,${p.y}px)">${dinsFitxa(p)}</g>`);
    h.push('</g><g id="badges"></g><g id="farlabels"></g><g id="bessons"></g>');
    world.innerHTML = h.join('');
    capes();
    pintaDivorcis();
  }

  /**
   * 4.2: divorcis. La línia de la parella (les dues cames fins a la unió) va grisa i a ratlles, i porta «//» al tram
   * horitzontal més llarg. Es torna a pintar quan es mouen les línies (plegar, recol·locar).
   */
  function pintaDivorcis() {
    const dv = new Set(md.unions.filter((u) => u.dv).map((u) => u.id));
    const marques: string[] = [];
    const perUnio = new Map<string, number[]>();
    md.links.forEach((l, i) => {
      if (l.t !== 'c') return;
      const e = lEl(i);
      e?.classList.toggle('dv', dv.has(l.u));
      if (dv.has(l.u)) perUnio.set(l.u, [...(perUnio.get(l.u) ?? []), i]);
    });
    for (const [u, ls] of perUnio) {
      if (unionsAmagades.has(u)) continue;
      // el tram horitzontal final més llarg de les cames (el que arriba al punt de la unió)
      let millor: { x: number; y: number; w: number } | null = null;
      for (const i of ls) {
        const p = md.links[i].pts, n = p.length;
        if (n < 4) continue;
        const [x0, y0, x1, y1] = [p[n - 4], p[n - 3], p[n - 2], p[n - 1]];
        if (Math.abs(y1 - y0) > 0.5) continue;
        const w = Math.abs(x1 - x0);
        if (!millor || w > millor.w) millor = { x: (x0 + x1) / 2, y: y0, w };
      }
      if (!millor) {
        const p = md.links[ls[0]].pts;
        millor = { x: p[p.length - 2], y: p[p.length - 1], w: 0 };
      }
      marques.push(`<path data-u="${esc(u)}" d="M${r1(millor.x - 9)},${r1(millor.y + 8)}l10,-16M${r1(millor.x - 1)},${r1(millor.y + 8)}l10,-16"/>`);
    }
    const links = document.getElementById('links');
    if (!links) return;
    let g = document.getElementById('divs') as Element | null;
    if (!g) {
      g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.id = 'divs';
      links.after(g);
    }
    g.innerHTML = marques.join('');
  }
  const r1 = (x: number) => Math.round(x * 10) / 10;

  /** Capes que depenen de les posicions: blocs de lluny, pastilles «+N» i noms dels blocs. */
  function capes() {
    const visible = (ids: string[]) => ids.filter((id) => !amagades.has(id));
    const h: string[] = [];
    for (const bl of md.blocs) {
      const blo = blocDe.get(bl.membres[0]);
      for (const [g, x0, x1] of runs(md, visible(bl.membres))) {
        const yc = (band(g).y0 + band(g).y1) / 2;
        const sota = blo && g > blo.g0 ? ` data-sota="${esc(blo.id)}"` : '';
        h.push(`<rect${sota} x="${x0 - CW / 2 - 6}" y="${yc - CH / 2 - 14}" width="${x1 - x0 + CW + 12}" height="${CH + 28}" rx="42" fill="${PALETTE[bl.ll]}"/>`);
      }
    }
    document.getElementById('far')!.innerHTML = h.join('');
    const hb: string[] = [];
    for (const b of blocs) {
      const xs = b.top.map((p) => p.x);
      const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = b.top[0].y + CH / 2 + 30;
      const t = `+${b.sota.length}`;
      hb.push(`<g class="badge${plegats.has(b.id) ? ' on' : ''}" data-bl="${esc(b.id)}" transform="translate(${x},${y})"><rect x="-30" y="-14" width="60" height="28" rx="14"/><text y="6" text-anchor="middle">${t}</text></g>`);
    }
    document.getElementById('badges')!.innerHTML = hb.join('');
    const hl: string[] = [];
    const labels = md.blocs
      .map((b) => ({ b, ms: visible(b.membres) }))
      .filter(({ ms }) => ms.length >= 5)
      .map(({ b, ms }) => {
        const rs = runs(md, ms).sort((a, c) => c[2] - c[1] - (a[2] - a[1]));
        const [g, x0, x1] = rs[0];
        return { nom: b.nom, x: (x0 + x1) / 2, y: (band(g).y0 + band(g).y1) / 2 + 40, n: ms.length };
      })
      .sort((a, b) => b.n - a.n);
    const placed: number[][] = [];
    for (const L of labels) {
      const w = measure(L.nom, '700 120px Overpass') + 40;
      const box = [L.x - w / 2, L.y - 110, L.x + w / 2, L.y + 10];
      if (placed.some((q) => !(box[2] < q[0] || box[0] > q[2] || box[3] < q[1] || box[1] > q[3]))) continue;
      placed.push(box);
      hl.push(`<text x="${L.x}" y="${L.y}" text-anchor="middle">${esc(L.nom)}</text>`);
    }
    document.getElementById('farlabels')!.innerHTML = hl.join('');
  }

  // Índexs de línies per persona i per unió (focus, plegar, parentiu).
  let linksDe = new Map<string, number[]>();
  let linksU = new Map<string, number[]>();
  const indexaLinks = () => {
    linksDe = new Map();
    linksU = new Map();
    md.links.forEach((l, i) => {
      linksDe.set(l.p, [...(linksDe.get(l.p) ?? []), i]);
      linksU.set(l.u, [...(linksU.get(l.u) ?? []), i]);
    });
  };
  indexaLinks();

  // ---- Vista: zoom i desplaçament -----------------------------------------------------------
  const wrap = $<HTMLDivElement>('#mapwrap');
  let raf = 0;
  // Passar el ratolí per una fitxa repetida ensenya on és l'altra (als aparells tàctils, en tocar-la).
  svg.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || ptrs.size) return;
    const id = ((e.target as Element).closest('.p') as SVGGElement | null)?.dataset.id;
    pintaBessons(id && bessons.has(realDe(id)) ? id : focus);
  });
  svg.addEventListener('pointerleave', () => pintaBessons(focus));
  const kMin = () => Math.min(wrap.clientWidth / (md.bounds.x1 - md.bounds.x0), wrap.clientHeight / (md.bounds.y1 - md.bounds.y0)) * 0.9;
  const K_MAX = 2.5;
  function aplica() {
    raf = 0;
    world.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
    const n = view.k < 0.16 ? 'far' : view.k < 0.55 ? 'mid' : 'near';
    if (n !== nivell) {
      svg.classList.remove(nivell);
      nivell = n;
      svg.classList.add(n);
    }
    etiquetes();
    minimapVista();
  }
  const programa = () => raf || (raf = requestAnimationFrame(aplica));
  function zoomA(k: number, cx: number, cy: number) {
    k = Math.max(kMin(), Math.min(K_MAX, k));
    view.x = cx - ((cx - view.x) * k) / view.k;
    view.y = cy - ((cy - view.y) * k) / view.k;
    view.k = k;
    programa();
  }
  /** Desplaçament del centre útil quan el panell tapa part del mapa (a la dreta o, en pantalles estretes, a baix). */
  function tapa() {
    const obert = document.getElementById('panel')!.classList.contains('obert');
    if (!obert || document.getElementById('panel')!.classList.contains('ample')) return { x: 0, y: 0 };
    const pr = document.getElementById('panel')!.getBoundingClientRect();
    return pr.width < wrap.clientWidth - 4 ? { x: pr.width, y: 0 } : { x: 0, y: pr.height };
  }
  function centra(x: number, y: number, k = view.k, anima = true) {
    const t = tapa();
    const tx = (wrap.clientWidth - t.x) / 2 - x * k, ty = (wrap.clientHeight - t.y) / 2 - y * k;
    if (!anima || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Object.assign(view, { x: tx, y: ty, k });
      return programa();
    }
    const a = { ...view }, t0 = performance.now(), D = 380;
    const pas = (t: number) => {
      const u = Math.min(1, (t - t0) / D), e = 1 - (1 - u) ** 3;
      view.k = a.k + (k - a.k) * e;
      view.x = a.x + (tx - a.x) * e;
      view.y = a.y + (ty - a.y) * e;
      aplica();
      if (u < 1) requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  }
  function encaixa(ids: string[], anima = true) {
    const ps = ids.map((i) => byId.get(i)!).filter(Boolean);
    const x0 = Math.min(...ps.map((p) => p.x)) - CW, x1 = Math.max(...ps.map((p) => p.x)) + CW;
    const y0 = Math.min(...ps.map((p) => p.y)) - CH * 2, y1 = Math.max(...ps.map((p) => p.y)) + CH * 2;
    const t = tapa();
    const k = Math.max(kMin(), Math.min(1.1, (wrap.clientWidth - t.x - 140) / (x1 - x0), (wrap.clientHeight - t.y - 40) / (y1 - y0)));
    centra((x0 + x1) / 2, (y0 + y1) / 2, k, anima);
  }

  // Gestos (4.13: cap gest no mou les fitxes; només la vista): un dit desplaça, dos dits fan zoom; roda o trackpad fan zoom; tocar selecciona.
  const ptrs = new Map<number, { x: number; y: number }>();
  let gest: { x: number; y: number; t: number; mogut: boolean; d?: number; en?: Element } | null = null;
  let darrerTap = 0;
  let darrerId: string | undefined;
  wrap.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('.overlay')) return;
    try {
      wrap.setPointerCapture(e.pointerId);
    } catch {
      /* alguns llapis i esdeveniments sintètics no ho permeten */
    }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // el que es toca s'apunta ara: amb la captura, el pointerup ja arriba amb el mapa sencer com a destí
    if (ptrs.size === 1) gest = { x: e.clientX, y: e.clientY, t: performance.now(), mogut: false, en: e.target as Element };
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      gest = { ...(gest ?? { x: 0, y: 0, t: 0 }), mogut: true, d: Math.hypot(a.x - b.x, a.y - b.y) };
    }
  });
  wrap.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const r = wrap.getBoundingClientRect();
    if (ptrs.size === 1) {
      view.x += e.clientX - p.x;
      view.y += e.clientY - p.y;
      if (gest && Math.hypot(e.clientX - gest.x, e.clientY - gest.y) > 6) gest.mogut = true;
      p.x = e.clientX;
      p.y = e.clientY;
      programa();
    } else if (ptrs.size === 2) {
      const [a0, b0] = [...ptrs.values()];
      const mid0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
      p.x = e.clientX;
      p.y = e.clientY;
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      view.x += mid.x - mid0.x;
      view.y += mid.y - mid0.y;
      if (gest?.d) zoomA((view.k * d) / gest.d, mid.x - r.left, mid.y - r.top);
      if (gest) gest.d = d;
      programa();
    }
  });
  const fiPtr = (e: PointerEvent) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size === 0 && gest && !gest.mogut && performance.now() - gest.t < 500) {
      const ara = performance.now();
      const r = wrap.getBoundingClientRect();
      const en = gest.en ?? (e.target as Element);
      const pid = (en.closest('.p') as SVGGElement | null)?.dataset.id;
      // 4.8: doble clic (o doble toc) a una fitxa → fitxa gran; a fora, zoom com sempre
      if (ara - darrerTap < 300 && pid && pid === darrerId && opts.fitxaGran) opts.fitxaGran(byId.get(pid)?.pr ?? pid, true);
      else if (ara - darrerTap < 300) zoomA(view.k * 2, e.clientX - r.left, e.clientY - r.top);
      else toc(en);
      darrerTap = ara;
      darrerId = pid;
    }
    if (ptrs.size === 0) gest = null;
    else if (ptrs.size === 1) {
      const [q] = [...ptrs.values()];
      gest = { x: q.x, y: q.y, t: 0, mogut: true };
    }
  };
  wrap.addEventListener('pointerup', fiPtr);
  wrap.addEventListener('pointercancel', fiPtr);
  wrap.addEventListener(
    'wheel',
    (e) => {
      if ((e.target as Element).closest('.overlay')) return;
      e.preventDefault();
      const r = wrap.getBoundingClientRect();
      if (e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.2) zoomA(view.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - r.left, e.clientY - r.top);
      else {
        view.x -= e.deltaX;
        programa();
      }
    },
    { passive: false },
  );
  addEventListener('resize', programa);

  function toc(t: Element) {
    const badge = t.closest('.badge') as SVGGElement | null;
    if (badge) return plega(badge.dataset.bl!, false);
    const g = t.closest('.p') as SVGGElement | null;
    if (g) return selecciona(g.dataset.id!);
    if (!triantParentiu) tancaPanel();
  }

  // ---- Etiquetes de generació ----------------------------------------------------------------
  const gens = $<HTMLDivElement>('#gens');
  let genEls: HTMLElement[] = [];
  function etiquetesGen() {
    const ets = etiquetesGeneracions(md);
    gens.innerHTML = ets
      .map((e) => {
        const peu = peuEtiqueta(e, ESTIL.columna);
        const rars = e.rars.map((r) => `${nomComplet(byId.get(r.id)!)} ${r.any}`).join('; ');
        const titol = `Generació ${e.num} (${e.relatiu}) · ${e.n} ${e.n === 1 ? 'persona' : 'persones'}${e.primer !== undefined ? ` · naixements del ${e.primer} al ${e.ultim}` : ''}${e.epoca ? ` · ${e.epoca}` : ''}`;
        return `<div class="gen" data-g="${e.g}" data-num="${e.num}"${e.num > 9 ? ' data-dues' : ''}${e.est ? ' data-est' : ''}${rars ? ` data-rars="${esc(rars)}"` : ''} aria-label="${esc(titol)}" style="background:${bandColor(md, e.g)}"><span class="gnum">${e.num}</span><span class="gtxt"><span class="ganys">${esc(anysEtiqueta(e)).replace('cap a ', '<span class="gcap">cap a<br></span>').replace('–', '–<wbr>')}</span><span class="gpeu">${esc(peu)}</span></span></div>`;
      })
      .join('');
    genEls = [...gens.children] as HTMLElement[];
  }
  etiquetesGen();
  function etiquetes() {
    md.bands.forEach((b, i) => {
      const el = genEls[i];
      const y0 = b.y0 * view.k + view.y, h = (b.y1 - b.y0) * view.k;
      el.style.transform = `translateY(${y0}px)`;
      el.style.height = `${h}px`;
      el.dataset.mida = h < 26 ? 'xs' : h < 54 ? 's' : 'l';
    });
  }

  // ---- Minimapa ------------------------------------------------------------------------------
  const mm = $<HTMLCanvasElement>('#mini'), mmv = $<HTMLDivElement>('#minivista');
  let mmS = 1, mmX = 0, mmY = 0;
  function minimap() {
    const W = mm.clientWidth, H = mm.clientHeight, dpr = devicePixelRatio || 1;
    mm.width = W * dpr;
    mm.height = H * dpr;
    const c = mm.getContext('2d')!;
    c.scale(dpr, dpr);
    const B = md.bounds;
    mmS = Math.min(W / (B.x1 - B.x0), H / (B.y1 - B.y0));
    mmX = (W - (B.x1 - B.x0) * mmS) / 2 - B.x0 * mmS;
    mmY = (H - (B.y1 - B.y0) * mmS) / 2 - B.y0 * mmS;
    for (const b of md.bands) {
      c.fillStyle = bandColor(md, b.g);
      c.fillRect(0, b.y0 * mmS + mmY, W, (b.y1 - b.y0) * mmS + 0.5);
    }
    for (const bl of md.blocs) {
      c.fillStyle = PALETTE[bl.ll];
      const blo = blocDe.get(bl.membres[0]);
      for (const [g, x0, x1] of runs(md, bl.membres)) {
        if (blo && plegats.has(blo.id) && g > blo.g0) continue;
        const yc = (band(g).y0 + band(g).y1) / 2;
        c.fillRect((x0 - CW / 2) * mmS + mmX, (yc - CH / 2) * mmS + mmY, Math.max(1.5, (x1 - x0 + CW) * mmS), Math.max(1.5, CH * mmS));
      }
    }
    minimapVista();
  }
  function minimapVista() {
    const x0 = -view.x / view.k, y0 = -view.y / view.k;
    const w = wrap.clientWidth / view.k, h = wrap.clientHeight / view.k;
    Object.assign(mmv.style, {
      left: `${x0 * mmS + mmX}px`,
      top: `${Math.max(0, y0 * mmS + mmY)}px`,
      width: `${Math.max(6, w * mmS)}px`,
      height: `${Math.min(mm.clientHeight, h * mmS)}px`,
    });
  }
  const mmMou = (e: PointerEvent) => {
    const r = mm.getBoundingClientRect();
    centra((e.clientX - r.left - mmX) / mmS, (e.clientY - r.top - mmY) / mmS, view.k, false);
  };
  mm.parentElement!.addEventListener('pointerdown', (e) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    mmMou(e);
    const mv = (ev: PointerEvent) => mmMou(ev);
    const up = () => (removeEventListener('pointermove', mv), removeEventListener('pointerup', up));
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
  });
  addEventListener('resize', () => minimap());

  // ---- Focus ---------------------------------------------------------------------------------
  const pEl = (id: string) => document.getElementById(`p-${id}`) as SVGGElement | null;
  const lEl = (i: number) => document.getElementById(`l${i}`) as SVGPathElement | null;
  let marcats: Element[] = [];
  function netejaMarques() {
    for (const e of marcats) e.removeAttribute('data-f');
    marcats = [];
    svg.classList.remove('focusing');
  }
  function marca(e: Element | null, d: number) {
    if (!e) return;
    e.setAttribute('data-f', String(d));
    marcats.push(e);
  }
  /** Uneix amb una línia de punts les fitxes d'una mateixa persona i les ressalta. */
  let bessonsVistos = '';
  function pintaBessons(id: string | null) {
    const g = document.getElementById('bessons');
    if (!g) return;
    const ids = id ? (bessons.get(realDe(id)) ?? []).filter((x) => !amagades.has(x)) : [];
    const clau = ids.length > 1 ? ids.join() : '';
    if (clau === bessonsVistos && (!clau || g.childNodes.length)) return;
    bessonsVistos = clau;
    svg.querySelectorAll('.p.besso').forEach((e) => e.classList.remove('besso'));
    g.innerHTML = '';
    if (!clau) return;
    const ps = ids.map((x) => byId.get(x)!).sort((a, b) => a.x - b.x);
    ps.forEach((p) => pEl(p.id)?.classList.add('besso'));
    g.innerHTML = ps
      .slice(1)
      .map((b, i) => {
        const a = ps[i], w = b.x - a.x, dalt = Math.min(a.y, b.y) - CH / 2 - Math.max(60, Math.min(420, w * 0.14));
        const d = `M${a.x},${a.y - CH / 2}C${r1(a.x + w * 0.2)},${r1(dalt)} ${r1(b.x - w * 0.2)},${r1(dalt)} ${b.x},${b.y - CH / 2}`;
        return `<path class="sota" d="${d}"/><path d="${d}"/>`;
      })
      .join('');
  }
  function aplicaFocus() {
    netejaMarques();
    pintaBessons(focus);
    if (parentiu) {
      svg.classList.add('focusing');
      const cami = parentiu.k.cami;
      cami.forEach((id, i) => fitxesDe(id).forEach((x) => marca(pEl(x), i === 0 || i === cami.length - 1 ? 0 : 1)));
      // Línies del camí: entre dues persones consecutives, les de la unió que les uneix.
      for (let i = 0; i + 1 < cami.length; i++) {
        const [x, y] = [cami[i], cami[i + 1]];
        for (const u of kin.u.values()) {
          const tx = u.p.includes(x) || u.f.includes(x), ty = u.p.includes(y) || u.f.includes(y);
          if (!(tx && ty)) continue;
          for (const li of linksU.get(u.id) ?? []) {
            const l = md.links[li];
            if (realDe(l.p) === x || realDe(l.p) === y || l.t === 'b') marca(lEl(li), 1);
          }
        }
      }
      return;
    }
    if (!focus) return;
    svg.classList.add('focusing');
    const d = kin.distancies(focus, abast);
    for (const [id, k] of d) for (const x of fitxesDe(id)) marca(pEl(x), k);
    md.links.forEach((l, i) => {
      const lp = realDe(l.p);
      const dp = d.get(lp);
      if (dp === undefined) return;
      const u = kin.u.get(l.u);
      const altres = l.t === 'f' ? u?.p ?? [] : [...(u?.p ?? []).filter((x) => x !== lp), ...(u?.f ?? [])];
      const da = Math.min(...altres.map((x) => d.get(x) ?? Infinity));
      if (da === Infinity) return;
      marca(lEl(i), Math.max(dp, da));
    });
  }

  // ---- Panell de persona i de parentiu ------------------------------------------------------
  const panel = $<HTMLDivElement>('#panel'), cos = $<HTMLDivElement>('#panelcos');
  function amplia(si: boolean) {
    panel.classList.toggle('ample', si);
    const b = $<HTMLButtonElement>('#ampliapanel');
    b.textContent = si ? 'Redueix' : 'Amplia';
    b.setAttribute('aria-pressed', String(si));
  }
  $('#ampliapanel').addEventListener('click', () => amplia(!panel.classList.contains('ample')));
  function tancaPanel() {
    if (opts.detall && !opts.detall.potSortir()) return;
    opts.detall?.tanca();
    amplia(false);
    panel.classList.remove('obert', 'editant');
    focus = null;
    parentiu = null;
    triantParentiu = null;
    $('#avis').hidden = true;
    aplicaFocus();
  }
  const chip = (id: string) => {
    const p = byId.get(id);
    if (!p) return '';
    return `<button class="chip" data-go="${esc(id)}"><i style="background:${PALETTE[p.ll]}" class="${p.s === 'F' ? 'f' : ''}"></i>${esc(nomComplet(p))}<small>${esc(anysPersona(p))}</small></button>`;
  };
  const llista = (t: string, ids: string[]) => (ids.length ? `<h3>${t}</h3><div class="chips">${ids.map(chip).join('')}</div>` : '');
  function selecciona(id: string, moure = false) {
    const real = byId.get(id)?.pr ?? id;
    if (opts.detall && real !== focus && !opts.detall.potSortir()) return;
    if (triantParentiu && triantParentiu !== real) return mostraParentiu(triantParentiu, real);
    // en repintar la mateixa fitxa no es toca el formulari que s'està omplint
    if (opts.detall && real === focus && document.body.classList.contains('ambeditor')) return;
    const mateixa = real === focus;
    focus = real;
    fitxaVista = id;
    parentiu = null;
    const p = byId.get(real)!;
    const ll = md.llinatges[p.ll];
    const bl = blocDe.get(real);
    cos.innerHTML =
      `<div class="fitxa" style="--c:${PALETTE[p.ll]};--t:${textOn(PALETTE[p.ll])}"><h2>${esc(p.n || '?')}</h2><p class="cog">${esc([p.c1, p.c2].filter(Boolean).join(' ') || 'Cognoms desconeguts')}</p>` +
      `<p>${esc(meta(p) || 'Sense dates ni lloc')}</p><p class="gn">${esc(genNom(p.g))}, llinatge ${esc(ll?.nom ?? '')}${p.col ? ', avantpassat directe' : ''}</p></div>` +
      `<div class="accions">${opts.fitxaGran ? '<button data-acc="fitxagran" class="principal" title="Fitxa gran: fotos, cases, família i llocs">Fitxa</button>' : ''}<button data-acc="parentiu">Parentiu amb…</button><button data-acc="centra">Centra</button><button data-acc="ventall">Ventall</button>` +
      (bl ? `<button data-acc="plega" data-bl="${esc(bl.id)}" title="${plegats.has(bl.id) ? 'Torna a mostrar' : 'Amaga'} els descendents d’aquesta branca (queda un «+N»)">${plegats.has(bl.id) ? 'Mostra' : 'Amaga'} la branca ${esc(bl.nom)}</button>` : '') +
      (bessons.has(real) ? `<button data-acc="besso" title="Surt ${bessons.get(real)!.length} cops al mapa: és la mateixa persona">Ves a l’altra fitxa</button>` : '') +
      `</div><label class="abast">Il·lumina fins a <select id="abast">${[1, 2, 3, 4, 5].map((n) => `<option${n === abast ? ' selected' : ''}>${n}</option>`).join('')}</select> passos</label>` +
      (opts.detall ? '<div id="detall"></div>' : llista('Pares', kin.pares(real)) + llista('Parelles', kin.conjuges(real)) + llista('Germans', kin.germans(real)) + llista('Fills', kin.fills(real)));
    opts.detall?.pinta($('#detall'), real, { chip, llista, pares: (i) => kin.pares(i), germans: (i) => kin.germans(i), fills: (i) => kin.fills(i), amplia });
    if (!mateixa) cos.scrollTop = 0;
    panel.classList.add('obert');
    aplicaFocus();
    if (moure) encaixa([real, ...kin.veins(real)]);
  }
  function mostraParentiu(a: string, b: string) {
    opts.detall?.tanca();
    amplia(false);
    triantParentiu = null;
    $('#avis').hidden = true;
    const k = kin.parentiu(a, b);
    parentiu = { a, b, k };
    focus = null;
    const A = byId.get(a)!, Bp = byId.get(b)!;
    const pas = k.cami.map((id, i) => chip(id) + (i < k.cami.length - 1 ? '<span class="fl" aria-hidden="true">↓</span>' : '')).join('');
    const comuns = k.comuns?.length ? `<p class="nota">Avantpassat${k.comuns.length > 1 ? 's' : ''} comú${k.comuns.length > 1 ? 'ns' : ''}: ${k.comuns.map((c) => esc(nomComplet(byId.get(c)!))).join(' i ')}.</p>` : '';
    cos.innerHTML =
      `<div class="parentiu"><p class="rel">${esc(k.nom)}</p><p>${esc(frase(k, nomComplet(A), nomComplet(Bp), Bp.s))}</p>${comuns}</div>` +
      `<div class="accions"><button data-acc="inverteix">Al revés</button><button data-acc="centra-cami">Mostra el camí</button><button data-acc="tanca">Tanca</button></div>` +
      `<h3>Camí (${k.cami.length - 1} passos)</h3><div class="cami">${pas}</div>`;
    panel.classList.add('obert');
    aplicaFocus();
    encaixa(k.cami);
  }
  cos.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const go = t.closest('[data-go]') as HTMLElement | null;
    if (go) {
      if (opts.detall && !opts.detall.potSortir()) return;
      return (selecciona(go.dataset.go!), encaixa([go.dataset.go!]));
    }
    const acc = (t.closest('[data-acc]') as HTMLElement | null)?.dataset.acc;
    if (acc === 'parentiu' && focus) {
      triantParentiu = focus;
      amplia(false);
      $('#avis').hidden = false;
      $('#avis').textContent = `Toca una altra persona del mapa o cerca-la per veure el parentiu amb ${nomComplet(byId.get(focus)!)}.`;
    }
    if (acc === 'centra' && focus) encaixa([focus]);
    if (acc === 'ventall' && focus) ventall.obre(focus);
    if (acc === 'fitxagran' && focus) opts.fitxaGran?.(focus);
    if (acc === 'plega') plega((t.closest('[data-acc]') as HTMLElement).dataset.bl!, true);
    if (acc === 'inverteix' && parentiu) mostraParentiu(parentiu.b, parentiu.a);
    if (acc === 'besso' && focus) {
      const fs = fitxesDe(focus);
      fitxaVista = fs[(fs.indexOf(fitxaVista) + 1) % fs.length];
      const q = byId.get(fitxaVista)!;
      centra(q.x, q.y, Math.max(view.k, 0.6));
    }
    if (acc === 'centra-cami' && parentiu) encaixa(parentiu.k.cami);
    if (acc === 'tanca') tancaPanel();
  });
  cos.addEventListener('change', (e) => {
    if ((e.target as HTMLElement).id === 'abast') {
      abast = Number((e.target as HTMLSelectElement).value);
      aplicaFocus();
    }
  });
  $('#tancapanel').addEventListener('click', tancaPanel);

  // ---- Plegar blocs --------------------------------------------------------------------------
  let amagades = new Set<string>(), unionsAmagades = new Set<string>();
  function actualitzaPlegats() {
    const abans = amagades, abansU = unionsAmagades;
    ({ amagades, unionsAmagades } = amagats(md, blocs, plegats));
    // només es toquen els elements que canvien d'estat
    for (const p of md.persones) if (abans.has(p.id) !== amagades.has(p.id)) pEl(p.id)?.classList.toggle('hid', amagades.has(p.id));
    md.links.forEach((l, i) => {
      const ara = amagades.has(l.p) || unionsAmagades.has(l.u);
      if (ara !== (abans.has(l.p) || abansU.has(l.u))) lEl(i)?.classList.toggle('hid', ara);
    });
    pintaDivorcis();
    // 4.5b: «Compacta» / «Mostra-ho tot», amb l'explicació en passar-hi per sobre
    const pb = $('#plegatots');
    pb.setAttribute('aria-pressed', String(!!plegats.size));
    pb.querySelector('span')!.textContent = plegats.size ? 'Mostra-ho tot' : 'Compacta';
    pb.title = plegats.size
      ? 'Torna a mostrar els cosins, nebots i la resta de descendents dels germans dels avantpassats.'
      : 'Fa el mapa més petit: amaga els descendents dels germans dels avantpassats (cosins, nebots…) i deixa un «+N» per obrir cada branca.';
  }

  // Recompactació: es calcula amb el mapa sencer com a base i els blocs plegats amagats. Les fitxes
  // es desplacen amb una transició i les línies es tornen a pintar en acabar.
  let base = snapshot(md);
  let basePts = md.links.map((l) => l.pts);
  let abansX = md.persones.map((p) => p.x);
  let abansD = md.links.map((l) => l.pts);
  const linksG = () => document.getElementById('links')!;
  let reposT = 0;
  function reposiciona(ref?: string) {
    const blo = ref ? blocs.find((b) => b.id === ref) : undefined;
    const cx = (b: (typeof blocs)[number]) => b.top.reduce((s, p) => s + p.x, 0) / b.top.length;
    const x0 = blo ? cx(blo) : 0;
    const t0 = performance.now();
    const q = plegats.size ? posicions(md, base, plegats, blocs.length, amagades, unionsAmagades) : null;
    const r = q ? { ...q.pos, links: traca(md, base, q.pos, amagades, unionsAmagades) } : null;
    if (q) console.debug(`recompactació (${q.precalculat ? 'precalculada' : 'al navegador'}): ${Math.round(performance.now() - t0)} ms`);
    for (const p of md.persones) p.x = r?.persones[p.id] ?? base.persones[p.id].x;
    for (const u of md.unions) u.x = r?.unions[u.id] ?? base.unions[u.id].x;
    md.links.forEach((l, i) => (l.pts = r?.links.get(linkKey(l.u, l.p, l.t)) ?? basePts[i]));
    const xs = md.persones.filter((p) => !amagades.has(p.id)).map((p) => p.x);
    md.bounds.x0 = Math.min(...xs) - CW;
    md.bounds.x1 = Math.max(...xs) + CW;
    const anima = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    svg.classList.toggle('anima', anima);
    md.persones.forEach((p, i) => {
      if (p.x === abansX[i]) return;
      abansX[i] = p.x;
      const el = pEl(p.id);
      if (el) el.style.transform = `translate(${p.x}px,${p.y}px)`;
    });
    const pinta = () => {
      md.links.forEach((l, i) => {
        if (l.pts === abansD[i]) return;
        abansD[i] = l.pts;
        lEl(i)?.setAttribute('d', roundPath(l.pts, 8));
      });
      pintaDivorcis();
      linksG().classList.remove('mou');
      svg.classList.remove('anima');
    };
    clearTimeout(reposT);
    if (anima) {
      linksG().classList.add('mou');
      reposT = window.setTimeout(pinta, 380);
    } else pinta();
    capes();
    // el bloc que s'ha plegat o desplegat queda al mateix lloc de la pantalla
    if (blo) {
      const dx = (cx(blo) - x0) * view.k;
      if (Math.abs(dx) > 0.5) {
        const a = view.x, t0 = performance.now();
        const pas = (t: number) => {
          const u = anima ? Math.min(1, (t - t0) / 350) : 1;
          view.x = a - dx * (1 - (1 - u) ** 3);
          aplica();
          if (u < 1) requestAnimationFrame(pas);
        };
        requestAnimationFrame(pas);
      }
    }
    minimap();
  }
  function plega(id: string, toggle: boolean) {
    if (plegats.has(id)) plegats.delete(id);
    else if (toggle) plegats.add(id);
    actualitzaPlegats();
    const fes = () => {
      reposiciona(id);
      if (focus) selecciona(focus);
    };
    // si cal calcular al navegador (diversos blocs), primer es pinta el plegat i després es recompacta
    if (plegats.size > 1 && plegats.size < blocs.length) requestAnimationFrame(() => setTimeout(fes, 0));
    else fes();
  }
  $('#plegatots').addEventListener('click', () => {
    if (plegats.size) plegats.clear();
    else for (const b of blocs) plegats.add(b.id);
    actualitzaPlegats();
    reposiciona();
  });

  // ---- Cercador ------------------------------------------------------------------------------
  const cerca = $<HTMLInputElement>('#cerca'), res = $<HTMLUListElement>('#resultats');
  const textCerca = (p: VPerson) => norm(`${nomComplet(p)} ${p.a ?? ''} ${p.l ?? ''}`);
  let index = md.persones.filter((p) => !p.pr).map((p) => ({ p, t: textCerca(p) }));
  const MAX_TROBATS = 12;
  let sel = 0, trobats: VPerson[] = [];
  function mostraResultats() {
    const q = norm(cerca.value.trim());
    // Primer qui es diu així (les paraules comencen un nom o un cognom, i en l'ordre escrit); després, la resta.
    const ws = q.split(/\s+/);
    const punts = (x: (typeof index)[number]) => {
      const ms = norm(nomComplet(x.p)).split(/[\s-]+/);
      return (ws.every((w, i) => ms[i]?.startsWith(w)) ? 4 : 0) + (ws.every((w) => ms.includes(w)) ? 2 : 0) + (ws.every((w) => ms.some((m) => m.startsWith(w))) ? 1 : 0);
    };
    const tots = q ? index.filter((x) => ws.every((w) => x.t.includes(w))).map((x) => ({ p: x.p, k: punts(x) })).sort((a, b) => b.k - a.k || Math.abs(a.p.g) - Math.abs(b.p.g)) : [];
    trobats = tots.slice(0, MAX_TROBATS).map((x) => x.p);
    sel = 0;
    res.innerHTML = trobats.length
      ? trobats.map((p, i) => `<li role="option" id="r${i}" data-i="${i}" aria-selected="${i === sel}"><i style="background:${PALETTE[p.ll]}"></i>${esc(nomComplet(p))}<small>${esc([anysPersona(p), genNom(p.g)].filter(Boolean).join(', '))}</small></li>`).join('') +
        (tots.length > trobats.length ? `<li class="buit">I ${tots.length - trobats.length} més. Afegeix un altre nom, un cognom o l’any de naixement.</li>` : '')
      : q
        ? '<li class="buit">Cap persona amb aquest nom. Prova amb un sol cognom o sense accents.</li>'
        : '';
    res.hidden = !q;
    cerca.setAttribute('aria-activedescendant', trobats.length ? 'r0' : '');
  }
  function tria(i: number) {
    const p = trobats[i];
    if (!p) return;
    res.hidden = true;
    cerca.value = '';
    cerca.blur();
    if (triantParentiu) return selecciona(p.id);
    if (opts.detall && !opts.detall.potSortir()) return;
    selecciona(p.id);
    centra(p.x, p.y, Math.max(view.k, 0.9));
  }
  cerca.addEventListener('input', mostraResultats);
  cerca.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + trobats.length) % Math.max(1, trobats.length);
      res.querySelectorAll('li[data-i]').forEach((li, i) => li.setAttribute('aria-selected', String(i === sel)));
      cerca.setAttribute('aria-activedescendant', `r${sel}`);
    }
    if (e.key === 'Enter') tria(sel);
    if (e.key === 'Escape') ((cerca.value = ''), mostraResultats());
  });
  // 4.13: al mòbil el cercador es plega en perdre el focus: triar un resultat no l'ha de treure abans d'hora
  res.addEventListener('pointerdown', (e) => e.preventDefault());
  res.addEventListener('mousedown', (e) => e.preventDefault());
  res.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest('li[data-i]') as HTMLElement | null;
    if (li) tria(Number(li.dataset.i));
  });
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey) return;
    const c = { x: wrap.clientWidth / 2, y: wrap.clientHeight / 2 };
    if (e.key === '/') (e.preventDefault(), cerca.focus());
    if (e.key === '+' || e.key === '=') zoomA(view.k * 1.4, c.x, c.y);
    if (e.key === '-') zoomA(view.k / 1.4, c.x, c.y);
    if (e.key === 'Escape') tancaPanel();
    const d = 120;
    if (e.key === 'ArrowLeft') ((view.x += d), programa());
    if (e.key === 'ArrowRight') ((view.x -= d), programa());
    if (e.key === 'ArrowUp') ((view.y += d), programa());
    if (e.key === 'ArrowDown') ((view.y -= d), programa());
  });

  // ---- Botons de zoom i llegenda -------------------------------------------------------------
  $('#zin').addEventListener('click', () => zoomA(view.k * 1.5, wrap.clientWidth / 2, wrap.clientHeight / 2));
  $('#zout').addEventListener('click', () => zoomA(view.k / 1.5, wrap.clientWidth / 2, wrap.clientHeight / 2));
  $('#ztot').addEventListener('click', () => {
    const B = md.bounds;
    centra((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, kMin() / 0.9);
  });
  const llegenda = () =>
    ($('#llegenda').innerHTML = md.llinatges.map((l, i) => `<span><i style="background:${PALETTE[i]}"></i>${esc(l.nom)}</span>`).join(''));
  llegenda();

  // ---- Exportació ----------------------------------------------------------------------------
  const DATA = new Date().toLocaleDateString('ca', { day: 'numeric', month: 'long', year: 'numeric' });
  const ambFotos = () => !!fotos.size && !!opts.fotosPoster && !!$<HTMLInputElement>('#expfotos')?.checked;
  const poster = async (fonts: boolean) =>
    posterSvg(md, measure, {
      fotos: ambFotos() ? await opts.fotosPoster!() : undefined,
      amagades,
      unionsAmagades,
      titol: TITOL,
      subtitol: `${md.persones.filter((p) => !p.pr && !amagades.has(p.id)).length} persones en ${md.bands.length} generacions, a partir de ${nomComplet(byId.get(md.arrel)!)}. ${DATA}.`,
      fontCss: fonts ? opts.fontCss : undefined,
    });
  function descarrega(nom: string, text: string, tipus: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: tipus }));
    a.download = nom;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
  }
  if (opts.exportacions?.length) {
    const op = $('#exporta .opcions');
    op.insertAdjacentHTML('beforeend', '<p class="capopc">Còpia de les dades</p>');
    for (const x of opts.exportacions) {
      const b = document.createElement('button');
      b.innerHTML = `${esc(x.titol)}<small>${esc(x.desc)}</small>`;
      b.addEventListener('click', () => void x.fes());
      op.append(b);
    }
  }
  muntaMenuMobil();
  document.querySelectorAll('details.menu .opcions button').forEach((b) => b.addEventListener('click', () => b.closest('details')!.removeAttribute('open')));
  // 4.1: els desplegables (Exporta…) es tanquen tocant fora o amb Esc.
  const menusOberts = () => document.querySelectorAll<HTMLDetailsElement>('details.menu[open]');
  document.addEventListener('pointerdown', (e) => menusOberts().forEach((d) => !d.contains(e.target as Node) && (d.open = false)), true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    menusOberts().forEach((d) => {
      d.open = false;
      d.querySelector('summary')?.focus();
    });
  });

  // ---- Configuració de l'aparell (4.1): colors i edat ----------------------------------------
  function repinta() {
    fitxesFetes.clear();
    etiquetesGen();
    etiquetes();
    construeix();
    actualitzaPlegats();
    aplica();
    minimap();
    aplicaFocus();
    llegenda();
    if (focus && panel.classList.contains('obert') && !document.body.classList.contains('ambeditor')) {
      const dalt = cos.scrollTop;
      selecciona(focus);
      cos.scrollTop = dalt;
    }
  }
  // ---- Ventall d'ascendents (4.4) -------------------------------------------------------------
  const ventall = creaVentall({
    arbre: () => md.arbre,
    unio: () => opts.ventall?.unio(md) ?? uneixArbres({ id: md.arbre, nom: TITOL, md }),
    completa: () => opts.ventall?.completa(md),
    measure,
    fontCss: opts.fontCss,
    obreAlMapa: ({ arbre, persona: id, local }) => {
      if (!local) return opts.ventall?.obre(arbre, id);
      selecciona(id);
      encaixa([id]);
    },
  });
  muntaConfiguracio({ llinatges: () => md.llinatges.map((l) => l.nom), repinta });
  $('#expsvg').addEventListener('click', async () => descarrega(`arbre-${md.arbre}${ambFotos() ? '-amb-fotos' : ''}.svg`, (await poster(true)).svg, 'image/svg+xml'));
  $('#exppdf').addEventListener('click', async () => {
    // PDF en fulls A3 apaïsats: una portada amb el mapa sencer i després el mapa per trossos, per enganxar.
    const P = await poster(false);
    const fullW = 420, fullH = 297; // mm
    const escala = (fullH - 20) / P.mapa.h; // mm per unitat: el mapa ocupa l'alçada del full
    const pas = (fullW - 20) / escala;
    const n = Math.ceil(P.mapa.w / pas);
    const pr = $<HTMLDivElement>('#print');
    const body = P.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
    const fulls = [`<section><svg viewBox="0 0 ${P.width} ${P.height}" preserveAspectRatio="xMidYMid meet"><use href="#pmapa"/></svg></section>`];
    for (let i = 0; i < n; i++) {
      const x = P.mapa.x + i * pas;
      fulls.push(`<section><svg viewBox="${x} ${P.mapa.y} ${pas} ${P.mapa.h}" preserveAspectRatio="xMinYMid meet"><use href="#pmapa"/></svg><p>Full ${i + 1} de ${n}. ${esc(TITOL)}.</p></section>`);
    }
    // El pòster es defineix un sol cop i cada full el reaprofita amb <use>.
    pr.innerHTML = `<svg width="0" height="0" style="position:absolute"><defs><g id="pmapa">${body}</g></defs></svg>` + fulls.join('');
    const st = document.getElementById('pagina') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'pagina' }));
    st.textContent = `@page{size:${fullW}mm ${fullH}mm;margin:10mm}`;
    setTimeout(() => print(), 50);
  });

  // ---- Dades que canvien ---------------------------------------------------------------------
  function actualitza(canvis: Parameters<Visor['actualitza']>[0]) {
    let n = 0;
    for (const p of md.persones) {
      const d = canvis.get(p.pr ?? p.id);
      if (!d) continue;
      delete p.a;
      delete p.b;
      delete p.d;
      delete p.l;
      delete p.ka;
      delete p.kb;
      delete p.ap;
      Object.assign(p, d);
      const g = pEl(p.id);
      if (g) g.innerHTML = dinsFitxa(p);
      n++;
    }
    if (!n) return;
    for (const x of index) x.t = textCerca(x.p);
    // la capçalera de la fitxa oberta també ensenya aquestes dades
    if (focus && canvis.has(focus) && panel.classList.contains('obert') && !document.body.classList.contains('ambeditor')) {
      const dalt = cos.scrollTop;
      selecciona(focus);
      cos.scrollTop = dalt;
    }
  }

  // ---- Mapa nou (afegir i eliminar: 3.3) ----------------------------------------------
  function deriva() {
    byId = new Map(md.persones.map((p) => [p.id, p]));
    kin = new KinshipIndex(md);
    blocs = blocsPlegables(md);
    blocDe = new Map();
    for (const b of blocs) for (const id of b.membres) blocDe.set(id, b);
    indexaLinks();
    indexaBessons();
    base = snapshot(md);
    basePts = md.links.map((l) => l.pts);
    abansX = md.persones.map((p) => p.x);
    abansD = md.links.map((l) => l.pts);
    index = md.persones.filter((p) => !p.pr).map((p) => ({ p, t: textCerca(p) }));
    etiquetesGen();
    llegenda();
  }
  function tancaForcat() {
    opts.detall?.tanca();
    amplia(false);
    panel.classList.remove('obert', 'editant');
    focus = null;
    parentiu = null;
    triantParentiu = null;
    $('#avis').hidden = true;
  }
  let sortidaT = 0;
  function substitueix(nou: MapData, o: { ancora?: string } = {}) {
    const vell = new Map(md.persones.map((p) => [p.id, { x: p.x, y: p.y }]));
    const dinsNou = new Map(nou.persones.map((p) => [p.id, p]));
    // L'àncora: la que es demana, si no la persona oberta, si no qualsevol que hi sigui abans i després.
    const anc = [o.ancora, focus, md.arrel].find((id) => id && vell.has(id) && dinsNou.has(id));
    const d = anc ? { x: dinsNou.get(anc)!.x - vell.get(anc)!.x, y: dinsNou.get(anc)!.y - vell.get(anc)!.y } : { x: 0, y: 0 };
    // Les fitxes que desapareixen s'esvaeixen.
    const sortints = md.persones.filter((p) => !dinsNou.has(p.id)).map((p) => pEl(p.id)).filter((e): e is SVGGElement => !!e);
    sortints.forEach((e) => e.remove());
    plegats.clear();
    amagades = new Set();
    unionsAmagades = new Set();
    md = nou;
    deriva();
    view.x -= d.x * view.k;
    view.y -= d.y * view.k;
    construeix();
    actualitzaPlegats();
    const anima = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (anima) {
      for (const p of md.persones) {
        const el = pEl(p.id);
        const v = vell.get(p.id);
        if (!el) continue;
        if (v) el.style.transform = `translate(${v.x + d.x}px,${v.y + d.y}px)`;
        else el.classList.add('neix');
      }
      if (sortints.length) {
        const g = document.createElementNS(NS, 'g');
        g.id = 'sortints';
        for (const e of sortints) {
          const v = vell.get(e.dataset.id!)!;
          e.style.transform = `translate(${v.x + d.x}px,${v.y + d.y}px)`;
          g.append(e);
        }
        document.getElementById('people')!.after(g);
      }
      linksG().classList.add('mou');
      void world.getBoundingClientRect();
      svg.classList.add('anima');
      requestAnimationFrame(() => {
        for (const p of md.persones) {
          const el = pEl(p.id);
          if (!el) continue;
          el.style.transform = `translate(${p.x}px,${p.y}px)`;
          el.classList.remove('neix');
        }
        document.getElementById('sortints')?.classList.add('surt');
      });
      clearTimeout(sortidaT);
      sortidaT = window.setTimeout(() => {
        svg.classList.remove('anima');
        linksG().classList.remove('mou');
        document.getElementById('sortints')?.remove();
      }, 420);
    }
    aplica();
    minimap();
    // El panell: la persona oberta pot haver desaparegut.
    if (parentiu && !parentiu.k.cami.every((id) => byId.has(id))) parentiu = null;
    if (focus && !byId.has(focus)) (tancaForcat(), aplicaFocus());
    else if (focus && panel.classList.contains('obert')) {
      const dalt = cos.scrollTop;
      selecciona(focus);
      cos.scrollTop = dalt;
    } else aplicaFocus();
  }

  // ---- Canvi d'arbre (3.5) ------------------------------------------------------------------
  function vistaInicial() {
    const arrel = byId.get(md.arrel)!;
    const B = md.bounds;
    centra(arrel.x, (B.y0 + B.y1) / 2, Math.max(0.3, Math.min(0.5, wrap.clientHeight / (B.y1 - B.y0))), false);
  }
  function canviaArbre(nou: MapData, o: { titol: string; vista?: Vista }) {
    tancaForcat();
    clearTimeout(sortidaT);
    document.getElementById('sortints')?.remove();
    svg.classList.remove('anima');
    linksG().classList.remove('mou');
    plegats.clear();
    amagades = new Set();
    unionsAmagades = new Set();
    fotos = new Map();
    const opcio = document.getElementById('opfotos');
    if (opcio) opcio.hidden = true;
    cerca.value = '';
    res.hidden = true;
    md = nou;
    deriva();
    construeix();
    actualitzaPlegats();
    TITOL = o.titol;
    document.title = TITOL;
    document.getElementById('titol')!.textContent = TITOL;
    if (o.vista) Object.assign(view, o.vista);
    else vistaInicial();
    aplica();
    minimap();
    aplicaFocus();
  }

  // ---- Inici ---------------------------------------------------------------------------------
  const llest = document.fonts.ready.then(() => {
    construeix();
    actualitzaPlegats();
    svg.classList.add(nivell);
    vistaInicial();
    aplica();
    minimap();
    document.body.classList.add('llest');
  });
  return {
    llest,
    actualitza,
    seleccionada: () => (panel.classList.contains('obert') ? focus : null),
    obre(id) {
      const p = byId.get(id);
      if (!p) return;
      selecciona(id);
      centra(p.x, p.y, Math.max(view.k, 0.9), false);
    },
    substitueix,
    canviaArbre,
    vista: () => ({ ...view }),
    aPantalla(id) {
      const p = byId.get(id), r = wrap.getBoundingClientRect();
      return p ? [r.left + view.x + p.x * view.k, r.top + view.y + p.y * view.k] : [r.left + r.width / 2, r.top];
    },
    info(id) {
      const p = byId.get(id);
      if (!p) return null;
      const e = etiquetesGeneracions(md).find((x) => x.g === p.g);
      return {
        num: e?.num ?? 0, gen: genNom(p.g), ...(e?.epoca ? { epoca: e.epoca } : {}), llinatge: md.llinatges[p.ll]?.nom ?? '', color: PALETTE[p.ll] ?? '#888',
        anys: anysPersona(p), avantpassat: !!p.col,
      };
    },
    posaPlegats(pl) {
      md.plegats = pl;
    },
    disposicio: () => ({
      nom: 'D', arbre: md.arbre, font: 'visor',
      persones: Object.fromEntries(md.persones.filter((p) => !p.pr).map((p) => [p.id, { ...base.persones[p.id] }])),
      unions: {},
    }),
    tanca: () => (panel.classList.contains('obert') ? tancaPanel() : undefined),
    posaDivorcis(unions) {
      let canvi = false;
      for (const u of md.unions) {
        const si = unions.has(u.id);
        if (!!u.dv === si) continue;
        canvi = true;
        if (si) u.dv = 1;
        else delete u.dv;
      }
      if (canvi) pintaDivorcis();
    },
    posaFotos(nou) {
      const abans = fotos;
      fotos = nou;
      const opcio = document.getElementById('opfotos');
      if (opcio) opcio.hidden = !fotos.size || !opts.fotosPoster;
      for (const p of md.persones) {
        const id = p.pr ?? p.id;
        if (abans.get(id) === fotos.get(id)) continue;
        const g = pEl(p.id)?.querySelector('g.n');
        if (g) g.innerHTML = cardNear(p, CW, CH, measure, fotos.get(id));
      }
    },
  };
}
