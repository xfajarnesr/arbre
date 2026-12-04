// Visor publicat (GitHub Pages): pantalla d'entrada amb el codi, càrrega des de l'Apps Script i visor de la 0.5.
// Al repositori i a la compilació no hi ha cap dada: tot arriba de la web app amb el codi.
import { iniciaVisor, type Visor } from '../viewer/main';
import type { MapData } from '../viz/mapData';
import type { Decisions } from '../layout/columnBlocks';
import { dadesFitxa } from '../viz/mapData';
import { clauDecisions, decisionsPerDesar, type RespostaOk, type Resposta } from './api';
import { creaFitxa, type Esborrany } from './fitxa';
import { creaFotos } from './fotos';
import { MotorMapa } from './motorMapa';
import { Sessio, transportWeb } from './sessio';
import { DISPOSICIO_VISOR } from '../sheet/schema';
import { esc } from '../viz/theme';

declare const __API__: string;
declare global {
  interface Window {
    __FONTCSS__: string;
  }
}

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const guarda = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* navegació privada: no es recorda res */
    }
  },
};

const params = new URLSearchParams(location.search);
const API = params.get('api') || __API__ || guarda.get('arbre.api') || '';
/** El codi recordat va per implementació: provar el full de proves amb ?api= no esborra el codi del full bo. */
const CLAU_CODI = params.get('api') ? `arbre.codi|${params.get('api')}` : 'arbre.codi';
const form = $<HTMLFormElement>('#entrada');
const inp = $<HTMLInputElement>('#codi');
const recorda = $<HTMLInputElement>('#recorda');
const estat = $<HTMLParagraphElement>('#estat');
const boto = $<HTMLButtonElement>('#entra');

function missatge(text: string, error = false) {
  estat.textContent = text;
  estat.classList.toggle('error', error);
}

function ocupat(si: boolean) {
  boto.disabled = si;
  inp.disabled = si;
  form.classList.toggle('ocupat', si);
}

async function demana(codi: string): Promise<Resposta> {
  const arbre = params.get('arbre');
  const url = `${API}${API.includes('?') ? '&' : '?'}codi=${encodeURIComponent(codi)}${arbre ? `&arbre=${encodeURIComponent(arbre)}` : ''}`;
  const r = await fetch(url, { cache: 'no-store', redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as Resposta;
}

function calcula(resposta: Extract<Resposta, { ok: true }>): Promise<{ md: MapData; decisions: Decisions; origen: string; ms: Record<string, number>; avisos: string[] }> {
  return new Promise((ok, ko) => {
    const w = new Worker(new URL('./worker.js', document.baseURI));
    const clau = `arbre.decisions.${resposta.arbre}`;
    const locals = guarda.get(clau);
    w.onmessage = (e) => {
      const d = e.data;
      if (d.tipus === 'optimitzant') missatge("Primer cop en aquest aparell: s'està calculant la disposició (pot trigar un minut)…");
      else if (d.tipus === 'error') (w.terminate(), ko(new Error(d.missatge)));
      else if (d.tipus === 'fet') {
        w.terminate();
        if (d.origen === 'cap') guarda.set(clau, JSON.stringify(d.decisions));
        ok(d);
      }
    };
    w.onerror = (e) => (w.terminate(), ko(new Error(e.message || 'Error al worker')));
    w.postMessage({ resposta, decisionsLocals: locals ? JSON.parse(locals) : undefined });
  });
}

async function entra(codi: string, torna?: Tornada) {
  if (!API) return missatge("Aquesta còpia del visor no sap on és l'Apps Script (falta ARBRE_API).", true);
  ocupat(true);
  missatge('Connectant amb el full…');
  const t0 = performance.now();
  try {
    const r = await demana(codi);
    const t1 = performance.now();
    if (!r.ok) {
      if (r.error === 'codi') guarda.set(CLAU_CODI, null);
      ocupat(false);
      missatge(r.missatge, true);
      inp.select();
      return;
    }
    if (recorda.checked) guarda.set(CLAU_CODI, codi);
    missatge('Dibuixant el mapa…');
    const c = await calcula(r);
    const t2 = performance.now();
    const temps = { xarxa: Math.round(t1 - t0), ...c.ms, total: Math.round(t2 - t0) };
    console.info('Arbre: temps (ms)', temps, 'decisions:', c.origen);
    if (c.avisos.length) console.warn('Avisos de lectura del full:', c.avisos);
    if (c.origen === 'cap') console.info(`Per no haver d'optimitzar a cada aparell, posa a Config la clau motor.${r.arbre}.decisions amb aquest valor:\n${decisionsPerDesar(c.decisions)}`);
    (window as unknown as { __TEMPS__: unknown }).__TEMPS__ = temps;
    form.closest('#porta')!.remove();
    document.body.classList.remove('entrada');
    obreVisor(codi, r, c.md, c.decisions, torna);
    if (r.entorn === 'proves') marcaProves(r.codiVersio);
  } catch (err) {
    ocupat(false);
    console.error(err);
    missatge(navigator.onLine === false ? 'No hi ha connexió a internet.' : "No s'ha pogut carregar l'arbre. Torna-ho a provar d'aquí a una estona.", true);
  }
}

/** El que cal per tornar on érem després de «Recarrega» (només dura el que dura la pestanya). */
interface Tornada {
  codi: string;
  persona?: string;
  esborrany?: Esborrany;
}
const CLAU_TORNA = 'arbre.torna';
function llegeixTornada(): Tornada | undefined {
  try {
    const v = sessionStorage.getItem(CLAU_TORNA);
    sessionStorage.removeItem(CLAU_TORNA);
    return v ? (JSON.parse(v) as Tornada) : undefined;
  } catch {
    return undefined;
  }
}

/** Cada quant es mira si algú altre ha canviat el full (només amb la pestanya a la vista). */
const CADA_MS = 60_000;

function obreVisor(codi: string, r: RespostaOk, md0: MapData, decisions0: Decisions, torna?: Tornada) {
  let visor: Visor;
  let anteriors = new Map<string, string>();
  const sessio = new Sessio(r, codi, transportWeb(API, codi, r.arbre), {
    canvi() {
      const nous = fotos();
      const canviades = new Map(md.persones.filter((p) => !p.pr && sessio.tree.persones[p.id] && nous.get(p.id) !== anteriors.get(p.id)).map((p) => [p.id, dadesFitxa(sessio.tree.persones[p.id])]));
      anteriors = nous;
      visor.actualitza(canviades);
      fitxa.refresca();
      galeria.refresca();
      mapa.potCanviar();
      eliminades.refresca();
    },
    desfasat: (usuaris) => bandaDesfasat(usuaris, recarrega),
    // els botons de la fitxa es tornen a activar (el missatge de la fitxa el posa la mateixa fitxa en acabar)
    lliure: () => queueMicrotask(() => fitxa.refresca()),
  });
  const fotos = () => new Map(Object.values(sessio.tree.persones).map((p) => [p.id, JSON.stringify(dadesFitxa(p))]));
  const nomDe = (id: string) => {
    const p = sessio.tree.persones[id];
    return p ? [p.noms || '?', p.cognom1].filter(Boolean).join(' ') : id;
  };
  let recarregant = false;
  function recarrega() {
    const t: Tornada = { codi, persona: visor.seleccionada() ?? undefined, esborrany: fitxa.esborrany() };
    try {
      sessionStorage.setItem(CLAU_TORNA, JSON.stringify(t));
    } catch {
      /* sense memòria de pestanya: caldrà tornar a entrar el codi */
    }
    recarregant = true;
    location.reload();
  }
  // L'esborrany ja viatja amb la recàrrega: no cal que el navegador demani confirmació.
  addEventListener('beforeunload', (e) => recarregant && e.stopImmediatePropagation(), { capture: true });
  let md = md0;
  const avisos = creaAvisos(sessio);
  const mapa = creaMapa(sessio, () => visor, () => md, (m) => (md = m), decisions0, avisos.posa);
  const galeria = creaFotos(sessio, { posaMapa: (m) => visor?.posaFotos(m), repinta: () => fitxa.refresca(), avis: avisos.posa, nomDe });
  const fitxa = creaFitxa(sessio, (id) => visor.obre(id), nomDe, { avis: avisos.posa, ancora: mapa.ancora, fotos: galeria });
  const eliminades = creaEliminades(sessio, avisos.posa, (id) => visor.obre(id));
  anteriors = fotos();
  visor = iniciaVisor(md, {
    fontCss: window.__FONTCSS__,
    titol: r.titol || `Família ${r.nom}`,
    detall: fitxa,
    fotosPoster: () => galeria.perPoster(),
    ...(sessio.editor
      ? {
          arrossega: {
            pot: () => !sessio.desant,
            fixa: async (id, x, y) => {
              mapa.ancora(id);
              const res = await sessio.desa([{ tipus: 'fixaPosicio', disposicio: DISPOSICIO_VISOR, element: 'persona', id, x, y }]);
              if (res.ok) avisos.posa(`Fitxa de ${nomDe(id)} fixada en aquest lloc.`, res.op);
              else avisos.posa(res.missatge, undefined, true);
            },
          },
        }
      : {}),
  });
  visor.llest.then(() => {
    // Les miniatures, després del mapa: no l'alenteixen.
    requestAnimationFrame(() => setTimeout(() => galeria.carrega(), 0));
    if (sessio.editor) eliminades.boto();
    if (!torna?.persona) return;
    visor.obre(torna.persona);
    if (torna.esborrany) fitxa.recupera(torna.esborrany);
  });
  if (r.versio === 2) {
    let darrera = Date.now();
    const mira = (minim: number) => {
      if (document.visibilityState !== 'visible' || Date.now() - darrera < minim) return;
      darrera = Date.now();
      sessio.comprova();
    };
    setInterval(() => mira(CADA_MS - 1000), CADA_MS);
    document.addEventListener('visibilitychange', () => mira(5000));
    addEventListener('focus', () => mira(5000));
    addEventListener('online', () => mira(0));
  }
}

/** El que el mapa ha de dibuixar: persones visibles, parentius i fitxes fixades (si no canvia, no cal recol·locar). */
function firmaDe({ t, fixades }: ReturnType<Sessio['arbreMapa']>): string {
  return JSON.stringify([Object.keys(t.generacio).sort(), Object.values(t.unions).map((u) => [u.id, u.parella, u.fills]), fixades]);
}
/** La forma del mapa per a l'optimitzador: columna i blocs. Si canvia, les decisions s'han de tornar a calcular. */
const formaDe = (m: MapData) => JSON.stringify([m.persones.filter((p) => p.col).map((p) => p.id).sort(), m.blocs.map((b) => b.id).sort()]);

/**
 * Recol·locació del mapa quan canvia l'arbre (3.3): mode incremental al worker, animació, i, si ha canviat la
 * columna o hi ha blocs nous, optimització completa en segon pla i decisions desades a Config per a tothom.
 */
function creaMapa(sessio: Sessio, visor: () => Visor, md: () => MapData, posaMd: (m: MapData) => void, decisions0: Decisions, avis: (t: string, op?: string, error?: boolean) => void) {
  const motor = new MotorMapa(new URL('./worker.js', document.baseURI));
  let decisions = decisions0;
  let firma = firmaDe(sessio.arbreMapa());
  let ancora: string | undefined;
  let n = 0;
  let optT = 0;
  const indicador = creaIndicador();

  async function recolloca(reoptimitzar = true, arbre = sessio.arbreMapa()): Promise<void> {
    const k = ++n;
    const t00 = performance.now();
    const { t, fixades } = arbre;
    const a = ancora ?? visor().seleccionada() ?? undefined;
    const ind = setTimeout(() => indicador.mostra('mapa', 'Recol·locant el mapa…'), 250);
    const t0 = performance.now();
    try {
      const res = await motor.incremental(t, decisions, visor().disposicio(), fixades, reoptimitzar);
      if (k !== n) return;
      const t1 = performance.now();
      const forma = formaDe(md());
      decisions = res.decisions;
      posaMd(res.md);
      visor().substitueix(res.md, { ancora: a });
      const temps = { ...res.ms, preparar: Math.round(t0 - t00), worker: Math.round(t1 - t0), pintar: Math.round(performance.now() - t1), mur: Math.round(performance.now() - t00) };
      console.info('Arbre: mapa incremental (ms)', temps);
      (window as unknown as { __TEMPS_INC__: unknown[] }).__TEMPS_INC__ = [...((window as unknown as { __TEMPS_INC__?: unknown[] }).__TEMPS_INC__ ?? []), temps];
      res.plegats.then((pl) => k === n && visor().posaPlegats(pl));
      if (sessio.editor && formaDe(res.md) !== forma) programaOptimitzacio();
    } catch (e) {
      console.error(e);
      if (k === n) avis('No s’ha pogut recol·locar el mapa. Recarrega la pàgina per veure’l al dia.', undefined, true);
    } finally {
      clearTimeout(ind);
      if (k === n) indicador.amaga('mapa');
    }
  }

  function programaOptimitzacio() {
    clearTimeout(optT);
    motor.aturaOptimitzacio();
    optT = window.setTimeout(optimitza, 1500);
  }
  async function optimitza() {
    const f0 = firma;
    const { t, fixades } = sessio.arbreMapa();
    indicador.mostra('opt', 'Reordenant el mapa per als altres aparells…');
    try {
      const r = await motor.optimitza(t, fixades);
      console.info(`Arbre: optimització completa ${r.ms} ms`);
      if (f0 !== firma) return; // l'arbre ha tornat a canviar: ja se'n farà una altra
      if (JSON.stringify(r.decisions) !== JSON.stringify(decisions)) {
        decisions = r.decisions;
        await recolloca(false);
      }
      try {
        localStorage.setItem(`arbre.decisions.${sessio.arbre}`, JSON.stringify(decisions));
      } catch {
        /* sense memòria */
      }
      await desaDecisions(f0);
    } catch (e) {
      if ((e as Error).message !== 'aturada') console.warn('Optimització:', e);
    } finally {
      if (!motor.optimitzant) indicador.amaga('opt');
    }
  }
  /** Desa les decisions a Config (si són diferents de les que hi ha), quan no s'estigui desant res més. */
  async function desaDecisions(f0: string) {
    const valor = decisionsPerDesar(decisions);
    for (let i = 0; i < 60 && sessio.desant; i++) await new Promise((ok) => setTimeout(ok, 500));
    if (f0 !== firma) return;
    if (valor === sessio.config(clauDecisions(sessio.arbre))) return void console.info('Arbre: les decisions del mapa no canvien');
    const r = await sessio.desa([{ tipus: 'desaDecisions', valor }]);
    if (!r.ok) console.warn('No s’han pogut desar les decisions del mapa:', r.missatge);
    else console.info(`Arbre: decisions del mapa desades a Config (${r.op})`);
  }

  return {
    /** La còpia local ha canviat: si el mapa és diferent, es recol·loca. */
    potCanviar() {
      const arbre = sessio.arbreMapa();
      const f = firmaDe(arbre);
      if (f === firma) return;
      firma = f;
      motor.aturaOptimitzacio();
      clearTimeout(optT);
      recolloca(true, arbre).finally(() => (ancora = undefined));
    },
    ancora(id: string) {
      ancora = id;
    },
  };
}

function creaIndicador() {
  const el = document.createElement('div');
  el.id = 'indicador';
  el.setAttribute('role', 'status');
  el.hidden = true;
  document.body.append(el);
  const actius = new Map<string, string>();
  const pinta = () => {
    el.hidden = !actius.size;
    el.textContent = [...actius.values()][actius.size - 1] ?? '';
  };
  return {
    mostra(k: string, text: string) {
      actius.set(k, text);
      pinta();
    },
    amaga(k: string) {
      actius.delete(k);
      pinta();
    },
  };
}

/** Avisos a baix de tot (eliminar, fixar, recuperar…), amb «Desfés» quan es pot. */
function creaAvisos(sessio: Sessio) {
  const el = document.createElement('div');
  el.id = 'avisos';
  el.className = 'overlay';
  el.setAttribute('role', 'status');
  el.hidden = true;
  document.body.append(el);
  let t = 0;
  function posa(text: string, op?: string, error = false) {
    clearTimeout(t);
    el.className = `overlay${error ? ' error' : ''}`;
    el.innerHTML = `<p>${esc(text)}</p>${op ? `<button data-op="${esc(op)}">Desfés</button>` : ''}<button class="sec" data-x>×</button>`;
    el.hidden = false;
    t = window.setTimeout(() => (el.hidden = true), op ? 15000 : 8000);
  }
  el.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.hasAttribute('data-x')) return void (el.hidden = true);
    const op = b.dataset.op;
    if (!op || sessio.desant) return;
    b.disabled = true;
    const r = await sessio.desfes(op);
    if (r.ok) posa('Desfet.', undefined);
    else posa(r.missatge, undefined, true);
  });
  return { posa };
}

/** Llista de persones eliminades (marca reversible), per recuperar-les desfent l'operació que les va eliminar. */
function creaEliminades(sessio: Sessio, avis: (t: string, op?: string, error?: boolean) => void, obre: (id: string) => void) {
  const el = document.createElement('div');
  el.id = 'eliminades';
  el.className = 'overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Persones eliminades');
  el.hidden = true;
  document.body.append(el);
  let boto: HTMLButtonElement | null = null;
  let detall: { id: string; op?: string; grup?: string[]; error?: string; carregant?: boolean } | null = null;
  const nom = (id: string) => {
    const p = sessio.tree.persones[id];
    return p ? [p.noms || '?', p.cognom1].filter(Boolean).join(' ') : (sessio.eliminades().find((e) => e.id === id)?.nom ?? id);
  };
  function pinta() {
    const ls = sessio.eliminades();
    if (boto) boto.textContent = `Eliminades${ls.length ? ` (${ls.length})` : ''}`;
    if (el.hidden) return;
    el.innerHTML =
      `<div class="cap"><h2>Persones eliminades</h2><button data-x aria-label="Tanca">×</button></div>` +
      (ls.length
        ? `<p class="nota">No s’ha esborrat res del full: recuperar una persona desfà l’operació que la va eliminar (i torna també les que es van eliminar amb ella).</p><ul>${ls
            .map((e) => {
              const d = detall?.id === e.id ? detall : null;
              const cos = !d
                ? `<button data-r="${esc(e.id)}">Recupera…</button>`
                : d.carregant
                  ? '<small>Buscant com es va eliminar…</small>'
                  : d.error
                    ? `<p class="estat error">${esc(d.error)}</p><button data-sola="${esc(e.id)}">Recupera només aquesta persona</button>`
                    : `<p>Es recuperaran: <b>${esc(d.grup!.map(nom).join(', '))}</b>.</p><button data-op="${esc(d.op!)}" class="principal">Recupera</button><button data-cancela>Cancel·la</button>`;
              return `<li><b>${esc(e.nom)}</b> <small>${esc(e.anys)}</small><div class="accions">${cos}</div></li>`;
            })
            .join('')}</ul>`
        : '<p class="nota">No hi ha cap persona eliminada.</p>');
  }
  el.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.hasAttribute('data-x')) return void (el.hidden = true);
    if (b.hasAttribute('data-cancela')) return ((detall = null), pinta());
    if (b.dataset.r) {
      const id = b.dataset.r;
      detall = { id, carregant: true };
      pinta();
      try {
        const h = await sessio.historial(id);
        const o = h.find((x) => !x.desfeta && !x.desfer && x.canvis.some((c) => c.entitat === 'persona' && c.id_entitat === id && c.camp === 'eliminada' && /^true$/i.test(c.valor_nou)));
        detall = o
          ? { id, op: o.op, grup: o.canvis.filter((c) => c.entitat === 'persona' && c.camp === 'eliminada').map((c) => c.id_entitat) }
          : { id, error: 'No trobo l’operació que la va eliminar (potser es va fer des del full).' };
      } catch (err) {
        detall = { id, error: err instanceof Error ? err.message : 'No s’ha pogut consultar l’historial.' };
      }
      return pinta();
    }
    if (sessio.desant) return;
    if (b.dataset.op || b.dataset.sola) {
      b.disabled = true;
      const id = detall?.id ?? b.dataset.sola!;
      const r = b.dataset.op ? await sessio.desfes(b.dataset.op) : await sessio.desa([{ tipus: 'recupera', entitat: 'persona', id }]);
      if (r.ok) {
        detall = null;
        el.hidden = true;
        avis(`${nom(id)} torna a ser a l’arbre.`, r.op);
        setTimeout(() => obre(id), 600);
      } else {
        detall = { id, error: r.missatge };
        pinta();
      }
    }
  });
  return {
    boto() {
      const ref = document.getElementById('plegatots');
      if (!ref || boto) return;
      boto = document.createElement('button');
      boto.className = 'boto';
      boto.id = 'boteliminades';
      boto.addEventListener('click', () => {
        el.hidden = !el.hidden;
        detall = null;
        pinta();
      });
      ref.after(boto);
      pinta();
    },
    refresca: pinta,
  };
}

function bandaDesfasat(usuaris: string[], recarrega: () => void) {
  document.getElementById('desfasat')?.remove();
  const b = document.createElement('div');
  b.id = 'desfasat';
  b.setAttribute('role', 'alert');
  const p = document.createElement('p');
  p.textContent = `${usuaris.length ? usuaris.join(' i ') : 'Algú'} ${usuaris.length > 1 ? 'han' : 'ha'} canviat el full mentre el tenies obert.`;
  const r = document.createElement('button');
  r.textContent = 'Recarrega';
  r.onclick = recarrega;
  const x = document.createElement('button');
  x.textContent = 'Ara no';
  x.className = 'sec';
  x.onclick = () => b.remove();
  b.append(p, r, x);
  document.body.append(b);
}

/** Implementació de proves (ENTORN = proves): una etiqueta fixa perquè no es confongui amb el full bo. */
function marcaProves(versio?: string) {
  document.title = `[PROVES] ${document.title}`;
  const b = document.createElement('div');
  b.textContent = 'PROVES';
  b.title = `Full de proves${versio ? ` · Codi.gs ${versio}` : ''}`;
  b.setAttribute('style', 'position:fixed;left:50%;top:0;transform:translateX(-50%);z-index:9999;background:#c0392b;color:#fff;font:600 12px/1 sans-serif;letter-spacing:.12em;padding:4px 12px;border-radius:0 0 6px 6px;pointer-events:none');
  document.body.append(b);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const codi = inp.value.trim();
  if (codi) entra(codi);
  else missatge('Escriu el codi.', true);
});

$('#surt').addEventListener('click', () => {
  guarda.set(CLAU_CODI, null);
  location.reload();
});

const desat = guarda.get(CLAU_CODI);
const torna = llegeixTornada();
if (torna) {
  inp.value = torna.codi;
  recorda.checked = desat === torna.codi;
  entra(torna.codi, torna);
} else if (desat) {
  inp.value = desat;
  recorda.checked = true;
  entra(desat);
} else inp.focus();
