// Ventall d'ascendents (4.4): la persona al centre i, en anells, els seus avantpassats directes (pares, avis,
// besavis…). Cada anell és una generació; la meitat esquerra és la branca del pare i la dreta, la de la mare.
// Colors dels llinatges del mapa (els de la configuració). Els buits marquen avantpassats que falten.
// 26/12: si una persona també és a un altre arbre, el ventall hi continua (src/viz/arbresUnits.ts).
import type { VPerson } from '../viz/mapData';
import type { Unio } from '../viz/arbresUnits';
import { anysPersona, esc, fit, FONT, INK, INK_SOFT, mix, nomComplet, PALETTE, textOn, type Measure } from '../viz/theme';

export interface Segment {
  /** Generació (1 = pares) i posició dins de l'anell (0 … 2^k − 1), de baix a dalt per l'esquerra i després per la dreta. */
  k: number;
  i: number;
  id?: string;
}

/** Avantpassats de `id` fins a `generacions`: segments coneguts i buits (fills d'algú conegut). */
export function ascendents(id: string, generacions: number, pares: (id: string) => string[], sexe: (id: string) => string): Segment[] {
  const out: Segment[] = [];
  let anell: (string | undefined)[] = [id];
  for (let k = 1; k <= generacions; k++) {
    const seg: (string | undefined)[] = [];
    for (const fill of anell) {
      if (!fill) {
        seg.push(undefined, undefined);
        continue;
      }
      const ps = pares(fill);
      const dona = ps.find((p) => sexe(p) === 'F');
      const pare = ps.find((p) => sexe(p) === 'M') ?? ps.find((p) => p !== dona);
      const mare = dona ?? ps.find((p) => p !== pare);
      seg.push(pare, mare);
    }
    seg.forEach((a, i) => {
      // un buit només si el fill és conegut (si no, l'anell queda en blanc)
      if (a || anell[i >> 1]) out.push({ k, i, ...(a ? { id: a } : {}) });
    });
    if (!seg.some(Boolean)) break;
    anell = seg;
  }
  return out;
}

const R0 = 74;
const ample = (k: number) => (k === 1 ? 92 : k <= 3 ? 78 : k <= 5 ? 92 : 70);
const radi = (k: number) => {
  let r = R0;
  for (let j = 1; j <= k; j++) r += ample(j);
  return r;
};
const pt = (r: number, a: number) => [r * Math.sin(a), -r * Math.cos(a)];
const f1 = (v: number) => Math.round(v * 10) / 10;

function arc(r1: number, r2: number, a1: number, a2: number) {
  const gran = a2 - a1 > Math.PI ? 1 : 0;
  const [x1, y1] = pt(r2, a1), [x2, y2] = pt(r2, a2), [x3, y3] = pt(r1, a2), [x4, y4] = pt(r1, a1);
  return `M${f1(x1)},${f1(y1)}A${r2},${r2} 0 ${gran} 1 ${f1(x2)},${f1(y2)}L${f1(x3)},${f1(y3)}A${r1},${r1} 0 ${gran} 0 ${f1(x4)},${f1(y4)}Z`;
}

/** SVG del ventall centrat a (0,0). */
export function ventallSvg(u: Pick<Unio, 'persona' | 'pares'>, centre: string, generacions: number, m: Measure, o: { fontCss?: string; titol?: string } = {}) {
  const segs = ascendents(centre, generacions, u.pares, (id) => u.persona(id)?.s ?? 'U');
  const maxK = Math.max(1, ...segs.map((s) => s.k));
  const R = radi(maxK);
  const h: string[] = [];
  const text = (x: number, y: number, rot: number, size: number, weight: number, fill: string, s: string) =>
    `<text transform="translate(${f1(x)},${f1(y)}) rotate(${f1(rot)})" text-anchor="middle" dominant-baseline="central" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`;

  for (const s of segs) {
    const n = 2 ** s.k;
    const pas = (2 * Math.PI) / n;
    // de baix (π) cap a l'esquerra i amunt: pare a l'esquerra, mare a la dreta
    const a1 = Math.PI + s.i * pas, a2 = a1 + pas;
    const r1 = radi(s.k - 1), r2 = radi(s.k);
    const p = s.id ? u.persona(s.id) : undefined;
    const c = p ? PALETTE[p.ll] ?? '#888' : '#ffffff';
    h.push(
      `<path class="seg${p ? '' : ' buit'}"${p ? ` data-id="${esc(s.id!)}"` : ''} d="${arc(r1 + 1, r2 - 1, a1 + 0.004, a2 - 0.004)}" fill="${p ? mix(c, '#ffffff', 0.62) : '#ffffff'}" stroke="${p ? c : '#B9A6EA'}" stroke-width="${p ? 1.5 : 1.2}"${p ? '' : ' stroke-dasharray="4 3"'}>` +
        `<title>${esc(p ? `${nomComplet(p)}${anysPersona(p) ? ` (${anysPersona(p)})` : ''}` : 'Desconegut')}</title></path>`,
    );
    if (!p) continue;
    const am = (a1 + a2) / 2, rm = (r1 + r2) / 2;
    const llargArc = rm * pas, gruix = r2 - r1;
    const deg = ((am * 180) / Math.PI) % 360;
    const linies = [p.n || '?', [p.c1, p.c2].filter(Boolean).join(' '), anysPersona(p)].filter(Boolean);
    if (s.k === 1) {
      // pares: text horitzontal a cada costat del centre
      const [x] = pt(rm, am);
      const mida = [14, 11, 10];
      linies.forEach((l, j) => h.push(text(x, (j - 1) * 17, 0, mida[j], j ? 400 : 700, j === 2 ? INK_SOFT : INK, fit(m, l, `${j ? 400 : 700} ${mida[j]}px ${FONT}`, gruix - 10))));
    } else if (s.k === 2) {
      // al llarg de l'arc (tangencial), girat perquè es llegeixi del dret
      const rot = deg > 90 && deg < 270 ? deg + 180 : deg;
      const dir = deg > 90 && deg < 270 ? -1 : 1;
      const mida = [13, 11, 10];
      linies.forEach((l, j) => {
        const [x, y] = pt(rm + dir * (16 - j * 16), am);
        h.push(text(x, y, rot, mida[j], j ? 400 : 700, j === 2 ? INK_SOFT : INK, fit(m, l, `${j ? 400 : 700} ${mida[j]}px ${FONT}`, llargArc * 0.82)));
      });
    } else {
      // radial: tantes línies com càpiguen a l'amplada de l'arc
      const esq = deg > 180;
      const rot = esq ? deg + 90 : deg - 90;
      const cab = Math.max(1, Math.min(linies.length, Math.floor(llargArc / 13)));
      const mida = llargArc < 14 ? 8 : 10.5;
      if (llargArc < 7) continue;
      linies.slice(0, cab).forEach((l, j) => {
        const off = (esq ? -1 : 1) * (j - (cab - 1) / 2) * 12.5;
        const an = am + off / rm;
        const [x, y] = pt(rm, an);
        h.push(text(x, y, rot, mida, j ? 400 : 700, j === 2 ? INK_SOFT : INK, fit(m, l, `${j ? 400 : 700} ${mida}px ${FONT}`, gruix - 10)));
      });
    }
  }
  const pc = u.persona(centre)!;
  const cc = PALETTE[pc.ll] ?? '#888';
  h.push(`<circle class="seg" data-id="${esc(centre)}" r="${R0 - 2}" fill="${cc}"><title>${esc(nomComplet(pc))}</title></circle>`);
  const tc = textOn(cc);
  h.push(text(0, -14, 0, 16, 700, tc, fit(m, pc.n || '?', `700 16px ${FONT}`, 124)));
  h.push(text(0, 6, 0, 12, 400, tc, fit(m, [pc.c1, pc.c2].filter(Boolean).join(' '), `400 12px ${FONT}`, 128)));
  h.push(text(0, 24, 0, 11, 400, tc, anysPersona(pc)));
  // línia que separa la branca del pare de la de la mare
  h.push(`<path d="M0,${-R0}V${-R - 6}M0,${R0}V${R + 6}" stroke="${INK}" stroke-width="1" stroke-dasharray="2 4" opacity=".35"/>`);
  const marge = 40, cap = o.titol ? 56 : 0;
  const W = 2 * (R + marge), H = 2 * (R + marge) + cap;
  const peus =
    `<text x="${-R - marge + 20}" y="${R + marge - 14}" font-family="${FONT}" font-size="14" font-weight="700" fill="${INK_SOFT}">← Branca del pare</text>` +
    `<text x="${R + marge - 20}" y="${R + marge - 14}" text-anchor="end" font-family="${FONT}" font-size="14" font-weight="700" fill="${INK_SOFT}">Branca de la mare →</text>`;
  return {
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-R - marge} ${-R - marge - cap} ${W} ${H}" width="${W}" height="${H}">` +
      (o.fontCss ? `<style>${o.fontCss}</style>` : '') +
      `<rect x="${-R - marge}" y="${-R - marge - cap}" width="${W}" height="${H}" fill="#fff"/>` +
      (o.titol ? `<text x="0" y="${-R - marge - cap + 40}" text-anchor="middle" font-family="${FONT}" font-size="26" font-weight="700" fill="${INK}">${esc(o.titol)}</text>` : '') +
      h.join('') +
      peus +
      `</svg>`,
    segs,
    coneguts: segs.filter((s) => s.id).length,
    generacions: maxK,
  };
}

export interface OpcionsVentall {
  /** Id de l'arbre obert (per al nom del fitxer). */
  arbre(): string;
  /** L'arbre obert sol (surt a l'instant). */
  unio(): Unio;
  /** El mateix amb els altres arbres on també hi ha aquesta gent, si n'hi ha i l'aparell els pot obrir. */
  completa?(): Promise<Unio> | undefined;
  measure: Measure;
  fontCss?: string;
  obreAlMapa(on: ReturnType<Unio['on']>): void;
}

/** Pantalla del ventall. `obre(id)` el mostra per a aquesta persona. */
export function creaVentall(o: OpcionsVentall) {
  const capa = document.createElement('div');
  capa.id = 'ventall';
  capa.hidden = true;
  capa.setAttribute('role', 'dialog');
  capa.setAttribute('aria-modal', 'true');
  capa.setAttribute('aria-labelledby', 'ventalltitol');
  capa.innerHTML =
    `<div class="cap"><h2 id="ventalltitol">Ventall</h2>` +
    `<label class="abast">Generacions <select data-gen>${[2, 3, 4, 5, 6, 7, 8].map((n) => `<option>${n}</option>`).join('')}</select></label>` +
    `<button class="boto" data-svg>Descarrega SVG</button><button class="tanca" data-tanca aria-label="Tanca" title="Tanca">×</button></div>` +
    `<div class="lienzo"></div><p class="peu-ventall" aria-live="polite"></p>`;
  document.body.append(capa);
  const lienzo = capa.querySelector<HTMLDivElement>('.lienzo')!;
  const peu = capa.querySelector<HTMLParagraphElement>('.peu-ventall')!;
  const sel = capa.querySelector<HTMLSelectElement>('[data-gen]')!;
  let centre = '';
  let gens = 5;
  try {
    gens = +(localStorage.getItem('arbre.ventall.generacions') || 5) || 5;
  } catch {
    /* res */
  }
  let seleccionat: string | null = null;
  let u: Unio;
  let buscant = false;
  let tanda = 0;

  function pinta() {
    const p = u.persona(centre);
    if (!p) return;
    sel.value = String(gens);
    capa.querySelector('h2')!.textContent = `Ventall d’ascendents de ${nomComplet(p)}`;
    const v = ventallSvg(u, centre, gens, o.measure);
    const falten = !buscant && [centre, ...v.segs.flatMap((s) => (s.id && s.k < gens ? [s.id] : []))].some((id) => u.falten(id).length);
    lienzo.innerHTML = v.svg.replace(/ width="[\d.]+" height="[\d.]+"/, '');
    zoom = { k: 1, x: 0, y: 0 };
    aplicaZoom();
    const possibles = 2 ** (v.generacions + 1) - 2;
    peu.innerHTML =
      seleccionat && seleccionat !== centre
        ? accionsDe(seleccionat)
        : `${v.coneguts} avantpassats coneguts de ${possibles} possibles en ${v.generacions} generacions. Toca una persona per centrar-hi el ventall o veure-la al mapa; amb dos dits o la roda, s’apropa.${buscant ? ' <b>Buscant la resta de la família a l’altre arbre…</b>' : falten ? ' Una part de la família és en un altre arbre que no s’ha pogut obrir: cal tenir-ne el codi en aquest aparell.' : ''}`;
  }
  // Zoom i desplaçament (roda, pessic amb dos dits, arrossegar; doble toc torna a l'inici).
  let zoom = { k: 1, x: 0, y: 0 };
  const aplicaZoom = () => {
    const sv = lienzo.querySelector('svg');
    if (sv) sv.style.transform = `translate(${zoom.x}px,${zoom.y}px) scale(${zoom.k})`;
  };
  const zoomA = (k: number, cx: number, cy: number) => {
    const r = lienzo.getBoundingClientRect();
    const px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2;
    const nk = Math.min(8, Math.max(1, k));
    zoom = nk === 1 ? { k: 1, x: 0, y: 0 } : { k: nk, x: px - ((px - zoom.x) * nk) / zoom.k, y: py - ((py - zoom.y) * nk) / zoom.k };
    aplicaZoom();
  };
  lienzo.addEventListener('wheel', (e) => (e.preventDefault(), zoomA(zoom.k * Math.exp(-e.deltaY / 300), e.clientX, e.clientY)), { passive: false });
  const dits = new Map<number, { x: number; y: number }>();
  let pessic = 0, mogut = false;
  lienzo.addEventListener('pointerdown', (e) => {
    dits.set(e.pointerId, { x: e.clientX, y: e.clientY });
    mogut = false;
    if (dits.size === 2) {
      const [a, b] = [...dits.values()];
      pessic = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  lienzo.addEventListener('pointermove', (e) => {
    const abans = dits.get(e.pointerId);
    if (!abans) return;
    const ara = { x: e.clientX, y: e.clientY };
    dits.set(e.pointerId, ara);
    if (dits.size === 2) {
      const [a, b] = [...dits.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pessic) zoomA((zoom.k * d) / pessic, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pessic = d;
      mogut = true;
    } else if (zoom.k > 1 && (mogut || Math.hypot(ara.x - abans.x, ara.y - abans.y) > 0)) {
      zoom.x += ara.x - abans.x;
      zoom.y += ara.y - abans.y;
      if (Math.abs(ara.x - abans.x) + Math.abs(ara.y - abans.y) > 1) mogut = true;
      aplicaZoom();
    }
  });
  const fi = (e: PointerEvent) => (dits.delete(e.pointerId), dits.size < 2 && (pessic = 0));
  lienzo.addEventListener('pointerup', fi);
  lienzo.addEventListener('pointercancel', fi);
  lienzo.addEventListener('dblclick', () => ((zoom = { k: 1, x: 0, y: 0 }), aplicaZoom()));

  const botoMapa = (id: string) => {
    const on = u.on(id);
    return `<button class="boto" data-mapa="${esc(id)}">${on.local ? 'Mostra-la al mapa' : `Mostra-la a l’arbre ${esc(on.nom)}`}</button>`;
  };
  function accionsDe(id: string) {
    const p = u.persona(id) as VPerson;
    return `<b>${esc(nomComplet(p))}</b>${anysPersona(p) ? ` (${esc(anysPersona(p))})` : ''} <button class="boto" data-centra="${esc(id)}">Centra-hi el ventall</button>${botoMapa(id)}`;
  }
  function obre(id: string) {
    centre = id;
    seleccionat = null;
    capa.hidden = false;
    u = o.unio();
    const n = ++tanda;
    const mes = o.completa?.();
    buscant = !!mes;
    pinta();
    mes?.then((x) => n === tanda && (u = x)).catch((e) => console.warn('Ventall: no s’ha pogut llegir l’altre arbre', e)).finally(() => {
      if (n !== tanda) return;
      buscant = false;
      if (!capa.hidden) pinta();
    });
    capa.querySelector<HTMLElement>('[data-tanca]')!.focus();
  }
  const tanca = () => (capa.hidden = true);
  sel.addEventListener('change', () => {
    gens = +sel.value;
    try {
      localStorage.setItem('arbre.ventall.generacions', String(gens));
    } catch {
      /* res */
    }
    pinta();
  });
  capa.addEventListener('keydown', (e) => e.key === 'Escape' && (e.stopPropagation(), tanca()));
  capa.addEventListener('click', (e) => {
    const t = e.target as Element;
    const b = t.closest<HTMLElement>('button');
    if (b?.hasAttribute('data-tanca')) return tanca();
    if (b?.dataset.centra) return ((centre = b.dataset.centra), (seleccionat = null), pinta());
    if (b?.dataset.mapa) return (tanca(), o.obreAlMapa(u.on(b.dataset.mapa)));
    if (b?.hasAttribute('data-svg')) {
      const p = u.persona(centre)!;
      const { svg } = ventallSvg(u, centre, gens, o.measure, { fontCss: o.fontCss, titol: `Ventall d’ascendents de ${nomComplet(p)}` });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      a.download = `ventall-${o.arbre()}-${centre.replace(/[^\w-]+/g, '-')}.svg`;
      document.body.append(a);
      a.click();
      setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
      return;
    }
    const seg = t.closest<SVGElement>('.seg[data-id]');
    if (seg && !mogut) {
      const id = seg.getAttribute('data-id')!;
      lienzo.querySelectorAll('.seg.sel').forEach((x) => x.classList.remove('sel'));
      seg.classList.add('sel');
      seleccionat = id;
      peu.innerHTML = id === centre ? `<b>${esc(nomComplet(u.persona(id)!))}</b> és al centre. ${botoMapa(id)}` : accionsDe(id);
    }
  });
  return { obre };
}
