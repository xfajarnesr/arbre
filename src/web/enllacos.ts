// Fonts amb enllaç: «Títol: https://…» es veu com el títol clicable; una adreça sola, com el nom del lloc web.
// S'obren sempre en una pestanya nova. Codi pur (es prova sense navegador).
import { esc } from '../viz/theme';

const URL_RE = /https?:\/\/[^\s<>"']+/gi;
/** La puntuació del final de la frase no és de l'adreça («… https://a.cat/b.»); un «)» sí, si l'adreça n'obre un. */
function neta(u: string): string {
  let v = u.replace(/[.,;:!?»”]+$/, '');
  while (v.endsWith(')') && v.split(')').length > v.split('(').length) v = v.slice(0, -1);
  return v;
}
const web = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[/?#].*$/, '');
const a = (u: string, text: string) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${esc(u)}">${esc(text)}</a>`;

/** Un text amb les adreces de dins clicables (es veu el nom del lloc web). Serveix per a les notes. */
export function textHtml(f: string): string {
  let out = '', i = 0;
  for (const m of f.matchAll(URL_RE)) {
    const u = neta(m[0]);
    out += esc(f.slice(i, m.index)) + a(u, web(u));
    i = m.index + u.length;
  }
  return out + esc(f.slice(i));
}

/** Una font com a HTML segur. */
export function fontHtml(f: string): string {
  const sol = f.trim().match(/^(?:(.+?)\s*[:·—–-]?\s+)?(https?:\/\/\S+)$/i);
  if (sol && neta(sol[2]) === sol[2] && !/https?:\/\//i.test(sol[1] ?? '')) return a(sol[2], sol[1]?.trim() || web(sol[2]));
  return textHtml(f);
}

/** Les fonts d'una fitxa. Si dues amb enllaç es diuen igual, es numeren per distingir-les. */
export function fontsHtml(fonts: string[]): string {
  const html = fonts.map(fontHtml);
  const text = html.map((h) => h.replace(/<[^>]+>/g, ''));
  return html
    .map((h, i) => {
      const iguals = text.filter((t) => t === text[i]).length;
      const n = iguals > 1 && h.endsWith('</a>') ? ` ${text.slice(0, i + 1).filter((t) => t === text[i]).length}` : '';
      return `<li>${n ? h.replace(/<\/a>$/, `${n}</a>`) : h}</li>`;
    })
    .join('');
}
