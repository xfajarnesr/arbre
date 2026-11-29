// Auditoria → correccions. Totes les regles treballen sobre l'estructura de l'arbre (relacions, dates, llocs);
// les decisions que depenen de noms concrets (grafies de cognoms) vénen d'un fitxer de dades (data/grafies.json).
import { buscaLloc, llocDeNaixementEnNota, VARIANTS_AMB_NOTA } from './llocs';
import type { Person, TreeFile } from '../model/types';
import type { Correccio } from './types';

export interface DecisioGrafia {
  /** Cognom tal com surt a les dades. */
  antic: string;
  /** Grafia proposada. */
  nou: string;
  categoria: string;
  motiu: string;
}

const nomComplet = (p: Person) => [p.noms, p.cognom1, p.cognom2].filter(Boolean).join(' ') || '(sense nom)';

type Entrada = Omit<Correccio, 'id'>;

/** Context curt d'una persona (pares i any), per llegir l'informe. */
export function contextDe(t: TreeFile, id: string) {
  const p = t.persones[id];
  const u = Object.values(t.unions).find((x) => x.fills.includes(id));
  return {
    persona: nomComplet(p),
    naixement: p.naixement.date ?? null,
    pares: u ? u.parella.map((x) => nomComplet(t.persones[x])) : [],
  };
}

/** Totes les regles. Retorna les entrades noves (sense id). */
export function auditar(t: TreeFile, grafies: DecisioGrafia[] = []): Entrada[] {
  const out: Entrada[] = [];
  const P = t.persones;
  const pare = new Map<string, string>(); // fill → unió
  for (const u of Object.values(t.unions)) for (const f of u.fills) pare.set(f, u.id);
  const parellaDe = (id: string) => {
    const u = pare.get(id) ? t.unions[pare.get(id)!] : undefined;
    if (!u) return {};
    const ps = u.parella.map((x) => P[x]);
    return { pare: ps.find((x) => x.sexe === 'M'), mare: ps.find((x) => x.sexe === 'F') };
  };
  const push = (e: Entrada) => out.push(e);

  // ---- 1. Filiació: el cognom2 d'un fill ha de ser el cognom1 de la mare ------------------------------------
  // Cas detectat: el fill duu el cognom2 del pare (p. ex. «Vila Prat») en lloc del cognom1 de la mare.
  for (const p of Object.values(P)) {
    const { pare: pa, mare: ma } = parellaDe(p.id);
    if (!pa || !ma || !p.cognom1 || !pa.cognom2 || !ma.cognom1) continue;
    if (p.cognom1 === pa.cognom1 && p.cognom2 === pa.cognom2 && p.cognom2 !== ma.cognom1) {
      push({
        tipus: 'persona', objecte: p.id, camp: 'cognom2', antic: p.cognom2, nou: ma.cognom1,
        motiu: `El fill porta el segon cognom del pare (${pa.cognom2}) en lloc del primer de la mare (${ma.cognom1}).`,
        font: 'regla:filiacio (cognom2 = cognom1 de la mare)', categoria: 'filiacio', estat: 'aplicada',
        context: contextDe(t, p.id),
      });
    }
  }

  // ---- 2. Llocs: normalització i notes colades al camp --------------------------------------------------------
  const llocsDe = (p: Person) => [['naixement.place', p.naixement.place], ['defuncio.place', p.defuncio.place]] as const;
  for (const p of Object.values(P)) {
    for (const [camp, valor] of llocsDe(p)) {
      if (!valor) continue;
      const lloc = buscaLloc(valor);
      if (!lloc) {
        push({ tipus: 'persona', objecte: p.id, camp: 'revisar', antic: null, nou: `lloc desconegut: ${valor}`, motiu: `El lloc «${valor}» no és a la taula de llocs.`, font: 'taula de llocs', categoria: 'lloc-desconegut', estat: 'per_revisar' });
        continue;
      }
      if (valor !== lloc.forma) {
        const colada = VARIANTS_AMB_NOTA[valor];
        push({
          tipus: 'persona', objecte: p.id, camp, antic: valor, nou: lloc.forma,
          motiu: colada ? `El camp de lloc conté text de nota («${colada.nota}»): es deixa només el lloc i el text es porta a la nota.` : `Variant de «${lloc.forma}».`,
          font: 'taula de llocs', categoria: colada ? 'lloc-amb-nota' : 'lloc', estat: 'aplicada',
        });
        if (colada) {
          // El text colat s'ha de conservar a la nota.
          if (p.notes.includes(valor) && colada.reemplacament) {
            push({ tipus: 'persona', objecte: p.id, camp: 'notes', antic: p.notes, nou: p.notes.replace(valor, colada.reemplacament), motiu: `Text de nota que s'havia colat al lloc («${valor}»).`, font: 'taula de llocs', categoria: 'lloc-amb-nota', estat: 'aplicada' });
          } else if (!p.notes.includes(colada.nota)) {
            push({ tipus: 'persona', objecte: p.id, camp: 'notes', antic: p.notes || null, nou: `${p.notes ? p.notes.trimEnd() + ' ' : ''}${colada.nota}.`, motiu: `Text de nota que s'havia colat al lloc («${valor}»).`, font: 'taula de llocs', categoria: 'lloc-amb-nota', estat: 'aplicada' });
          }
        }
      }
      if (!lloc.verificat) push({ tipus: 'persona', objecte: p.id, camp: 'revisar', antic: null, nou: `lloc no verificat: ${lloc.forma}`, motiu: `«${lloc.forma}» no s'ha pogut confirmar com a lloc real.`, font: 'taula de llocs', categoria: 'lloc-no-verificat', estat: 'per_revisar' });
    }
    // Lloc de naixement que només és a la nota («Nascut a Briones»).
    if (!p.naixement.place && p.notes) {
      const r = llocDeNaixementEnNota(p.notes);
      if (r) push({ tipus: 'persona', objecte: p.id, camp: 'naixement.place', antic: null, nou: r.lloc.forma, motiu: `La nota diu «${r.text}».`, font: 'nota de la persona', categoria: 'lloc-nota', estat: 'proposada' });
    }
  }

  // ---- 3. Cognoms: majúscula inicial (segur) i grafies decidides --------------------------------------------------
  const majuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  for (const p of Object.values(P)) {
    for (const camp of ['noms', 'cognom1', 'cognom2'] as const) {
      const v = p[camp];
      if (v && /^\p{Ll}/u.test(v)) {
        push({ tipus: 'persona', objecte: p.id, camp, antic: v, nou: majuscula(v), motiu: 'Falta la majúscula inicial.', font: 'regla:majuscula', categoria: 'majuscula', estat: 'aplicada' });
      }
    }
  }
  const perAntic = new Map<string, DecisioGrafia>();
  for (const g of grafies) perAntic.set(g.antic, g);
  for (const p of Object.values(P)) {
    for (const camp of ['cognom1', 'cognom2'] as const) {
      // La majúscula (si cal) ja és una correcció a part; aquí es mira el cognom tal com és a les dades.
      const g = perAntic.get(p[camp]);
      if (g) push({ tipus: 'persona', objecte: p.id, camp, antic: p[camp], nou: g.nou, motiu: g.motiu, font: 'decisió de grafia', categoria: g.categoria, estat: 'proposada', context: contextDe(t, p.id) });
    }
  }

  // ---- 4. Dates ------------------------------------------------------------------------------------------------
  for (const p of Object.values(P)) {
    const by = p.naixement.year;
    const { pare: pa, mare: ma } = parellaDe(p.id);
    for (const [pr, qui] of [[pa, 'pare'], [ma, 'mare']] as const) {
      if (!pr || !by || !pr.naixement.year) continue;
      const edat = by - pr.naixement.year;
      if (edat < 15) {
        // Rang compatible amb TOTS els fills amb any: la mare/el pare ha de tenir entre 15 i 50 (mare) / 70 (pare) anys.
        const fills = Object.values(t.unions).filter((u) => u.parella.includes(pr.id)).flatMap((u) => u.fills).map((f) => P[f].naixement.year).filter((y): y is number => !!y);
        const maxAny = Math.min(...fills) - 15, minAny = Math.max(...fills) - (qui === 'mare' ? 50 : 70);
        push({
          tipus: 'persona', objecte: pr.id, camp: 'revisar', antic: null, nou: `data de naixement impossible (${pr.naixement.date})`,
          motiu: `Neix el ${pr.naixement.date}, però té fills nascuts el ${fills.sort().join(', ')}. Hauria de néixer entre ${minAny} i ${maxAny}.`,
          font: 'regla:edat dels pares', categoria: 'data-impossible', estat: 'per_revisar',
          context: { ...contextDe(t, pr.id), rangSuggerit: [minAny, maxAny] },
        });
      }
    }
    // Data incompleta: sense any no es pot ordenar.
    for (const [camp, e] of [['naixement.date', p.naixement], ['defuncio.date', p.defuncio]] as const) {
      if (e.date && e.year === undefined) push({ tipus: 'persona', objecte: p.id, camp: 'revisar', antic: null, nou: `data sense any (${e.date})`, motiu: `La data «${e.date}» (${camp}) no porta any: no es pot situar ni ordenar.`, font: 'regla:data sense any', categoria: 'data-incompleta', estat: 'per_revisar' });
    }
  }

  // Si un cognom té una grafia decidida, les deduccions ja usen la grafia nova.
  const canon = (v: string) => perAntic.get(v)?.nou ?? v;

  // ---- 5. Persones sense nom ------------------------------------------------------------------------------------
  for (const p of Object.values(P)) {
    if (p.noms.trim()) continue;
    const { pare: pa, mare: ma } = parellaDe(p.id);
    const ctx = contextDe(t, p.id);
    // 5a. Cognoms d'un fill sense nom: els dels pares (cognom1 del pare + cognom1 de la mare).
    if (!p.cognom1 && pa?.cognom1) push({ tipus: 'persona', objecte: p.id, camp: 'cognom1', antic: null, nou: canon(pa.cognom1), motiu: 'Primer cognom del pare.', font: 'regla:filiacio (fill sense nom)', categoria: 'sense-nom-cognoms', estat: 'proposada', context: ctx });
    if (!p.cognom2 && ma?.cognom1) push({ tipus: 'persona', objecte: p.id, camp: 'cognom2', antic: null, nou: canon(ma.cognom1), motiu: 'Primer cognom de la mare.', font: 'regla:filiacio (fill sense nom)', categoria: 'sense-nom-cognoms', estat: 'proposada', context: ctx });
    // 5b. Cognoms d'un progenitor sense nom, pels dels fills (només si el fill no duu els cognoms de la mare: cas de pare no reconegut).
    for (const u of Object.values(t.unions).filter((x) => x.parella.includes(p.id))) {
      const altre = P[u.parella.find((x) => x !== p.id) ?? ''];
      const fills = u.fills.map((f) => P[f]).filter((f) => f.cognom1);
      if (!fills.length) continue;
      const comparteixMare = altre && fills.every((f) => f.cognom1 === altre.cognom1 && f.cognom2 === altre.cognom2 && altre.cognom1);
      if (comparteixMare) continue; // cognoms de la mare: no es pot deduir el del pare
      if (p.sexe === 'M' && !p.cognom1) {
        const c1 = [...new Set(fills.map((f) => f.cognom1))];
        if (c1.length === 1) push({ tipus: 'persona', objecte: p.id, camp: 'cognom1', antic: null, nou: canon(c1[0]), motiu: `Primer cognom dels fills (${fills.map((f) => nomComplet(f)).join('; ')}).`, font: 'regla:filiacio (pare sense nom)', categoria: 'sense-nom-cognoms', estat: 'proposada', context: ctx });
      } else if (p.sexe === 'F' && !p.cognom1) {
        const c2 = [...new Set(fills.map((f) => f.cognom2).filter(Boolean))];
        if (c2.length === 1) push({ tipus: 'persona', objecte: p.id, camp: 'cognom1', antic: null, nou: canon(c2[0]), motiu: `Segon cognom dels fills (${fills.map((f) => nomComplet(f)).join('; ')}).`, font: 'regla:filiacio (mare sense nom)', categoria: 'sense-nom-cognoms', estat: 'proposada', context: ctx });
      }
    }
    // 5c. El nom de pila no es pot deduir mai: queda marcada.
    push({ tipus: 'persona', objecte: p.id, camp: 'revisar', antic: null, nou: 'sense nom de pila', motiu: 'No consta el nom de pila i no es pot deduir de les dades.', font: 'regla:sense nom', categoria: 'sense-nom', estat: 'per_revisar', context: ctx });
  }
  return out;
}

/** Afegeix les entrades noves al fitxer existent sense duplicar (clau: objecte+camp+nou) ni trepitjar res que ja hi sigui. */
export function fusionar(existents: Correccio[], noves: Entrada[]): { correccions: Correccio[]; afegides: number } {
  const clau = (e: Entrada | Correccio) => `${e.tipus}|${e.objecte}|${e.camp}|${e.nou ?? ''}`;
  const vistes = new Set(existents.map(clau));
  let n = existents.reduce((m, c) => Math.max(m, Number(c.id.replace(/\D/g, '')) || 0), 0);
  const res = [...existents];
  for (const e of noves) {
    if (vistes.has(clau(e))) continue;
    vistes.add(clau(e));
    res.push({ id: `C${String(++n).padStart(4, '0')}`, ...e });
  }
  return { correccions: res, afegides: res.length - existents.length };
}
