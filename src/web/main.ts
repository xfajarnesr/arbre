// Visor publicat (GitHub Pages): pantalla d'entrada amb el codi, càrrega des de l'Apps Script i visor de la 0.5.
// Al repositori i a la compilació no hi ha cap dada: tot arriba de la web app amb el codi.
import { iniciaVisor } from '../viewer/main';
import type { MapData } from '../viz/mapData';
import type { Decisions } from '../layout/columnBlocks';
import { decisionsPerDesar, type Resposta } from './api';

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

async function entra(codi: string) {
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
    iniciaVisor(c.md, { fontCss: window.__FONTCSS__, titol: r.titol || `Família ${r.nom}` });
    if (r.entorn === 'proves') marcaProves(r.codiVersio);
  } catch (err) {
    ocupat(false);
    console.error(err);
    missatge(navigator.onLine === false ? 'No hi ha connexió a internet.' : "No s'ha pogut carregar l'arbre. Torna-ho a provar d'aquí a una estona.", true);
  }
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
if (desat) {
  inp.value = desat;
  recorda.checked = true;
  entra(desat);
} else inp.focus();
