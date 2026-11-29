// Proves del sistema de correccions amb un arbre sintètic: no depenen de les dades reals.
import { describe, expect, it } from 'vitest';
import { aplicarCorreccions, llegir, revertirCorreccions, validarCorreccions } from '../src/corrections/apply';
import { auditar, fusionar } from '../src/corrections/auditoria';
import { buscaLloc, llocDeNaixementEnNota, LLOCS, plega } from '../src/corrections/llocs';
import type { Correccio } from '../src/corrections/types';
import type { Person, TreeFile } from '../src/model/types';

const p = (id: string, noms: string, cognom1: string, cognom2: string, sexe: Person['sexe'], extra: Partial<Person> = {}): Person => ({
  id, noms, cognom1, cognom2, sexe, naixement: {}, defuncio: {}, notes: '', fonts: [], ...extra,
});

function arbre(): TreeFile {
  return {
    id: 't', nom: 'Prova', font: { fitxer: 'x', format: 'gedcom' }, arrel: 'A', ordre: [],
    generacio: {},
    persones: {
      A: p('A', 'Pere', 'Roca', 'Vila', 'M', { naixement: { date: '1 Jan 1970', year: 1970, sortKey: 19700101 } }),
      B: p('B', 'Maria', 'Torres', 'Ros', 'F', { naixement: { date: '1972', year: 1972, sortKey: 19720000 } }),
      C: p('C', 'Nil', 'Roca', 'Vila', 'M', { naixement: { date: '2020', year: 2020, sortKey: 20200000, place: 'Selgua' } }), // cognom2 copiat del pare
      D: p('D', '', '', '', 'F', { notes: 'Nascuda a Briones.' }),
      E: p('E', 'ana', 'Barron', '', 'F', { naixement: { place: 'SaragossaCàncer' }, notes: 'Nascuda a SaragossaCàncer' }),
      F: p('F', 'Joan', 'Barrón', '', 'M'),
    },
    unions: {
      U1: { id: 'U1', parella: ['A', 'B'], fills: ['C', 'D'], tipus: 'matrimoni' },
    },
  };
}

const c = (id: string, extra: Partial<Correccio>): Correccio => ({
  id, tipus: 'persona', objecte: 'C', camp: 'cognom2', antic: 'Vila', nou: 'Torres', motiu: 'prova', font: 'prova', categoria: 'prova', estat: 'aplicada', ...extra,
});

describe('aplicarCorreccions', () => {
  it('canvia el camp i no toca l\'original', () => {
    const t = arbre();
    const r = aplicarCorreccions(t, [c('C1', {})]);
    expect(r.arbre.persones.C.cognom2).toBe('Torres');
    expect(t.persones.C.cognom2).toBe('Vila');
    expect(r.informe.recompte.aplicada).toBe(1);
  });

  it('és idempotent: aplicar-la sobre el resultat no canvia res', () => {
    const cs = [c('C1', {}), c('C2', { objecte: 'C', camp: 'naixement.place', antic: 'Selgua', nou: 'Selgua (Osca)' })];
    const una = aplicarCorreccions(arbre(), cs);
    const dues = aplicarCorreccions(una.arbre, cs);
    expect(dues.arbre).toEqual(una.arbre);
    expect(dues.informe.recompte['ja-aplicada']).toBe(2);
    expect(dues.informe.recompte.aplicada).toBe(0);
  });

  it('detecta conflictes: el valor actual no és l\'antic ni el nou', () => {
    const t = arbre();
    t.persones.C.cognom2 = 'Altre';
    const r = aplicarCorreccions(t, [c('C1', {})]);
    expect(r.informe.resultats[0].resultat).toBe('conflicte');
    expect(r.arbre.persones.C.cognom2).toBe('Altre');
  });

  it('salta les proposades (excepte si s\'inclou la categoria) i no marca res', () => {
    const cs = [c('C1', { estat: 'proposada', categoria: 'accent' })];
    expect(aplicarCorreccions(arbre(), cs).arbre.persones.C.cognom2).toBe('Vila');
    expect(aplicarCorreccions(arbre(), cs, { incloure: ['accent'] }).arbre.persones.C.cognom2).toBe('Torres');
    expect(aplicarCorreccions(arbre(), cs, { incloure: ['altra'] }).arbre.persones.C.cognom2).toBe('Vila');
  });

  it('camps absents: antic null crea el camp; nou null l\'esborra', () => {
    const crea = aplicarCorreccions(arbre(), [c('C1', { objecte: 'D', camp: 'naixement.place', antic: null, nou: 'Briones (La Rioja)' })]);
    expect(crea.arbre.persones.D.naixement.place).toBe('Briones (La Rioja)');
    const esborra = aplicarCorreccions(arbre(), [c('C1', { objecte: 'C', camp: 'naixement.place', antic: 'Selgua', nou: null })]);
    expect('place' in esborra.arbre.persones.C.naixement).toBe(false);
  });

  it('una data nova recalcula any i clau d\'ordenació', () => {
    const r = aplicarCorreccions(arbre(), [c('C1', { objecte: 'B', camp: 'naixement.date', antic: '1972', nou: '3 Mar 1974' })]);
    expect(r.arbre.persones.B.naixement).toMatchObject({ date: '3 Mar 1974', year: 1974, sortKey: 19740303 });
  });

  it('«revisar» només posa una marca, sense repeticions', () => {
    const cs = [c('C1', { objecte: 'D', camp: 'revisar', antic: null, nou: 'sense nom de pila', estat: 'per_revisar' })];
    const una = aplicarCorreccions(arbre(), cs);
    expect(una.arbre.persones.D.revisar).toEqual(['sense nom de pila']);
    const dues = aplicarCorreccions(una.arbre, cs);
    expect(dues.arbre.persones.D.revisar).toEqual(['sense nom de pila']);
    expect(dues.informe.recompte['ja-aplicada']).toBe(1);
    // La resta de dades queden igual.
    expect({ ...una.arbre.persones.D, revisar: undefined }).toEqual({ ...arbre().persones.D, revisar: undefined });
  });

  it('correccions successives sobre el mateix camp s\'encadenen per ordre d\'id', () => {
    const cs = [c('C2', { antic: 'X', nou: 'Y' }), c('C1', { antic: 'Vila', nou: 'X' })];
    expect(aplicarCorreccions(arbre(), cs).arbre.persones.C.cognom2).toBe('Y');
  });

  it('objecte inexistent: es comunica i no peta', () => {
    const r = aplicarCorreccions(arbre(), [c('C1', { objecte: 'ZZ' })]);
    expect(r.informe.resultats[0].resultat).toBe('inexistent');
  });

  it('suporta correccions d\'unions', () => {
    const r = aplicarCorreccions(arbre(), [c('C1', { tipus: 'unio', objecte: 'U1', camp: 'tipus', antic: 'matrimoni', nou: 'parella' })]);
    expect(r.arbre.unions.U1.tipus).toBe('parella');
  });
});

describe('revertirCorreccions', () => {
  it('desfà tot: aplicar + revertir = l\'arbre original', () => {
    const cs: Correccio[] = [
      c('C1', {}),
      c('C2', { objecte: 'C', camp: 'naixement.place', antic: 'Selgua', nou: 'Selgua (Osca)' }),
      c('C3', { objecte: 'D', camp: 'naixement.place', antic: null, nou: 'Briones (La Rioja)' }),
      c('C4', { objecte: 'D', camp: 'revisar', antic: null, nou: 'sense nom de pila', estat: 'per_revisar' }),
      c('C5', { objecte: 'B', camp: 'naixement.date', antic: '1972', nou: '1974' }),
    ];
    const net = aplicarCorreccions(arbre(), cs).arbre;
    expect(net).not.toEqual(arbre());
    const enrere = revertirCorreccions(net, cs);
    expect(enrere.arbre).toEqual(arbre());
    expect(enrere.informe.recompte.conflicte).toBe(0);
  });
});

describe('validarCorreccions', () => {
  it('troba ids repetits, valors iguals, motius buits i estats desconeguts', () => {
    const errs = validarCorreccions([c('C1', {}), c('C1', { antic: 'a', nou: 'a' }), c('C2', { motiu: ' ' }), c('C3', { estat: 'x' as never })]);
    expect(errs.some((e) => /repetit/.test(e))).toBe(true);
    expect(errs.some((e) => /igual/.test(e))).toBe(true);
    expect(errs.some((e) => /motiu/.test(e))).toBe(true);
    expect(errs.some((e) => /estat/.test(e))).toBe(true);
  });
  it('un fitxer ben format no dóna errors', () => expect(validarCorreccions([c('C1', {})])).toEqual([]));
});

describe('llegir', () => {
  it('camps buits i inexistents són null', () => {
    expect(llegir({ a: { b: '' } }, 'a.b')).toBeNull();
    expect(llegir({}, 'a.b.c')).toBeNull();
    expect(llegir({ a: { b: 'x' } }, 'a.b')).toBe('x');
  });
});

describe('taula de llocs', () => {
  it('cada variant apunta a un sol lloc i les formes són úniques', () => {
    const vistes = new Map<string, string>();
    for (const l of LLOCS) for (const v of [l.forma, ...l.variants]) {
      const k = plega(v);
      expect(vistes.get(k) ?? l.id, `variant «${v}» repartida entre llocs`).toBe(l.id);
      vistes.set(k, l.id);
    }
    expect(new Set(LLOCS.map((l) => l.forma)).size).toBe(LLOCS.length);
  });
  it('les variants conegudes es normalitzen', () => {
    expect(buscaLloc('Ilche')?.forma).toBe('Ilche (Osca)');
    expect(buscaLloc('Ilche (Osca)')?.forma).toBe('Ilche (Osca)');
    expect(buscaLloc('Cerezo del Rio Tiron')?.forma).toBe('Cerezo de Río Tirón (Burgos)');
    expect(buscaLloc('Cerezo de Rio Tiron')?.forma).toBe('Cerezo de Río Tirón (Burgos)');
    expect(buscaLloc('Moncada i Reixac')?.forma).toBe('Montcada i Reixac (Vallès Occidental)');
    expect(buscaLloc('Quintillana de Dueñas')?.forma).toBe('Quintanilla de Dueñas (Burgos)');
    expect(buscaLloc('Pueyo de Sta')?.forma).toBe('Pueyo de Santa Cruz (Osca)');
    expect(buscaLloc('Inventat')).toBeUndefined();
  });
  it('el lloc de naixement es treu de les notes', () => {
    expect(llocDeNaixementEnNota('Nascuda a Briones.')?.lloc.forma).toBe('Briones (La Rioja)');
    expect(llocDeNaixementEnNota('Nacido en Portillo (Valladoid)')?.lloc.forma).toBe('Portillo (Valladolid)');
    expect(llocDeNaixementEnNota('Va neixer a Martorell')?.lloc.forma).toBe('Martorell (Baix Llobregat)');
    expect(llocDeNaixementEnNota('Nascut a Pueyo de Sta. Cruz (Osca)')?.lloc.forma).toBe('Pueyo de Santa Cruz (Osca)');
    expect(llocDeNaixementEnNota('Viu a Sabadell.')).toBeUndefined();
  });
});

describe('auditar', () => {
  const t = arbre();
  const es = auditar(t, [{ antic: 'Barron', nou: 'Barrón', categoria: 'cognom-accent', motiu: 'accent' }]);
  const de = (camp: string, objecte: string) => es.filter((e) => e.objecte === objecte && e.camp === camp);

  it('filiació: el fill amb el cognom2 del pare passa al cognom1 de la mare', () => {
    const e = de('cognom2', 'C')[0];
    expect(e).toMatchObject({ antic: 'Vila', nou: 'Torres', estat: 'aplicada', categoria: 'filiacio' });
  });
  it('llocs: normalitza i separa la nota colada', () => {
    expect(de('naixement.place', 'C')[0]).toMatchObject({ antic: 'Selgua', nou: 'Selgua (Osca)', estat: 'aplicada' });
    expect(de('naixement.place', 'E')[0]).toMatchObject({ antic: 'SaragossaCàncer', nou: 'Zaragoza (Saragossa)', categoria: 'lloc-amb-nota' });
    expect(de('notes', 'E')[0].nou).toBe('Nascuda a Saragossa. Càncer.');
  });
  it('lloc de naixement a la nota: proposada', () => {
    expect(de('naixement.place', 'D')[0]).toMatchObject({ antic: null, nou: 'Briones (La Rioja)', estat: 'proposada' });
  });
  it('majúscula inicial: aplicada. Grafia decidida: proposada', () => {
    expect(de('noms', 'E')[0]).toMatchObject({ antic: 'ana', nou: 'Ana', estat: 'aplicada' });
    expect(de('cognom1', 'E')[0]).toMatchObject({ antic: 'Barron', nou: 'Barrón', estat: 'proposada' });
    expect(de('cognom1', 'F')).toHaveLength(0);
  });
  it('sense nom: deduïm els cognoms dels pares i marquem el nom de pila', () => {
    expect(de('cognom1', 'D')[0]).toMatchObject({ nou: 'Roca', estat: 'proposada' });
    expect(de('cognom2', 'D')[0]).toMatchObject({ nou: 'Torres', estat: 'proposada' });
    expect(de('revisar', 'D').some((e) => e.nou === 'sense nom de pila' && e.estat === 'per_revisar')).toBe(true);
  });
  it('el resultat és vàlid, i aplicar-lo (amb les proposades) i revertir-lo torna a l\'original', () => {
    const { correccions } = fusionar([], es);
    expect(validarCorreccions(correccions)).toEqual([]);
    const tot = { incloure: [...new Set(correccions.map((x) => x.categoria))] };
    const net = aplicarCorreccions(t, correccions, tot);
    expect(net.informe.recompte.conflicte).toBe(0);
    expect(aplicarCorreccions(net.arbre, correccions, tot).arbre).toEqual(net.arbre);
    expect(revertirCorreccions(net.arbre, correccions, tot).arbre).toEqual(t);
  });
  it('fusionar no duplica ni canvia els ids existents', () => {
    const una = fusionar([], es);
    const dues = fusionar(una.correccions, es);
    expect(dues.afegides).toBe(0);
    expect(dues.correccions.map((x) => x.id)).toEqual(una.correccions.map((x) => x.id));
  });
});
