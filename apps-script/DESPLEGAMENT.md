# Desplegament de l'Apps Script (des de la sessió 3.1)

El codi de l'Apps Script és **`apps-script/Codi.gs`**, un fitxer generat (`npm run gas`). No s'edita mai a mà:
s'enganxa sencer. La capçalera porta la versió (p. ex. `Versió del codi: 990df730`); `provaLector` l'escriu al
registre i el visor de proves la mostra en passar per damunt de l'etiqueta PROVES.

Hi ha **dues implementacions**, cadascuna en un projecte d'Apps Script independent:

| | Projecte | Full (`FULL_ID`) | `ENTORN` | Visor |
|---|---|---|---|---|
| Bona | el de la 2.1 | Dades Arbre | (buit) | https://xfajarnesr.github.io/arbre/ |
| Proves | «Arbre (proves)» | Dades Arbre (proves) | `proves` | https://xfajarnesr.github.io/arbre/?api=URL-DE-PROVES |

Els codis de **CODIS** no van mai al repositori (el full de proves també té dades reals).

## Format de CODIS

```json
{"<codi>": {"nom": "Xavi", "arbres": ["fajarnes-rosell", "torres"], "rol": "editor"}}
```

- `nom`: el que surt a la columna «usuari» de Canvis. Obligatori per als editors.
- `arbres`: els arbres que obre el codi; el primer és el que s'obre per defecte (`?arbre=torres` per a un altre).
- `rol`: `lector` (només mirar) o `editor`.
- El format de la 2.1 (`{"arbre": "fajarnes-rosell", "rol": "lector"}`) continua funcionant.

## A. Primer de tot: una còpia a mà del full bo

1. Obre el full **Dades Arbre** → **Fitxer → Fes una còpia**.
2. Nom: `Dades Arbre — còpia abans de la 3.1`. Deixa-la a la mateixa carpeta. **Fes una còpia**.

(No és el full de proves: és una còpia de seguretat que no es toca.)

## B. Entorn de proves

### B1. El full de proves
1. Al full **Dades Arbre** → **Fitxer → Fes una còpia**. Nom: `Dades Arbre (proves)`. **Fes una còpia**.
2. Obre la còpia i copia'n l'id de l'adreça: és el tros entre `/d/` i `/edit`.

### B2. El projecte d'Apps Script de proves
1. Ves a https://script.google.com i obre el projecte de l'arbre (el de la 2.1).
2. Al menú de l'esquerra, **Visió general** (icona «i») → a dalt a la dreta, **Fes una còpia** (icona de dos fulls).
3. A la còpia, clica el títol («Còpia de …») i posa-li `Arbre (proves)`.
4. **Codi.gs**: selecciona-ho tot (Ctrl+A), esborra-ho i enganxa-hi el contingut sencer de `apps-script/Codi.gs`
   (a GitHub: obre el fitxer → botó **Copy raw file**). Desa (Ctrl+S).
5. **appsscript.json**: si no el veus a la llista de fitxers, **Configuració del projecte** (roda dentada) → marca
   **Mostra el fitxer de manifest «appsscript.json» a l'editor**. Substitueix-ne el contingut pel de
   `apps-script/appsscript.json` i desa.
6. **Configuració del projecte → Propietats de l'script → Edita les propietats de l'script**:
   - `FULL_ID` = l'id del full de proves (B1.2). **Comprova que no és el del full bo.**
   - `ENTORN` = `proves`
   - `CODIS` = el JSON de codis de proves que t'he donat al xat (codis diferents dels bons).
   - Si hi ha `CARPETA_COPIES`, esborra-la.
   - **Desa les propietats de l'script**.
7. Torna a l'editor (**Editor**, icona `<>`), tria la funció **preparaFull** al desplegable de dalt i **Executa**.
   Et demanarà permisos nous (fulls, Drive i activadors): **Revisa els permisos** → el teu compte →
   **Configuració avançada** → **Ves a Arbre (proves) (no segur)** → **Permet**. Al registre d'execució ha de dir
   que ha afegit 4 columnes «eliminada» i la clau «revisio».
8. Tria **provaEscriptura** → **Executa**. L'última línia del registre ha de començar amb `✓ Tot correcte`.
   (Canvia les notes de l'arrel, ho desfà i prova una operació impossible. Al full de proves veuràs 2 files noves a
   Canvis i `revisio` = 2 a Config; les notes de l'arrel, igual que abans.)
9. **Implementa → Implementació nova** → roda dentada → **Aplicació web**. Descripció: `proves 3.1`.
   **Executa com a: Jo**. **Qui hi té accés: Qualsevol usuari**. **Implementa**. Copia l'**URL de l'aplicació web**.
10. Obre `https://xfajarnesr.github.io/arbre/?api=` + l'URL del pas 9 i entra amb el codi d'editor de proves.
    Ha de sortir el mapa amb l'etiqueta vermella **PROVES** a dalt. (El codi que hi recordis no esborra el del visor bo.)

## C. La implementació bona

Fes-ho quan les proves hagin anat bé.

1. A script.google.com, obre el projecte bo (el de la 2.1).
2. Enganxa el nou `Codi.gs` i el nou `appsscript.json` (com a B2.4 i B2.5) i desa.
3. **Propietats de l'script**: `CODIS` al format nou, **conservant els codis que ja feu servir** (si no, el visor
   de cada aparell els haurà de tornar a escriure). Per a cada entrada, afegeix `nom` i canvia `"arbre": "x"` per
   `"arbres": ["x"]`. Afegeix-hi el teu codi d'editor. No posis `ENTORN`.
4. Executa **copiaManual** i dona els permisos nous (com a B2.7). Comprova a Drive que hi ha la carpeta
   `Arbre — còpies de seguretat` amb una còpia `(manual)`.
5. Executa **preparaFull** (afegeix les columnes «eliminada» buides i `revisio` = 0; no toca cap dada).
6. Executa **instalaCopiaDiaria**. A **Activadors** (icona del rellotge) ha de sortir `copiaDiaria`, cada dia,
   de 3 a 4 de la matinada. Les còpies diàries es guarden a la mateixa carpeta i se'n conserven les 30 últimes
   (les més velles van a la paperera de Drive, on encara es poden recuperar 30 dies). Les manuals no s'esborren mai.
7. Executa **provaLector**: el registre ha de dir `revisió 0` i la versió del codi.
8. **Implementa → Gestiona les implementacions** → la implementació activa → llapis → **Versió: Versió nova** →
   **Implementa**. L'URL no canvia, així que el visor (variable `ARBRE_API`) no s'ha de tocar.
9. Obre https://xfajarnesr.github.io/arbre/ i comprova que l'arbre s'obre com sempre, sense etiqueta PROVES.

## Cada vegada que canviï el codi

`npm run gas` (les proves fallen si `Codi.gs` no està al dia) → enganxar `Codi.gs` primer al projecte de proves
→ **Gestiona les implementacions → Versió nova** → provar amb `?api=` → el mateix al projecte bo.

## Canvis de la 3.2

El `Codi.gs` de la 3.2 afegeix l'operació `creaLloc`, la consulta de revisió (`?nomes=revisio&des=N`) i l'historial
d'una persona (`?historial=<id>`, només editors). Cal tornar a executar **preparaFull** un cop a cada full
(afegeix la columna `eliminada` a **Llocs**; no toca cap dada) i publicar una **Versió nova**.

## Fotos (3.4)

**Permís:** cap de nou. Les fotos es desen amb `DriveApp`, que necessita l'abast `drive` (veure i gestionar els fitxers de Drive). L'Apps Script ja el tenia des de la 3.1 per a les còpies de seguretat (fer una còpia del full, que no ha creat l'script, tampoc no es pot fer amb `drive.file`). `appsscript.json` no canvia, així que Google no torna a demanar autorització.

Per a cada projecte (primer el de proves, després el bo):

1. **Només al bo:** executa `copiaManual`.
2. Enganxa el `Codi.gs` nou i desa (Ctrl+S).
3. Executa `preparaFull`. Crea la pestanya **Fotos** al full i la carpeta privada **«Arbre — fotos (privada)»** a l'arrel del Drive (en desa l'id a la propietat `CARPETA_FOTOS`). No toca cap dada.
4. **Només a proves:** executa `provaFotos` → ha d'acabar amb «✓ Tot correcte» (puja una foto de 16 px a l'arrel, la llegeix, comprova que és privada i desfà la pujada).
5. *Implementa → Gestiona les implementacions → llapis → Versió nova → Implementa* (mateixa URL).
6. Executa `provaLector`: ara la línia porta també «Fotos N».

**La carpeta de fotos no s'ha de compartir mai amb enllaç.** Si algú ho fa, la propera pujada la torna privada; `revisaFotos` repassa tots els fitxers i els torna privats. L'Apps Script només serveix fitxers que siguin dins d'aquesta carpeta (encara que algú toqui a mà la columna «fitxer» de la pestanya Fotos).

Treure una foto la marca com a eliminada a la pestanya Fotos; el fitxer es queda a Drive (es pot desfer).

## Diversos arbres i persones compartides (3.5)

**Permís:** cap de nou (`appsscript.json` no canvia).

Per a cada projecte (primer el de proves, després el bo):

1. **Només al bo:** executa `copiaManual`.
2. Enganxa el `Codi.gs` nou i desa (Ctrl+S).
3. Executa `preparaFull`: afegeix la columna **«eliminada»** a la pestanya Compartides (enllaçar persones entre arbres es pot desfer). No toca cap dada.
4. *Implementa → Gestiona les implementacions → llapis → Versió nova → Implementa* (mateixa URL).
5. Executa `provaLector`.

Què canvia per a qui fa servir el visor:

- **Un codi pot obrir diversos arbres** (la llista «arbres» de `CODIS`) i l'aparell pot recordar **diversos codis**: el nom de l'arbre de la capçalera és un desplegable per canviar d'arbre o afegir un altre codi sense sortir. «Surt» oblida tots els codis i les còpies desades en aquell aparell.
- **Persones compartides** (pestanya Compartides): la fitxa diu «També a l'arbre …» amb «Obre-la allà». Les dades i les fotos d'una persona compartida només s'editen a la seva **fitxa principal** (la fila amb `canonica` = TRUE) i es veuen a tots els arbres; el parentiu de cada arbre s'edita a cada arbre.
- Per **afegir a un arbre una persona que ja és a un altre** (com l'Hèlia al Torres): a la fitxa del pare o la mare, *Afegeix → Fill o filla → És a un altre arbre*, cercar-la i *Afegeix*. Es crea la fitxa, s'enllaça a Compartides i la de l'altre arbre en queda com a fitxa principal. Es pot desfer.
- Cada arbre obert queda a la memòria de la pestanya (tornar-hi és instantani) i, per als codis recordats, a la memòria de l'aparell: en entrar surt a l'instant i només es torna a baixar si el full ha canviat.
- Dos aparells del mateix usuari ara compten com dos usuaris en els conflictes: si l'ordinador i la tauleta toquen el mateix camp, el segon rep l'avís en lloc de trepitjar el primer.

## Edició gran, camps nous, divorci i límit de fotos (4.2)

**Permís:** cap de nou (`appsscript.json` no canvia).

Per a cada projecte (primer el de proves, després el bo):

1. **Només al bo:** executa `copiaManual`.
2. Enganxa el `Codi.gs` nou i desa (Ctrl+S).
3. Executa `preparaFull`: afegeix al final de **Persones** les columnes «professio» i «mort_causa», i al final d'**Unions** «divorci», «div_data» i «div_lloc». No toca cap dada.
4. *Implementa → Gestiona les implementacions → llapis → Versió nova → Implementa* (mateixa URL).
5. Executa `provaLector`.

Què canvia per a qui fa servir el visor:

- «Edita les dades», totes les persones noves d'«Afegeix» i «Edita la unió» (a «Parelles») s'obren en una **finestra gran** (pantalla sencera al mòbil) amb els camps agrupats. **Esc** tanca (si hi ha canvis, primer avisa) i **Ctrl+Retorn** desa.
- **Professió** (diverses, separades per «;») i **causa de la mort**: a la fitxa, a les estadístiques (professions més freqüents; causes, quan n'hi ha prou) i al GEDCOM (`OCCU`, `DEAT/CAUS`).
- **Divorci** a cada unió (sí/no, data i lloc): «Divorciats el 1975» a la fitxa, línia grisa a ratlles amb «//» al mapa, «exparella» al parentiu i `DIV` al GEDCOM.
- **Llocs nous**: n'hi ha prou amb el nom; la comarca o província i el país (per als de fora) són opcionals. Es desen com «Lió (França)» o «Tolosa (Alta Garona, França)».
- **Fotos:** el servidor tampoc no deixa tenir més de **2 fotos actives** per persona (la de carnet i una de cos sencer). «Canvia-la» continua funcionant; les persones que ja en tinguin més es poden editar i treure, però no se n'hi poden afegir.

## Coordenades dels llocs (4.6)

**Permís:** potser un de nou. `ubicaLlocs` fa servir el geocodificador de Google (`Maps.newGeocoder()`, servei
integrat de l'Apps Script, sense clau ni cost per a uns centenars de llocs). Si en executar-la Google demana
autorització, l'accepta el Xavi; si diu que falta un abast al manifest, cal afegir-lo a `appsscript.json`.

Per a cada projecte (primer el de proves, després el bo):

1. **Només al bo:** executa `copiaManual`.
2. Enganxa el `Codi.gs` nou i desa (Ctrl+S).
3. Executa `preparaFull`: afegeix al final de **Llocs** la columna «per_revisar». No toca cap dada.
4. *Implementa → Gestiona les implementacions → llapis → Versió nova → Implementa* (mateixa URL).
5. Executa `provaLector`.
6. Executa `ubicaLlocs`: posa latitud i longitud als llocs que no en tenen («nom local, comarca o província, país»;
   si no el troba, sense la comarca) i els marca «per_revisar». No toca els que ja en tenen. El registre diu quants
   n'ha ubicat, l'operació de Canvis (usuari «ubicaLlocs») i quins no ha trobat. Tornar-la a executar només
   prova els que encara no en tenen.
7. Si el resultat no agrada: `desfesUbicacio` desfà l'última execució (les operacions queden a la propietat
   `UBICA_OPS`). Cada lloc també es pot corregir des del visor.

Què canvia per a qui fa servir el visor (només editors):

- **Menú ⋯ → Llocs**: llista dels llocs amb quantes persones en fan servir cada un; filtres «Sense coordenades»,
  «Per revisar» i «Possibles repetits»; un mapa petit (Leaflet amb el fons d’OpenStreetMap en gris clar —CARTO Positron demana clau—, que es baixa
  només en obrir la pantalla, `mapa.js`).
- Triar un lloc el posa al mapa amb un **pin que es pot arrossegar**; un lloc sense coordenades es posa **tocant
  el mapa**. «Correcte» desa el pin (i els canvis de nom, comarca o país) i el marca com a revisat. Canviar el
  nom canvia totes les fitxes que el fan servir.
- **Possibles repetits**: parelles amb el nom semblant o els pins a menys de 2 km. «Queda X» ensenya primer què
  canviarà (naixements, defuncions, unions i divorcis que passen d'un a l'altre) i «Fusiona» ho fa; l'altre lloc
  queda eliminat. «No són el mateix» la treu de la llista (en aquell aparell). Tot es pot desfer des de l'avís.

## Adreces, notes múltiples i 3 + 3 fotos (4.7)

**Permís:** cap de nou.

Per a cada projecte (primer el de proves, després el bo):

1. **Només al bo:** executa `copiaManual`.
2. Enganxa el `Codi.gs` nou i desa (Ctrl+S).
3. Executa `preparaFull`: crea les pestanyes **Adreces** i **Notes** (només la capçalera) i afegeix al final de
   **Fotos** les columnes «tipus» (carnet o cos) i «quan» (edat o any). No toca cap dada.
4. *Implementa → Gestiona les implementacions → llapis → Versió nova → Implementa* (mateixa URL).
5. Executa `provaLector`.
6. Quan el Xavi vulgui (no és obligatori: el visor llegeix les dues formes), executa `migraNotes`: la nota de
   cada fitxa (columna «notes» de Persones) passa a la pestanya Notes com una nota sense títol i la columna es buida.
   Va per lots de 25 persones (uns 35 s cadascun al bo); cada lot és una operació de Canvis (usuari «migraNotes») i
   queda a la propietat `NOTES_OPS`. Passats 4 minuts no comença cap lot més i el registre diu «Temps esgotat»:
   torna-la a executar i continua on s'ha quedat. No toca les persones eliminades ni les còpies de persones compartides d'un altre arbre.
7. Si el resultat no agrada: `desfesMigracioNotes` les desfà totes (de la més nova a la més vella). Cada nota
   també es pot corregir o treure des del visor.

Què canvia al visor:

- **Finestra d'edició gran**: grups nous **Cases on ha viscut** i **Notes** amb targetes; sempre n'hi ha una de
  buida al final per afegir-ne una altra. Cada casa: lloc (amb l'autocompletat i «+ Crea el lloc»), des de, fins a
  (dates en català), carrer i número, i nota. Cada nota: títol opcional i text. «×» la treu en desar (es pot desfer).
  La nota d'abans surt com a «Nota de la fitxa»: si es toca, passa a la pestanya Notes.
- **Fitxa**: «Cases on ha viscut» (lloc · carrer, període i nota) i «Notes» (amb el títol en negreta).
- **Fotos**: fins a **3 de carnet i 3 de cos sencer**, cadascuna amb «Edat o any» («12 anys» o «1955»: el visor
  calcula l'altre amb el naixement). «★ Principal» tria la de la fitxa i el mapa. Ja no hi ha «Canvia-la»: treu-ne
  una i afegeix-ne una altra.
- **Llocs**: reanomenar o fusionar un lloc també canvia les adreces; la llista diu quantes adreces el fan servir.
- **GEDCOM**: cada casa és un `RESI` (`DATE FROM … TO …`, `PLAC`, `ADDR`, `NOTE`); cada nota de la pestanya, un
  `NOTE` amb `_TITOL`. **Excel**: les pestanyes Adreces i Notes, si n'hi ha.

## 5.3 — Biografia

1. Enganxa `Codi.gs` i desa. Abans, al full bo, `copiaManual`.
2. Executa `preparaFull`: afegeix la columna **biografia** al final de **Persones**. No toca res més.
3. «Versión nueva» de la implementació, i després publicar el visor (en aquest ordre: el visor nou dona error en desar
   una biografia si el full encara no té la columna).

Al visor: apartat **Biografia** a dalt de la fitxa (substitueix la frase automàtica), i les notes passen a dir-se
**Notes de recerca**, plegades al final. GEDCOM: `NOTE` amb `_BIOGRAFIA`.
