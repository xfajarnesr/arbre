// Fotos al visor (3.4): galeria a la fitxa, foto gran sota demanda, pantalla sencera, pujar (fitxers, arrossegar o
// càmera) amb retall de la cara, i miniatures al mapa carregades després del mapa amb memòria cau.
import { gedcomACa, parseDataCa } from '../edit/datesCa';
import { esc } from '../viz/theme';
import { clauMini, miniaturaDe, quinesFalten, type Foto } from './fotosModel';
import { ajustaRetall, blobDeBase64, miniatura, novaVersio, preparaFoto, retallDeText, retallText, type FotoPreparada, type Retall } from './imatge';
import { desaGran as desaGranG, desaMinis, granDesada as granDesadaG, llegeixMinis, poda, reanomenaGran as reanomenaGranG } from './memoriaFotos';
import type { Sessio } from './sessio';

export interface FotosUi {
  /** La galeria de la persona, per a la fitxa (buida si no n'hi ha i no es poden afegir). */
  html(persona: string): string;
  /** Escolta els clics, els fitxers triats i arrossegar fotos dins del contenidor de la fitxa. */
  enllaca(c: HTMLElement, persona: () => string): void;
  /** Primera càrrega de les miniatures (després del mapa). */
  carrega(): Promise<void>;
  /** La còpia local ha canviat (foto nova, retall, eliminada…). */
  refresca(): void;
  /** Miniatures en data URL per persona, per al pòster. */
  perPoster(): Promise<Map<string, string>>;
}

interface Opcions {
  /** Miniatures del mapa: persona → adreça. */
  posaMapa(m: Map<string, string>): void;
  /** Torna a pintar la fitxa oberta. */
  repinta(): void;
  avis(text: string, op?: string, error?: boolean): void;
  nomDe(id: string): string;
  /** 3.5: hi ha un visor per arbre obert; només el de l'arbre que es veu escolta els fitxers que s'hi deixen anar. */
  actiu?(): boolean;
}

/** Miniatures carregades: clau (arbre/id/versió) → data URL i adreça blob per al mapa. */
const minis = new Map<string, { src: string; url: string }>();
const urlDe = (src: string) => {
  const m = src.match(/^data:([^;]+);base64,(.*)$/);
  return m ? URL.createObjectURL(blobDeBase64(m[2], m[1])) : src;
};

export function creaFotos(sessio: Sessio, o: Opcions): FotosUi {
  const sel = new Map<string, number>();
  const grans = new Map<string, { carregant?: boolean; error?: string }>();
  let editantPeu: string | null = null;
  let eliminant: string | null = null;
  /** Fotos que s'estan pujant (persona → quantes), per a l'estat de la galeria. */
  const pujant = new Map<string, number>();
  let cua: Promise<unknown> = Promise.resolve();

  const mini = (f: Foto) => minis.get(clauMini(sessio.arbre, f));
  // Les fotos grans es guarden per arbre: dos arbres poden tenir una foto «F1» (3.5).
  const granDesada = (id: string) => granDesadaG(`${sessio.arbre}/${id}`);
  const desaGran = (id: string, b: Blob) => desaGranG(`${sessio.arbre}/${id}`, b);
  const reanomenaGran = (de: string, a: string) => reanomenaGranG(`${sessio.arbre}/${de}`, `${sessio.arbre}/${a}`);
  /** Es poden afegir o canviar fotos d'aquesta persona aquí (3.5: no si és còpia d'una fitxa d'un altre arbre). */
  const pot = (persona: string) => sessio.editor && sessio.dadesEditables(persona);

  // ── Miniatures (mapa i galeria) ─────────────────────────────────────────
  let feina: Promise<void> = Promise.resolve();
  /** Porta a memòria les miniatures que falten: còpia local, IndexedDB i, al final, l'Apps Script. */
  function assegura(): Promise<void> {
    feina = feina.then(async () => {
      if (!sessio.ambFotos) return;
      const t0 = performance.now();
      const totes = [...sessio.fotos().values()].flat();
      // les pujades o retallades en aquesta sessió ja són a la còpia local
      const locals = sessio.minisLocals();
      for (const f of totes) {
        const k = clauMini(sessio.arbre, f);
        if (minis.has(k)) continue;
        const local = locals.get(f.id);
        if (local) minis.set(k, { src: local, url: urlDe(local) });
      }
      const sense = totes.filter((f) => !mini(f));
      const deCau = await llegeixMinis(sense.map((f) => clauMini(sessio.arbre, f)));
      for (const [k, src] of deCau) minis.set(k, { src, url: urlDe(src) });
      const t1 = performance.now();
      let bytes = 0, baixades = 0;
      // Les peticions van alhora (cadascuna té un cost fix a l'Apps Script).
      const respostes = await Promise.all(quinesFalten(totes, (f) => !!mini(f)).map((ids) => sessio.miniatures(ids ?? undefined)));
      for (const r of respostes) {
        const noves = new Map<string, string>();
        for (const f of totes) {
          const m = r?.[f.id];
          if (!m || m.v !== f.mini_v) continue;
          const k = clauMini(sessio.arbre, f);
          minis.set(k, { src: m.src, url: urlDe(m.src) });
          noves.set(k, m.src);
          bytes += m.src.length;
          baixades++;
        }
        desaMinis(noves);
      }
      const t2 = performance.now();
      pintaMapa();
      const temps = { inici: Math.round(t0), fotos: totes.length, deCau: deCau.size, baixades, kB: Math.round(bytes / 1024), cau: Math.round(t1 - t0), xarxa: Math.round(t2 - t1), pintar: Math.round(performance.now() - t2) };
      if (totes.length) console.info('Arbre: miniatures (ms)', temps);
      (window as unknown as { __TEMPS_FOTOS__?: unknown[] }).__TEMPS_FOTOS__ = [...((window as unknown as { __TEMPS_FOTOS__?: unknown[] }).__TEMPS_FOTOS__ ?? []), temps];
      if (baixades) poda(sessio.arbre, new Set(totes.map((f) => clauMini(sessio.arbre, f))));
      if (document.querySelector('.galeria')) o.repinta();
    });
    feina = feina.catch((e) => console.warn('Miniatures:', e));
    return feina;
  }
  function pintaMapa() {
    const m = new Map<string, string>();
    for (const [p, fs] of sessio.fotos()) {
      const f = miniaturaDe(fs);
      const x = f && mini(f);
      if (x) m.set(p, x.url);
    }
    o.posaMapa(m);
  }

  // ── Foto gran ───────────────────────────────────────────────────────────
  async function carregaGran(id: string) {
    if (granDesada(id) || grans.get(id)?.carregant) return;
    grans.set(id, { carregant: true });
    try {
      const r = await sessio.foto(id);
      desaGran(id, blobDeBase64(r.dades, r.mime));
      grans.delete(id);
    } catch (e) {
      grans.set(id, { error: e instanceof Error && !/fetch|HTTP|network/i.test(e.message) ? e.message : 'No s’ha pogut carregar la foto (connexió).' });
    }
    o.repinta();
  }

  // ── Galeria ─────────────────────────────────────────────────────────────
  const tactil = () => matchMedia('(pointer: coarse)').matches;
  function botonsAfegir(persona: string, fs: Foto[]) {
    const d = sessio.desant ? ' aria-disabled="true"' : '';
    return (
      `<div class="accions afegirfotos"><label class="boto"${d}><input type="file" accept="image/*" multiple data-fitxers hidden>${fs.length ? 'Afegeix fotos' : 'Afegeix una foto'}</label>` +
      (tactil() ? `<label class="boto"${d}><input type="file" accept="image/*" capture="environment" data-fitxers hidden>Fes una foto</label>` : '') +
      `</div>` +
      (!fs.length && !tactil() ? `<p class="nota">També pots arrossegar fotos a aquest panell.</p>` : '') +
      (pujant.get(persona) ? `<p class="estat desant">Pujant ${pujant.get(persona)! > 1 ? `${pujant.get(persona)} fotos` : 'la foto'}…</p>` : '')
    );
  }

  function html(persona: string): string {
    if (!sessio.ambFotos) return '';
    const fs = sessio.fotosDe(persona);
    if (!fs.length) return pot(persona) ? `<section class="galeria buida"><h3>Fotos</h3>${botonsAfegir(persona, fs)}</section>` : '';
    const i = Math.min(sel.get(persona) ?? 0, fs.length - 1);
    const f = fs[i];
    const g = granDesada(f.id);
    const estat = grans.get(f.id);
    if (!g && !estat) queueMicrotask(() => carregaGran(f.id));
    const m = mini(f);
    const img = g
      ? `<img src="${esc(g)}" alt="${esc(f.peu || `Foto de ${o.nomDe(persona)}`)}">`
      : m
        ? `<img src="${esc(m.url)}" alt="" class="borrosa">`
        : '<div class="buit"></div>';
    const peu = [f.peu, f.data ? gedcomACa(f.data) : ''].filter(Boolean).map(esc).join(' · ');
    const qui = f.pujadaPer ? `Pujada per ${esc(f.pujadaPer)}${f.pujadaEl ? ` el ${esc(new Date(f.pujadaEl).toLocaleDateString('ca'))}` : ''}` : '';
    let h =
      `<section class="galeria"><figure><button class="gran" data-f="obre" aria-label="Mostra la foto a pantalla sencera">${img}` +
      (estat?.carregant || (!g && !estat?.error) ? '<span class="carrega" aria-hidden="true"></span>' : '') +
      `</button>${estat?.error ? `<p class="estat error">${esc(estat.error)} <button data-f="reprova">Torna-ho a provar</button></p>` : ''}` +
      `<figcaption>${peu ? `<span>${peu}</span>` : ''}${qui || (f.principal && fs.length > 1) ? `<small>${[f.principal && fs.length > 1 ? 'Principal' : '', qui].filter(Boolean).join(' · ')}</small>` : ''}</figcaption></figure>`;
    if (fs.length > 1)
      h += `<div class="tira" role="list">${fs
        .map((x, k) => {
          const mm = mini(x);
          return `<button role="listitem" data-f="tria" data-i="${k}" class="${k === i ? 'sel' : ''}" aria-label="Foto ${k + 1} de ${fs.length}${x.peu ? `: ${esc(x.peu)}` : ''}">${mm ? `<img src="${esc(mm.url)}" alt="">` : `<span>${k + 1}</span>`}</button>`;
        })
        .join('')}</div>`;
    if (pot(persona)) {
      const d = sessio.desant ? ' disabled' : '';
      if (eliminant === f.id)
        h += `<div class="elimina" role="alertdialog"><p>Treure aquesta foto de ${esc(o.nomDe(persona))}? No s’esborra de Drive: es pot desfer.</p><div class="accions"><button data-f="confirmaelimina" class="perill"${d}>Treu-la</button><button data-f="cancela">Cancel·la</button></div></div>`;
      else if (editantPeu === f.id)
        h += `<form class="edita peufoto" data-f-form novalidate><label class="camp"><span>Peu de foto</span><input data-fp="peu" value="${esc(f.peu)}" autocomplete="off" placeholder="Qui hi surt, on, què celebren…"></label>` +
          `<label class="camp"><span>Data</span><input data-fp="data" value="${esc(f.data ? gedcomACa(f.data) : '')}" autocomplete="off" placeholder="p. ex. estiu de 1958, cap a 1960"></label><p class="interp" data-fi="data"></p>` +
          `<div class="accions"><button type="submit" class="principal"${d}>Desa</button><button type="button" data-f="cancela">Cancel·la</button></div></form>`;
      else
        h += `<div class="accions fotoaccions">${!f.principal && fs.length > 1 ? `<button data-f="principal"${d}>Fes-la principal</button>` : ''}<button data-f="retalla"${d}>Retalla la cara</button><button data-f="peu"${d}>Peu i data</button><button data-f="elimina" class="perill"${d}>Treu</button></div>`;
      h += botonsAfegir(persona, fs);
    }
    return h + '</section>';
  }

  async function desa(ops: Parameters<Sessio['desa']>[0], persona: string, que: string) {
    const r = await (cua = cua.then(() => sessio.desa(ops)).catch(() => ({ ok: false as const, motiu: 'altre' as const, missatge: 'Error inesperat.' })));
    const res = r as Awaited<ReturnType<Sessio['desa']>>;
    if (res.ok) o.avis(que, res.op || undefined);
    else o.avis(res.missatge, undefined, true);
    void persona;
    o.repinta();
    return res;
  }

  function enllaca(c: HTMLElement, persona: () => string) {
    c.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-f]');
      if (!b || !c.contains(b)) return;
      const p = persona();
      const fs = sessio.fotosDe(p);
      const i = Math.min(sel.get(p) ?? 0, Math.max(0, fs.length - 1));
      const f = fs[i];
      const d = b.dataset.f;
      if (d === 'tria') ((sel.set(p, Number(b.dataset.i)), (editantPeu = eliminant = null)), o.repinta());
      else if (d === 'obre' && f) pantallaSencera(p, i);
      else if (d === 'reprova' && f) (grans.delete(f.id), carregaGran(f.id), o.repinta());
      else if (d === 'cancela') ((editantPeu = eliminant = null), o.repinta());
      else if (!pot(p) || !f || f.forana || sessio.desant) return;
      else if (d === 'principal') desa([{ tipus: 'editaFoto', id: f.id, camps: { principal: true } }], p, 'Aquesta és ara la foto principal (la del mapa).');
      else if (d === 'peu') ((editantPeu = f.id), o.repinta(), c.querySelector<HTMLInputElement>('[data-fp=peu]')?.focus());
      else if (d === 'elimina') ((eliminant = f.id), o.repinta());
      else if (d === 'confirmaelimina') {
        eliminant = null;
        sel.set(p, Math.max(0, i - 1));
        desa([{ tipus: 'elimina', entitat: 'foto', id: f.id }], p, 'Foto treta. Es pot desfer.');
      } else if (d === 'retalla') retallaExistent(p, f);
    });
    c.addEventListener('input', (ev) => {
      const i = ev.target as HTMLInputElement;
      if (i.dataset.fp === 'data') interpreta(i, c.querySelector('[data-fi=data]'));
    });
    c.addEventListener('submit', (ev) => {
      const form = (ev.target as HTMLElement).closest('[data-f-form]');
      if (!form) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      const p = persona();
      const f = sessio.fotosDe(p).find((x) => x.id === editantPeu);
      if (!f) return;
      const peu = form.querySelector<HTMLInputElement>('[data-fp=peu]')!.value.trim();
      const dt = parseDataCa(form.querySelector<HTMLInputElement>('[data-fp=data]')!.value);
      if (!dt.ok) return interpreta(form.querySelector('[data-fp=data]')!, form.querySelector('[data-fi=data]'));
      editantPeu = null;
      const camps: Record<string, string> = {};
      if (peu !== f.peu) camps.peu = peu;
      if (dt.gedcom !== f.data) camps.data = dt.gedcom;
      if (!Object.keys(camps).length) return o.repinta();
      desa([{ tipus: 'editaFoto', id: f.id, camps }], p, 'Peu de foto desat.');
    }, true);
    c.addEventListener('change', (ev) => {
      const i = ev.target as HTMLInputElement;
      if (!i.hasAttribute('data-fitxers') || !i.files?.length) return;
      const fitxers = [...i.files];
      i.value = '';
      afegeix(persona(), fitxers);
    });
  }
  function interpreta(inp: HTMLInputElement, on: Element | null) {
    if (!on) return;
    const r = parseDataCa(inp.value);
    on.classList.toggle('error', !r.ok);
    on.innerHTML = !inp.value.trim() ? '' : r.ok ? `Entès: <b>${esc(r.text)}</b>` : esc(r.error);
  }

  // Arrossegar fotos al panell (editor amb una persona oberta).
  const panell = document.getElementById('panel');
  panell?.addEventListener('dragover', (ev) => {
    if ((o.actiu && !o.actiu()) || !pot(actual()) || !sessio.ambFotos || !ev.dataTransfer?.types.includes('Files') || !document.querySelector('.galeria')) return;
    ev.preventDefault();
    panell.classList.add('deixafoto');
  });
  panell?.addEventListener('dragleave', (ev) => {
    if (!panell.contains(ev.relatedTarget as Node)) panell.classList.remove('deixafoto');
  });
  panell?.addEventListener('drop', (ev) => {
    if (o.actiu && !o.actiu()) return;
    panell.classList.remove('deixafoto');
    const g = document.querySelector<HTMLElement>('.galeria');
    const fitxers = [...(ev.dataTransfer?.files ?? [])].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    if (!g || !fitxers.length || !pot(actual())) return;
    ev.preventDefault();
    const p = document.querySelector<HTMLElement>('#panelcos .fitxa') ? actual() : '';
    if (p) afegeix(p, fitxers);
  });
  let actual = () => '';

  // ── Pujar ───────────────────────────────────────────────────────────────
  async function afegeix(persona: string, fitxers: File[]) {
    for (let k = 0; k < fitxers.length; k++) {
      let prep: FotoPreparada;
      try {
        prep = await preparaFoto(fitxers[k]);
      } catch (e) {
        o.avis(e instanceof Error ? e.message : 'No s’ha pogut obrir la foto.', undefined, true);
        continue;
      }
      const primera = !sessio.fotosDe(persona).length && !pujant.get(persona);
      const r = await dialeg({ titol: `Foto nova de ${o.nomDe(persona)}${fitxers.length > 1 ? ` (${k + 1} de ${fitxers.length})` : ''}`, imatge: prep.canvas, retall: prep.retall, cara: prep.cara, dades: true, principal: primera, mes: k < fitxers.length - 1 });
      if (r === 'atura') break;
      if (!r) continue;
      const mi = miniatura(prep.canvas, r.retall);
      const id = sessio.properIdFoto();
      desaGran(id, prep.blob);
      pujant.set(persona, (pujant.get(persona) ?? 0) + 1);
      sel.set(persona, 0);
      o.repinta();
      desa(
        [{ tipus: 'pujaFoto', nou: 'f', persona, imatge: prep.base64, miniatura: mi, mini_v: novaVersio(), retall: retallText(r.retall), amplada: prep.amplada, alcada: prep.alcada, peu: r.peu || undefined, data: r.data || undefined, principal: r.principal, nom: prep.nom }],
        persona,
        'Foto desada.',
      ).then((res) => {
        pujant.set(persona, (pujant.get(persona) ?? 1) - 1);
        if (res.ok && res.ids?.f) reanomenaGran(id, res.ids.f);
        // la foto nova surt primer si és la principal; si no, al final
        const fs = sessio.fotosDe(persona);
        const on = fs.findIndex((x) => x.id === (res.ok ? res.ids?.f : ''));
        if (on >= 0) sel.set(persona, on);
        o.repinta();
      });
    }
  }

  async function retallaExistent(persona: string, f: Foto) {
    let url = granDesada(f.id);
    if (!url) {
      o.avis('Carregant la foto…');
      await carregaGran(f.id);
      url = granDesada(f.id);
      if (!url) return o.avis('No s’ha pogut carregar la foto per retallar-la.', undefined, true);
    }
    const img = new Image();
    img.src = url;
    await img.decode();
    const r = await dialeg({ titol: `Retalla la cara · ${o.nomDe(persona)}`, imatge: img, retall: retallDeText(f.retall, img.naturalWidth, img.naturalHeight), cara: false, dades: false });
    if (!r || r === 'atura') return;
    desa([{ tipus: 'editaFoto', id: f.id, camps: { miniatura: miniatura(img, r.retall), mini_v: novaVersio(), retall: retallText(r.retall) } }], persona, 'Miniatura retallada de nou.');
  }

  /** Diàleg de retall (i, per a una foto nova, peu, data i principal). */
  function dialeg(d: { titol: string; imatge: HTMLCanvasElement | HTMLImageElement; retall: Retall; cara: boolean; dades: boolean; principal?: boolean; mes?: boolean }): Promise<{ retall: Retall; peu: string; data: string; principal: boolean } | null | 'atura'> {
    return new Promise((acaba) => {
      const W = 'naturalWidth' in d.imatge ? d.imatge.naturalWidth : d.imatge.width;
      const H = 'naturalHeight' in d.imatge ? d.imatge.naturalHeight : d.imatge.height;
      let r = ajustaRetall(d.retall, W, H);
      const el = document.createElement('div');
      el.id = 'pujafoto';
      el.className = 'overlay';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', d.titol);
      const src = d.imatge instanceof HTMLCanvasElement ? d.imatge.toDataURL('image/jpeg', 0.8) : d.imatge.src;
      el.innerHTML =
        `<div class="caixa"><div class="cap"><h2>${esc(d.titol)}</h2><button data-x aria-label="Tanca">×</button></div>` +
        `<div class="cos"><div class="retall"><div class="marc"><img src="${esc(src)}" alt="" draggable="false"><div class="quadre" tabindex="0" aria-label="Quadrat de la miniatura: arrossega’l, o mou-lo amb les fletxes"></div></div>` +
        `<label class="camp mida"><span>Mida del quadrat</span><input type="range" min="8" max="100" value="${Math.round(r.c * 100)}" data-mida></label>` +
        `<p class="nota">${d.cara ? 'He trobat una cara i hi he posat el quadrat. ' : ''}La miniatura és el que queda dins del quadrat: posa-hi la cara.</p></div>` +
        `<div class="costat"><div class="previa"><canvas width="96" height="96"></canvas><small>Al mapa</small></div>` +
        (d.dades
          ? `<label class="camp"><span>Peu de foto</span><input data-c="peu" autocomplete="off" placeholder="Qui hi surt, on, què celebren…"></label>` +
            `<label class="camp"><span>Data</span><input data-c="data" autocomplete="off" placeholder="p. ex. cap a 1960"></label><p class="interp" data-ci="data"></p>` +
            `<label class="marca"><input type="checkbox" data-c="principal"${d.principal ? ' checked' : ''}> Foto principal (la del mapa)</label>`
          : '') +
        `<div class="accions"><button data-ok class="principal">${d.dades ? 'Puja-la' : 'Desa el retall'}</button>${d.mes ? '<button data-salta>Salta aquesta</button>' : ''}<button data-cancela>${d.mes ? 'Atura' : 'Cancel·la'}</button></div></div></div></div>`;
      document.body.append(el);
      const marc = el.querySelector<HTMLElement>('.marc')!;
      const q = el.querySelector<HTMLElement>('.quadre')!;
      const prev = el.querySelector('canvas')!.getContext('2d')!;
      const mida = el.querySelector<HTMLInputElement>('[data-mida]')!;
      const m = Math.min(W, H);
      function pinta() {
        r = ajustaRetall(r, W, H);
        q.style.left = `${r.x * 100}%`;
        q.style.top = `${r.y * 100}%`;
        q.style.width = `${((r.c * m) / W) * 100}%`;
        q.style.height = `${((r.c * m) / H) * 100}%`;
        mida.value = String(Math.round(r.c * 100));
        prev.imageSmoothingQuality = 'high';
        prev.drawImage(d.imatge, r.x * W, r.y * H, r.c * m, r.c * m, 0, 0, 96, 96);
      }
      pinta();
      let arr: { x: number; y: number; r: Retall; id: number } | null = null;
      q.addEventListener('pointerdown', (e) => {
        arr = { x: e.clientX, y: e.clientY, r: { ...r }, id: e.pointerId };
        q.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      q.addEventListener('pointermove', (e) => {
        if (!arr || e.pointerId !== arr.id) return;
        const b = marc.getBoundingClientRect();
        r = { ...arr.r, x: arr.r.x + (e.clientX - arr.x) / b.width, y: arr.r.y + (e.clientY - arr.y) / b.height };
        pinta();
      });
      const solta = () => (arr = null);
      q.addEventListener('pointerup', solta);
      q.addEventListener('pointercancel', solta);
      // tocar fora del quadrat el porta allà
      marc.addEventListener('pointerdown', (e) => {
        if (e.target === q) return;
        const b = marc.getBoundingClientRect();
        const cw = (r.c * m) / W, ch = (r.c * m) / H;
        r = { ...r, x: (e.clientX - b.left) / b.width - cw / 2, y: (e.clientY - b.top) / b.height - ch / 2 };
        pinta();
      });
      mida.addEventListener('input', () => {
        const cx = r.x + (r.c * m) / W / 2, cy = r.y + (r.c * m) / H / 2;
        const c = Number(mida.value) / 100;
        r = { c, x: cx - (c * m) / W / 2, y: cy - (c * m) / H / 2 };
        pinta();
      });
      q.addEventListener('keydown', (e) => {
        const pas = e.shiftKey ? 0.05 : 0.01;
        const dx = e.key === 'ArrowLeft' ? -pas : e.key === 'ArrowRight' ? pas : 0, dy = e.key === 'ArrowUp' ? -pas : e.key === 'ArrowDown' ? pas : 0;
        if (!dx && !dy) return;
        e.preventDefault();
        r = { ...r, x: r.x + dx, y: r.y + dy };
        pinta();
      });
      const dataInp = el.querySelector<HTMLInputElement>('[data-c=data]');
      dataInp?.addEventListener('input', () => interpreta(dataInp, el.querySelector('[data-ci=data]')));
      const tanca = (v: Parameters<typeof acaba>[0]) => {
        el.remove();
        removeEventListener('keydown', esc_);
        acaba(v);
      };
      const esc_ = (e: KeyboardEvent) => e.key === 'Escape' && tanca(d.mes ? 'atura' : null);
      addEventListener('keydown', esc_);
      el.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest('button');
        if (!b) return;
        if (b.hasAttribute('data-x')) tanca(d.mes ? 'atura' : null);
        if (b.hasAttribute('data-cancela')) tanca(d.mes ? 'atura' : null);
        if (b.hasAttribute('data-salta')) tanca(null);
        if (b.hasAttribute('data-ok')) {
          const dt = parseDataCa(dataInp?.value ?? '');
          if (!dt.ok) return interpreta(dataInp!, el.querySelector('[data-ci=data]'));
          tanca({ retall: r, peu: el.querySelector<HTMLInputElement>('[data-c=peu]')?.value.trim() ?? '', data: dt.gedcom, principal: !!el.querySelector<HTMLInputElement>('[data-c=principal]')?.checked });
        }
      });
      (el.querySelector<HTMLElement>('[data-c=peu]') ?? el.querySelector<HTMLElement>('[data-ok]'))!.focus();
    });
  }

  // ── Pantalla sencera ────────────────────────────────────────────────────
  function pantallaSencera(persona: string, i0: number) {
    let i = i0;
    const el = document.createElement('div');
    el.id = 'visorfoto';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', `Fotos de ${o.nomDe(persona)}`);
    document.body.append(el);
    const pinta = () => {
      const fs = sessio.fotosDe(persona);
      if (!fs.length) return tanca();
      i = (i + fs.length) % fs.length;
      const f = fs[i];
      const g = granDesada(f.id);
      if (!g) carregaGran(f.id).then(() => el.isConnected && pinta());
      const m = mini(f);
      el.innerHTML =
        `<img src="${esc(g ?? m?.url ?? '')}" alt="${esc(f.peu)}"${g ? '' : ' class="borrosa"'}>` +
        `<p class="text">${esc([f.peu, f.data ? gedcomACa(f.data) : ''].filter(Boolean).join(' · ') || o.nomDe(persona))}${fs.length > 1 ? ` <small>${i + 1} / ${fs.length}</small>` : ''}</p>` +
        (fs.length > 1 ? '<button class="ant" aria-label="Anterior">‹</button><button class="seg" aria-label="Següent">›</button>' : '') +
        '<button class="tanca" aria-label="Tanca">×</button>';
    };
    const tanca = () => {
      el.remove();
      removeEventListener('keydown', tecla);
      sel.set(persona, i);
      o.repinta();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tanca();
      if (e.key === 'ArrowLeft') ((i -= 1), pinta());
      if (e.key === 'ArrowRight') ((i += 1), pinta());
    };
    addEventListener('keydown', tecla);
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('.ant')) ((i -= 1), pinta());
      else if (t.closest('.seg')) ((i += 1), pinta());
      else if (t.closest('.tanca') || t === el) tanca();
    });
    let x0: number | null = null;
    el.addEventListener('pointerdown', (e) => (x0 = e.clientX));
    el.addEventListener('pointerup', (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 60) ((i += dx < 0 ? 1 : -1), pinta());
    });
    pinta();
    el.querySelector<HTMLElement>('.tanca')?.focus();
  }

  return {
    html: (p) => ((actual = () => p), html(p)),
    enllaca,
    carrega: assegura,
    refresca() {
      pintaMapa();
      assegura();
    },
    async perPoster() {
      await feina;
      const out = new Map<string, string>();
      for (const [p, fs] of sessio.fotos()) {
        const f = miniaturaDe(fs);
        const x = f && mini(f);
        if (x) out.set(p, x.src);
      }
      return out;
    },
  };
}
