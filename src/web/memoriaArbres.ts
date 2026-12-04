// Memòria de l'aparell per arbre (3.5): l'última resposta de l'Apps Script de cada arbre, amb la seva revisió, a
// IndexedDB. En entrar, el mapa surt d'aquí a l'instant i després es mira (consulta lleugera de revisió) si el full
// ha canviat; només llavors es torna a baixar. Només per als codis recordats en aquest aparell; «Surt» ho esborra.
// La clau porta un resum (SHA-256) del codi, mai el codi.
import type { RespostaOk } from './api';

const BD = 'arbre-dades';
const MAGATZEM = 'respostes';

let bd: Promise<IDBDatabase | null> | null = null;
function obre(): Promise<IDBDatabase | null> {
  return (bd ??= new Promise((ok) => {
    try {
      const r = indexedDB.open(BD, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(MAGATZEM);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
      r.onblocked = () => ok(null);
    } catch {
      ok(null);
    }
  }));
}

/** Clau d'un arbre: implementació, resum del codi i arbre. Sense `crypto.subtle` (adreça no segura), no hi ha memòria. */
export async function clauArbre(api: string, codi: string, arbre: string): Promise<string | null> {
  try {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`arbre|${codi}`));
    const hex = [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${api}|${hex}|${arbre}`;
  } catch {
    return null;
  }
}

export interface Desada {
  resposta: RespostaOk;
  /** Quan es va desar (ms). */
  desat: number;
}

export async function llegeixArbre(clau: string): Promise<Desada | null> {
  const db = await obre();
  if (!db) return null;
  return new Promise((ok) => {
    try {
      const r = db.transaction(MAGATZEM, 'readonly').objectStore(MAGATZEM).get(clau);
      r.onsuccess = () => ok(r.result && r.result.resposta?.ok ? (r.result as Desada) : null);
      r.onerror = () => ok(null);
    } catch {
      ok(null);
    }
  });
}

export async function desaArbre(clau: string, resposta: RespostaOk): Promise<void> {
  const db = await obre();
  if (!db) return;
  await new Promise<void>((ok) => {
    try {
      const tx = db.transaction(MAGATZEM, 'readwrite');
      tx.objectStore(MAGATZEM).put({ resposta, desat: Date.now() } satisfies Desada, clau);
      tx.oncomplete = () => ok();
      tx.onerror = () => ok();
      tx.onabort = () => ok();
    } catch {
      ok();
    }
  });
}

/** Esborra les respostes desades: totes, o les d'una implementació i un codi (`prefix`). */
export async function oblidaArbres(prefix = ''): Promise<void> {
  const db = await obre();
  if (!db) return;
  await new Promise<void>((ok) => {
    try {
      const tx = db.transaction(MAGATZEM, 'readwrite');
      const st = tx.objectStore(MAGATZEM);
      const r = st.getAllKeys();
      r.onsuccess = () => {
        for (const k of r.result as string[]) if (k.startsWith(prefix)) st.delete(k);
      };
      tx.oncomplete = () => ok();
      tx.onerror = () => ok();
    } catch {
      ok();
    }
  });
}
