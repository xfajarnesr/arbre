// Llista única de llocs normalitzats i taula de correspondències des de les variants que hi ha a les dades.
// Criteri: nom del lloc en la forma local (oficial) + entre parèntesis la comarca (a Catalunya) o la província
// (a la resta), en català. Només hi ha noms de llocs: cap dada de persones.

export interface Lloc {
  id: string;
  /** Nom en la forma local («Cerezo de Río Tirón», «Laluenga»). */
  nom: string;
  /** Comarca (Catalunya) o província, en català («Vallès Oriental», «Osca», «La Rioja»). */
  ambit: string;
  /** Forma normalitzada que es desa a les dades: «Nom (àmbit)». */
  forma: string;
  /** Variants que es troben a les dades (o a les notes) i que s'hi tradueixen. */
  variants: string[];
  /** false = no s'ha pogut confirmar (la forma es manté i les persones queden marcades «per revisar»). */
  verificat: boolean;
  /** Aclariment (municipi del qual depèn, comarca…). No es desa a les dades. */
  nota?: string;
}

const L = (id: string, nom: string, ambit: string, variants: string[] = [], extra: Partial<Lloc> = {}): Lloc => ({
  id, nom, ambit, forma: `${nom} (${ambit})`, variants, verificat: true, ...extra,
});

export const LLOCS: Lloc[] = [
  L('abrera', 'Abrera', 'Baix Llobregat', ['Abrera']),
  L('alcolea-de-cinca', 'Alcolea de Cinca', 'Osca', ['Alcolea de Cinca'], { nota: 'Baix Cinca' }),
  L('altafulla', 'Altafulla', 'Tarragonès', ['Altafulla']),
  L('banos-de-rioja', 'Baños de Rioja', 'La Rioja', ['Baños de Rioja']),
  L('barcelona', 'Barcelona', 'Barcelonès', ['Barcelona', 'Barcelona (Sant Andreu)'], { nota: 'El barri (Sant Andreu) ja és a la nota de la persona.' }),
  L('belorado', 'Belorado', 'Burgos', ['Belorado']),
  L('bilbao', 'Bilbao', 'Biscaia', ['Bilbao']),
  L('briones', 'Briones', 'La Rioja', ['Briones']),
  L('caldes-de-montbui', 'Caldes de Montbui', 'Vallès Oriental', ['Caldes de Montbui']),
  L('castanares-de-rioja', 'Castañares de Rioja', 'La Rioja', ['Castañares de Rioja']),
  L('cerezo-de-rio-tiron', 'Cerezo de Río Tirón', 'Burgos', ['Cerezo de Rio Tiron', 'Cerezo del Rio Tiron', 'Cerezo de Río Tirón']),
  L('cirueña', 'Cirueña', 'La Rioja', ['Cirueña']),
  L('conchel', 'Conchel', 'Osca', ['Conchel (Osca)', 'Conchel']),
  L('donostia', 'Donostia / San Sebastián', 'Guipúscoa', ['San Sebastian', 'San Sebastián']),
  L('el-tormillo', 'El Tormillo', 'Osca', ['El Tormillo (Osca)', 'El Tormillo']),
  L('fresno-de-rio-tiron', 'Fresno de Río Tirón', 'Burgos', ['Fresno del Rio Tiron', 'Fresno de Rio Tiron']),
  L('granollers', 'Granollers', 'Vallès Oriental', ['Granollers']),
  L('guadalajara', 'Guadalajara', 'Guadalajara', ['Guadalajara']),
  L('hernani', 'Hernani', 'Guipúscoa', ['Hernani']),
  L('huesca', 'Huesca', 'Osca', ['Osca (Aragó)', 'Osca'], { nota: 'Capital de la província; a les dades hi ha «Osca (Aragó)».' }),
  L('ilche', 'Ilche', 'Osca', ['Ilche', 'Ilche (Osca)', 'Ilche (Osca) Casada amb un cosi germà'], { nota: 'Comarca de la Hoya de Huesca (no verificada); Morilla en depèn.' }),
  L('laluenga', 'Laluenga', 'Osca', ['La Luenga', 'Laluenga'], { nota: 'Aragonès: A Luenga. Somontano de Barbastro.' }),
  L('logrono', 'Logroño', 'La Rioja', ['Logroño']),
  L('madrid', 'Madrid', 'Madrid', ['Madrid']),
  L('martorell', 'Martorell', 'Baix Llobregat', ['Martorell']),
  L('montcada-i-reixac', 'Montcada i Reixac', 'Vallès Occidental', ['Moncada i Reixac', 'Montcada i Reixac']),
  L('monzon', 'Monzón', 'Osca', ['Monzón'], { nota: 'Cinca Medio. Selgua en depèn.' }),
  L('morilla', 'Morilla', 'Osca', ['Morilla'], { nota: 'Nucli del municipi d\'Ilche.' }),
  L('palau-solita', 'Palau-solità i Plegamans', 'Vallès Occidental', ['Palau Solità', 'Palau-solità']),
  L('pertusa', 'Pertusa', 'Osca', ['Pertusa (Osca)', 'Pertusa']),
  L('polinya', 'Polinyà', 'Vallès Occidental', ['Polinyà']),
  L('portillo', 'Portillo', 'Valladolid', ['Portillo']),
  L('pueyo-de-santa-cruz', 'Pueyo de Santa Cruz', 'Osca', ['Pueyo de Sta', 'Pueyo de Sta. Cruz', 'Pueyo de Santa Cruz'], { nota: 'Cinca Medio. A les dades hi ha «Pueyo de Sta» (tallat al punt de «Sta.»).' }),
  L('quintanilla-de-duenas', 'Quintanilla de Dueñas', 'Burgos', ['Quintanilla de Dueñas', 'Quintillana de Dueñas'], { nota: 'Decisió presa: es deixa així (no s\'ha trobat cap municipi amb aquest nom exacte).' }),
  L('quintanilla-del-monte', 'Quintanilla del Monte', 'Burgos', ['Quintanilla del Monte'], { nota: 'Quintanilla del Monte en Rioja (Redecilla del Campo).' }),
  L('ribes-de-freser', 'Ribes de Freser', 'Ripollès', ['Ribes de Freser']),
  L('rodezno', 'Rodezno', 'La Rioja', ['Rodezno']),
  L('sant-guim', 'Sant Guim', 'Segarra', ['Sanguin (Lleida)', 'Sanguin'], { nota: 'Decisió presa: Sant Guim genèric (de la Plana o de Freixenet).' }),
  L('santa-maria-de-palautordera', 'Santa Maria de Palautordera', 'Vallès Oriental', ['Santa Maria de Palautordera']),
  L('selgua', 'Selgua', 'Osca', ['Selgua', 'Selgua (Osca)'], { nota: 'Nucli del municipi de Monzón (Cinca Medio).' }),
  L('sentmenat', 'Sentmenat', 'Vallès Occidental', ['Sentmenat']),
  L('tortosa', 'Tortosa', 'Baix Ebre', ['Tortosa']),
  L('vic', 'Vic', 'Osona', ['Vic']),
  L('zaragoza', 'Zaragoza', 'Saragossa', ['Saragossa', 'Zaragoza', 'SaragossaCàncer'], { nota: 'Forma local «Zaragoza»; a les notes es pot seguir escrivint «Saragossa».' }),
];

/** Variants que, a més del lloc, duen un tros de nota enganxat: es treu del camp i es reposa a la nota. */
export const VARIANTS_AMB_NOTA: Record<string, { nota: string; reemplacament?: string }> = {
  'SaragossaCàncer': { nota: 'Càncer', reemplacament: 'Saragossa. Càncer.' },
  'Ilche (Osca) Casada amb un cosi germà': { nota: 'Casada amb un cosi germà' },
};

export const plega = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

const PER_VARIANT = new Map<string, Lloc>();
for (const l of LLOCS) {
  PER_VARIANT.set(plega(l.forma), l);
  for (const v of l.variants) PER_VARIANT.set(plega(v), l);
}

/** Troba el lloc normalitzat d'una variant (sense accents ni majúscules). */
export function buscaLloc(text: string): Lloc | undefined {
  return PER_VARIANT.get(plega(text));
}

/** Llista única + variants, com a taula de correspondències (per a l'informe i per a data/llocs.json). */
export function taulaLlocs(recompte: Record<string, number> = {}) {
  return LLOCS.map((l) => ({
    forma: l.forma,
    nom: l.nom,
    ambit: l.ambit,
    verificat: l.verificat,
    variants: l.variants.filter((v) => v !== l.forma),
    usos: [l.forma, ...l.variants].reduce((s, v) => s + (recompte[v] ?? 0), 0) - (l.variants.includes(l.forma) ? recompte[l.forma] ?? 0 : 0),
    ...(l.nota ? { nota: l.nota } : {}),
  }));
}

/** Naixement indicat a una nota: «Nascut a X.», «Nacida en X», «Va neixer a X», «Naixement i mort a X»… */
const RE_NAIXEMENT = /^\s*(?:va\s+)?(?:nascut|nascuda|nacido|nacida|nacio|nació|neixer|naixement(?:\s+i\s+mort)?|naixament(?:\s+i\s+mort)?|va\s+neixer)\s+(?:a|en|es)\s+([^.,;\n(]+(?:\([^)]*\))?)/i;

export function llocDeNaixementEnNota(nota: string): { text: string; lloc: Lloc } | undefined {
  const m = nota.match(RE_NAIXEMENT) ?? nota.match(/^\s*va\s+neixer\s+a\s+([^.,;\n(]+)/i);
  if (!m) return undefined;
  const text = m[1].trim().replace(/\s+/g, ' ');
  const lloc = buscaLloc(text) ?? buscaLloc(text.replace(/\s*\(.*$/, ''));
  return lloc ? { text, lloc } : undefined;
}
