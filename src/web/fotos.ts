// Fotos al visor (3.4, refet a la 4.5c i la 4.7): fins a 3 fotos de carnet i 3 de cos sencer per persona, cadascuna
// amb l'edat o l'any opcional; la principal (de carnet) surt a la fitxa i al mapa. Es desa només el requadre triat, ja retallat. Pantalla sencera, arrossegar al panell, i miniatures al mapa
// carregades després del mapa amb memòria cau.
import { gedcomACa, parseDataCa } from '../edit/datesCa';
import { esc } from '../viz/theme';
import { clauMini, miniaturaDe, ordreGaleria, perTipus, quinesFalten, type Foto } from './fotosModel';
import { MAX_FOTOS_TIPUS } from '../edit/protocol';
import { textQuan } from '../sheet/llistes';
import { ajustaRetall, blobDeBase64, midaRetall, miniatura, novaVersio, preparaFoto, retallaFoto, retallDeCara, retallPerDefecte, type FotoPreparada, type Retall } from './imatge';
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
  /** 4.8: les fotos d'una persona per a la fitxa gran (la gran si ja és aquí; si no, la miniatura, i es baixa la gran). */
  vistes(persona: string): VistaFoto[];
  /** 4.8: obre una foto a pantalla sencera. */
  mostra(persona: string, id: string): void;
  /** Enquadra i desa una foto nova (des de la fitxa gran). */
  afegeix(persona: string, fitxer: File, tipus: 'carnet' | 'cos'): Promise<void>;
}

export interface VistaFoto {
  id: string;
  tipus: 'carnet' | 'cos';
  principal: boolean;
  src?: string;
  /** Només hi ha la miniatura (es veu borrosa mentre arriba la gran). */
  borrosa: boolean;
  /** Peu, data i edat o any («1955 · ~23 anys»). */
  text: string;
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

/** 4.5c: dos tipus de foto per persona, ja retallades. `a` = amplada/alçada; `alt` = alçada màxima desada. 4.7: fins a 3 de cada. */
type Tipus = 'carnet' | 'cos';
const TIPUS: Record<Tipus, { nom: string; grup: string; afegeix: string; ajuda: string; nota: string; a: number; alt: number }> = {
  carnet: { nom: 'Foto de carnet', grup: 'De carnet', afegeix: 'Afegeix una foto de carnet', ajuda: 'La principal surt a la fitxa i al mapa.', nota: 'Enquadra la cara i les espatlles, com en una foto de carnet.', a: 3 / 4, alt: 1000 },
  cos: { nom: 'Cos sencer', grup: 'De cos sencer', afegeix: 'Afegeix una foto de cos sencer', ajuda: 'Opcional.', nota: 'Enquadra la persona sencera.', a: 2 / 3, alt: 1200 },
};
const TIPUS_ORDRE: Tipus[] = ['carnet', 'cos'];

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

  // ── Galeria (4.7): fins a 3 fotos de carnet i 3 de cos sencer; la principal (★) és la de la fitxa i el mapa ──
  const anyNaix = (persona: string) => sessio.tree.persones[persona]?.naixement.year;
  const textFoto = (persona: string, f: Foto) => [f.peu, f.data ? gedcomACa(f.data) : '', f.quan ? textQuan(f.quan, anyNaix(persona)) : ''].filter(Boolean).join(' · ');
  function afegidor(slot: Tipus) {
    const d = sessio.desant ? ' aria-disabled="true"' : '';
    return `<label class="boto afegeix"${d}><input type="file" accept="image/*" data-fitxers data-slot="${slot}" hidden>${TIPUS[slot].afegeix}</label>`;
  }
  function celaBuida(persona: string, slot: Tipus, n: number) {
    if (!pot(persona) || n >= MAX_FOTOS_TIPUS) return '';
    return `<div class="cela buida ${slot}">${afegidor(slot)}<small>${n ? `${n} de ${MAX_FOTOS_TIPUS}` : TIPUS[slot].ajuda}</small></div>`;
  }
  function cela(persona: string, f: Foto) {
    const slot = f.tipus;
    const t = TIPUS[slot];
    const g = granDesada(f.id);
    const estat = grans.get(f.id);
    if (!g && !estat) queueMicrotask(() => carregaGran(f.id));
    const m = mini(f);
    const img = g ? `<img src="${esc(g)}" alt="${esc(f.peu || `${t.nom} de ${o.nomDe(persona)}`)}">` : m ? `<img src="${esc(m.url)}" alt="" class="borrosa">` : '<span class="buit"></span>';
    const peu = esc(textFoto(persona, f));
    let h =
      `<figure class="cela ${slot}${f.principal ? ' principal' : ''}"><button class="gran" data-f="obre" data-id="${esc(f.id)}" aria-label="${t.nom}: mostra-la a pantalla sencera">${img}` +
      (estat?.carregant || (!g && !estat?.error) ? '<span class="carrega" aria-hidden="true"></span>' : '') +
      `</button><figcaption><small>${f.principal ? '★ Principal' : t.nom}</small>${peu ? `<span>${peu}</span>` : ''}</figcaption>` +
      (estat?.error ? `<p class="estat error">${esc(estat.error)} <button data-f="reprova" data-id="${esc(f.id)}">Torna-ho a provar</button></p>` : '');
    if (pot(persona) && !f.forana) {
      const d = sessio.desant ? ' disabled' : '';
      if (eliminant === f.id)
        h += `<div class="elimina" role="alertdialog"><p>Treure aquesta foto? Es pot desfer.</p><div class="accions"><button data-f="confirmaelimina" data-id="${esc(f.id)}" class="perill"${d}>Treu-la</button><button data-f="cancela">Cancel·la</button></div></div>`;
      else
        h += `<div class="accions fotoaccions"><button data-f="peu" data-id="${esc(f.id)}"${d}>Peu i edat</button>` +
          (slot === 'carnet' && !f.principal ? `<button data-f="principal" data-id="${esc(f.id)}"${d} title="La de la fitxa i el mapa">★ Principal</button>` : '') +
          `<button data-f="elimina" data-id="${esc(f.id)}" class="perill"${d}>Treu</button></div>`;
    }
    return h + '</figure>';
  }

  function html(persona: string): string {
    if (!sessio.ambFotos) return '';
    const fs = sessio.fotosDe(persona);
    if (!fs.length && !pot(persona)) return '';
    const t = perTipus(fs);
    let h = `<section class="galeria${fs.length ? '' : ' buida'}"><h3>Fotos</h3>`;
    for (const slot of TIPUS_ORDRE) {
      if (!t[slot].length && !pot(persona)) continue;
      h += `<div class="filafotos ${slot}"><h4>${TIPUS[slot].grup}${t[slot].length ? ` <small>${t[slot].length}</small>` : ''}</h4><div class="fotos3">${t[slot].map((f) => cela(persona, f)).join('')}${celaBuida(persona, slot, t[slot].length)}</div></div>`;
    }
    const ed = editantPeu ? fs.find((f) => f.id === editantPeu) : undefined;
    if (ed && pot(persona)) {
      const d = sessio.desant ? ' disabled' : '';
      h += `<form class="edita peufoto" data-f-form novalidate><label class="camp"><span>Peu de foto</span><input data-fp="peu" value="${esc(ed.peu)}" autocomplete="off" placeholder="On, quan, què celebren…"></label>` +
        `<label class="camp"><span>Edat o any</span><input data-fp="quan" value="${esc(ed.quan)}" autocomplete="off" placeholder="p. ex. 12 anys o 1955"></label><p class="interp" data-fi="quan"></p>` +
        `<label class="camp"><span>Data</span><input data-fp="data" value="${esc(ed.data ? gedcomACa(ed.data) : '')}" autocomplete="off" placeholder="p. ex. estiu de 1958, cap a 1960"></label><p class="interp" data-fi="data"></p>` +
        `<div class="accions"><button type="submit" class="principal"${d}>Desa</button><button type="button" data-f="cancela">Cancel·la</button></div></form>`;
    }
    if (pujant.get(persona)) h += `<p class="estat desant">Desant la foto…</p>`;
    if (pot(persona) && !fs.length && !tactil()) h += `<p class="nota">També pots arrossegar una foto a aquest panell.</p>`;
    return h + '</section>';
  }
  const tactil = () => matchMedia('(pointer: coarse)').matches;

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
      const f = fs.find((x) => x.id === b.dataset.id);
      const d = b.dataset.f;
      if (d === 'obre' && f) pantallaSencera(p, ordreGaleria(fs).indexOf(f));
      else if (d === 'reprova' && f) (grans.delete(f.id), carregaGran(f.id), o.repinta());
      else if (d === 'cancela') ((editantPeu = eliminant = null), o.repinta());
      else if (!pot(p) || !f || f.forana || sessio.desant) return;
      else if (d === 'peu') ((editantPeu = f.id), (eliminant = null), o.repinta(), c.querySelector<HTMLInputElement>('[data-fp=peu]')?.focus(), interpretaQuan(p, c.querySelector('[data-fp=quan]'), c.querySelector('[data-fi=quan]')));
      else if (d === 'principal') desa([{ tipus: 'editaFoto', id: f.id, camps: { principal: true } }], p, 'Foto principal canviada: és la de la fitxa i el mapa.');
      else if (d === 'elimina') ((eliminant = f.id), (editantPeu = null), o.repinta());
      else if (d === 'confirmaelimina') {
        eliminant = null;
        desa([{ tipus: 'elimina', entitat: 'foto', id: f.id }], p, 'Foto treta. Es pot desfer.');
      }
    });
    c.addEventListener('input', (ev) => {
      const i = ev.target as HTMLInputElement;
      if (i.dataset.fp === 'data') interpreta(i, c.querySelector('[data-fi=data]'));
      if (i.dataset.fp === 'quan') interpretaQuan(persona(), i, c.querySelector('[data-fi=quan]'));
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
      const quan = form.querySelector<HTMLInputElement>('[data-fp=quan]')!.value.trim();
      const dt = parseDataCa(form.querySelector<HTMLInputElement>('[data-fp=data]')!.value);
      if (!dt.ok) return interpreta(form.querySelector('[data-fp=data]')!, form.querySelector('[data-fi=data]'));
      editantPeu = null;
      const camps: Record<string, string> = {};
      if (peu !== f.peu) camps.peu = peu;
      if (quan !== f.quan) camps.quan = quan;
      if (dt.gedcom !== f.data) camps.data = dt.gedcom;
      if (!Object.keys(camps).length) return o.repinta();
      desa([{ tipus: 'editaFoto', id: f.id, camps }], p, 'Peu i edat de la foto desats.');
    }, true);
    c.addEventListener('change', (ev) => {
      const i = ev.target as HTMLInputElement;
      if (!i.hasAttribute('data-fitxers') || !i.files?.length) return;
      const fitxer = i.files[0];
      i.value = '';
      afegeix(persona(), fitxer, (i.dataset.slot as Tipus) ?? 'carnet');
    });
  }
  /** «Entès: 12 anys · ~1962» (amb l'any de naixement de la persona, si se sap). */
  function interpretaQuan(persona: string, inp: HTMLInputElement | null, on: Element | null) {
    if (!inp || !on) return;
    const v = inp.value.trim();
    on.innerHTML = v ? `Es veurà: <b>${esc(textQuan(v, anyNaix(persona)))}</b>` : '';
  }
  function interpreta(inp: HTMLInputElement, on: Element | null) {
    if (!on) return;
    const r = parseDataCa(inp.value);
    on.classList.toggle('error', !r.ok);
    on.innerHTML = !inp.value.trim() ? '' : r.ok ? `Entès: <b>${esc(r.text)}</b>` : esc(r.error);
  }

  // Arrossegar una foto al panell (editor amb una persona oberta): va al lloc lliure (primer, la de carnet).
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
    const fitxer = [...(ev.dataTransfer?.files ?? [])].find((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    if (!g || !fitxer || !pot(actual())) return;
    ev.preventDefault();
    const p = document.querySelector<HTMLElement>('#panelcos .fitxa') ? actual() : '';
    if (!p) return;
    const t = perTipus(sessio.fotosDe(p));
    const lliure = TIPUS_ORDRE.find((x) => t[x].length < MAX_FOTOS_TIPUS);
    if (!lliure) return o.avis(`Ja té ${MAX_FOTOS_TIPUS} fotos de carnet i ${MAX_FOTOS_TIPUS} de cos sencer: treu-ne una per afegir-ne una altra.`, undefined, true);
    afegeix(p, fitxer, lliure);
  });
  let actual = () => '';

  // ── Pujar ───────────────────────────────────────────────────────────────
  async function afegeix(persona: string, fitxer: File, slot: Tipus) {
    const t = TIPUS[slot];
    let prep: FotoPreparada;
    try {
      prep = await preparaFoto(fitxer);
    } catch (e) {
      return o.avis(e instanceof Error ? e.message : 'No s’ha pogut obrir la foto.', undefined, true);
    }
    const r0 = prep.cara && slot === 'carnet' ? retallDeCara(prep.retall, prep.amplada, prep.alcada, t.a) : retallPerDefecte(prep.amplada, prep.alcada, t.a);
    const ja = perTipus(sessio.fotosDe(persona))[slot];
    if (ja.length >= MAX_FOTOS_TIPUS) return o.avis(`Ja té ${MAX_FOTOS_TIPUS} fotos ${slot === 'carnet' ? 'de carnet' : 'de cos sencer'}: treu-ne una per afegir-ne una altra.`, undefined, true);
    const r = await dialeg({ titol: `${t.nom} de ${o.nomDe(persona)}`, slot, persona, imatge: prep.canvas, retall: r0, cara: prep.cara && slot === 'carnet', peu: '', data: '' });
    if (!r) return;
    const tall = await retallaFoto(prep.canvas, r.retall, t.a, t.alt);
    const mi = miniatura(tall.canvas, { x: 0, y: 0, c: 1 }, t.a);
    const id = sessio.properIdFoto();
    desaGran(id, tall.blob);
    pujant.set(persona, (pujant.get(persona) ?? 0) + 1);
    o.repinta();
    const ops: Parameters<Sessio['desa']>[0] = [
      {
        tipus: 'pujaFoto', nou: 'f', persona, imatge: tall.base64, miniatura: mi, mini_v: novaVersio(), retall: '0,0,1', amplada: tall.amplada, alcada: tall.alcada,
        peu: r.peu || undefined, data: r.data || undefined, quan: r.quan || undefined, format: slot,
        // la primera de carnet és la principal (la de la fitxa i el mapa); després es pot canviar amb «★ Principal»
        principal: slot === 'carnet' && !sessio.fotosDe(persona).some((x) => x.principal), nom: `${slot} ${prep.nom}`,
      },
    ];
    const res = await desa(ops, persona, `${t.nom} desada.`);
    pujant.set(persona, (pujant.get(persona) ?? 1) - 1);
    if (res.ok && res.ids?.f) reanomenaGran(id, res.ids.f);
    o.repinta();
  }

  /** Diàleg d'enquadrar (proporció fixa segons el tipus), amb peu i data. */
  function dialeg(d: { titol: string; slot: Tipus; persona: string; imatge: HTMLCanvasElement; retall: Retall; cara: boolean; peu: string; data: string }): Promise<{ retall: Retall; peu: string; data: string; quan: string } | null> {
    const A = TIPUS[d.slot].a;
    return new Promise((acaba) => {
      const W = d.imatge.width, H = d.imatge.height;
      let r = ajustaRetall(d.retall, W, H, A);
      const el = document.createElement('div');
      el.id = 'pujafoto';
      el.className = `overlay ${d.slot}`;
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', d.titol);
      const src = d.imatge.toDataURL('image/jpeg', 0.8);
      const pw = 120, ph = Math.round(pw / A);
      el.innerHTML =
        `<div class="caixa"><div class="cap"><h2>${esc(d.titol)}</h2><button data-x aria-label="Tanca">×</button></div>` +
        `<div class="cos"><div class="retall"><div class="marc"><img src="${esc(src)}" alt="" draggable="false"><div class="quadre" tabindex="0" aria-label="Requadre de la foto: arrossega’l, o mou-lo amb les fletxes"></div></div>` +
        `<label class="camp mida"><span>Mida del requadre</span><input type="range" min="8" max="100" value="${Math.round(r.c * 100)}" data-mida></label>` +
        `<p class="nota">${d.cara ? 'He trobat la cara i hi he posat el requadre. ' : ''}${TIPUS[d.slot].nota} Només es desa el que queda dins del requadre.</p></div>` +
        `<div class="costat"><div class="previa"><canvas width="${pw}" height="${ph}"></canvas><small>${d.slot === 'carnet' ? 'Així es veurà a la fitxa i al mapa' : 'Així es veurà a la fitxa'}</small></div>` +
        `<label class="camp"><span>Peu de foto</span><input data-c="peu" value="${esc(d.peu)}" autocomplete="off" placeholder="On, quan, què celebren…"></label>` +
        `<label class="camp"><span>Edat o any <small>(opcional)</small></span><input data-c="quan" autocomplete="off" placeholder="p. ex. 12 anys o 1955"></label><p class="interp" data-ci="quan"></p>` +
        `<label class="camp"><span>Data</span><input data-c="data" value="${esc(d.data ? gedcomACa(d.data) : '')}" autocomplete="off" placeholder="p. ex. cap a 1960"></label><p class="interp" data-ci="data"></p>` +
        `<div class="accions"><button data-ok class="principal">Desa-la</button><button data-cancela>Cancel·la</button></div></div></div></div>`;
      document.body.append(el);
      const marc = el.querySelector<HTMLElement>('.marc')!;
      const q = el.querySelector<HTMLElement>('.quadre')!;
      const prev = el.querySelector('canvas')!.getContext('2d')!;
      const mida = el.querySelector<HTMLInputElement>('[data-mida]')!;
      const mides = () => midaRetall(r, W, H, A);
      function pinta() {
        r = ajustaRetall(r, W, H, A);
        const { fw, fh } = mides();
        q.style.left = `${r.x * 100}%`;
        q.style.top = `${r.y * 100}%`;
        q.style.width = `${(fw / W) * 100}%`;
        q.style.height = `${(fh / H) * 100}%`;
        mida.value = String(Math.round(r.c * 100));
        prev.imageSmoothingQuality = 'high';
        prev.drawImage(d.imatge, r.x * W, r.y * H, fw, fh, 0, 0, pw, ph);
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
      // tocar fora del requadre el porta allà
      marc.addEventListener('pointerdown', (e) => {
        if (e.target === q) return;
        const b = marc.getBoundingClientRect();
        const { fw, fh } = mides();
        r = { ...r, x: (e.clientX - b.left) / b.width - fw / W / 2, y: (e.clientY - b.top) / b.height - fh / H / 2 };
        pinta();
      });
      mida.addEventListener('input', () => {
        const { fw, fh } = mides();
        const cx = r.x + fw / W / 2, cy = r.y + fh / H / 2;
        const n = midaRetall({ ...r, c: Number(mida.value) / 100 }, W, H, A);
        r = { c: Number(mida.value) / 100, x: cx - n.fw / W / 2, y: cy - n.fh / H / 2 };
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
      const dataInp = el.querySelector<HTMLInputElement>('[data-c=data]')!;
      dataInp.addEventListener('input', () => interpreta(dataInp, el.querySelector('[data-ci=data]')));
      const quanInp = el.querySelector<HTMLInputElement>('[data-c=quan]')!;
      quanInp.addEventListener('input', () => interpretaQuan(d.persona, quanInp, el.querySelector('[data-ci=quan]')));
      const tanca = (v: Parameters<typeof acaba>[0]) => {
        el.remove();
        removeEventListener('keydown', esc_);
        acaba(v);
      };
      const esc_ = (e: KeyboardEvent) => e.key === 'Escape' && tanca(null);
      addEventListener('keydown', esc_);
      el.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest('button');
        if (!b) return;
        if (b.hasAttribute('data-x') || b.hasAttribute('data-cancela')) tanca(null);
        if (b.hasAttribute('data-ok')) {
          const dt = parseDataCa(dataInp.value);
          if (!dt.ok) return interpreta(dataInp, el.querySelector('[data-ci=data]'));
          tanca({ retall: r, peu: el.querySelector<HTMLInputElement>('[data-c=peu]')!.value.trim(), data: dt.gedcom, quan: quanInp.value.trim() });
        }
      });
      el.querySelector<HTMLElement>('[data-ok]')!.focus();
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
      const fs = ordreGaleria(sessio.fotosDe(persona));
      if (!fs.length) return tanca();
      i = (i + fs.length) % fs.length;
      const f = fs[i];
      const g = granDesada(f.id);
      if (!g) carregaGran(f.id).then(() => el.isConnected && pinta());
      const m = mini(f);
      el.innerHTML =
        `<img src="${esc(g ?? m?.url ?? '')}" alt="${esc(f.peu)}"${g ? '' : ' class="borrosa"'}>` +
        `<p class="text">${esc(textFoto(persona, f) || o.nomDe(persona))} <small>${f.principal ? '★ ' : ''}${TIPUS[f.tipus].nom}${fs.length > 1 ? ` · ${i + 1} / ${fs.length}` : ''}</small></p>` +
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
    vistes(persona) {
      if (!sessio.ambFotos) return [];
      return ordreGaleria(sessio.fotosDe(persona)).map((f) => {
        const g = granDesada(f.id);
        if (!g && !grans.get(f.id)) queueMicrotask(() => carregaGran(f.id));
        const m = mini(f);
        return { id: f.id, tipus: f.tipus, principal: f.principal, ...(g || m ? { src: g ?? m!.url } : {}), borrosa: !g && !!m, text: textFoto(persona, f) };
      });
    },
    mostra(persona, id) {
      const fs = ordreGaleria(sessio.fotosDe(persona));
      const i = fs.findIndex((f) => f.id === id);
      if (i >= 0) pantallaSencera(persona, i);
    },
    afegeix: async (persona, fitxer, tipus) => {
      if (pot(persona) && !sessio.desant) await afegeix(persona, fitxer, tipus);
    },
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
