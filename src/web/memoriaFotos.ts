// Memòria cau de les miniatures al navegador (3.4), a IndexedDB: la clau porta la versió de la miniatura
// («arbre/F12/versió»), de manera que un retall nou no fa servir mai la miniatura vella. Si IndexedDB no va
// (navegació privada d'alguns navegadors), tot funciona igual però es tornen a baixar a cada entrada.

const BD = 'arbre-fotos';
const MAGATZEM = 'miniatures';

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

const enMemoria = new Map<string, string>();

/** Les miniatures que ja hi són (clau → data URL). */
export async function llegeixMinis(claus: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const falten: string[] = [];
  for (const k of claus) {
    const v = enMemoria.get(k);
    if (v) out.set(k, v);
    else falten.push(k);
  }
  const db = await obre();
  if (!db || !falten.length) return out;
  await new Promise<void>((ok) => {
    try {
      const st = db.transaction(MAGATZEM, 'readonly').objectStore(MAGATZEM);
      let n = falten.length;
      for (const k of falten) {
        const r = st.get(k);
        r.onsuccess = () => {
          if (typeof r.result === 'string') (out.set(k, r.result), enMemoria.set(k, r.result));
          if (--n === 0) ok();
        };
        r.onerror = () => --n === 0 && ok();
      }
    } catch {
      ok();
    }
  });
  return out;
}

export async function desaMinis(m: Map<string, string>): Promise<void> {
  for (const [k, v] of m) enMemoria.set(k, v);
  const db = await obre();
  if (!db || !m.size) return;
  await new Promise<void>((ok) => {
    try {
      const tx = db.transaction(MAGATZEM, 'readwrite');
      const st = tx.objectStore(MAGATZEM);
      for (const [k, v] of m) st.put(v, k);
      tx.oncomplete = () => ok();
      tx.onerror = () => ok();
      tx.onabort = () => ok();
    } catch {
      ok();
    }
  });
}

/** Esborra les miniatures d'un arbre que ja no es fan servir (retalls antics, fotos eliminades). */
export async function poda(arbre: string, vives: Set<string>): Promise<void> {
  const db = await obre();
  if (!db) return;
  try {
    const st = db.transaction(MAGATZEM, 'readwrite').objectStore(MAGATZEM);
    const r = st.getAllKeys();
    r.onsuccess = () => {
      for (const k of r.result as string[]) if (k.startsWith(`${arbre}/`) && !vives.has(k)) st.delete(k);
    };
  } catch {
    /* res */
  }
}

/** Esborra totes les miniatures desades en aquest aparell («Surt», 3.5). */
export async function oblidaMinis(): Promise<void> {
  enMemoria.clear();
  const db = await obre();
  if (!db) return;
  await new Promise<void>((ok) => {
    try {
      const tx = db.transaction(MAGATZEM, 'readwrite');
      tx.objectStore(MAGATZEM).clear();
      tx.oncomplete = () => ok();
      tx.onerror = () => ok();
    } catch {
      ok();
    }
  });
}

/** Fotos grans: només a la memòria de la pestanya, les últimes que s'han vist. */
const grans = new Map<string, string>();
const MAX_GRANS = 24;
export function granDesada(id: string): string | undefined {
  const u = grans.get(id);
  if (u) (grans.delete(id), grans.set(id, u));
  return u;
}
export function desaGran(id: string, blob: Blob): string {
  const vell = grans.get(id);
  if (vell) URL.revokeObjectURL(vell);
  const u = URL.createObjectURL(blob);
  grans.delete(id);
  grans.set(id, u);
  while (grans.size > MAX_GRANS) {
    const [k, v] = grans.entries().next().value as [string, string];
    grans.delete(k);
    URL.revokeObjectURL(v);
  }
  return u;
}
/** Una foto acabada de pujar canvia d'id provisional al del servidor. */
export function reanomenaGran(de: string, a: string) {
  const u = grans.get(de);
  if (!u || de === a) return;
  grans.delete(de);
  grans.set(a, u);
}
