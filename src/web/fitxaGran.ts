// 4.8: fitxa gran de la persona — una capa de lectura, bonica i molt visual, com la finestra d'edició gran.
// S'obre amb el botó «Fitxa» del panell o amb un doble clic a la fitxa del mapa. Les relacions porten a la
// fitxa gran de l'altra persona (i el mapa la segueix); «Edita» obre la finestra d'edició a sobre.
import type { InfoPersona } from '../viewer/main';
import { esc } from '../viz/theme';
import { fontsHtml, textHtml } from './enllacos';
import { dadesFitxaGran, type DadesFG, type LlocFG, type TipusLloc } from './fitxaGranDades';
import { MAX_FOTOS_TIPUS } from '../edit/protocol';
import { tintaSobre } from '../viewer/estadistiques';
import { NOM_RELACIO, relacionsPossibles, type Relacio } from './familia';
import { aLloc, arbreProper, colocaVida, fraseVida, vidaDe, type NodeF, type Vida } from './fitxaGranDibuix';
import type { FotosUi } from './fotos';
import { carregaLeaflet } from './llocs';
import type { Sessio } from './sessio';

export interface OpcionsFitxaGran {
  sessio(): Sessio;
  fotos(): FotosUi | undefined;
  info(id: string): InfoPersona | null;
  /** Selecciona la persona al mapa (i al panell). */
  selecciona(id: string): void;
  /** Obre la finestra d'edició gran de la persona, amb el focus al camp que es vol omplir. */
  edita(id: string, camp?: string): void;
  editaUnio(id: string, unio: string): void;
  /** Afegeix un parent (pare, mare, parella, fill, germà). */
  afegeix(id: string, rel: Relacio): void;
  /** Porta a la galeria del panell (peus, edat, principal, treure). */
  gestionaFotos(id: string): void;
  /** Canvia a l'arbre de la fitxa principal (persones compartides). */
  obreArbre?(arbre: string, persona: string): void;
  potArbre?(arbre: string): boolean;
  /** 4.9: «Obre al mapa», amb els llocs de la persona. */
  obreMapa?(id: string): void;
}

export interface FitxaGran {
  /** `dobleToc`: s'obre amb un doble toc al mapa (s'ignora el clic «fantasma» que ve just després). */
  obre(id: string, dobleToc?: boolean): void;
  tanca(): void;
  refresca(): void;
  oberta(): string | null;
}

const TESSELLES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATRIBUCIO = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
export const COLOR_LLOC: Record<TipusLloc, string> = { naixement: '#5B2BB5', casa: '#8E6AD8', unio: '#C2410C', defuncio: '#2E2744' };
const NOM_ROL: Record<NodeF['rol'], string> = { avi: 'Avi o àvia', pare: 'Pare o mare', jo: '', parella: 'Parella', fill: 'Fill o filla' };
const NOM_LLOC: Record<TipusLloc, string> = { naixement: 'Naixement', casa: 'Cases', unio: 'Unions', defuncio: 'Defunció' };

export function creaFitxaGran(o: OpcionsFitxaGran): FitxaGran {
  const capa = document.createElement('div');
  capa.id = 'fitxagran';
  capa.hidden = true;
  capa.innerHTML = '<div class="caixa" role="dialog" aria-modal="true" aria-labelledby="fgnom"></div>';
  document.body.append(capa);
  const caixa = capa.querySelector<HTMLDivElement>('.caixa')!;
  let persona: string | null = null;
  let abans: Element | null = null;
  let mapa: { remove(): void } | null = null;
  let recercaOberta = false;

  // ── Peces ───────────────────────────────────────────────────────────────
  const nomDe = (id: string) => {
    const p = o.sessio().tree.persones[id];
    return p ? [p.noms || '?', p.cognom1, p.cognom2].filter(Boolean).join(' ') : '?';
  };
  function chip(id: string, extra = '') {
    const i = o.info(id), p = o.sessio().tree.persones[id];
    if (!p) return '';
    return `<button class="chip" data-fg="${esc(id)}"><i style="background:${i?.color ?? '#bbb'}" class="${p.sexe === 'F' ? 'f' : ''}"></i>${esc(nomDe(id))}<small>${esc([i?.anys, extra].filter(Boolean).join(' · '))}</small></button>`;
  }
  const grup = (titol: string, ids: string[], extra?: (id: string) => string) =>
    ids.length ? `<div class="rel"><h4>${titol} <small>${ids.length}</small></h4><div class="chips">${ids.map((id) => chip(id, extra?.(id))).join('')}</div></div>` : '';
  const bloc = (classe: string, titol: string, html: string, accions = '') => (html ? `<section class="bl bl-${classe}"><div class="capbl"><h3>${titol}</h3>${accions ? `<div class="mesos">${accions}</div>` : ''}</div>${html}</section>` : '');

  // ── Afegir i editar des d'aquí mateix ──
  const pot = (id: string) => o.sessio().editor && o.sessio().dadesEditables(id);
  const inactiu = () => (o.sessio().desant ? ' disabled' : '');
  /** Botó «+» d'un apartat: obre la finestra d'edició al camp que toca. */
  const mes = (camp: string, text: string, titol = text) => `<button class="mes" data-fga="edita" data-camp="${camp}" title="${esc(titol)}"${inactiu()}>+ ${esc(text)}</button>`;
  const mesFoto = (slot: 'carnet' | 'cos', text: string) => `<label class="boto mes"${o.sessio().desant ? ' aria-disabled="true"' : ''}><input type="file" accept="image/*" data-fgfitxer="${slot}">+ ${esc(text)}</label>`;
  const ambFotos = () => o.sessio().ambFotos && !!o.fotos();

  function capcalera(d: DadesFG, i: InfoPersona | null) {
    const s = o.sessio(), c = i?.color ?? '#5B2BB5', edita = pot(d.id);
    const foto = o.fotos()?.vistes(d.id).find((f) => f.principal) ?? o.fotos()?.vistes(d.id).find((f) => f.tipus === 'carnet');
    // amb biografia, la frase automàtica sobra: diria el mateix dues vegades
    const frase = d.biografia ? '' : fraseVida(s.tree, d);
    // l'edat de la mort ja la diu la frase
    const linia = [d.anys, d.viva || !/, als \d/.test(frase) ? d.edat : '', i?.llinatge ? `llinatge ${i.llinatge}` : ''].filter((x): x is string => !!x).map(esc).join(' · ');
    const inicials = `<span>${esc((d.noms || '?').slice(0, 1))}${esc(d.cognoms.slice(0, 1))}</span>`;
    const retrat = foto?.src
      ? `<button class="retrat" data-fgfoto="${esc(foto.id)}" aria-label="Mostra la foto a pantalla sencera"><img src="${esc(foto.src)}" alt=""${foto.borrosa ? ' class="borrosa"' : ''}></button>`
      : edita && ambFotos()
        ? `<label class="retrat buit posa"><input type="file" accept="image/*" data-fgfitxer="carnet">${inicials}<small>+ Foto</small></label>`
        : `<div class="retrat buit">${inicials}</div>`;
    const prof = d.professions.length || edita ? `<p class="marques">${d.professions.map((x) => `<span class="marca prof">${esc(x)}</span>`).join('')}${edita && !d.professions.length ? mes('professio', 'Professió', 'Afegeix la professió') : ''}</p>` : '';
    return (
      `<div class="capg" style="--c:${c};--t:${tintaSobre(c)}">${retrat}` +
      `<div class="qui"><h2 id="fgnom">${esc(d.noms || '?')} <span>${esc(d.cognoms || 'Cognoms desconeguts')}</span></h2>` +
      (linia ? `<p class="vida">${linia}</p>` : '') +
      (frase ? `<p class="frase">${esc(frase)}</p>` : '') +
      prof +
      `</div><div class="botsg">${edita ? `<button class="principal" data-fga="edita"${inactiu()}>Edita</button>` : ''}<button class="tancag" data-fga="tanca" aria-label="Tanca">×</button></div></div>`
    );
  }

  function fotos(d: DadesFG) {
    const vs = o.fotos()?.vistes(d.id) ?? [];
    if (!vs.length) return '';
    const e = pot(d.id), n = (t: string) => vs.filter((f) => f.tipus === t).length;
    return bloc(
      'fotos',
      'Fotos',
      `<div class="tira">${vs
        .map(
          (f) =>
            `<figure class="${f.tipus}${f.principal ? ' principal' : ''}"><button data-fgfoto="${esc(f.id)}" aria-label="Mostra la foto a pantalla sencera">${f.src ? `<img src="${esc(f.src)}" alt=""${f.borrosa ? ' class="borrosa"' : ''}>` : '<span class="buit"></span>'}</button>` +
            `<figcaption>${esc(f.text || (f.tipus === 'cos' ? 'Cos sencer' : 'Carnet'))}</figcaption></figure>`,
        )
        .join('')}</div>`,
      e ? (n('carnet') < MAX_FOTOS_TIPUS ? mesFoto('carnet', 'De carnet') : '') + (n('cos') < MAX_FOTOS_TIPUS ? mesFoto('cos', 'De cos sencer') : '') + '<button class="mes" data-fga="fotos">Edita-les</button>' : '',
    );
  }

  // ── Família ──
  const color = (id?: string) => (id && o.info(id)?.color) || '#8F87A8';
  function dibuixaFamilia(d: DadesFG, ample: number) {
    const s = o.sessio(), t = s.tree, a = arbreProper(t, d, ample), e = s.editor;
    const linies = [...a.linies]
      .sort((x, y) => Number(!!x.de) - Number(!!y.de))
      .map((l) => `<path d="${l.d}" stroke="${l.tipus === 'falta' ? 'var(--lila-3)' : l.tipus === 'divorci' ? '#8a8a8a' : l.de ? color(l.de) : 'var(--ink)'}"${l.tipus ? ` class="${l.tipus}"` : ''}/>`)
      .join('');
    const nodes = a.nodes
      .map((n) => {
        const lloc = `left:${n.x.toFixed(1)}px;top:${n.y.toFixed(1)}px;width:${n.w.toFixed(1)}px;height:${n.h}px`;
        if (!n.id) {
          const que = n.falta === 'pare' ? 'Pare' : n.falta === 'mare' ? 'Mare' : 'Parella';
          return e && n.falta !== 'parella'
            ? `<button class="nf falta${n.falta === 'mare' ? ' f' : ''}" style="${lloc}" data-fga="afegeix" data-rel="${n.falta}"${inactiu()}><b>+ ${que}</b></button>`
            : `<div class="nf falta${n.falta === 'mare' ? ' f' : ''}" style="${lloc}"><b>${que}</b><small>${n.falta === 'pare' ? 'desconegut' : 'desconeguda'}</small></div>`;
        }
        const p = t.persones[n.id], jo = n.rol === 'jo';
        const anys = o.info(n.id)?.anys ?? '', tots = [p.cognom1, p.cognom2].filter(Boolean).join(' ');
        // el segon cognom només si no fa que es tallin els anys
        const cog = (tots.length + anys.length + 3) * 6.4 <= n.w - 24 ? tots : p.cognom1 || p.cognom2;
        const sota = n.w < 118 ? anys || cog : [cog, anys].filter(Boolean).join(' · ');
        const dins = `<b>${esc(p.noms || p.cognom1 || '?')}</b>${sota ? `<small>${esc(sota)}</small>` : ''}`;
        const cl = `nf ${n.rol}${p.sexe === 'F' ? ' f' : ''}`, st = `${lloc};--c:${color(n.id)};--t:${tintaSobre(color(n.id))}`;
        const et = `${NOM_ROL[n.rol]}: ${nomDe(n.id)}${anys ? `, ${anys}` : ''}`;
        return jo ? `<div class="${cl}" style="${st}">${dins}</div>` : `<button class="${cl}" style="${st}" data-fg="${esc(n.id)}" title="${esc(et)}" aria-label="${esc(et)}">${dins}</button>`;
      })
      .join('');
    return { html: `<svg width="${a.ample}" height="${a.alt}" aria-hidden="true">${linies}</svg>${nodes}`, alt: a.alt, altresPares: a.altresPares };
  }
  function familia(d: DadesFG) {
    const s = o.sessio(), e = s.editor;
    const unions = d.parelles
      .filter((u) => u.data || u.lloc || u.divorci || u.tipus !== 'Unió' || e)
      .map(
        (u) =>
          `<li class="unio${u.divorci ? ' divorciada' : ''}"><b>${u.tipus} amb ${u.id ? esc(nomDe(u.id)) : 'parella desconeguda'}</b>${u.data || u.lloc ? `<span>${[u.data, u.lloc].filter(Boolean).map((x) => esc(x!)).join(' · ')}</span>` : ''}` +
          `${u.divorci ? `<span class="div">${esc(u.divorci)}</span>` : ''}${e ? `<button class="mes" data-fga="unio" data-unio="${esc(u.unio)}"${inactiu()}>Edita la unió</button>` : ''}</li>`,
      )
      .join('');
    const pares = arbreProper(s.tree, d, 600).altresPares;
    const compte = [
      d.fills.length ? `${d.fills.length} ${d.fills.length === 1 ? 'fill' : 'fills'}` : '',
      d.nets.length ? `${d.nets.length} ${d.nets.length === 1 ? 'nét' : 'néts'}` : '',
      d.besnets.length ? `${d.besnets.length} ${d.besnets.length === 1 ? 'besnét' : 'besnéts'}` : '',
      d.germans.length ? `${d.germans.length} ${d.germans.length === 1 ? 'germà o germana' : 'germans'}` : '',
    ].filter(Boolean).join(' · ');
    const afegir = e
      ? relacionsPossibles(s.tree, d.id)
          .filter((r) => r.rel !== 'pare' && r.rel !== 'mare')
          .map((r) => `<button class="mes" data-fga="afegeix" data-rel="${r.rel}"${r.motiu ? ` disabled title="${esc(r.motiu)}"` : inactiu()}>+ ${esc(NOM_RELACIO[r.rel])}</button>`)
          .join('')
      : '';
    return bloc(
      'familia',
      `Família${compte ? ` <small>${compte}</small>` : ''}`,
      `<div class="arbref"></div>` +
        (unions ? `<ul class="unions">${unions}</ul>` : '') +
        grup('Altres pares', pares) +
        grup('Germans', d.germans.map((g) => g.id), (id) => (d.germans.find((g) => g.id === id)?.mig ? 'mig germà' : '')) +
        grup('Néts', d.nets),
      afegir,
    );
  }

  // ── La vida en una línia ──
  function dibuixaVida(v: Vida, ample: number, c: string) {
    const { etiquetes, cases, x, files } = colocaVida(v, ample), Y = 52, yc = 84;
    const baix = etiquetes.some((e) => e.lloc?.y === 1), y0 = baix ? yc + 14 : yc - 6;
    const alt = cases.length ? y0 + files * 30 : baix ? yc + 4 : yc - 12;
    const any = (e: { any: number; aprox?: boolean }) => `${e.aprox ? 'c. ' : ''}${e.any}`;
    const dit = (e: { tipus: string; text: string }) => (e.tipus === 'fill' ? `neix ${e.text}` : e.tipus === 'neix' && e.text !== 'neix' ? `neix ${aLloc(e.text)}` : e.text);
    const fi = v.final === 'mor' ? '' : v.final === 'avui' ? `<path d="M${x(v.fins) - 9} ${Y - 8}l9 8l-9 8" class="punta" stroke="${c}"/>` : '';
    const h =
      `<path d="M${x(v.de)} ${Y}H${x(v.fins)}" class="fil${v.final === 'incert' ? ' incert' : ''}" stroke="${c}"/>${fi}` +
      etiquetes
        .filter((e) => e.tipus !== 'avui')
        .map((e) => {
          const t = `<title>${esc(`${any(e)}: ${dit(e)}`)}</title>`;
          return e.tipus === 'fill'
            ? `<circle cx="${e.x}" cy="${Y}" r="6.5" class="pf" fill="${color(e.id)}">${t}</circle>`
            : `<circle cx="${e.x}" cy="${Y}" r="${e.tipus === 'unio' || e.tipus === 'divorci' ? 8 : 10}" class="pg${e.tipus === 'divorci' ? ' dv' : ''}">${t}</circle>`;
        })
        .join('') +
      etiquetes
        .filter((e) => e.lloc)
        .map((e) =>
          e.lloc!.y
            ? `<text x="${e.lloc!.x}" y="${Y + 25}" text-anchor="${e.lloc!.ancora}" class="tb">${esc(e.text)}</text>`
            : `<text x="${e.lloc!.x}" y="14" text-anchor="${e.lloc!.ancora}" class="ta">${e.tipus === 'avui' ? 'Avui' : any(e)}</text><text x="${e.lloc!.x}" y="32" text-anchor="${e.lloc!.ancora}" class="tb">${esc(e.text)}</text>`,
        )
        .join('') +
      cases
        .map((k) => {
          const max = Math.floor((k.w - 14) / 7), nom = k.nom.length <= max ? k.nom : max > 4 ? `${k.nom.slice(0, max - 1)}…` : '';
          return `<g><title>${esc(`${k.nom}, ${k.de}–${k.obert ? '' : k.fins}`)}</title><rect x="${k.x}" y="${y0 + k.fila * 30}" width="${Math.max(4, k.w - 2)}" height="25" rx="5"/><text x="${k.x + 8}" y="${y0 + 17 + k.fila * 30}" class="tb">${esc(nom)}</text></g>`;
        })
        .join('');
    const text = v.fites.map((e) => `${e.tipus === 'avui' ? 'avui' : any(e)}: ${dit(e)}`).concat(v.cases.map((k) => `casa a ${k.nom}, ${k.de}–${k.fins}`)).join('; ');
    return `<svg width="${ample}" height="${alt}" role="img" aria-label="${esc(text)}">${h}</svg>`;
  }

  function dades(d: DadesFG, i: InfoPersona | null) {
    const dl = (t: string, v: string) => (v ? `<dt>${t}</dt><dd>${v}</dd>` : '');
    const dataLloc = (x: { data?: string; lloc?: string }) => [x.data, x.lloc].filter(Boolean).map((y) => esc(y!)).join('<br>');
    const s = o.sessio(), p = s.tree.persones[d.id]!, e = pot(d.id);
    return bloc(
      'vida',
      'Dades',
      `<dl>` +
        dl('Naixement', dataLloc(d.naixement) || '<small>No se sap</small>') +
        dl('Defunció', dataLloc(d.defuncio) || (d.defuncio.difunta ? '<small>Difunt, sense data ni lloc</small>' : '<small>No consta</small>')) +
        dl('Causa de la mort', esc(d.defuncio.causa ?? '')) +
        dl(d.professions.length > 1 ? 'Professions' : 'Professió', d.professions.map(esc).join('<br>')) +
        dl('Sexe', p.sexe === 'M' ? 'Home' : p.sexe === 'F' ? 'Dona' : 'Desconegut') +
        dl('A l’arbre', i ? `${esc(d.id === s.arrel ? 'L’arrel' : i.gen)}${i.avantpassat && d.id !== s.arrel ? ', avantpassat directe' : ''}<br><small>Generació ${i.num}${i.epoca ? ` · ${esc(i.epoca)}` : ''}</small>` : '') +
        `</dl>` +
        (p.revisar?.length ? `<div class="revisar"><b>Per revisar</b>${p.revisar.map((r) => `<p>${esc(r)}</p>`).join('')}</div>` : ''),
      e ? `<button class="mes" data-fga="edita" data-camp="naix_data"${inactiu()}>Edita-les</button>` : '',
    );
  }

  function cases(d: DadesFG) {
    if (!d.cases.length) return '';
    return bloc(
      'cases',
      'Cases on ha viscut',
      `<ol class="linia">${d.cases
        .map((c) => `<li>${c.periode ? `<span class="quan">${esc(c.periode)}</span>` : ''}<b>${esc(c.lloc ?? 'Lloc desconegut')}</b>${c.carrer ? `<span>${esc(c.carrer)}</span>` : ''}${c.nota ? `<p class="notes">${esc(c.nota)}</p>` : ''}</li>`)
        .join('')}</ol>`,
      pot(d.id) ? mes('adr', 'Casa') : '',
    );
  }

  function fonts(d: DadesFG) {
    const s = o.sessio(), f = s.tree.persones[d.id]!.fonts;
    return f.length ? bloc('fonts', 'Fonts', `<ul class="fonts">${fontsHtml(f.map((x) => s.font(x)))}</ul>`, pot(d.id) ? mes('fonts', 'Font') : '') : '';
  }
  function biografia(d: DadesFG) {
    return d.biografia ? bloc('bio', 'Biografia', `<p class="notes biografia">${textHtml(d.biografia)}</p>`, pot(d.id) ? `<button class="mes" data-fga="edita" data-camp="biografia"${inactiu()}>Edita-la</button>` : '') : '';
  }
  /** 5.3: les notes són de recerca: plegades (es recorda si s'han obert mentre es mira la mateixa persona). */
  function notes(d: DadesFG) {
    if (!d.notes.length) return '';
    const html = d.notes.map((n) => `<article class="notag">${n.titol ? `<h4>${esc(n.titol)}</h4>` : ''}<p class="notes">${textHtml(n.text)}</p></article>`).join('');
    return `<details class="bl bl-notes"${recercaOberta ? ' open' : ''}><summary><h3>Notes de recerca <small>${d.notes.length}</small></h3></summary>${html}${pot(d.id) ? `<p class="mesos">${mes('nota', 'Nota')}</p>` : ''}</details>`;
  }
  /** El que encara no té: una sola fila de «+» en lloc d'apartats buits. */
  function falta(d: DadesFG) {
    if (!pot(d.id)) return '';
    const p = o.sessio().tree.persones[d.id]!;
    const xs = [
      ambFotos() && !(o.fotos()?.vistes(d.id).length) ? mesFoto('carnet', 'Foto de carnet') + mesFoto('cos', 'Foto de cos sencer') : '',
      d.biografia ? '' : mes('biografia', 'Biografia'),
      d.cases.length ? '' : mes('adr', d.viva ? 'Casa on ha viscut' : 'Casa on va viure'),
      d.notes.length ? '' : mes('nota', 'Nota de recerca'),
      p.fonts.length ? '' : mes('fonts', 'Font'),
      d.defuncio.causa || !d.defuncio.difunta ? '' : mes('mort_causa', 'Causa de la mort'),
    ].join('');
    return xs ? `<section class="faltag"><h3>Encara hi pots afegir</h3><p>${xs}</p></section>` : '';
  }

  function llocs(d: DadesFG) {
    if (!d.llocs.length && !d.senseCoordenades.length) return '';
    const tipus = [...new Set(d.llocs.flatMap((l) => l.fets.map((f) => f.tipus)))];
    return bloc(
      'llocs',
      'Llocs',
      (d.llocs.length ? `<div class="minimapa" role="img" aria-label="Mapa dels llocs de ${esc(d.noms)}"></div><p class="llegendag">${tipus.map((t) => `<span><i style="background:${COLOR_LLOC[t]}"></i>${NOM_LLOC[t]}</span>`).join('')}</p>` : '') +
        `<ul class="llistallocs">${d.llocs.map((l) => `<li><b>${esc(l.nom)}</b> ${l.fets.map((f) => esc(f.text)).join(' · ')}</li>`).join('')}</ul>` +
        (d.llocs.length && o.obreMapa ? '<p class="accionsg"><button class="boto" data-fga="mapa">Obre al mapa</button></p>' : '') +
        (d.senseCoordenades.length ? `<p class="nota">Sense coordenades: ${d.senseCoordenades.map(esc).join(', ')}.</p>` : ''),
    );
  }

  function compartida(id: string) {
    const s = o.sessio();
    const c = s.compartida(id);
    if (!c?.canonica || c.aqui) return '';
    const pot = o.potArbre?.(c.canonica.arbre);
    return `<p class="nota compartidag">Les dades i les fotos són les de la fitxa principal, a l'arbre «${esc(s.nomArbre(c.canonica.arbre))}».${pot ? ` <button data-fga="altrearbre" data-arbre="${esc(c.canonica.arbre)}" data-id="${esc(c.canonica.persona)}">Obre-la allà</button>` : ''}</p>`;
  }

  // ── Pintar ──────────────────────────────────────────────────────────────
  function pinta() {
    if (!persona) return;
    mapa?.remove();
    mapa = null;
    const d = dadesFitxaGran(o.sessio().tree, persona, o.sessio().llocsMapa);
    if (!d) {
      caixa.innerHTML = `<div class="capg"><div class="qui"><h2 id="fgnom">Persona no trobada</h2></div><div class="botsg"><button class="tancag" data-fga="tanca" aria-label="Tanca">×</button></div></div><p class="nota" style="padding:16px">Aquesta persona ja no és a l’arbre.</p>`;
      return;
    }
    const i = o.info(persona), vida = vidaDe(o.sessio().tree, d);
    recercaOberta = !!caixa.querySelector<HTMLDetailsElement>('.bl-notes')?.open;
    const dalt = caixa.querySelector('.cosg')?.scrollTop ?? 0;
    caixa.innerHTML =
      capcalera(d, i) +
      `<div class="cosg">${compartida(d.id)}${biografia(d)}${fotos(d)}${familia(d)}${vida ? bloc('linia', 'La vida', '<div class="vidal"></div>') : ''}` +
      `<div class="cols"><div class="col esq">${dades(d, i)}${fonts(d)}${notes(d)}</div><div class="col dre">${cases(d)}${llocs(d)}</div></div>${falta(d)}</div>`;
    dibuixa(d, vida, i?.color);
    const cos = caixa.querySelector('.cosg');
    if (cos) cos.scrollTop = dalt;
    if (d.llocs.length) pintaMapa(d.llocs);
  }

  /** La família i la línia es dibuixen a l'amplada real (al mòbil, la lletra no s'encongeix). */
  let dibuixat = 0;
  function dibuixa(d: DadesFG, vida: Vida | null, c = '#5B2BB5') {
    const f = caixa.querySelector<HTMLElement>('.arbref');
    if (!f) return;
    dibuixat = f.clientWidth;
    const a = dibuixaFamilia(d, dibuixat);
    f.style.height = `${a.alt}px`;
    f.innerHTML = a.html;
    const l = caixa.querySelector<HTMLElement>('.vidal');
    if (l && vida) l.innerHTML = dibuixaVida(vida, l.clientWidth, c);
  }
  addEventListener('resize', () => {
    const f = caixa.querySelector<HTMLElement>('.arbref');
    if (capa.hidden || !persona || !f || f.clientWidth === dibuixat) return;
    const d = dadesFitxaGran(o.sessio().tree, persona, o.sessio().llocsMapa);
    if (d) dibuixa(d, vidaDe(o.sessio().tree, d), o.info(persona)?.color);
  });

  async function pintaMapa(ls: LlocFG[]) {
    const el = caixa.querySelector<HTMLElement>('.minimapa');
    if (!el) return;
    const per = persona;
    let L;
    try {
      L = await carregaLeaflet();
    } catch (e) {
      el.innerHTML = `<p class="estat error">${esc(e instanceof Error ? e.message : 'No s’ha pogut carregar el mapa.')}</p>`;
      return;
    }
    if (per !== persona || !el.isConnected) return;
    // sense animacions: la fitxa es repinta (i el mapa es treu) sovint, i Leaflet falla si se'l treu a mig zoom
    const m = L.map(el, { zoomControl: true, attributionControl: true, scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false });
    L.tileLayer(TESSELLES, { maxZoom: 19, attribution: ATRIBUCIO, className: 'fonsclar', referrerPolicy: 'strict-origin' } as never).addTo(m);
    for (const l of ls) {
      const c = COLOR_LLOC[l.fets[0].tipus];
      L.circleMarker([l.lat, l.lon], { radius: 7 + Math.min(5, l.fets.length - 1) * 2, color: '#fff', weight: 2, fillColor: c, fillOpacity: 0.9 })
        .bindTooltip(`<b>${esc(l.nom)}</b><br>${l.fets.map((f) => esc(f.text)).join('<br>')}`)
        .addTo(m);
    }
    if (ls.length === 1) m.setView([ls[0].lat, ls[0].lon], 10, { animate: false });
    else m.fitBounds(L.latLngBounds(ls.map((l) => [l.lat, l.lon] as [number, number])), { padding: [28, 28], maxZoom: 11, animate: false });
    mapa = m;
    // la capa s'acaba de mostrar: Leaflet ha de tornar a mesurar
    requestAnimationFrame(() => mapa === m && m.invalidateSize({ animate: false }));
  }

  // ── Obrir, tancar i clics ───────────────────────────────────────────────
  /** Quan s'ha obert: el clic «fantasma» d'un doble toc al mapa cau a sobre de la capa i no ha de fer res. */
  let obertaEl = 0;
  const fantasma = () => performance.now() - obertaEl < 450;
  function obre(id: string, dobleToc = false) {
    if (capa.hidden) abans = document.activeElement;
    obertaEl = dobleToc ? performance.now() : 0;
    const canvi = id !== persona;
    persona = id;
    capa.hidden = false;
    document.body.classList.add('ambfitxagran');
    if (canvi) caixa.querySelector('.cosg')?.scrollTo({ top: 0 });
    if (canvi) caixa.querySelector('.bl-notes')?.removeAttribute('open');
    pinta();
    if (canvi) caixa.querySelector('.cosg')?.scrollTo({ top: 0 });
    caixa.querySelector<HTMLElement>('[data-fga=tanca]')?.focus({ preventScroll: true });
  }
  function tanca() {
    if (capa.hidden) return;
    mapa?.remove();
    mapa = null;
    capa.hidden = true;
    caixa.innerHTML = '';
    persona = null;
    document.body.classList.remove('ambfitxagran');
    if (abans instanceof HTMLElement && abans.isConnected) abans.focus({ preventScroll: true });
  }
  capa.addEventListener('pointerdown', (e) => e.target === capa && !fantasma() && tanca());
  capa.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || document.getElementById('visorfoto') || document.body.classList.contains('ambeditor')) return;
    e.stopPropagation();
    tanca();
  });
  caixa.addEventListener('click', (e) => {
    if (fantasma()) return;
    const t = e.target as HTMLElement;
    const go = t.closest<HTMLElement>('[data-fg]');
    if (go) {
      o.selecciona(go.dataset.fg!);
      return obre(go.dataset.fg!);
    }
    const f = t.closest<HTMLElement>('[data-fgfoto]');
    if (f && persona) return o.fotos()?.mostra(persona, f.dataset.fgfoto!);
    const a = t.closest<HTMLElement>('[data-fga]')?.dataset;
    if (!a) return;
    if (a.fga === 'tanca') tanca();
    if (a.fga === 'mapa' && persona) return o.obreMapa?.(persona);
    if (a.fga === 'edita' && persona) o.edita(persona, a.camp);
    if (a.fga === 'unio' && persona) o.editaUnio(persona, a.unio!);
    if (a.fga === 'afegeix' && persona) o.afegeix(persona, a.rel as Relacio);
    if (a.fga === 'fotos' && persona) return o.gestionaFotos(persona);
    if (a.fga === 'altrearbre') {
      tanca();
      o.obreArbre?.(a.arbre!, a.id!);
    }
  });

  caixa.addEventListener('change', (e) => {
    const i = e.target as HTMLInputElement;
    if (!i.dataset.fgfitxer || !i.files?.length || !persona) return;
    const f = i.files[0];
    i.value = '';
    o.fotos()?.afegeix(persona, f, i.dataset.fgfitxer as 'carnet' | 'cos');
  });

  return {
    obre,
    tanca,
    refresca: () => !capa.hidden && pinta(),
    oberta: () => (capa.hidden ? null : persona),
  };
}
