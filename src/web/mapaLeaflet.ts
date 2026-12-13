// 4.6: Leaflet (la biblioteca de mapes) en un fitxer a part, `mapa.js`, que només es baixa en obrir la pantalla
// «Llocs» (i, a la 4.7, el mapa). `npm run web` hi afegeix el CSS de Leaflet.
import * as L from 'leaflet';

(window as unknown as { ArbreLeaflet: typeof L }).ArbreLeaflet = L;
