// Pantalla d'estadístiques (4.3): xifres de l'arbre que es veu, en targetes. Barres d'un sol to (lila); cada
// barra porta el valor escrit i el detall en passar-hi per sobre. Els rècords obren la persona al mapa.
import { estadistiques, roma, type Compte, type EntradaStats, type Estadistiques, type PerSegle } from '../stats/estadistiques';
import { esc, genNom } from '../viz/theme';

const MESOS = ['gen', 'feb', 'març', 'abr', 'maig', 'juny', 'jul', 'ag', 'set', 'oct', 'nov', 'des'];
const ICONA =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M4 20h16v2H4zM5 11h3v7H5zm5.5-6h3v13h-3zM16 8h3v10h-3z"/></svg>';
const num = (n: number) => n.toLocaleString('ca', { maximumFractionDigits: 1 });
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

/** Quilòmetres: amb un decimal fins a 10. */
const km = (n: number) => num(n < 10 ? n : Math.round(n));

export interface OpcionsEstadistiques {
  dades(): EntradaStats & { titol: string };
  nom(id: string): string;
  obre(id: string): void;
}

/** Fila de barra: etiqueta, barra (valor/maxim) i text de la dreta. */
function barra(etiqueta: string, valor: number, maxim: number, dreta: string, detall = '') {
  const w = maxim ? Math.max(valor > 0 ? 1.5 : 0, (valor / maxim) * 100) : 0;
  return `<div class="fila" title="${esc(detall || `${etiqueta}: ${dreta}`)}"><span class="et">${esc(etiqueta)}</span><span class="pista"><i style="width:${w.toFixed(1)}%"></i></span><span class="val">${dreta}</span></div>`;
}
const llista = (xs: Compte[], buit = 'Encara no hi ha dades.') => {
  if (!xs.length) return `<p class="buit">${buit}</p>`;
  const mx = xs[0].n;
  return xs.map((x) => barra(x.nom, x.n, mx, num(x.n))).join('');
};
const targeta = (titol: string, cos: string, nota = '', ample = false) =>
  `<section class="targeta${ample ? ' ample' : ''}"><h3>${titol}</h3>${nota ? `<p class="nota">${nota}</p>` : ''}${cos}</section>`;

function perSegle(xs: PerSegle[], quins: [string, string], escala = 100) {
  if (!xs.length) return '<p class="buit">Calen almenys 3 persones amb totes dues dates en un segle.</p>';
  return xs
    .map((x) => {
      const parts = [x.homes && `${quins[0]} ${num(x.homes.m)}`, x.dones && `${quins[1]} ${num(x.dones.m)}`].filter(Boolean).join(' · ');
      return (
        barra(`s. ${roma(x.segle)}`, x.tots.m, escala, `<b>${num(x.tots.m)}</b> anys`, `Segle ${roma(x.segle)}: mitjana ${num(x.tots.m)} anys (de ${x.tots.min} a ${x.tots.max}), ${x.tots.n} persones`) +
        `<p class="sub">${parts ? `${parts} · ` : ''}${x.tots.n} ${x.tots.n === 1 ? 'persona' : 'persones'}</p>`
      );
    })
    .join('');
}

export function pintaEstadistiques(s: Estadistiques, nom: (id: string) => string) {
  const r = s.resum;
  const tile = (n: string, t: string, sub = '') => `<div class="tile"><b>${n}</b><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const maxGen = Math.max(...s.perGeneracio.map((g) => g.n), 1);
  const ascend = s.perGeneracio.filter((g) => g.possibles);
  const maxMes = Math.max(...s.mesos, 1);
  const totMesos = s.mesos.reduce((a, b) => a + b, 0);
  const rec = s.records;
  const boto = (id: string, text: string) => `<button class="persona" data-obre="${esc(id)}">${esc(text)}</button>`;

  return (
    `<div class="tiles">` +
    tile(num(r.persones), 'persones', `${num(r.homes)} homes · ${num(r.dones)} dones · ${num(r.vives)} vives`) +
    tile(num(r.generacions), 'generacions', r.anyMin ? `naixements de ${r.anyMin} a ${r.anyMax}` : '') +
    tile(num(r.unions), 'famílies') +
    tile(num(r.cognoms), 'cognoms') +
    tile(num(r.llocs), 'llocs') +
    tile(`${pct(r.ambNaixement, r.persones)}%`, 'amb any de naixement', `${pct(r.ambLlocNaixement, r.persones)}% amb lloc`) +
    `</div><div class="graella">` +
    targeta('Persones per generació', s.perGeneracio.map((g) => barra(genNom(g.g), g.n, maxGen, num(g.n))).join('')) +
    targeta(
      'Avantpassats directes coneguts',
      ascend.length
        ? ascend
            .map((g) =>
              barra(genNom(g.g), g.avantpassats!, g.possibles!, `${num(g.avantpassats!)} de ${num(g.possibles!)}`, `${genNom(g.g)}: ${g.avantpassats} de ${g.possibles} possibles (${pct(g.avantpassats!, g.possibles!)}%)`),
            )
            .join('')
        : '<p class="buit">L’arrel no té pares a l’arbre.</p>',
      'De l’arrel cap amunt, quants avantpassats hi ha de tots els possibles. On la barra baixa, és on cal investigar.',
    ) +
    targeta(
      'Distància per generació',
      s.distancies.length
        ? s.distancies
            .map(
              (d) =>
                barra(genNom(d.g), d.m, Math.max(...s.distancies.map((x) => x.m)), `<b>${km(d.m)}</b> km`, `${genNom(d.g)}: mitjana ${km(d.m)} km, mediana ${km(d.mediana)} km, ${d.n} ${d.n === 1 ? 'enllaç' : 'enllaços'}`) +
                `<p class="sub">mediana ${km(d.mediana)} km · ${d.n} ${d.n === 1 ? 'enllaç' : 'enllaços'}</p>`,
            )
            .join('')
        : '<p class="buit">Cal saber el lloc de naixement del pare o la mare i el del fill, amb coordenades.</p>',
      'Mitjana dels quilòmetres en línia recta entre el lloc de naixement del pare o la mare i el del fill, segons la generació del fill. Cada pare i cada mare és un enllaç.',
    ) +
    targeta('Cognoms més freqüents', llista(s.cognoms), 'Persones que el porten com a primer o segon cognom.') +
    targeta('Llocs de naixement', llista(s.llocsNaixement)) +
    targeta('Llocs de defunció', llista(s.llocsDefuncio)) +
    targeta('Comarques i províncies', llista(s.ambits), 'Persones nascudes o mortes en cada una.') +
    targeta(
      'Professions més freqüents',
      s.professions.length ? llista(s.professions) : '<p class="buit">Encara no hi ha cap professió a les fitxes.</p>',
      s.ambProfessio ? `${num(s.ambProfessio)} ${s.ambProfessio === 1 ? 'persona amb' : 'persones amb'} alguna professió.` : 'S’omplen a «Edita les dades», a «Vida».',
    ) +
    (s.causes.length ? targeta('Causes de la mort', llista(s.causes), `${num(s.ambCausa)} persones amb la causa coneguda.`) : '') +
    targeta('Esperança de vida', perSegle(s.vida, ['homes', 'dones']), 'Edat de la mort, segons el segle de naixement.') +
    targeta('Edat en casar-se', perSegle(s.casament, ['homes', 'dones'], 50), 'Segons la data de la unió i el segle de naixement.') +
    targeta('Edat en tenir el primer fill', perSegle(s.primerFill, ['pares', 'mares'], 50), 'Segons el segle de naixement del pare o la mare.') +
    targeta(
      'Fills per família',
      s.fills.length
        ? s.fills.map((f) => barra(`s. ${roma(f.segle)}`, f.m, Math.max(...s.fills.map((x) => x.m)), `<b>${num(f.m)}</b>`, `Segle ${roma(f.segle)}: ${num(f.m)} fills de mitjana (màxim ${f.max}), ${f.unions} famílies`)).join('')
        : '<p class="buit">Encara no hi ha dades.</p>',
      'Famílies amb algun fill a l’arbre, segons el segle en què va néixer el primer.',
    ) +
    targeta(
      'Mes de naixement',
      totMesos
        ? `<div class="columnes">${s.mesos.map((n, i) => `<div class="col" title="${MESOS[i]}: ${n} ${n === 1 ? 'naixement' : 'naixements'}"><span class="n">${n || ''}</span><i style="height:${((n / maxMes) * 100).toFixed(1)}%"></i><span class="m">${MESOS[i]}</span></div>`).join('')}</div>`
        : '<p class="buit">Cap data de naixement amb el mes.</p>',
      `${num(totMesos)} persones amb el mes conegut.`,
    ) +
    targeta('Noms de pila', `<div class="dues"><div><h4>Homes</h4>${llista(s.nomsHomes)}</div><div><h4>Dones</h4>${llista(s.nomsDones)}</div></div>`) +
    targeta(
      'Rècords',
      `<dl class="records">` +
        (rec.longeva ? `<dt>Vida més llarga</dt><dd>${boto(rec.longeva.id, nom(rec.longeva.id))} ${rec.longeva.anys} anys</dd>` : '') +
        (rec.familia ? `<dt>Família més nombrosa</dt><dd>${rec.familia.parella.map((p) => boto(p, nom(p))).join(' i ')} ${rec.familia.fills} fills</dd>` : '') +
        (rec.antic ? `<dt>Naixement més antic</dt><dd>${boto(rec.antic.id, nom(rec.antic.id))} ${rec.antic.any}</dd>` : '') +
        (rec.descendents ? `<dt>Més descendents a l’arbre</dt><dd>${boto(rec.descendents.id, nom(rec.descendents.id))} ${num(rec.descendents.n)}</dd>` : '') +
        `</dl>`,
      'Toca un nom per veure’l al mapa. Si alguna xifra és estranya, potser hi ha una data mal escrita.',
    ) +
    `</div>`
  );
}

/** Botó a la capçalera i pantalla sencera. Es calcula cada cop que s'obre (sempre amb les dades del moment). */
export function muntaEstadistiques(o: OpcionsEstadistiques) {
  const eines = document.querySelector('header .eines');
  if (!eines || document.getElementById('obreestad')) return;
  const boto = document.createElement('button');
  boto.className = 'boto icona';
  boto.id = 'obreestad';
  boto.title = 'Estadístiques';
  boto.setAttribute('aria-label', 'Estadístiques');
  boto.innerHTML = ICONA;
  eines.prepend(boto);

  const capa = document.createElement('div');
  capa.id = 'estadistiques';
  capa.hidden = true;
  capa.setAttribute('role', 'dialog');
  capa.setAttribute('aria-modal', 'true');
  capa.setAttribute('aria-labelledby', 'estadtitol');
  capa.innerHTML = `<div class="cap"><h2 id="estadtitol">Estadístiques</h2><button class="tanca" data-tanca aria-label="Tanca" title="Tanca">×</button></div><div class="cos"></div>`;
  document.body.append(capa);
  const cos = capa.querySelector<HTMLDivElement>('.cos')!;

  function obre() {
    const d = o.dades();
    capa.querySelector('h2')!.innerHTML = `Estadístiques <span class="de">${esc(d.titol)}</span>`;
    try {
      cos.innerHTML = pintaEstadistiques(estadistiques(d), o.nom);
    } catch (err) {
      cos.innerHTML = `<p class="buit">No s’han pogut calcular: ${esc(String(err))}</p>`;
    }
    capa.hidden = false;
    cos.scrollTop = 0;
    capa.querySelector<HTMLElement>('[data-tanca]')!.focus();
  }
  const tanca = () => ((capa.hidden = true), boto.focus());
  boto.addEventListener('click', obre);
  capa.addEventListener('keydown', (e) => e.key === 'Escape' && (e.stopPropagation(), tanca()));
  capa.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    if (t.hasAttribute('data-tanca')) return tanca();
    if (t.dataset.obre) {
      capa.hidden = true;
      o.obre(t.dataset.obre);
    }
  });
}
