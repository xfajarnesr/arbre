# Prova de navegador (4.5) contra tests/e2e/servidor.ts: entrar, mapa, estadístiques, ventall, configuració,
# descàrregues i capçalera compacta. Ús: python3 tests/e2e/prova.py [ordinador|mobil] [carpeta de captures]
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

    # descàrregues (des del menú «⋯» al mòbil, des d'Exporta a l'ordinador)
    def obre_menu():
        if mobil: pg.click('#menumes summary')
        else: pg.click('#exporta summary')
    for text, comprova in [('GEDCOM', lambda d: d.startswith(b'0 HEAD') and b'Xavier' in d), ('Full de càlcul', lambda d: 'xl/workbook.xml' in zipfile.ZipFile(io.BytesIO(d)).namelist())]:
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
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-estadistiques.png', full_page=True)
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
    b.close()

print(f'\n{len(fets)} correctes, {len(errors)} errors')
for e in errors: print('  ', e)
sys.exit(1 if errors else 0)
