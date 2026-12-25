// «Importa canvis» (només editors, menú ⋯): enganxar una llista d'operacions del motor (src/edit/protocol.ts),
// comprovar-la amb el mateix motor sense desar res i aplicar-la. Pot portar diversos lots (el motor en limita la
// mida): cada lot és una sola operació del full, que es desfà de cop. Les referències «$nom» valen d'un lot a l'altre.
import type { Op } from '../edit/protocol';
import { esc } from '../viz/theme';
import type { Sessio } from './sessio';

/** Text enganxat → lots. Accepta una llista d'operacions o una llista de llistes. */
export function llegeixLots(text: string): Op[][] {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error('El text no és un JSON vàlid.');
  }
  if (!Array.isArray(v) || !v.length) throw new Error('Ha de ser una llista d’operacions (o una llista de lots).');
  const lots = (v.every(Array.isArray) ? v : [v]) as unknown[][];
  for (const l of lots)
    if (!l.length || l.some((o) => !o || typeof o !== 'object' || Array.isArray(o) || typeof (o as Op).tipus !== 'string')) throw new Error('Hi ha una operació sense «tipus» o un lot buit.');
  if (lots.some((l) => l.some((o) => (o as Op).tipus === 'desfes'))) throw new Error('Per desfer, fes servir «Desfés» o l’historial.');
  return lots as Op[][];
}

/** Canvia les referències «$nom» de lots anteriors pels ids que els ha donat el full. No toca els camps de text. */
export function resolRefs(ops: Op[], ids: Record<string, string>): Op[] {
  const r = (x: unknown) => (typeof x === 'string' && x[0] === '$' && ids[x.slice(1)]) || x;
  return ops.map((o) => {
    const c = { ...o } as Record<string, unknown>;
    for (const k of ['id', 'unio', 'fill', 'persona']) if (k in c) c[k] = r(c[k]);
    if (Array.isArray(c.parella)) c.parella = c.parella.map(r);
    return c as unknown as Op;
  });
}

/** Tots els lots seguits: el mateix motor, sobre una còpia. */
export function comprovaLots(sessio: Sessio, lots: Op[][]): { error?: string; avisos: string[]; persones: number } {
  const r = sessio.assajaLots(lots, resolRefs);
  return { ...r, persones: lots.flat().filter((o) => o.tipus === 'creaPersona').length };
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function lliure(sessio: Sessio) {
  for (let i = 0; sessio.desant && i < 400; i++) await espera(300);
}

export async function aplicaLots(sessio: Sessio, lots: Op[][], progres: (fets: number) => void, pausa = 1500): Promise<{ fets: number; ops: string[]; error?: string }> {
  const ids: Record<string, string> = {};
  const ops: string[] = [];
  for (const [i, lot] of lots.entries()) {
    // Després de cada lot el mapa es reordena i ho desa: cal esperar que acabi.
    await lliure(sessio);
    const r = await sessio.desa(resolRefs(lot, ids));
    if (!r.ok) return { fets: i, ops, error: r.missatge };
    if (r.op) ops.push(r.op);
    for (const [k, v] of Object.entries(r.ids ?? {})) ids[k.replace(/^\$/, '')] = v;
    progres(i + 1);
    await espera(pausa);
  }
  return { fets: lots.length, ops };
}

export function creaImporta(sessioDe: () => Sessio | undefined, avis: (t: string, op?: string, error?: boolean) => void) {
  const el = document.createElement('div');
  el.id = 'importa';
  el.className = 'overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Importa canvis');
  el.hidden = true;
  el.innerHTML =
    '<div class="cap"><h2>Importa canvis</h2><button data-x aria-label="Tanca">×</button></div>' +
    '<p class="nota">Enganxa-hi una llista de canvis preparada. Primer es comprova; no es desa res fins que prems «Aplica».</p>' +
    '<label for="importatext">Canvis (JSON)</label><textarea id="importatext" rows="8" spellcheck="false"></textarea>' +
    '<div class="accions"><button data-prova>Comprova</button><button data-aplica class="principal" disabled>Aplica</button></div>' +
    '<div data-estat role="status"></div>' +
    '<details><summary>Identificadors de l’arbre</summary><pre></pre></details>';
  document.body.append(el);
  const area = el.querySelector('textarea')!;
  const estat = el.querySelector<HTMLElement>('[data-estat]')!;
  const aplica = el.querySelector<HTMLButtonElement>('[data-aplica]')!;
  const det = el.querySelector('details')!;
  let boto: HTMLButtonElement | null = null;
  let ocupat = false;
  const diu = (t: string, error = false) => (estat.innerHTML = t ? `<p class="estat${error ? ' error' : ''}">${t}</p>` : '');
  area.addEventListener('input', () => ((aplica.disabled = true), diu('')));
  det.addEventListener('toggle', () => {
    const s = sessioDe();
    if (det.open && s) det.querySelector('pre')!.textContent = identificadors(s);
  });
  el.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest('button');
    const s = sessioDe();
    if (!b || !s || ocupat) return;
    if (b.hasAttribute('data-x')) return void (el.hidden = true);
    let lots: Op[][];
    try {
      lots = llegeixLots(area.value);
    } catch (err) {
      return void diu(esc((err as Error).message), true);
    }
    if (b.hasAttribute('data-prova')) {
      const r = comprovaLots(s, lots);
      if (r.error) return void diu(esc(r.error), true);
      aplica.disabled = false;
      diu(`Tot correcte: ${lots.flat().length} canvis en ${lots.length} ${lots.length === 1 ? 'lot' : 'lots'}, ${r.persones} persones noves.${r.avisos.length ? ` Avisos: ${esc(r.avisos.join(' · '))}` : ''}`);
    } else if (b.hasAttribute('data-aplica')) {
      ocupat = aplica.disabled = true;
      diu(`Desant el lot 1 de ${lots.length}…`);
      try {
        const r = await aplicaLots(s, lots, (n) => n < lots.length && diu(`Desant el lot ${n + 1} de ${lots.length}…`));
        diu(r.error ? `S’han desat ${r.fets} de ${lots.length} lots (${esc(r.ops.join(', '))}). ${esc(r.error)}` : `Importat: ${esc(r.ops.join(', '))}.`, !!r.error);
        if (!r.error) avis('S’han importat els canvis.', r.ops.length === 1 ? r.ops[0] : undefined);
      } finally {
        ocupat = false;
      }
    }
  });
  return {
    boto() {
      const ref = document.getElementById('botllocs') ?? document.getElementById('plegatots');
      if (!ref || boto) return;
      boto = document.createElement('button');
      boto.className = 'boto nomes-menu';
      boto.id = 'botimporta';
      boto.textContent = 'Importa canvis';
      boto.addEventListener('click', () => ((el.hidden = false), (det.open = false), area.focus()));
      ref.after(boto);
    },
    /** Només els editors; en canviar d'arbre es tanca i s'oblida el que s'havia comprovat. */
    mostra(si: boolean) {
      if (boto) boto.hidden = !si;
      if (ocupat) return;
      el.hidden = aplica.disabled = true;
      diu('');
    },
  };
}

/** Persones, unions i notes amb el seu id, per escriure els canvis. */
export function identificadors(s: Sessio): string {
  const t = s.tree;
  const nom = (id: string) => (t.persones[id] ? [t.persones[id].noms || '?', t.persones[id].cognom1, t.persones[id].cognom2].filter(Boolean).join(' ') : id);
  return [
    ...Object.keys(t.persones).map((id) => `${id} ${nom(id)}${s.notesDe(id).map((n) => ` [${n.id} ${n.titol || n.text.slice(0, 30)}]`).join('')}`),
    ...Object.values(t.unions).map((u) => `${u.id}: ${u.parella.join(' + ')} > ${u.fills.join(' ')}`),
  ].join('\n');
}
