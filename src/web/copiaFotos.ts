// Còpia de seguretat de les fotos (22/12): un ZIP amb totes les fotos de l'arbre, cada una amb el nom de la persona i
// l'any, i una llista (CSV) amb les dades de cada foto. Es fa al navegador, baixant-les d'una en una de l'Apps Script.
import { strToU8, zipSync } from 'fflate';
import { gedcomACa } from '../edit/datesCa';
import { parseDate } from '../import/common';
import type { Tree } from '../model/types';
import { llegeixQuan } from '../sheet/llistes';
import type { Foto } from './fotosModel';

/** Sense els caràcters que Windows no accepta en un nom de fitxer (ni punts o espais al final). */
const net = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');

export interface FotoCopia {
  foto: Foto;
  fitxer: string;
}

/** «Joan Vila Prat - 1955.jpg», «… - 12 anys.jpg», «… - cos sencer.jpg»; si se'n repeteix cap, «(2)». */
export function nomsFotos(t: Tree, fotos: Foto[]): FotoCopia[] {
  const vistos = new Set<string>();
  return fotos.map((foto) => {
    const p = t.persones[foto.persona];
    const qui = (p && net([p.noms, p.cognom1, p.cognom2].filter(Boolean).join(' '))) || `Sense nom ${foto.persona}`;
    const q = llegeixQuan(foto.quan, p?.naixement.year);
    const any = q?.any ?? parseDate(foto.data).year;
    const quan = any !== undefined ? `${q?.aprox ? 'c. ' : ''}${any}` : q?.edat !== undefined ? `${q.edat} ${q.edat === 1 ? 'any' : 'anys'}` : '';
    const base = [qui, quan, foto.tipus === 'cos' ? 'cos sencer' : ''].filter(Boolean).join(' - ');
    let fitxer = `${base}.jpg`;
    for (let n = 2; vistos.has(fitxer.toLowerCase()); n++) fitxer = `${base} (${n}).jpg`;
    vistos.add(fitxer.toLowerCase());
    return { foto, fitxer };
  });
}

/** La llista de les fotos. Amb «;» i marca d'ordre de bytes, perquè l'Excel en català l'obri bé. */
export function llistaFotos(t: Tree, fs: FotoCopia[]): string {
  const c = (x: string) => {
    const s = /^[=+\-@]/.test(x) ? `'${x}` : x;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const files = fs.map(({ foto: f, fitxer }) => {
    const p = t.persones[f.persona];
    return [fitxer, p ? [p.noms, p.cognom1, p.cognom2].filter(Boolean).join(' ') : '', f.persona, f.tipus === 'cos' ? 'cos sencer' : 'carnet', f.principal ? 'sí' : '', f.quan, f.data ? gedcomACa(f.data) : '', f.peu].map(c).join(';');
  });
  return `\ufeff${['Fitxer;Persona;Fitxa;Tipus;Principal;Edat o any;Data;Peu', ...files].join('\r\n')}\r\n`;
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), (x) => x.charCodeAt(0));

/** Baixa les fotos (tres alhora; cada una es torna a provar un cop) i en fa el ZIP. `falten`: les que no han arribat. */
export async function zipFotos(t: Tree, fotos: Foto[], baixa: (id: string) => Promise<{ dades: string }>, avanc: (fetes: number, totes: number) => void): Promise<{ zip: Uint8Array; falten: FotoCopia[] }> {
  const totes = nomsFotos(t, fotos);
  const dins: Record<string, Uint8Array> = {};
  const falten: FotoCopia[] = [];
  let k = 0, fetes = 0;
  avanc(0, totes.length);
  await Promise.all(
    [0, 1, 2].map(async () => {
      while (k < totes.length) {
        const x = totes[k++];
        const prova = async () => bytes((await baixa(x.foto.id)).dades);
        try {
          dins[x.fitxer] = await prova().catch(prova);
        } catch {
          falten.push(x);
        }
        avanc(++fetes, totes.length);
      }
    }),
  );
  dins['Llista de les fotos.csv'] = strToU8(llistaFotos(t, totes.filter((x) => dins[x.fitxer])));
  return { zip: zipSync(dins, { level: 0 }), falten };
}
