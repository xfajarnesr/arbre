// Visor publicat (GitHub Pages): pantalla d'entrada amb el codi, càrrega des de l'Apps Script i visor de la 0.5.
// Al repositori i a la compilació no hi ha cap dada: tot arriba de la web app amb el codi.
import { iniciaVisor, type Visor } from '../viewer/main';
import type { MapData } from '../viz/mapData';
import type { Decisions } from '../layout/columnBlocks';
import { dadesFitxa } from '../viz/mapData';
import { decisionsPerDesar, type RespostaOk, type Resposta } from './api';
import { creaFitxa, type Esborrany } from './fitxa';
import { Sessio, transportWeb } from './sessio';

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
    obreVisor(codi, r, c.md, torna);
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

function obreVisor(codi: string, r: RespostaOk, md: MapData, torna?: Tornada) {
  let visor: Visor;
  let anteriors = new Map<string, string>();
  const sessio = new Sessio(r, codi, transportWeb(API, codi, r.arbre), {
    canvi() {
      const nous = fotos();
      const canviades = new Map(md.persones.filter((p) => !p.pr && sessio.tree.persones[p.id] && nous.get(p.id) !== anteriors.get(p.id)).map((p) => [p.id, dadesFitxa(sessio.tree.persones[p.id])]));
      anteriors = nous;
      visor.actualitza(canviades);
      fitxa.refresca();
    },
    desfasat: (usuaris) => bandaDesfasat(usuaris, recarrega),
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
  const fitxa = creaFitxa(sessio, (id) => visor.obre(id), nomDe, recarrega);
  anteriors = fotos();
  visor = iniciaVisor(md, { fontCss: window.__FONTCSS__, titol: r.titol || `Família ${r.nom}`, detall: fitxa });
  visor.llest.then(() => {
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
