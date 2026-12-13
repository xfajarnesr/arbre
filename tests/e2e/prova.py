# Prova de navegador (4.5, ampliada a la 4.2) contra tests/e2e/servidor.ts: entrar, mapa, finestra d'edició gran
# (professió, causa de la mort, divorci, lloc sense província), estadístiques, ventall, configuració, descàrregues,
# capçalera compacta, fotos i (4.6) la pantalla «Llocs». Ús: python3 tests/e2e/prova.py [ordinador|mobil] [carpeta de captures]
import sys, zipfile, io
from playwright.sync_api import sync_playwright

MODE = sys.argv[1] if len(sys.argv) > 1 else 'ordinador'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp'
URL = 'http://localhost:8766/?api=http://localhost:8766/api'
CHROME = '/usr/bin/google-chrome'
errors, fets = [], []

def ok(cond, que):
    (fets if cond else errors).append(que)
    print(('✓ ' if cond else '✗ ') + que)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME)
    mobil = MODE == 'mobil'
    ctx = b.new_context(viewport={'width': 390, 'height': 800} if mobil else {'width': 1300, 'height': 850}, has_touch=mobil, is_mobile=mobil, accept_downloads=True)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    pg.goto(URL)
    pg.fill('#codi', 'edi'); pg.click('#entra')
    pg.wait_for_selector('body.llest', timeout=30000)
    ok(pg.locator('#map .p').count() > 30, 'mapa amb persones')
    ok(pg.locator('header .logo').count() == 1, 'logo a la capçalera')
    h = pg.evaluate("document.querySelector('header').offsetHeight")
    ok(h < (120 if mobil else 80), f'capçalera de {h} px')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-mapa.png')

    # ── 4.2: finestra d'edició gran ──────────────────────────────────────────
    def obre(nom):
        pg.fill('#cerca', nom); pg.wait_for_timeout(200); pg.keyboard.press('Enter'); pg.wait_for_timeout(700)
    def desa():
        if mobil: pg.click('#editor button[type=submit]')
        else: pg.keyboard.press('Control+Enter')
        pg.wait_for_selector('#editor', state='hidden', timeout=10000)
        pg.wait_for_selector('#panelcos .estat.fet', timeout=15000)
    obre('Enric')
    pg.click('#panelcos [data-d=edita]'); pg.wait_for_timeout(300)
    caixa = pg.locator('#editor .caixa')
    bb = caixa.bounding_box()
    ok(pg.is_visible('#editor') and bb['width'] >= (380 if mobil else 900), f'finestra gran ({int(bb["width"])}×{int(bb["height"])})')
    ok(all(pg.locator(f'#editor fieldset.grup legend', has_text=t).count() == 1 for t in ['Nom i sexe', 'Naixement', 'Defunció', 'Vida', 'Notes i fonts']), 'camps agrupats (Nom i sexe · Naixement · Defunció · Vida · Notes i fonts)')
    if not mobil:
        vis = pg.evaluate("() => { const c = document.querySelector('#editor .cosf'); return c.scrollHeight <= c.clientHeight + 4 }")
        ok(vis, 'a l’ordinador es veuen tots els camps sense desplaçar')
    pg.fill('#editor input[data-k=professio]', 'pagès; teixidor')
    pg.fill('#editor input[data-k=mort_causa]', 'Accident')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok(pg.is_visible('#editor') and 'sense desar' in pg.inner_text('#editor .resum'), 'Esc amb canvis avisa i no tanca')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-edita.png')
    desa()
    txt = pg.inner_text('#panelcos')
    ok('Professió' in txt and 'teixidor' in txt and 'Causa de la mort' in txt and 'Accident' in txt, 'fitxa: professió i causa de la mort')
    # divorci des de «Edita la unió»
    pg.locator('#panelcos .unio', has_text='Glòria').locator('[data-d=editaunio]').click(); pg.wait_for_timeout(300)
    ok(pg.locator('#editor legend', has_text='Divorci').count() == 1, 'Edita la unió obre la finestra gran')
    pg.fill('#editor input[data-k$=".div_data"]', '1985')
    ok(pg.is_checked('#editor input[data-k$=".divorci"]'), 'una data de divorci marca «Es van divorciar»')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-unio.png')
    desa()
    ok('Divorciats el 1985' in pg.inner_text('#panelcos'), 'fitxa: «Divorciats el 1985»')
    pg.wait_for_timeout(500)
    ok(pg.locator('#links path.dv').count() == 2 and pg.locator('#divs path').count() == 1, 'mapa: línia de la parella a ratlles amb «//»')
    pg.click('#tancapanel') if pg.is_visible('#tancapanel') else None
    pg.wait_for_timeout(400)
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-divorci.png')
    # persona nova (Afegeix) amb un lloc sense província ni comarca, només país
    obre('Enric')
    pg.click('#panelcos [data-d=afegeix][data-rel=fill]'); pg.wait_for_timeout(300)
    ok(pg.is_visible('#editor') and pg.locator('#editor legend', has_text='Vida').count() == 1, 'Afegeix fill a la finestra gran, amb els mateixos grups')
    pg.fill('#editor input[data-k=noms]', 'Lluc')
    pg.fill('#editor input[data-k=naix_data]', 'cap a 1983')
    pg.fill('#editor input[data-k=naix_lloc]', 'Lió'); pg.wait_for_timeout(200)
    pg.click('#editor [data-d=nou][data-k=naix_lloc]'); pg.wait_for_timeout(200)
    pg.fill('#editor [data-nl=pais]', 'França'); pg.wait_for_timeout(100)
    ok('«Lió (França)»' in pg.inner_text('#editor .nouform'), 'lloc nou: només el nom i el país')
    pg.click('#editor [data-d=afegeixlloc]'); pg.wait_for_timeout(200)
    pg.fill('#editor input[data-k=professio]', 'Mestre')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-afegeix.png')
    if mobil: pg.click('#editor button[type=submit]')
    else: pg.keyboard.press('Control+Enter')
    pg.wait_for_selector('#editor', state='hidden', timeout=10000)
    pg.wait_for_selector('#panelcos [data-d=obre]', timeout=15000)
    # el mapa es recol·loca amb la persona nova (al worker): si encara no hi és, «Obre-la» no fa res; es torna a provar
    for _ in range(6):
        if pg.locator('#panelcos [data-d=obre]').count(): pg.click('#panelcos [data-d=obre]')
        try:
            pg.wait_for_function("document.querySelector('#panelcos').innerText.includes('Mestre')", timeout=2000); break
        except Exception: pass
    t2 = pg.inner_text('#panelcos')
    ok('Lió (França)' in t2 and 'Mestre' in t2, 'persona nova amb el lloc nou i la professió')
    # estadístiques: professions
    pg.click('#obreestad'); pg.wait_for_timeout(300)
    est = pg.inner_text('#estadistiques')
    ok('Professions més freqüents' in est and 'teixidor' in est, 'estadístiques: professions')
    pg.click('#estadistiques [data-tanca]')

    # descàrregues (des del menú «⋯» al mòbil, des d'Exporta a l'ordinador)
    def obre_menu():
        if mobil: pg.click('#menumes summary')
        else: pg.click('#exporta summary')
    for text, comprova in [('GEDCOM', lambda d: d.startswith(b'0 HEAD') and b'Xavier' in d and b'1 OCCU teixidor' in d and b'1 DIV\n2 DATE 1985' in d and b'2 CAUS Accident' in d), ('Full de càlcul', lambda d: 'xl/workbook.xml' in zipfile.ZipFile(io.BytesIO(d)).namelist())]:
        obre_menu()
        with pg.expect_download() as dl:
            pg.locator(('#menumes' if mobil else '#exporta') + ' .opcions button', has_text=text).first.click()
        dades = open(dl.value.path(), 'rb').read()
        ok(comprova(dades), f'descàrrega {text} ({len(dades)} bytes, {dl.value.suggested_filename})')
    # capçalera neta: Eliminades i Surt només al menú ⋯; «Compacta» explicat
    ok(not pg.is_visible('#surt') and not pg.is_visible('#boteliminades'), 'Surt i Eliminades fora de la capçalera')
    if not mobil:
        ok('cosins' in (pg.get_attribute('#plegatots', 'title') or ''), 'Compacta explicat en passar-hi per sobre')
        pg.click('#plegatots'); pg.wait_for_timeout(600)
        ok(pg.inner_text('#plegatots').strip() == 'Mostra-ho tot', 'Compacta → Mostra-ho tot')
        pg.click('#plegatots'); pg.wait_for_timeout(600)
        pg.click('#menumes summary'); pg.wait_for_timeout(200); ok(pg.locator('#menumes .opcions button', has_text='Surt').count() == 1 and pg.locator('#menumes .opcions button', has_text='Eliminades').count() == 1, 'menú ⋯ amb Eliminades i Surt')
        pg.screenshot(path=f'{OUT}/e2e-{MODE}-menu.png'); pg.keyboard.press('Escape')
    if mobil:
        pg.click('#menumes summary'); ok(pg.locator('#menumes .opcions button', has_text='Surt').count() == 1, 'menú ⋯ amb Surt')
        pg.screenshot(path=f'{OUT}/e2e-{MODE}-menu.png')
        pg.mouse.click(200, 500); ok(not pg.eval_on_selector('#menumes', 'd=>d.open'), 'menú ⋯ es tanca tocant fora')

    # estadístiques
    pg.click('#obreestad'); pg.wait_for_timeout(300)
    ok(pg.locator('#estadistiques .tile').count() == 6, 'estadístiques: 6 xifres')
    ok('de 8' in pg.inner_text('#estadistiques'), 'estadístiques: avantpassats coneguts')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-estadistiques.png', full_page=True); pg.wait_for_timeout(300)
    pg.click('#estadistiques [data-tanca]')

    # ventall de l'arrel
    pg.fill('#cerca', 'Xavier'); pg.wait_for_timeout(200); pg.keyboard.press('Enter'); pg.wait_for_timeout(600)
    pg.click('[data-acc=ventall]'); pg.wait_for_timeout(300)
    ok(pg.locator('#ventall path.seg[data-id]').count() >= 20, 'ventall amb avantpassats')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-ventall.png')
    pg.click('#ventall [data-tanca]')

    # fotos (4.5c): carnet i cos sencer, ja retallades; canviar-la no en deixa més de dues
    import tempfile
    from PIL import Image, ImageDraw
    def foto(w, h, color):
        im = Image.new('RGB', (w, h), color); d = ImageDraw.Draw(im)
        d.ellipse((w*0.35, h*0.15, w*0.65, h*0.45), fill=(240, 200, 170)); d.rectangle((w*0.3, h*0.45, w*0.7, h*0.95), fill=(60, 60, 140))
        f = tempfile.NamedTemporaryFile(suffix='.jpg', delete=False); im.save(f.name, quality=85); return f.name
    pg.fill('#cerca', 'Laia'); pg.wait_for_timeout(200); pg.keyboard.press('Enter'); pg.wait_for_timeout(600)
    if mobil and pg.is_visible('#panel .amplia'): pass
    for slot, fitxer in [('carnet', foto(1600, 1200, (200, 220, 240))), ('cos', foto(900, 1600, (220, 240, 200))), ('carnet', foto(1000, 1000, (250, 230, 200)))]:
        pg.locator(f'.galeria input[data-slot={slot}]').set_input_files(fitxer)
        pg.wait_for_selector('#pujafoto [data-ok]', timeout=10000)
        if slot == 'cos': pg.screenshot(path=f'{OUT}/e2e-{MODE}-enquadra.png')
        pg.click('#pujafoto [data-ok]')
        pg.wait_for_selector(f'.galeria figure.{slot}', timeout=15000)
        pg.wait_for_timeout(800)
    figs = pg.locator('.galeria figure.cela').count()
    ok(figs == 2 and pg.locator('.galeria .tira').count() == 0, f'fotos: carnet + cos sencer ({figs}), sense més')
    dims = pg.evaluate("[...document.querySelectorAll('.galeria figure.cela img')].map(i => i.naturalWidth + 'x' + i.naturalHeight)")
    ok(len(dims) == 2 and all(int(d.split('x')[0]) < int(d.split('x')[1]) for d in dims), f'fotes retallades en vertical {dims}')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-fotos.png')
    pg.keyboard.press('Escape')

    # configuració
    pg.click('#menumes summary') if mobil else None
    if mobil: pg.locator('#menumes .opcions button', has_text='Configuració').click()
    else: pg.click('#obreconfig')
    pg.click('[data-joc=daltonisme]'); pg.click('#configuracio [data-tanca] >> nth=0')
    ok('#D55E00' in (pg.evaluate("localStorage.getItem('arbre.preferencies')") or '').upper(), 'colors desats')

    # ── 4.6: pantalla «Llocs» (menú ⋯) ────────────────────────────────────────
    def filtre(f):
        pg.click(f'#llocs [data-f={f}]'); pg.wait_for_timeout(250)
    def compte(f):
        return int(pg.inner_text(f'#llocs [data-f={f}] b'))
    def desa_llocs(boto='[data-correcte]'):
        pg.click(f'#llocs {boto}')
        pg.wait_for_selector('#llocs .detall .estat.fet', timeout=15000)
    pg.click('#menumes summary'); pg.wait_for_timeout(200)
    ok(pg.locator('#menumes .opcions button', has_text='Llocs').count() == 1, 'menú ⋯ amb «Llocs»')
    pg.locator('#menumes .opcions button', has_text='Llocs').click()
    pg.wait_for_selector('#llocs .leaflet-container', timeout=15000)
    ok(pg.evaluate("!!window.ArbreLeaflet") and pg.evaluate("[...document.scripts].some(s => s.src.endsWith('mapa.js'))"), 'Leaflet (mapa.js) carregat en obrir la pantalla')
    ok(compte('sense') == 2 and compte('revisar') == 3 and compte('repetits') == 1, f'filtres: sense {compte("sense")}, per revisar {compte("revisar")}, repetits {compte("repetits")}')
    ok('persones' in pg.inner_text('#llocs .llista'), 'llista amb el nombre de persones de cada lloc')
    ok(pg.locator('#llocs .leaflet-interactive').count() >= 3, 'mapa amb els punts dels llocs')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-llocs.png')
    # un lloc per revisar: moure el pin (ordinador) i «Correcte»
    filtre('revisar')
    pg.locator('#llocs button.lloc', has_text='Sabadell').click(); pg.wait_for_timeout(400)
    ok(pg.locator('#llocs .pinlloc').count() == 1, 'el lloc triat té el pin')
    lat0 = pg.input_value('#llocs [data-c=lat]')
    if not mobil:
        bb = pg.locator('#llocs .pinlloc').bounding_box()
        x, y = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] - 6
        pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 30, y + 40, steps=8); pg.mouse.move(x + 60, y + 80, steps=8); pg.mouse.up(); pg.wait_for_timeout(300)
        ok(pg.input_value('#llocs [data-c=lat]') != lat0, f'arrossegar el pin canvia les coordenades ({lat0} → {pg.input_value("#llocs [data-c=lat]")})')
    desa_llocs()
    ok(compte('revisar') == 2, 'Correcte: el lloc queda revisat')
    # un lloc sense coordenades: tocar el mapa hi posa el pin
    filtre('sense')
    pg.locator('#llocs button.lloc', has_text='Vic').click(); pg.wait_for_timeout(300)
    ok('toca el mapa' in pg.inner_text('#llocs .detall'), 'lloc sense coordenades: demana tocar el mapa')
    pg.locator('#llocs .leaflet-container').click(position={'x': 120, 'y': 90}); pg.wait_for_timeout(300)
    ok(pg.locator('#llocs .pinlloc').count() == 1 and pg.input_value('#llocs [data-c=lat]') != '', 'tocar el mapa posa el pin')
    desa_llocs()
    ok(compte('sense') == 1, 'Vic ja té coordenades (queda Lió, creat abans des del visor)')
    # repetits: Caldas de Montbuy → Caldes de Montbui, veient abans què canviarà
    filtre('repetits')
    pg.locator('#llocs button.tria').first.click(); pg.wait_for_timeout(300)
    pg.locator('#llocs .detall button', has_text='Queda «Caldes de Montbui»').click(); pg.wait_for_timeout(300)
    prev = pg.inner_text('#llocs .detall')
    ok('Naixement de' in prev and 'Caldas de Montbuy' in prev and 'Canviarà (2)' in prev, 'fusió: ensenya abans què canviarà')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-fusio.png')
    desa_llocs('[data-fusiona]')
    ok(compte('repetits') == 0 and pg.locator('#llocs button.lloc', has_text='Caldas').count() == 0, 'fusionats: un sol lloc')
    # es pot desfer des de l'avís
    pg.click('#avisos [data-op]'); pg.wait_for_timeout(1500)
    ok(compte('repetits') == 1, 'desfer la fusió torna els dos llocs')
    pg.click('#llocs [data-tanca]')
    ok(not pg.is_visible('#llocs'), 'la pantalla es tanca')
    b.close()

print(f'\n{len(fets)} correctes, {len(errors)} errors')
for e in errors: print('  ', e)
sys.exit(1 if errors else 0)
