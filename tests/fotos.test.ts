// Sessió 3.4: fotos. Les proves executen apps-script/Codi.gs amb el Google simulat (Drive inclòs).
import { beforeEach, describe, expect, it } from 'vitest';
import { readFull } from '../src/import/sheet';
import type { Person, Tree, Union } from '../src/model/types';
import { carregaGas, type GasSimulat } from '../src/node/gas';
import type { Cell } from '../src/sheet/schema';
import { buildTabs } from '../src/sheet/toSheet';
import { aplicaLocal } from '../src/web/api';
import { fotosDe, miniaturaDe } from '../src/web/fotosModel';

// JPEG de 16×16 (només per a les proves).
const JPEG =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwA0uwN9MwLFY0ALEdfp/OpdV0wWQWSN2aNjj5sZU4/XvVewvZLGYugDKwwyk8H/AOv/AI0/UdSkvioKhI1OQoOfz/z3rqaq+1uvhN9LH//Z';
const MINI = `data:image/jpeg;base64,${JPEG}`;

const P = (id: string, noms: string, sexe: 'M' | 'F'): Person => ({ id, noms, cognom1: 'Prat', cognom2: 'Vila', sexe, naixement: {}, defuncio: {}, notes: '', fonts: [] });
function arbre(): Tree {
  const ps = [P('A1', 'Pare', 'M'), P('A2', 'Mare', 'F'), P('A3', 'Fill', 'M')];
  const us: Union[] = [{ id: 'AU1', parella: ['A1', 'A2'], fills: ['A3'], tipus: 'matrimoni' }];
  return { id: 'aa', nom: 'Arbre aa', font: { fitxer: 'aa.ged', format: 'gedcom' }, persones: Object.fromEntries(ps.map((p) => [p.id, p])), unions: Object.fromEntries(us.map((u) => [u.id, u])), ordre: ps.map((p) => p.id) };
}
const CODIS = { ed: { nom: 'Xavi', arbres: ['aa'], rol: 'editor' }, ed2: { nom: 'Maria', arbres: ['aa'], rol: 'editor' }, lec: { nom: 'Lectora', arbres: ['aa'], rol: 'lector' } };

let fulls: Record<string, Cell[][]>;
let gas: GasSimulat;
function nou() {
  fulls = buildTabs({ arbres: [{ id: 'aa', arrel: 'A3', tree: arbre() }], layouts: [], llocs: [], correccions: [], enllacos: [] }) as unknown as Record<string, Cell[][]>;
  gas = carregaGas(fulls, { CODIS: JSON.stringify(CODIS), FULL_ID: 'id-del-full', ENTORN: 'proves' });
  gas.preparaFull();
}
const puja = (extra: Record<string, unknown> = {}, codi = 'ed', revisio = rev()) =>
  gas.post({ codi, arbre: 'aa', revisio, ops: [{ tipus: 'pujaFoto', nou: 'f', persona: 'A3', imatge: JPEG, miniatura: MINI, mini_v: 'v1', retall: '0.1,0.2,0.5', amplada: 1600, alcada: 1200, peu: 'Primera comunió', data: '1958', ...extra }] });
const rev = () => Number(fulls.Config.find((r) => r[0] === 'revisio')![1]);
const files = () => fulls.Fotos.slice(1).map((r) => Object.fromEntries(fulls.Fotos[0].map((c, i) => [String(c), r[i]])));

describe('fotos a l’Apps Script', () => {
  beforeEach(nou);

  it('preparaFull crea la pestanya Fotos i una carpeta privada; un full sense Fotos encara es llegeix', () => {
    expect(fulls.Fotos[0]).toContain('miniatura');
    expect(gas.drive.carpetes.map((c) => [c.nom, c.acces])).toEqual([['Arbre — fotos (privada)', 'PRIVATE']]);
    delete fulls.Fotos;
    const r = gas.get({ codi: 'ed' });
    expect(r.ok).toBe(true);
    expect(r.fulls.Fotos).toBeUndefined();
    expect(gas.get({ codi: 'ed', nomes: 'miniatures' })).toEqual({ ok: true, miniatures: {} });
    // escriure una foto sense pestanya: error de configuració clar, i el fitxer creat va a la paperera
    expect(puja()).toMatchObject({ ok: false, error: 'config' });
  });

  it('pujar: fitxer privat a la carpeta, fila a Fotos amb miniatura, Canvis sense la imatge', () => {
    const r = puja();
    expect(r).toMatchObject({ ok: true, op: 'o1', ids: { f: 'F1' } });
    const [f] = files();
    const fitxer = gas.drive.fitxers.find((x) => x.id === f.fitxer)!;
    expect(fitxer).toMatchObject({ carpeta: gas.drive.carpetes[0].id, mime: 'image/jpeg', acces: 'PRIVATE', paperera: false });
    expect(fitxer.nom).toBe('aa A3 F1.jpg');
    expect(Buffer.from(fitxer.bytes!).toString('base64')).toBe(JPEG);
    expect(f).toMatchObject({ arbre: 'aa', id: 'F1', persona: 'A3', principal: true, peu: 'Primera comunió', data: '1958', pujada_per: 'Xavi', amplada: 1600, alcada: 1200, retall: '0.1,0.2,0.5', mini_v: 'v1', miniatura: MINI, eliminada: false });
    const canvi = fulls.Canvis.at(-1)!.join('|');
    expect(canvi).not.toContain(JPEG.slice(100, 140));
    expect(canvi).toContain('"persona":"A3"');
  });

  it('la resposta principal porta Fotos sense miniatura ni fitxer; les miniatures i la foto gran, a part', () => {
    puja();
    const r = gas.get({ codi: 'lec' });
    const cap = r.fulls.Fotos[0];
    const fila = r.fulls.Fotos[1];
    expect(fila[cap.indexOf('id')]).toBe('F1');
    expect(fila[cap.indexOf('miniatura')]).toBe('');
    expect(fila[cap.indexOf('fitxer')]).toBe('');
    expect(fila[cap.indexOf('mini_v')]).toBe('v1');
    // un lector també veu les fotos (privades vol dir: només amb codi)
    expect(gas.get({ codi: 'lec', nomes: 'miniatures' })).toEqual({ ok: true, miniatures: { F1: { v: 'v1', src: MINI } } });
    expect(gas.get({ codi: 'lec', nomes: 'miniatures', ids: 'F9,F1' }).miniatures).toHaveProperty('F1');
    expect(gas.get({ codi: 'lec', nomes: 'miniatures', ids: 'F9' }).miniatures).toEqual({});
    expect(gas.get({ codi: 'lec', foto: 'F1' })).toEqual({ ok: true, id: 'F1', mime: 'image/jpeg', dades: JPEG });
    expect(gas.get({ codi: 'dolent', foto: 'F1' })).toMatchObject({ ok: false, error: 'codi' });
    expect(gas.get({ codi: 'lec', foto: 'F7' })).toMatchObject({ ok: false });
  });

  it('una cel·la «fitxer» tocada a mà no pot servir un altre document del Drive', () => {
    puja();
    const altre = gas.drive.fitxers.push({ id: 'secret', nom: 'nomines.pdf', carpeta: 'una-altra', creat: 0, paperera: false, bytes: new Uint8Array([1, 2]), mime: 'image/jpeg' });
    expect(altre).toBeGreaterThan(0);
    fulls.Fotos[1][fulls.Fotos[0].indexOf('fitxer')] = 'secret';
    expect(gas.get({ codi: 'ed', foto: 'F1' })).toMatchObject({ ok: false, error: 'permis' });
  });

  it('si la carpeta s’ha compartit amb enllaç, en pujar es torna privada; revisaFotos arregla els fitxers', () => {
    gas.drive.carpetes[0].acces = 'ANYONE_WITH_LINK';
    puja();
    expect(gas.drive.carpetes[0].acces).toBe('PRIVATE');
    gas.drive.fitxers[0].acces = 'ANYONE_WITH_LINK';
    gas.revisaFotos();
    expect(gas.drive.fitxers[0].acces).toBe('PRIVATE');
    expect(gas.logs.at(-1)).toMatch(/1 tornats a privats/);
  });

  it('principal: la primera ho és; marcar-ne una altra desmarca l’anterior; pujar-ne una com a principal també', () => {
    puja();
    puja({ nou: 'g' });
    expect(files().map((f) => f.principal)).toEqual([true, false]);
    expect(gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'editaFoto', id: 'F2', camps: { principal: true } }] })).toMatchObject({ ok: true });
    expect(files().map((f) => f.principal)).toEqual([false, true]);
    // 4.2: no se'n poden tenir més de dues: «Canvia-la» puja la nova i treu la vella a la mateixa petició.
    expect(gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [
      { tipus: 'pujaFoto', nou: 'h', persona: 'A3', imatge: JPEG, miniatura: MINI, mini_v: 'v1', amplada: 16, alcada: 16, principal: true },
      { tipus: 'elimina', entitat: 'foto', id: 'F1' },
    ] })).toMatchObject({ ok: true });
    expect(files().map((f) => f.principal)).toEqual([false, false, true]);
    expect(files().map((f) => f.eliminada)).toEqual([true, false, false]);
  });

  it('4.7: com a molt 3 fotos de carnet i 3 de cos sencer; «Canvia-la» i desfer funcionen; les que en tenien més no es trenquen', () => {
    puja();
    puja({ nou: 'g' });
    puja({ nou: 'h' });
    const r = puja({ nou: 'i' }) as { ok: boolean; error: string; missatge: string };
    expect(r).toMatchObject({ ok: false, error: 'validacio' });
    expect(r.missatge).toMatch(/com a molt 3 de carnet/);
    expect(gas.drive.fitxers.filter((f) => !f.paperera).length).toBe(3); // la imatge que no s'ha pogut desar, a la paperera
    // De cos sencer sí que se n'hi poden posar (fins a 3): la de format explícit i la que és alta (sense format).
    expect(puja({ nou: 'c1', format: 'cos', quan: '30 anys' })).toMatchObject({ ok: true });
    expect(puja({ nou: 'c2', amplada: 600, alcada: 1200 })).toMatchObject({ ok: true });
    expect(puja({ nou: 'c3', format: 'cos' })).toMatchObject({ ok: true });
    expect(puja({ nou: 'c4', format: 'cos' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(files().filter((f) => !f.eliminada).map((f) => [f.id, f.tipus, f.quan])).toEqual([
      ['F1', 'carnet', null], ['F2', 'carnet', null], ['F3', 'carnet', null], ['F4', 'cos', '30 anys'], ['F5', 'cos', null], ['F6', 'cos', null],
    ]);
    // Canviar el tipus d'una foto també respecta el límit.
    expect(gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'editaFoto', id: 'F1', camps: { tipus: 'cos' } }] })).toMatchObject({ ok: false, error: 'validacio' });
    expect(gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'editaFoto', id: 'F1', camps: { tipus: 'gran' } }] })).toMatchObject({ ok: false, error: 'validacio' });
    expect(gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'editaFoto', id: 'F1', camps: { quan: '1958' } }] })).toMatchObject({ ok: true });
    // Canvia-la: pujar + treure a la mateixa petició
    const c = gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [
      { tipus: 'pujaFoto', nou: 'h', persona: 'A3', imatge: JPEG, miniatura: MINI, mini_v: 'v1', amplada: 16, alcada: 16 },
      { tipus: 'elimina', entitat: 'foto', id: 'F2' },
    ] }) as { ok: true; op: string };
    expect(c).toMatchObject({ ok: true });
    // Desfer «Canvia-la» torna a les d'abans
    expect(gas.post({ codi: 'ed', arbre: 'aa', ops: [{ tipus: 'desfes', op: c.op }] })).toMatchObject({ ok: true });
    expect(files().filter((f) => !f.eliminada).map((f) => f.id)).toEqual(['F1', 'F2', 'F3', 'F4', 'F5', 'F6']);
    // Recuperar-ne una quarta de carnet, no.
    expect(gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'recupera', entitat: 'foto', id: 'F7' }] })).toMatchObject({ ok: false, error: 'validacio' });
    // Una persona que ja en té quatre de carnet (fulls antics): es poden editar i treure, però no afegir-ne.
    fulls.Fotos.push(fulls.Fotos[1].map((v, i) => (fulls.Fotos[0][i] === 'id' ? 'F9' : fulls.Fotos[0][i] === 'eliminada' ? false : fulls.Fotos[0][i] === 'principal' ? false : v)));
    expect(files().filter((f) => !f.eliminada).length).toBe(7);
    expect(gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'editaFoto', id: 'F9', camps: { peu: 'nou peu' } }] })).toMatchObject({ ok: true });
    expect(puja({ nou: 'k' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'elimina', entitat: 'foto', id: 'F9' }] })).toMatchObject({ ok: true });
  });

  it('validacions: persona inexistent o eliminada, no és un JPEG, miniatura dolenta, retall fora de rang, lector', () => {
    const n = () => gas.drive.fitxers.filter((f) => !f.paperera).length;
    expect(puja({ persona: 'A9' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(puja({ imatge: 'iVBORw0KGgo=' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(puja({ miniatura: 'data:image/png;base64,iVBORw0KGgo=' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(puja({ retall: '0.1,0.2,3' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(puja({ mini_v: '' })).toMatchObject({ ok: false, error: 'validacio' });
    expect(puja({}, 'lec')).toMatchObject({ ok: false, error: 'permis' });
    expect(n()).toBe(0);
    expect(files()).toEqual([]);
  });

  it('si una altra operació de la mateixa petició falla, el fitxer ja desat va a la paperera', () => {
    const r = gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [
      { tipus: 'pujaFoto', persona: 'A3', imatge: JPEG, miniatura: MINI, mini_v: 'v1', amplada: 16, alcada: 16 },
      { tipus: 'editaPersona', id: 'NO-HI-ES', camps: { notes: 'x' } },
    ] });
    expect(r).toMatchObject({ ok: false, error: 'validacio' });
    expect(gas.drive.fitxers).toHaveLength(1);
    expect(gas.drive.fitxers[0].paperera).toBe(true);
    expect(files()).toEqual([]);
  });

  it('editar el peu, la data i el retall; eliminar, desfer i recuperar; historial de la persona', () => {
    const r1 = puja();
    const r2 = gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'editaFoto', id: 'F1', camps: { peu: 'Casament', data: 'ABT 1960', miniatura: MINI.replace('/9j/4AAQ', '/9j/4AAR'), mini_v: 'v2', retall: '0,0,1' } }] });
    expect(r2).toMatchObject({ ok: true });
    expect(files()[0]).toMatchObject({ peu: 'Casament', data: 'ABT 1960', mini_v: 'v2', retall: '0,0,1' });
    // miniatura sense versió: error
    expect(gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'editaFoto', id: 'F1', camps: { miniatura: MINI } }] })).toMatchObject({ ok: false, error: 'validacio' });
    const r3 = gas.post({ codi: 'ed', arbre: 'aa', revisio: rev(), ops: [{ tipus: 'elimina', entitat: 'foto', id: 'F1' }] });
    expect(r3).toMatchObject({ ok: true });
    expect(gas.get({ codi: 'ed', foto: 'F1' })).toMatchObject({ ok: false });
    expect(gas.get({ codi: 'ed', nomes: 'miniatures' }).miniatures).toEqual({});
    expect(gas.post({ codi: 'ed', arbre: 'aa', ops: [{ tipus: 'desfes', op: r3.op }] })).toMatchObject({ ok: true });
    expect(gas.get({ codi: 'ed', foto: 'F1' })).toMatchObject({ ok: true, dades: JPEG });
    // desfer l'edició: torna el peu, la data i la miniatura anteriors
    expect(gas.post({ codi: 'ed', arbre: 'aa', ops: [{ tipus: 'desfes', op: r2.op }] })).toMatchObject({ ok: true });
    expect(files()[0]).toMatchObject({ peu: 'Primera comunió', data: '1958', mini_v: 'v1', miniatura: MINI, retall: '0.1,0.2,0.5' });
    const h = gas.get({ codi: 'ed', historial: 'A3' });
    expect(h.operacions.map((o: { op: string }) => o.op)).toEqual(expect.arrayContaining([r1.op, r2.op, r3.op]));
    // desfer la pujada: eliminada (el fitxer es conserva a Drive)
    expect(gas.post({ codi: 'ed', arbre: 'aa', ops: [{ tipus: 'desfes', op: r1.op }] })).toMatchObject({ ok: true });
    expect(files()[0].eliminada).toBe(true);
    expect(gas.drive.fitxers[0].paperera).toBe(false);
    // el model de l'arbre (persones, unions) no ha canviat en tot el procés
    expect(readFull(fulls).arbres[0].tree.persones.A3).toMatchObject({ noms: 'Fill' });
  });

  it('dos editors pugen fotos de la mateixa persona alhora: totes dues es desen, amb ids diferents', () => {
    const r0 = rev();
    const a = puja({}, 'ed', r0);
    const b = puja({}, 'ed2', r0);
    expect(a).toMatchObject({ ok: true, ids: { f: 'F1' } });
    expect(b).toMatchObject({ ok: true, ids: { f: 'F2' } });
    expect(files().map((f) => [f.id, f.pujada_per, f.principal])).toEqual([['F1', 'Xavi', true], ['F2', 'Maria', false]]);
  });

  it('provaFotos (només a proves) passa de punta a punta', () => {
    gas.provaFotos();
    expect(gas.logs.join('\n')).toMatch(/✓ Tot correcte/);
    nou();
    gas.propietats.ENTORN = '';
    expect(() => gas.provaFotos()).toThrow(/proves/);
  });
});

describe('fotos al navegador (sense DOM)', () => {
  beforeEach(nou);
  it('canvi optimista local: la foto surt a la llista de la persona encara sense fitxer', () => {
    const r = gas.get({ codi: 'ed' });
    const f = structuredClone(r.fulls);
    const res = aplicaLocal(f, { codi: 'ed', arbre: 'aa', revisio: r.revisio, ops: [{ tipus: 'pujaFoto', nou: 'f', persona: 'A3', imatge: JPEG, miniatura: MINI, mini_v: 'v1', amplada: 16, alcada: 16, peu: 'Hola' }] }, { nom: 'Xavi', arbres: ['aa'], rol: 'editor' });
    expect(res.ok).toBe(true);
    const fs = fotosDe(f, 'aa', 'A3');
    expect(fs).toMatchObject([{ id: 'F1', principal: true, peu: 'Hola', mini_v: 'v1' }]);
    expect(miniaturaDe(fotosDe(f, 'aa', 'A3'))?.id).toBe('F1');
    expect(fotosDe(f, 'aa', 'A1')).toEqual([]);
    // sense pestanya Fotos (Apps Script antic): cap foto i cap error
    delete f.Fotos;
    expect(fotosDe(f, 'aa', 'A3')).toEqual([]);
  });
});

describe('miniatures: quines es demanen', async () => {
  const { quinesFalten } = await import('../src/web/fotosModel');
  const fs = Array.from({ length: 450 }, (_, k) => ({ id: `F${k + 1}`, mini_v: 'v', persona: `P${k}` })) as Parameters<typeof quinesFalten>[0];
  it('primer cop: una sola petició sense llista; amb memòria cau: cap; si en falten poques: només aquestes', () => {
    expect(quinesFalten(fs, () => false)).toEqual([null]);
    expect(quinesFalten(fs, () => true)).toEqual([]);
    expect(quinesFalten(fs, (f) => f.id !== 'F7' && f.id !== 'F9')).toEqual([['F7', 'F9']]);
    const meitat = quinesFalten(fs, (f) => Number(f.id.slice(1)) % 2 === 0);
    expect(meitat.flat()).toHaveLength(225);
    expect(meitat.every((g) => g && g.length <= 250)).toBe(true);
  });
});

describe('fitxa i pòster amb foto', async () => {
  const { cardNear } = await import('../src/viz/theme');
  const p = { id: 'A1', n: 'Nom', c1: 'Cognom', c2: 'Segon', s: 'F', ll: 0, g: 0, x: 0, y: 0 } as unknown as Parameters<typeof cardNear>[0];
  const m = (s: string) => s.length * 6;
  it('sense foto, com abans; amb foto, una <image> i el text més estret', () => {
    expect(cardNear(p, 120, 56, m)).not.toContain('<image');
    const amb = cardNear(p, 120, 56, m, 'blob:x"<');
    expect(amb).toContain('<image class="foto" href="blob:x&quot;&lt;"');
  });
});
