# Arbre genealògic · app

Laboratori del mapa (fase 0). TypeScript + Vite + Vitest.

```
npm install
npm run import   # llegeix els .ged/.gno de la carpeta pare i escriu data/ i out/
npm run render   # calcula D (motor) i traça A, A-gno, B, D, T i D-T: out/*.svg i out/metriques-0.3.md
npm run compare  # sessió 0.4: C (ELK) i D2, mètriques comunes, out/metriques-0.4.md i out/comparacio.html (pàgina amb dades personals: no es puja enlloc públic)
npm run mostres  # sessió 0.5: out/mostres.html, tres direccions visuals sobre el mateix tros d'arbre
npm run visor    # sessió 0.5: out/visor.html, el visor complet en un sol fitxer (dades i fonts a dins)
npm run poster   # sessió 0.5: out/poster.svg, out/poster.pdf (una tira) i out/poster-A3.pdf (fulls per enganxar)
npm test         # proves (les de dades reals se salten si no hi ha els fitxers)
npm run dev      # visor mínim
```

- `src/model/types.ts`: model (Person, Union, Tree, Layout).
- `src/import/`: importadors GEDCOM (GenoPro, ANSI) i `.gno` (zip amb Data.xml).
- `src/analysis/`: generacions, ponts, comparacions, diagnòstic de disposicions, persones compartides.
- `src/render/route.ts`: traçat ortogonal estil GenoPro per a qualsevol conjunt de posicions (carrils per coloració d'intervals, esquiva les fitxes). `src/render/svg.ts`: exportador SVG.
- `src/layout/elk.ts`: disposició C amb elkjs (ELK Layered, persones i unions com a nodes, capes fixades per generació) i una cerca petita de llavors i estratègies. `page/comparacio.html`: plantilla de la pàgina de comparació (sense dades; `npm run compare` hi incrusta `out/comparacio.json`).
- `src/layout/columnBlocks.ts`: motor de distribució «columna + blocs» (disposició D): `layout(tree, opcions, fixades)` → posicions de persones i unions. Columna = pedigrí de l'arrel; blocs de germans cap a fora (o «salt» per fora de l'altra branca); arbres ordenats amb contorns i compactació per files; posicions fixades; portals per als ponts fora de la columna; mode incremental (`anterior`).
- `src/viz/` (0.5): `mapData.ts` (model de vista: posicions, traçats, llinatges, bandes i blocs, tot calculat abans), `theme.ts` (estil «Senyalística»: plaques, colors de llinatge, degradat lila de les bandes; genera SVG en text, serveix al navegador i a Node), `kinship.ts` (parentiu en català, camí, distàncies per al mode focus), `poster.ts` (pòster SVG). `src/viewer/main.ts`: el visor (zoom semàntic, focus, cercador, minimapa, plegar blocs, parentiu, exportació), empaquetat amb esbuild dins de `page/visor.html`. `src/node/`: fonts incrustades (`@fontsource`, OFL), mesura de text amb fontkit i dades del visor (`vizData.ts`: D amb les separacions de D2 i fitxes de 120 × 56).
- `src/metrics/`: encreuaments, longitud, colzes, mides, línia més llarga, files, fill–pares, parelles i ordre de germans.
- Coordenades de `Layout`: y cap avall (com SVG); GenoPro fa servir y cap amunt.
- La carpeta d'origen es pot canviar amb la variable `GENO_DIR`.

**Les dades personals no entren mai al repositori**: `data/` i `out/` són a `.gitignore`.

## Correccions de dades (fase 1)

`data/definitiu.json` (importat de GenoPro) no es toca mai. Cada canvi és una entrada de `data/correccions.json`
(objecte, camp, valor antic, valor nou, motiu, font, categoria, estat). Estats: `aplicada` (el script la fa),
`proposada` (deducció pendent de vistiplau; no s'aplica) i `per_revisar` (només posa la marca `revisar` a la fitxa).

- `npm run auditar`: genera o amplia `correccions.json` amb les regles de `src/corrections/auditoria.ts`, la taula de llocs
  (`src/corrections/llocs.ts`) i les grafies decidides a `data/grafies.json`. No trepitja les entrades que ja hi són.
- `npm run corregir`: `definitiu.json` + correccions → `definitiu-net.json` (idempotent). `-- --incloure cat1,cat2` aplica
  també les proposades d'aquestes categories; `-- --revertir` desfà el net i comprova que torna a ser el definitiu.
- El visor, el pòster i el banc de proves fan servir `definitiu-net.json` si existeix.

## Visor publicat (fase 2)

El visor de la 0.5 es publica a GitHub Pages i llegeix les dades del full de Google a través d'una web app
d'Apps Script (`apps-script/Codi.gs`, generat amb `npm run gas`), amb un codi d'accés per persona. Al repositori i a la
compilació no hi ha cap dada: els noms que fan servir els scripts de laboratori i les proves amb dades reals
són a `data/casos.json` (ignorat).

```
npm run web        # dist/: index.html + app.js + worker.js (ARBRE_API=<url de la web app> per fixar-ne l'adreça)
npm run decisions  # data/decisions-config.tsv: les decisions del motor per enganxar a la pestanya Config
```

- `src/web/api.ts`: protocol de la web app i resposta → model (`readFull` + generacions).
- `src/web/worker.ts`: el càlcul (motor amb les decisions desades, mapa i plegats) en un worker.
- `src/web/main.ts`: pantalla d'entrada amb el codi; després, `iniciaVisor` (`src/viewer/main.ts`).
- `src/viz/dades.ts`: arbre → MapData, compartit amb el visor local i el pòster.
- `src/node/gas.ts`: executa `Codi.gs` a Node amb els serveis de Google simulats (proves i `npm run decisions`).
- **Disposició:** l'optimitzador del motor (~10 s a l'escriptori, ~30 s a la tauleta) no es fa a cada visita. Les
  seves decisions (uns 600 bytes) es desen a Config (`motor.<arbre>.decisions`); amb elles, el motor fa una sola
  avaluació (~0,1 s) i el mapa és idèntic. Si no hi són, el visor optimitza el primer cop i ho recorda a l'aparell.
- `.github/workflows/pages.yml`: proves, compilació i publicació a cada push a `main`.

## Escriptura segura (fase 3, sessió 3.1)

L'Apps Script ja no s'escriu a mà: `npm run gas` empaqueta `src/gas/main.ts` i el motor d'edició `src/edit/` en un sol
`apps-script/Codi.gs` (fitxer generat, amb un número de versió a la capçalera), que s'enganxa a cada implementació
(la bona i la de proves). Les proves executen exactament aquest fitxer i fallen si no està al dia.

- `src/edit/protocol.ts`: operacions (`editaPersona`, `creaPersona`, `creaUnio`, `afegeixFill`, `treuFill`, `posaParella`,
  `treuParella`, `elimina`, `recupera`, `fixaPosicio`, `desaDecisions`, `desfes`), respostes i format de `CODIS`.
- `src/edit/motor.ts`: validació, aplicació tot o res, registre a `Canvis` (un id d'operació `o<revisió>`), revisió a
  Config, conflictes (mateixes files i un altre usuari des de la revisió del client) i desfer a partir de `Canvis`.
- `src/edit/taula.ts`: les pestanyes per nom de columna; `Magatzem` = full de Google (Apps Script) o memòria (navegador).
- `src/web/api.ts`: `envia()` (POST text/plain, sense preflight CORS) i `aplicaLocal()` (el mateix motor, per al canvi optimista).
- Mai s'esborra cap fila: `eliminada` (última columna de Persones, Unions, Fills i Posicions) i `readFull` les ignora.
- Manteniment des de l'editor d'Apps Script: `preparaFull`, `copiaManual`, `instalaCopiaDiaria` (còpia diària a Drive,
  30 còpies), `provaLector` i `provaEscriptura` (només amb `ENTORN = proves`).
- `tests/escriptura.test.ts`: permisos, operacions, validacions, revisió i conflictes, bloqueig, desfer, còpies.
