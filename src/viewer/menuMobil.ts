// Capçalera compacta en pantalles estretes (4.5): els botons de la dreta (Plega, Configuració, Exporta, Surt…)
// s'amaguen i surten dins d'un menú «⋯». Cada opció del menú fa clic al botó original, que segueix al seu lloc.
import { esc } from '../viz/theme';

const ICONA = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="5" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="19" cy="12" r="2.2" fill="currentColor"/></svg>';

export function muntaMenuMobil() {
  const eines = document.querySelector('header .eines');
  if (!eines || document.getElementById('menumes')) return;
  const det = document.createElement('details');
  det.className = 'menu mes';
  det.id = 'menumes';
  det.innerHTML = `<summary class="boto icona" aria-label="Més opcions" title="Més opcions">${ICONA}</summary><div class="opcions"></div>`;
  eines.append(det);
  const op = det.querySelector<HTMLDivElement>('.opcions')!;
  let destins: HTMLElement[] = [];

  function pinta() {
    destins = [];
    const h: string[] = [];
    const posa = (el: HTMLElement | null, titol: string, desc = '') => {
      if (!el || (el as HTMLButtonElement).disabled) return;
      destins.push(el);
      h.push(`<button data-i="${destins.length - 1}">${esc(titol)}${desc ? `<small>${esc(desc)}</small>` : ''}</button>`);
    };
    const pl = document.getElementById('plegatots');
    posa(pl, pl?.textContent?.trim() ?? 'Plega els blocs');
    posa(document.getElementById('obreconfig'), 'Configuració', 'Colors i edat, en aquest aparell');
    const exp = document.querySelector<HTMLElement>('#exporta .opcions');
    if (exp) {
      h.push('<p class="capopc">Exporta</p>');
      for (const el of exp.children) {
        if (el.tagName === 'BUTTON') posa(el as HTMLElement, el.firstChild?.textContent?.trim() ?? '', el.querySelector('small')?.textContent ?? '');
        else if (el.tagName === 'P') h.push(el.outerHTML);
        else if (el.id === 'opfotos' && !(el as HTMLElement).hidden) {
          const cb = el.querySelector<HTMLInputElement>('input')!;
          h.push(`<label class="marca"><input type="checkbox" data-fotos${cb.checked ? ' checked' : ''}> Pòster amb les fotos</label>`);
        }
      }
    }
    const surt = document.getElementById('surt');
    if (surt) (h.push('<p class="capopc">Aparell</p>'), posa(surt, 'Surt', 'Oblida els codis d’aquest aparell'));
    op.innerHTML = h.join('');
  }
  det.addEventListener('toggle', () => det.open && pinta());
  op.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.hasAttribute('data-fotos')) {
      const cb = document.getElementById('expfotos') as HTMLInputElement | null;
      if (cb) cb.checked = t.checked;
    }
  });
  op.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-i]');
    if (!b) return;
    det.open = false;
    destins[+b.dataset.i!]?.click();
  });
}
