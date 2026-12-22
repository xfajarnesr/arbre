// Configuració de cada aparell (4.1): colors dels llinatges, bandes de generació i edat a les fitxes.
// Es desa a localStorage (cadascú els seus colors; no toca el full) i s'aplica abans de pintar el mapa.
import { BAND_OLD, BAND_YOUNG, esc, ESTIL, mix, PALETTE, PALETTE_ORIGINAL, textOn } from '../viz/theme';

const CLAU = 'arbre.preferencies';

export const JOCS: { id: string; nom: string; colors: string[] }[] = [
  { id: 'original', nom: 'Original', colors: PALETTE_ORIGINAL },
  { id: 'suau', nom: 'Suau', colors: ['#E8B65A', '#F3D77F', '#E06A78', '#F4A3AE', '#5C8FD6', '#94BFF2', '#4FA878', '#9ED6AE'] },
  // Okabe–Ito: es distingeixen amb les formes més habituals de daltonisme.
  { id: 'daltonisme', nom: 'Per a daltonisme', colors: ['#D55E00', '#F0A35E', '#CC79A7', '#E7B3D0', '#0072B2', '#56B4E9', '#009E73', '#7FD1B9'] },
  { id: 'terra', nom: 'Terra', colors: ['#8C5A2B', '#C8955E', '#A63D40', '#D98C8E', '#3E5C76', '#7C98B3', '#5B7553', '#9DB591'] },
  { id: 'intens', nom: 'Intens', colors: ['#FF7A00', '#FFC400', '#E0004D', '#FF6F91', '#3A0CA3', '#4CC9F0', '#008F5A', '#80ED99'] },
];
export const BANDES: { id: string; nom: string; jove: string; vella: string }[] = [
  { id: 'lila', nom: 'Lila', jove: BAND_YOUNG, vella: BAND_OLD },
  { id: 'gris', nom: 'Gris', jove: '#FAFAFA', vella: '#D4D4D8' },
  { id: 'blau', nom: 'Blau', jove: '#F6F9FE', vella: '#BFD0EA' },
  { id: 'verd', nom: 'Verd', jove: '#F7FBF6', vella: '#C6DDC0' },
  { id: 'sorra', nom: 'Sorra', jove: '#FFFCF5', vella: '#E6D6B5' },
  { id: 'cap', nom: 'Sense bandes', jove: '#FFFFFF', vella: '#FFFFFF' },
];

interface Preferencies {
  colors?: string[];
  bandes?: string;
  edat?: boolean;
  /** 4.8: línia de sota de la columna de generacions. */
  columna?: 'epoca' | 'parentiu';
}
const esColor = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

function llegeix(): Preferencies {
  try {
    const p = JSON.parse(localStorage.getItem(CLAU) || '{}');
    return p && typeof p === 'object' ? p : {};
  } catch {
    return {};
  }
}
function desa(p: Preferencies) {
  try {
    localStorage.setItem(CLAU, JSON.stringify(p));
  } catch {
    /* navegació privada: només per a aquesta visita */
  }
}
/** Posa les preferències desades al tema (PALETTE i ESTIL). */
export function aplicaPreferencies(p: Preferencies = llegeix()) {
  const colors = Array.isArray(p.colors) && p.colors.length === PALETTE_ORIGINAL.length && p.colors.every(esColor) ? p.colors : PALETTE_ORIGINAL;
  colors.forEach((c, i) => (PALETTE[i] = c));
  const b = BANDES.find((x) => x.id === p.bandes) ?? BANDES[0];
  ESTIL.bandaJove = b.jove;
  ESTIL.bandaVella = b.vella;
  ESTIL.edat = p.edat !== false;
  ESTIL.columna = p.columna === 'epoca' ? 'epoca' : 'parentiu';
}
aplicaPreferencies();

const ICONA =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.4 2.6h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';

/** Botó de la capçalera i finestra de configuració. `repinta` torna a dibuixar el mapa amb els colors nous. */
export function muntaConfiguracio(o: { llinatges: () => string[]; repinta: () => void }) {
  const eines = document.querySelector('header .eines');
  if (!eines || document.getElementById('obreconfig')) return;
  const boto = document.createElement('button');
  boto.className = 'boto icona';
  boto.id = 'obreconfig';
  boto.title = 'Configuració';
  boto.setAttribute('aria-label', 'Configuració');
  boto.innerHTML = ICONA;
  eines.prepend(boto);

  const capa = document.createElement('div');
  capa.id = 'configuracio';
  capa.hidden = true;
  capa.innerHTML = '<div class="caixa" role="dialog" aria-modal="true" aria-labelledby="configtitol"></div>';
  document.body.append(capa);
  const caixa = capa.querySelector<HTMLDivElement>('.caixa')!;

  let pref = llegeix();
  const canvia = (nou: Preferencies) => {
    pref = { ...pref, ...nou };
    desa(pref);
    aplicaPreferencies(pref);
    o.repinta();
    pinta();
  };

  function pinta() {
    const noms = o.llinatges();
    const actuals = [...PALETTE];
    const jocActual = JOCS.find((j) => j.colors.every((c, i) => c.toLowerCase() === actuals[i].toLowerCase()))?.id;
    const bandaActual = (BANDES.find((b) => b.id === pref.bandes) ?? BANDES[0]).id;
    const mostres = (cs: string[]) => cs.map((c) => `<i style="background:${c}"></i>`).join('');
    caixa.innerHTML =
      `<div class="capcfg"><h2 id="configtitol">Configuració</h2><button class="tanca" data-tanca aria-label="Tanca">×</button></div>` +
      `<p class="nota">Només en aquest aparell: els altres veuen els seus colors.</p>` +
      `<h3>Colors dels llinatges</h3><div class="jocs">` +
      JOCS.map((j) => `<button data-joc="${j.id}" aria-pressed="${j.id === jocActual}"><span class="mostres">${mostres(j.colors)}</span>${esc(j.nom)}</button>`).join('') +
      `</div><div class="llinatges">` +
      actuals
        .map((c, i) => {
          const nom = noms[i] ?? `Llinatge ${i + 1}`;
          return `<label class="llin" style="--c:${c};--t:${textOn(c)}"><input type="color" data-color="${i}" value="${c}" aria-label="Color de ${esc(nom)}"><span>${esc(nom)}</span></label>`;
        })
        .join('') +
      `</div><h3>Bandes de generació</h3><div class="jocs bandes">` +
      BANDES.map(
        (b) =>
          `<button data-banda="${b.id}" aria-pressed="${b.id === bandaActual}"><span class="degradat" style="background:linear-gradient(90deg,${b.jove},${mix(b.jove, b.vella, 0.5)},${b.vella})"></span>${esc(b.nom)}</button>`,
      ).join('') +
      `</div><h3>Fitxes</h3><label class="marca"><input type="checkbox" data-edat${ESTIL.edat ? ' checked' : ''}> Mostra l’edat a la franja del nom<small>De prop: l’edat d’avui, o «† 82» si va morir als 82 anys («c.» si alguna data és aproximada). «†» sol si no se sap l’edat (o si tindria més de 100 anys).</small></label>` +
      `<div class="nomesample"><h3>Columna de generacions</h3><p class="nota">Sota el número i els anys de cada generació:</p><div class="jocs columna">` +
      ([['parentiu', 'Parentiu', 'Pares, Avis, Besavis…'], ['epoca', 'Època', 'Restauració, Franquisme…']] as const)
        .map(([id, nom, ex]) => `<button data-columna="${id}" aria-pressed="${ESTIL.columna === id}">${nom}<small>${ex}</small></button>`)
        .join('') +
      `</div></div>` +
      `<div class="accions"><button data-restableix>Torna als colors originals</button><button class="principal" data-tanca>Fet</button></div>`;
  }

  let abansDeObrir: HTMLElement | null = null;
  function obre() {
    abansDeObrir = document.activeElement as HTMLElement | null;
    pref = llegeix();
    pinta();
    capa.hidden = false;
    caixa.querySelector<HTMLElement>('[data-tanca]')?.focus();
  }
  function tanca() {
    capa.hidden = true;
    abansDeObrir?.focus?.();
  }
  boto.addEventListener('click', obre);
  capa.addEventListener('pointerdown', (e) => e.target === capa && tanca());
  capa.addEventListener('keydown', (e) => e.key === 'Escape' && (e.stopPropagation(), tanca()));
  caixa.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    if (t.hasAttribute('data-tanca')) return tanca();
    if (t.dataset.joc) return canvia({ colors: [...JOCS.find((j) => j.id === t.dataset.joc)!.colors] });
    if (t.dataset.banda) return canvia({ bandes: t.dataset.banda });
    if (t.dataset.columna) return canvia({ columna: t.dataset.columna as 'epoca' | 'parentiu' });
    if (t.hasAttribute('data-restableix')) return canvia({ colors: undefined, bandes: undefined });
  });
  // El selector de color avisa sovint mentre s'arrossega: es repinta en deixar-lo (change), no a cada pas.
  caixa.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.color !== undefined) {
      const colors = [...PALETTE];
      colors[+t.dataset.color] = t.value.toLowerCase();
      canvia({ colors });
    } else if (t.hasAttribute('data-edat')) canvia({ edat: t.checked });
  });
}
