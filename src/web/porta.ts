// Pantalla d'entrada (4.13): el camp del codi, l'animació de les línies, els missatges mentre es carrega i el pas
// cap al mapa. No sap res de l'arbre fins que el mapa ja és a punt: abans no hi pot sortir cap nom.
import { PALETTE } from '../viz/theme';
import { entremig, liniesEntrada, tracLinia, type Linia } from './liniesEntrada';

const $ = <T extends Element>(s: string) => document.querySelector(s) as unknown as T;
const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Durada del pas de l'entrada al mapa. El mapa ja respon mentre dura: no és cap espera. */
const OBRE_MS = 700;

export function creaPorta() {
  const porta = $<HTMLDivElement>('#porta'), form = $<HTMLFormElement>('#entrada'), inp = $<HTMLInputElement>('#codi');
  const recorda = $<HTMLInputElement>('#recorda'), estat = $<HTMLParagraphElement>('#estat');
  const svg = $<SVGSVGElement>('#linies'), enganxa = $<HTMLButtonElement>('#enganxa'), veu = $<HTMLButtonElement>('#veu');
  const recordats = $<HTMLDivElement>('#recordats');
  let linies: Linia[] = [];
  let gruix = 7;
  let lent = 0;

  function dibuixa() {
    const W = porta.clientWidth, H = innerHeight;
    gruix = W < 600 ? 5 : 7;
    const tronc = Math.round(Math.max(90, Math.min(H * (W < 600 ? 0.3 : 0.4), 360)));
    linies = liniesEntrada(W, tronc, gruix);
    const ds = linies.map(tracLinia);
    svg.innerHTML =
      `<g class="linia">${ds.map((d, i) => `<path pathLength="1" d="${d}" stroke="${PALETTE[i]}" stroke-width="${gruix + 0.4}" style="animation-delay:${i * 45}ms"/>`).join('')}</g>` +
      `<g class="llum">${ds.map((d, i) => `<path pathLength="1" d="${d}" stroke-width="${gruix * 0.34}" style="animation-delay:${-i * 190}ms"/>`).join('')}</g>`;
    form.style.paddingTop = `${tronc + (H < 560 ? 12 : 22)}px`;
  }
  const enCanviar = () => dibuixa();
  addEventListener('resize', enCanviar);
  // Amb un codi recordat s'entra de seguida: les línies ja surten dibuixades.
  if (!form.classList.contains('ocupat') && !quiet()) {
    svg.classList.add('dibuixa');
    setTimeout(() => svg.classList.remove('dibuixa'), 1900);
  }
  dibuixa();

  // ── Camp del codi ──
  const potEnganxar = !!navigator.clipboard && 'readText' in navigator.clipboard;
  function campAlDia() {
    const ple = !!inp.value;
    enganxa.hidden = ple || !potEnganxar;
    veu.hidden = !ple;
  }
  inp.addEventListener('input', () => {
    campAlDia();
    if (inp.hasAttribute('aria-invalid')) missatge('');
  });
  // Un codi enganxat d'un missatge sol portar espais o salts de línia al voltant.
  inp.addEventListener('paste', (e) => {
    const t = e.clipboardData?.getData('text').trim();
    if (!t) return;
    e.preventDefault();
    inp.setRangeText(t, inp.selectionStart ?? 0, inp.selectionEnd ?? inp.value.length, 'end');
    inp.dispatchEvent(new Event('input'));
  });
  enganxa.addEventListener('click', async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (!t) return missatge('No hi ha res copiat.', true);
      inp.value = t;
      campAlDia();
      missatge('');
    } catch {
      missatge(matchMedia('(pointer: coarse)').matches ? 'Mantén el dit sobre el camp i tria «Enganxa».' : 'Fes clic al camp i prem Ctrl + V.');
    }
    inp.focus();
  });
  veu.addEventListener('click', () => {
    const es = veu.getAttribute('aria-pressed') !== 'true';
    veu.setAttribute('aria-pressed', String(es));
    veu.title = es ? 'Amaga el codi' : 'Ensenya el codi';
    veu.setAttribute('aria-label', veu.title);
    inp.classList.toggle('amagat', !es);
  });
  campAlDia();

  function missatge(text: string, error = false) {
    estat.textContent = text;
    estat.classList.toggle('error', error);
    if (!error) inp.removeAttribute('aria-invalid');
  }
  return {
    form,
    codi: () => inp.value.trim(),
    recorda: () => recorda.checked,
    /** Deixa el camp tal com estava (en tornar de «Recarrega» o amb un codi recordat). */
    posa(codi: string, recordat: boolean) {
      inp.value = codi;
      recorda.checked = recordat;
      campAlDia();
    },
    missatge,
    /** El codi no és bo (o no n'hi ha): es marca el camp i s'hi torna. */
    errorCodi(text: string) {
      missatge(text, true);
      inp.setAttribute('aria-invalid', 'true');
      inp.focus();
      inp.select();
    },
    ocupat(si: boolean) {
      form.classList.toggle('ocupat', si);
      porta.classList.toggle('carrega', si);
      inp.disabled = si;
      clearTimeout(lent);
      if (si) {
        recordats.hidden = true;
        lent = window.setTimeout(() => estat.textContent && missatge('Encara hi som. De vegades les dades triguen una mica a arribar…'), 8000);
      }
    },
    /** Sense connexió i amb codis recordats: es torna a provar sense haver-los d'escriure (mai hi surt cap nom). */
    reintents(n: number, prova: (i: number) => void) {
      recordats.hidden = !n;
      recordats.replaceChildren(
        ...Array.from({ length: n }, (_, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = n > 1 ? `Torna-ho a provar amb el codi ${i + 1}` : 'Torna-ho a provar';
          b.addEventListener('click', () => prova(i));
          return b;
        }),
      );
    },
    enfoca: () => inp.focus(),
    /** El mapa ja és a sota: les línies van cap als avantpassats de debò i s'esvaeixen. `desti` en píxels de la finestra. */
    obre(desti: Linia[]) {
      clearTimeout(lent);
      removeEventListener('resize', enCanviar);
      document.body.classList.remove('entrada');
      const fi = () => porta.remove();
      if (quiet() || desti.length !== linies.length) return fi();
      svg.classList.remove('dibuixa');
      porta.classList.remove('carrega');
      porta.classList.add('obre');
      svg.querySelector('.llum')?.remove();
      const ps = [...svg.querySelectorAll<SVGPathElement>('.linia path')];
      // Amb la pestanya al darrere no hi ha fotogrames: la pantalla se'n va igualment.
      setTimeout(fi, OBRE_MS + 250);
      let t0 = 0;
      const pas = (t: number) => {
        t0 ||= t;
        const u = Math.min(1, (t - t0) / OBRE_MS), e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
        ps.forEach((p, i) => {
          p.setAttribute('d', tracLinia(entremig(linies[i], desti[i], e)));
          p.setAttribute('stroke-width', String(gruix + 0.4 + (2.4 - gruix) * e));
        });
        svg.style.opacity = String(Math.min(1, (1 - u) / 0.3));
        if (u < 1) requestAnimationFrame(pas);
        else fi();
      };
      requestAnimationFrame(pas);
    },
  };
}
