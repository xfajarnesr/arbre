// Entrada del visor local (npm run visor → out/visor.html): les dades ja són a la pàgina.
import type { MapData } from '../viz/mapData';
import { iniciaVisor } from './main';

declare global {
  interface Window {
    __MAP__: MapData;
    __FONTCSS__: string;
    __TITOL__: string;
  }
}

iniciaVisor(window.__MAP__, { fontCss: window.__FONTCSS__, titol: window.__TITOL__ });
