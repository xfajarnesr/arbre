import { describe, expect, it } from 'vitest';
import { fontHtml, fontsHtml, textHtml } from '../src/web/enllacos';

const attr = 'target="_blank" rel="noopener noreferrer"';
describe('fonts amb enllaç', () => {
  it('«Títol: adreça» → el títol és l’enllaç, en una pestanya nova', () => {
    expect(fontHtml('Cens de 1890: https://a.cat/x?b=1&c=2')).toBe(`<a href="https://a.cat/x?b=1&amp;c=2" ${attr} title="https://a.cat/x?b=1&amp;c=2">Cens de 1890</a>`);
  });
  it('una adreça sola → el nom del lloc web', () => {
    expect(fontHtml('https://www.a.cat/llarga/molt')).toContain('>a.cat</a>');
  });
  it('dins d’una frase, sense la puntuació del final', () => {
    expect(fontHtml('Vegeu https://a.cat/b_(c). Pàgina 3')).toBe(`Vegeu <a href="https://a.cat/b_(c)" ${attr} title="https://a.cat/b_(c)">a.cat</a>. Pàgina 3`);
    expect(fontHtml('(https://a.cat/b)')).toMatch(/^\(<a href="https:\/\/a\.cat\/b" .*<\/a>\)$/);
  });
  it('sense adreça, o amb una que no és http, queda com a text', () => {
    expect(fontHtml('Llibre <1>')).toBe('Llibre &lt;1&gt;');
    expect(fontHtml('javascript:alert(1)')).not.toContain('<a');
    expect(fontHtml('x: https://a.cat/"onclick="y')).not.toMatch(/ onclick=/);
  });
  it('numera les que es diuen igual', () => {
    const h = fontsHtml(['Índex: https://a.cat/1', 'Índex: https://a.cat/2', 'Família', 'Família']);
    expect(h.replace(/<\/li>/g, '|').replace(/<[^>]+>/g, '')).toBe('Índex 1|Índex 2|Família|Família|');
  });
});

describe('enllaços dins de les notes', () => {
  it('fa clicable cada adreça i escapa la resta', () => {
    const h = textHtml('Natalio <b>, n. 1841. https://www.familysearch.org/es/tree/person/details/AAAA-111\nMaría. https://x.cat/a.');
    expect(h).toContain('Natalio &lt;b&gt;, n. 1841. <a href="https://www.familysearch.org/es/tree/person/details/AAAA-111"');
    expect(h).toContain('>familysearch.org</a>');
    expect(h).toContain('href="https://x.cat/a"');
    expect(h.split('<a ').length).toBe(3);
  });
});
