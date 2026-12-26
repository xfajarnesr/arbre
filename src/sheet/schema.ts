// Esquema del full de Google «Arbre Fajarnés Rosell»: pestanyes, columnes i tipus.
// És l'única font de veritat per escriure el full (toSheet), llegir-lo (import/sheet) i pintar-lo (node/xlsx).

export type Cell = string | number | boolean | null;
export type Kind = 'text' | 'num' | 'bool';
export interface Col {
  nom: string;
  kind: Kind;
  /** Amplada en píxels. */
  ample: number;
  /** Columna afegida després de la primera versió del full: si falta, es llegeix com a buida (preparaFull la crea). */
  opcional?: boolean;
}

export const TABS = ['Persones', 'Unions', 'Fills', 'Llocs', 'Fonts', 'Posicions', 'Canvis', 'Config', 'Compartides'] as const;
/**
 * Pestanyes afegides després (3.4): un full antic pot no tenir-les. `preparaFull` les crea; mentrestant es llegeixen
 * com a buides. Fotos no forma part del GEDCOM; 4.7: Adreces (RESI) i Notes (NOTE) sí, i també de la còpia .xlsx.
 */
export const TABS_OPCIONALS = ['Fotos', 'Adreces', 'Notes'] as const;
export type TabName = (typeof TABS)[number] | (typeof TABS_OPCIONALS)[number];
export type Tabs = Record<(typeof TABS)[number], Cell[][]>;

/** Els identificadors d'arbre del full. Als fitxers locals l'arbre gran encara es diu «definitiu». */
export const ARBRE_FAJARNES_ROSELL = 'fajarnes-rosell';
export const ARBRE_ALIES: Record<string, string> = { definitiu: ARBRE_FAJARNES_ROSELL, torres: 'torres' };

/** Disposició de la pestanya Posicions on el visor desa les fitxes fixades a mà (3.3). */
export const DISPOSICIO_VISOR = 'visor';

/** Separador de llistes dins d'una cel·la (fonts, motius de revisió). */
export const SEP = ';';

const t = (nom: string, ample = 110): Col => ({ nom, kind: 'text', ample });
const n = (nom: string, ample = 80): Col => ({ nom, kind: 'num', ample });
const b = (nom: string, ample = 70): Col => ({ nom, kind: 'bool', ample });
/** Marca d'eliminació (3.1): mai s'esborra cap fila, es marca. Última columna de la pestanya. */
const eliminada: Col = { nom: 'eliminada', kind: 'bool', ample: 80, opcional: true };
/** Columna afegida després (4.2), al final de la pestanya: la crea preparaFull. */
const op = (c: Col): Col => ({ ...c, opcional: true });

/** Una data parcial: el text GEDCOM (font de veritat) i quatre columnes derivades que escriu el codi i la lectura ignora. */
const data = (p: string): Col[] => [
  t(p === 'data' ? 'data' : `${p}_data`, 120),
  n(`${p}_any`, 70),
  n(`${p}_ordre`, 90),
  t(`${p}_precisio`, 90),
  t(`${p}_qual`, 70),
];

export const PRECISIONS = ['dia', 'mes', 'any', 'sense_any'] as const;
export const QUALIFICADORS = ['exacta', 'ABT', 'BEF', 'AFT', 'BET', 'EST', 'CAL'] as const;

export const COLUMNS: Record<TabName, Col[]> = {
  Persones: [
    t('arbre'), t('id', 80), t('noms', 150), t('cognom1', 130), t('cognom2', 130), t('sexe', 50),
    ...data('naix'), t('naix_lloc', 240),
    ...data('mort'), t('mort_lloc', 240),
    b('difunt'), t('notes', 320), t('fonts', 120), t('revisar', 160), eliminada,
    // 4.2: professions (diverses, separades per «;») i causa de la mort.
    op(t('professio', 200)), op(t('mort_causa', 200)),
    // 5.3: la vida explicada en un text seguit. Les «Notes» són les de recerca.
    op(t('biografia', 420)),
  ],
  Unions: [
    t('arbre'), t('id', 80), t('parella1', 80), t('parella2', 80), t('tipus', 90), t('subtipus', 90),
    ...data('data'), t('lloc', 240), t('notes', 280), t('fonts', 120), eliminada,
    // 4.2: divorci (sí/no) amb la data (text GEDCOM) i el lloc.
    op(b('divorci')), op(t('div_data', 120)), op(t('div_lloc', 240)),
  ],
  Fills: [t('arbre'), t('unio', 80), n('ordre', 60), t('fill', 80), t('relacio', 90), eliminada],
  // 4.6: «per_revisar» = coordenades posades automàticament (ubicaLlocs) que encara no ha mirat ningú.
  Llocs: [t('arbre'), t('nom', 260), t('nom_local', 200), t('comarca_o_provincia', 180), t('pais', 100), n('lat'), n('lon'), t('notes', 260), eliminada, op(b('per_revisar', 90))],
  Fonts: [t('arbre'), t('id', 80), t('tipus', 100), t('titol', 260), t('cita_o_url', 300), t('notes', 260)],
  Posicions: [t('arbre'), t('disposicio', 90), t('element', 80), t('id', 80), n('x'), n('y'), b('fixada'), eliminada],
  Canvis: [
    t('id', 70), t('data_hora', 130), t('usuari', 90), t('arbre'), t('entitat', 80), t('id_entitat', 90), t('camp', 140),
    t('valor_antic', 200), t('valor_nou', 200), t('motiu', 300), t('font', 220), t('categoria', 130), t('estat', 90), t('context', 260),
  ],
  Config: [t('clau', 260), t('valor', 300), t('descripcio', 380)],
  Compartides: [t('id_global', 200), t('arbre'), t('id_persona', 90), b('canonica', 80), t('notes', 260), eliminada],
  // 3.4. «fitxer»: id del fitxer de Drive (carpeta privada de l'Apps Script). «miniatura»: data URL JPEG de 96 px
  // (la cara retallada), «mini_v»: la seva versió (canvia quan es torna a retallar; serveix per a la memòria cau),
  // «retall»: el quadrat de la miniatura dins de la foto, «x,y,costat» en fraccions de l'amplada i l'alçada.
  Fotos: [
    t('arbre'), t('id', 80), t('persona', 80), t('fitxer', 260), b('principal', 80), t('peu', 260), t('data', 120),
    t('pujada_per', 100), t('pujada_el', 150), n('amplada', 70), n('alcada', 70), t('retall', 150), t('mini_v', 80),
    t('miniatura', 300), eliminada,
    // 4.7: «tipus» carnet | cos (les d'abans es dedueixen de la proporció) i «quan»: l'edat («12 anys») o l'any («1955»).
    op(t('tipus', 80)), op(t('quan', 100)),
  ],
  // 4.7: cases on ha viscut una persona (diverses; GEDCOM RESI). «des_de» i «fins_a» en text GEDCOM, com les altres dates.
  Adreces: [t('arbre'), t('id', 80), t('persona', 80), n('ordre', 60), t('lloc', 240), t('carrer', 220), t('des_de', 120), t('fins_a', 120), t('nota', 300), eliminada],
  // 4.7: notes d'una persona (diverses, amb títol opcional; GEDCOM NOTE amb _TITOL). La columna «notes» de Persones
  // és la forma d'abans: es llegeix com una nota més fins que migraNotes (o el visor, en editar-la) la passa aquí.
  Notes: [t('arbre'), t('id', 80), t('persona', 80), n('ordre', 60), t('titol', 200), t('text', 420), eliminada],
};

/** Columnes que han de dur el nom d'un lloc de la pestanya Llocs (validació de dades). */
export const COLUMNES_LLOC: Partial<Record<TabName, string[]>> = {
  Persones: ['naix_lloc', 'mort_lloc'],
  Unions: ['lloc', 'div_lloc'],
  Adreces: ['lloc'],
};

export const capcalera = (tab: TabName): string[] => COLUMNS[tab].map((c) => c.nom);

export function tabsBuits(): Tabs {
  return Object.fromEntries(TABS.map((tab) => [tab, [capcalera(tab)]])) as Tabs;
}
