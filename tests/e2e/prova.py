# Prova de navegador (4.5, ampliada a la 4.2) contra tests/e2e/servidor.ts: entrar, mapa, finestra d'edició gran
# (professió, causa de la mort, divorci, lloc sense província), estadístiques, ventall, configuració, descàrregues,
# capçalera compacta, fotos, (4.6) la pantalla «Llocs», (4.7) adreces, notes múltiples i 3 + 3 fotos, i (4.8) la columna de generacions i la fitxa gran, (4.9) la pantalla «Mapa», (4.10) la vista «Migracions» i (4.11) la vista «Metro» i la distància per generació, i (4.13b) les estadístiques noves. Ús: python3 tests/e2e/prova.py [ordinador|mobil] [carpeta de captures]
import sys, re, zipfile, io
from playwright.sync_api import sync_playwright

MODE = sys.argv[1] if len(sys.argv) > 1 else 'ordinador'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp'
URL = 'http://localhost:8766/?api=http://localhost:8766/api'
CHROME = '/usr/bin/google-chrome'
errors, fets = [], []

def ok(cond, que):
    (fets if cond else errors).append(que)
    print(('✓ ' if cond else '✗ ') + que)

def espera(pg, cond, timeout):
    # wait_for_function avalua text dins de la pàgina i la política de seguretat (CSP) no el deixa: es mira des de fora
    for _ in range(timeout // 100):
        if pg.evaluate(f'!!({cond})'): return
        pg.wait_for_timeout(100)
    raise TimeoutError(cond)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME)
    mobil = MODE == 'mobil'
    ctx = b.new_context(viewport={'width': 390, 'height': 800} if mobil else {'width': 1300, 'height': 850}, has_touch=mobil, is_mobile=mobil, accept_downloads=True)
    pg = ctx.new_page()
    fallades = []
    pg.on('pageerror', lambda e: fallades.append(str(e)))
    pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    pg.on('console', lambda m: errors.append(f'CSP: {m.text[:200]}') if 'Content Security Policy' in m.text else None)
    pg.goto(URL); pg.wait_for_timeout(300)
    # ── 4.13: entrada ────────────────────────────────────────────────────────
    ok(pg.locator('#linies .linia path').count() == 8 and 'Tota la família' in pg.inner_text('#porta'), 'entrada: vuit línies i què és l’aplicació')
    ok(not re.search('Vidal|Roca|Prova', pg.inner_text('body')) and pg.title() == 'Arbre genealògic', 'entrada: cap nom abans del codi')
    pg.click('#entra'); ok('Escriu el codi' in pg.inner_text('#estat') and pg.get_attribute('#codi', 'aria-invalid') == 'true', 'entrada: sense codi, ho diu')
    pg.fill('#codi', 'dolent'); ok(pg.is_visible('#veu') and not pg.is_visible('#enganxa') and 'amagat' in pg.get_attribute('#codi', 'class'), 'entrada: el codi surt amagat, amb l’ull per veure’l')
    pg.click('#veu'); ok('amagat' not in (pg.get_attribute('#codi', 'class') or '') and pg.get_attribute('#veu', 'aria-label') == 'Amaga el codi', 'entrada: ensenya el codi'); pg.click('#veu')
    pg.click('#entra'); pg.wait_for_selector('#estat.error', timeout=15000)
    ok('no és correcte' in pg.inner_text('#estat') and pg.evaluate("document.activeElement.id") == 'codi', 'entrada: codi dolent, error clar i el camp a punt')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-entrada.png')
    pg.evaluate("() => { const d = new DataTransfer(); d.setData('text', '  edi\\n'); const i = document.querySelector('#codi'); i.select(); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }")
    ok(pg.input_value('#codi') == 'edi' and pg.inner_text('#estat') == '', 'entrada: enganxar treu els espais i esborra l’error')
    pg.check('#recorda')
    pg.evaluate("window.__T = []; new MutationObserver(() => window.__T.push(document.querySelector('#estat')?.textContent)).observe(document.querySelector('#estat'), { childList: true, characterData: true, subtree: true })")
    pg.click('#entra')
    pg.wait_for_selector('body.llest', timeout=30000)
    pg.wait_for_selector('#porta', state='detached', timeout=4000)
    textos = [t for t in pg.evaluate('window.__T') if t]
    ok('Buscant la família…' in textos and not any(re.search('disposició|full|script', t, re.I) for t in textos), f'entrada: textos per a la família {textos}')
    # amb el codi recordat s'entra de seguida, sense veure el camp
    pg.reload(); pg.wait_for_selector('#porta', state='attached')
    ok(not pg.is_visible('#codi'), 'amb el codi recordat, el camp no surt')
    pg.wait_for_selector('body.llest', timeout=30000); pg.wait_for_selector('#porta', state='detached', timeout=4000)
    tt = pg.evaluate('window.__TEMPS__'); ok(tt['deCau'], f'codi recordat: entra amb la còpia de l’aparell ({tt})')
    ok(pg.locator('#map .p').count() > 30, 'mapa amb persones')
    ok(pg.locator('header .logo').count() == 1, 'logo a la capçalera')
    h = pg.evaluate("document.querySelector('header').offsetHeight")
    ok(h < (60 if mobil else 70), f'capçalera de {h} px')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-mapa.png')

    # ── 4.13: ningú no es pot moure ni fixar ─────────────────────────────────
    pos = "() => Object.fromEntries([...document.querySelectorAll('#map .p')].map(e => [e.dataset.id, e.style.transform]))"
    pg.fill('#cerca', 'Enric'); pg.wait_for_timeout(200); pg.keyboard.press('Enter'); pg.wait_for_timeout(700)
    abans = pg.evaluate(pos); w0 = pg.get_attribute('#world', 'transform'); n0 = pg.evaluate("fetch('/peticions').then(r => r.text())")
    cb = pg.locator('#map .p[data-f="0"]').bounding_box(); cx, cy = cb['x'] + cb['width'] / 2, cb['y'] + cb['height'] / 2
    if mobil:
        pg.evaluate("""([x, y]) => { const t = document.elementFromPoint(x, y), f = (n, dx) => t.dispatchEvent(new PointerEvent(n, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x + dx, clientY: y })); f('pointerdown', 0); for (let i = 1; i < 9; i++) f('pointermove', i * 10); f('pointerup', 80); }""", [cx, cy])
    else:
        pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 90, cy + 5, steps=10); pg.mouse.up()
    pg.wait_for_timeout(500)
    ok(pg.evaluate(pos) == abans and pg.get_attribute('#world', 'transform') != w0, 'arrossegar la fitxa triada mou la vista, però cap fitxa')
    ok(pg.locator('#fixabarra').count() == 0 and pg.locator('.agulla').count() == 0 and 'Fixa' not in pg.inner_text('body') and 'fixa-la' not in pg.inner_text('#panelcos') and pg.evaluate("fetch('/peticions').then(r => r.text())") == n0, 'ni barra «Fixa-la aquí», ni agulla, ni cap petició al full')
    if mobil: pg.click('#tancapanel'); pg.wait_for_timeout(400)
    # controls del mapa que no tapen fitxes (al mòbil són al peu, fora del mapa)
    z, mw = pg.locator('.zoom').bounding_box(), pg.locator('#mapwrap').bounding_box()
    if mobil: ok(z['y'] >= mw['y'] + mw['height'] - 1 and pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'mòbil: els botons del zoom són fora del mapa')
    if not mobil: pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    k0 = pg.get_attribute('#world', 'transform'); pg.click('#zin'); pg.wait_for_timeout(200); ok(pg.get_attribute('#world', 'transform') != k0, 'el zoom funciona'); pg.click('#zout')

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
    grups = ['Nom i sexe', 'Naixement', 'Defunció', 'Vida', 'Biografia', 'Cases on ha viscut', 'Notes de recerca', 'Fonts i revisió']
    ok(all(pg.locator(f'#editor fieldset.grup legend', has_text=t).count() >= 1 for t in grups), 'camps agrupats (' + ' · '.join(grups) + ')')
    if not mobil:
        vis = pg.evaluate("() => { const c = document.querySelector('#editor .cosf'), g = document.querySelector('#editor .g-vida'); return g.getBoundingClientRect().bottom <= c.getBoundingClientRect().bottom + 4 }")
        ok(vis, 'a l’ordinador es veuen el nom, el naixement, la defunció i la vida sense desplaçar')
    # 4.7: cases on ha viscut i notes (targetes, sempre una de buida al final)
    ok(pg.locator('#editor [data-llista=adr] .targeta').count() == 1 and pg.locator('#editor [data-llista=adr] .targeta.nova').count() == 1, 'adreces: una targeta buida per afegir-ne')
    ok(pg.locator('#editor [data-llista=nota] .targeta', has_text='Nota de la fitxa').count() == 1 and pg.locator('#editor [data-llista=nota] .targeta.nova').count() == 1, 'notes: la nota d’abans i una de buida')
    pg.fill('#editor input[data-k="adr.0.lloc"]', 'Caldes'); pg.wait_for_timeout(200)
    pg.click('#editor [data-o="adr.0.lloc"] [data-d=lloc] >> nth=0'); pg.wait_for_timeout(150)
    ok(pg.input_value('#editor input[data-k="adr.0.lloc"]') == 'Caldes de Montbui', 'adreça: el lloc amb l’autocompletat de Llocs')
    ok(pg.locator('#editor [data-llista=adr] .targeta').count() == 2 and pg.locator('#editor [data-llista=adr] .targeta.nova').count() == 1, 'en omplir la buida n’apareix una altra')
    pg.fill('#editor input[data-k="adr.0.carrer"]', 'c/ Major, 3')
    pg.fill('#editor input[data-k="adr.0.des_de"]', 'cap a 1980')
    ok('Entès' in pg.inner_text('#editor [data-i="adr.0.des_de"]'), 'adreça: la data s’interpreta com les altres')
    pg.fill('#editor input[data-k="nota.1.titol"]', 'Servei militar')
    pg.fill('#editor textarea[data-k="nota.1.text"]', 'A Melilla, 1976.')
    ok(pg.locator('#editor [data-llista=nota] .targeta').count() == 3, 'notes: n’apareix una altra de buida')
    pg.fill('#editor input[data-k=professio]', 'pagès; teixidor')
    pg.fill('#editor textarea[data-k=biografia]', 'L’Enric va fer de pagès i de teixidor a Caldes.\n\nEls diumenges tocava l’acordió a la plaça.')
    pg.fill('#editor input[data-k=mort_causa]', 'Accident')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok(pg.is_visible('#editor') and 'sense desar' in pg.inner_text('#editor .resum'), 'Esc amb canvis avisa i no tanca')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-edita.png')
    desa()
    txt = pg.inner_text('#panelcos') + (pg.text_content('#panelcos .recerca') if pg.locator('#panelcos .recerca').count() else '')
    ok('Professió' in txt and 'teixidor' in txt and 'Causa de la mort' in txt and 'Accident' in txt, 'fitxa: professió i causa de la mort')
    ok('tocava l’acordió' in txt and not pg.evaluate("document.querySelector('#panelcos .recerca').open"), 'fitxa: biografia, i les notes de recerca plegades')
    ok('Cases on ha viscut' in txt and 'c/ Major, 3' in txt and 'des de cap a 1980' in txt, 'fitxa: cases on ha viscut')
    ok('Servei militar' in txt and 'Pagès a Caldes' in txt, 'fitxa: la nota d’abans i la nova, amb títol')
    # la nota d'abans, amb títol, passa a la pestanya Notes; treure una adreça i desfer-ho
    pg.click('#panelcos [data-d=edita]'); pg.wait_for_timeout(300)
    ok(pg.locator('#editor [data-llista=adr] .targeta').count() == 2, 'en tornar a editar: la casa desada i una de buida')
    pg.fill('#editor input[data-k="nota.0.titol"]', 'Feina')
    pg.click('#editor [data-d=treutargeta][data-t="adr.0"]'); pg.wait_for_timeout(200)
    ok(pg.locator('#editor [data-llista=adr] .targeta').count() == 1 and pg.input_value('#editor input[data-k="nota.0.titol"]') == 'Feina', '× treu la casa (es conserva el que s’ha escrit)')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-adreces.png')
    desa()
    txt = pg.inner_text('#panelcos') + (pg.text_content('#panelcos .recerca') if pg.locator('#panelcos .recerca').count() else '')
    ok('Cases on ha viscut' not in txt and 'Feina' in txt, 'casa treta; la nota d’abans ara té títol')
    pg.click('#panelcos .estat [data-d=desfes]'); pg.wait_for_selector('#panelcos .estat.fet', timeout=15000); pg.wait_for_timeout(300)
    txt = pg.inner_text('#panelcos') + (pg.text_content('#panelcos .recerca') if pg.locator('#panelcos .recerca').count() else '')
    ok('c/ Major, 3' in txt and 'Feina' not in txt and 'Pagès a Caldes' in txt, 'Desfés torna la casa i la nota com era')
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
            espera(pg, "document.querySelector('#panelcos').innerText.includes('Mestre')", timeout=2000); break
        except Exception: pass
    t2 = pg.inner_text('#panelcos')
    ok('Lió (França)' in t2 and 'Mestre' in t2, 'persona nova amb el lloc nou i la professió')
    # estadístiques: professions
    pg.click('#obreestad'); pg.wait_for_timeout(300)
    est = pg.inner_text('#estadistiques')
    ok('També en sabem' in est and 'teixidor' in est, 'estadístiques: professions, en llista petita mentre n’hi ha poques')
    pg.click('#estadistiques [data-tanca]')

    # descàrregues (des del menú «⋯» al mòbil, des d'Exporta a l'ordinador)
    def obre_menu():
        if mobil: pg.click('#menumes summary')
        else: pg.click('#exporta summary')
    for text, comprova in [('GEDCOM', lambda d: d.startswith(b'0 HEAD') and b'Xavier' in d and b'1 OCCU teixidor' in d and b'1 DIV\n2 DATE 1985' in d and b'2 CAUS Accident' in d and b'1 RESI\n2 DATE FROM ABT 1980\n2 PLAC Caldes de Montbui\n2 ADDR c/ Major, 3' in d and b'2 _TITOL Servei militar' in d), ('Full de càlcul', lambda d: 'xl/workbook.xml' in zipfile.ZipFile(io.BytesIO(d)).namelist() and b'Adreces' in zipfile.ZipFile(io.BytesIO(d)).read('xl/workbook.xml'))]:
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
        pg.mouse.click(30, 400); ok(not pg.eval_on_selector('#menumes', 'd=>d.open'), 'menú ⋯ es tanca tocant fora')

    # estadístiques
    pg.click('#obreestad'); pg.wait_for_timeout(300)
    E = '#estadistiques '
    toca = (lambda l: l.tap()) if mobil else (lambda l: l.click())
    ok(pg.locator(E + '.xifra').count() == 5, 'estadístiques: 5 xifres')
    # 4.13b: el riu, primer, amb els colors dels llinatges del mapa
    ok(pg.locator(E + '.targeta').first.get_attribute('data-t') == 'riu', 'estadístiques: el riu és el protagonista')
    cols = pg.evaluate("[...new Set([...document.querySelectorAll('#estadistiques .corrent path')].map(p => p.style.fill))].length")
    ok(cols == 8 and pg.locator(E + '.llegendall button').count() == 8, f'estadístiques: riu i llegenda amb els 8 llinatges ({cols})')
    tots = pg.evaluate("[...document.querySelectorAll('#estadistiques .riu .total')].reduce((a, t) => a + +t.textContent, 0)")
    ok(str(tots) == pg.locator(E + '.xifra b').first.inner_text(), f'estadístiques: el riu porta tothom ({tots})')
    pg.wait_for_timeout(900); pg.screenshot(path=f'{OUT}/e2e-{MODE}-estadistiques.png')
    # cada gràfic, amb el seu equivalent en text i sense cap valor estrany
    ok(pg.evaluate("[...document.querySelectorAll('#estadistiques .graf')].every(g => g.parentElement.querySelector('details table tbody tr') && g.querySelector('svg[aria-label]') && !/NaN|undefined|Infinity/.test(g.innerHTML))"), 'estadístiques: cada gràfic té nom i taula en text')
    pg.locator(E + '[data-t=ventall] summary').click(); ok('Besavis' in pg.inner_text(E + '[data-t=ventall] table') and '8' in pg.inner_text(E + '[data-t=ventall] table'), 'estadístiques: avantpassats coneguts en text')
    pg.locator(E + '[data-t=ventall] summary').click()
    dist = pg.locator(E + '[data-t=distancia]'); dist.locator('summary').click()
    ok('km' in dist.inner_text() and 'Mediana' in dist.inner_text() and 'Enllaços' in dist.inner_text(), 'estadístiques: distància per generació')
    dist.locator('summary').click()
    # cap forat: les targetes de cada fila omplen l'amplada
    forats = pg.evaluate("""() => [...document.querySelectorAll('#estadistiques .targetes, #estadistiques .records')].filter(t => { const w = t.getBoundingClientRect(), fs = {}; for (const c of t.children) { const r = c.getBoundingClientRect(); (fs[Math.round(r.top)] ??= []).push(r); } return Object.values(fs).some(f => Math.abs(Math.max(...f.map(r => r.right)) - w.right) > 2 || Math.max(...f.map(r => r.height)) - Math.min(...f.map(r => r.height)) > 2); }).length""")
    ok(forats == 0, 'estadístiques: cap forat a la graella')
    ok(pg.evaluate("(() => { const c = document.querySelector('#estadistiques .cos'); return c.scrollWidth <= c.clientWidth })()"), 'estadístiques: res no surt de costat')
    # tocar una dada: qui hi ha darrere → fitxa gran → arbre
    toca(pg.locator(E + "[data-t=comarques] .fila").first); pg.wait_for_selector(E + '.quie:not([hidden])')
    ok(pg.locator(E + '.quie li').count() > 5 and pg.locator(E + '.quie h4').count() >= 1, 'estadístiques: tocar una comarca ensenya els pobles i la gent')
    pg.wait_for_timeout(900); pg.screenshot(path=f'{OUT}/e2e-{MODE}-estad-qui.png')
    ok(pg.evaluate("(() => { const t = document.querySelector('#estadistiques .triada').getBoundingClientRect(), q = document.querySelector('#estadistiques .quie').getBoundingClientRect(); return t.bottom <= q.top || t.left < q.left - 40 })()") and 'hi va néixer' in pg.inner_text(E + '.quie') and pg.is_visible(E + '.cap [data-tanca]'), 'estadístiques: la llista no tapa la dada triada ni la capçalera')
    toca(pg.locator(E + '.quie [data-fitxa]').first); pg.wait_for_selector('#fitxagran:not([hidden]) .caixa'); pg.wait_for_timeout(300)
    ok(pg.evaluate("document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#fitxagran') !== null"), 'estadístiques: la fitxa gran s’obre a sobre')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok(pg.is_visible('#estadistiques') and pg.is_visible(E + '.quie'), 'estadístiques: en tancar la fitxa, la llista encara hi és')
    pg.keyboard.press('Escape'); ok(not pg.is_visible(E + '.quie') and pg.is_visible('#estadistiques'), 'estadístiques: Esc tanca la llista, no la pantalla')
    # un punt petit de l'edat de la mort (a prop també val)
    pt = pg.locator(E + '[data-t=vida] circle.punt').first; pt.scroll_into_view_if_needed(); pg.wait_for_timeout(600); bb = pt.bounding_box()
    (pg.touchscreen.tap if mobil else pg.mouse.click)(bb['x'] + bb['width'] / 2, bb['y'] - 6); pg.wait_for_timeout(200)
    ok('Va viure' in pg.inner_text(E + '.quie') and pg.locator(E + '.quie li').count() == 1, 'estadístiques: tocar a prop d’un punt n’ensenya la persona')
    pg.keyboard.press('Escape')
    # amb el teclat: un sol tabulador per gràfic, fletxes a dins i Retorn
    ok(pg.evaluate("[...document.querySelectorAll('#estadistiques .graf')].every(g => g.querySelectorAll('[tabindex=\"0\"]').length === 1)"), 'estadístiques: un sol punt de tabulació per gràfic')
    pg.evaluate("document.querySelector('#estadistiques .riu [tabindex=\"0\"]').focus()"); k0 = pg.evaluate('document.activeElement.dataset.q')
    pg.keyboard.press('ArrowRight'); pg.keyboard.press('ArrowRight'); k1 = pg.evaluate('document.activeElement.dataset.q'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    ok(k0 != k1 and pg.evaluate("document.activeElement.id") == 'quititol', f'estadístiques: fletxes i Retorn amb el teclat ({k0} → {k1})')
    pg.keyboard.press('Escape'); ok(pg.evaluate('document.activeElement.dataset.q') == k1, 'estadístiques: en tancar la llista, el focus torna a la dada')
    # «menys moviment»: res no s'espera ni es mou
    pg.click(E + '[data-tanca]'); pg.emulate_media(reduced_motion='reduce'); pg.click('#obreestad')
    ok(pg.locator(E + '.espera').count() == 0 and pg.evaluate("getComputedStyle(document.querySelector('#estadistiques .corrent')).clipPath") == 'none', 'estadístiques: amb «menys moviment», tot hi és de seguida')
    pg.emulate_media(reduced_motion='no-preference')
    pg.locator(E + '.record').first.click(); nom_r = pg.inner_text(E + '.quie li b')
    pg.locator(E + '.quie [data-arbre]').first.click(); pg.wait_for_timeout(700)
    ok(not pg.is_visible('#estadistiques') and nom_r.split()[0] in pg.inner_text('#panelcos'), f'estadístiques: «Mostra-la a l’arbre» ({nom_r})')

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
    def puja(slot, fitxer, quan=''):
        n = pg.locator(f'.galeria figure.{slot}').count()
        pg.locator(f'.galeria input[data-slot={slot}]').set_input_files(fitxer)
        pg.wait_for_selector('#pujafoto [data-ok]', timeout=10000)
        if quan: pg.fill('#pujafoto [data-c=quan]', quan); pg.wait_for_timeout(100)
        if slot == 'cos': pg.screenshot(path=f'{OUT}/e2e-{MODE}-enquadra.png')
        pg.click('#pujafoto [data-ok]')
        espera(pg, f"document.querySelectorAll('.galeria figure.{slot}').length > {n}", timeout=15000)
        pg.wait_for_selector('.galeria .estat.desant', state='detached', timeout=15000)
        pg.wait_for_timeout(500)
    # 4.7: fins a 3 de carnet i 3 de cos sencer, amb l'edat o l'any; la principal es tria
    puja('carnet', foto(1600, 1200, (200, 220, 240)))
    puja('cos', foto(900, 1600, (220, 240, 200)), '30 anys')
    puja('carnet', foto(1000, 1000, (250, 230, 200)), '1995')
    figs = pg.locator('.galeria figure.cela').count()
    ok(figs == 3 and pg.locator('.galeria figure.carnet').count() == 2 and pg.locator('.galeria figure.cos').count() == 1, f'fotos: 2 de carnet + 1 de cos sencer ({figs})')
    gal = pg.inner_text('.galeria')
    ok('30 anys · ~2017' in gal and '1995 · ~8 anys' in gal, 'edat o any de cada foto, amb l’altre calculat')
    ok(pg.locator('.galeria figure.principal').count() == 1 and pg.locator('.galeria figure.carnet').first.get_attribute('class').find('principal') >= 0, 'la primera de carnet és la principal')
    pg.locator('.galeria figure.carnet >> nth=1').locator('[data-f=principal]').click()
    espera(pg, "document.querySelectorAll('.galeria figure.carnet')[0]?.classList.contains('principal') && document.querySelectorAll('.galeria figure.carnet')[0].innerText.includes('1995')", timeout=15000)
    ok(True, '«★ Principal» canvia la principal (passa al davant)')
    puja('carnet', foto(800, 1000, (230, 200, 240)))
    ok(pg.locator('.galeria figure.carnet').count() == 3 and pg.locator('.galeria input[data-slot=carnet]').count() == 0 and pg.locator('.galeria input[data-slot=cos]').count() == 1, 'amb 3 de carnet ja no se n’hi poden afegir més (de cos sencer, sí)')
    dims = pg.evaluate("[...document.querySelectorAll('.galeria figure.cela img')].map(i => i.naturalWidth + 'x' + i.naturalHeight)")
    ok(len(dims) == 4 and all(int(d.split('x')[0]) < int(d.split('x')[1]) for d in dims), f'fotos retallades en vertical {dims}')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-fotos.png', full_page=True)
    # pantalla sencera: les 4, amb el tipus i l'edat
    pg.locator('.galeria figure.cos [data-f=obre]').click(); pg.wait_for_selector('#visorfoto', timeout=5000)
    vt = pg.inner_text('#visorfoto')
    ok('Cos sencer' in vt and '4 / 4' in vt and '30 anys' in vt, f'visor de fotos: tipus, edat i posició ({' '.join(vt.split())[:60]})')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    # còpia de les fotos (ZIP)
    if mobil: pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    obre_menu()
    with pg.expect_download() as dl:
        pg.locator(('#menumes' if mobil else '#exporta') + ' .opcions button', has_text='Fotos (ZIP)').first.click()
    z = zipfile.ZipFile(dl.value.path()); ns = z.namelist()
    ok(z.testzip() is None and len([n for n in ns if n.endswith('.jpg')]) == 4 and any('cos sencer' in n for n in ns) and 'Llista de les fotos.csv' in ns and all(z.read(n)[:2] == b'\xff\xd8' for n in ns if n.endswith('.jpg')), f'còpia de les fotos: {ns}')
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

    # ── 4.8: columna de generacions (número des de baix, anys, època o parentiu) i fitxa gran ─────────
    gens = pg.evaluate("[...document.querySelectorAll('#gens .gen')].map(e => ({g: +e.dataset.g, num: +e.dataset.num, txt: e.innerText.replace(/\\s+/g, ' ')}))")
    jove = max(gens, key=lambda x: x['g'])
    ok(len(gens) >= 4 and jove['num'] == 1 and min(gens, key=lambda x: x['g'])['num'] == len(gens), f'columna: {len(gens)} generacions numerades des de baix (la més jove és la 1)')
    if mobil:
        ample = pg.evaluate("document.querySelector('#gens .gen').getBoundingClientRect().width")
        ok(ample <= 44 and not any('Pares' in x['txt'] or 'Avis' in x['txt'] for x in gens), f'columna al mòbil: estreta ({ample:.0f} px), només número i anys')
    else:
        ok(any(('Pares' in x['txt'] or 'Avis' in x['txt']) for x in gens), 'columna: Pares, Avis… a sota per defecte (' + ' | '.join(x['txt'] for x in gens[:3]) + ')')
    ok(all(not x['txt'] or __import__('re').search(r'\d{4}', x['txt']) for x in gens), 'columna: anys de naixement')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-columna.png', clip={'x': 0, 'y': 0, 'width': 200 if mobil else 420, 'height': 800 if mobil else 850})
    if not mobil:
        pg.click('#obreconfig')
        pg.click('[data-columna=epoca]'); pg.click('#configuracio [data-tanca] >> nth=0'); pg.wait_for_timeout(200)
        txt = pg.inner_text('#gens')
        ok(any(e in txt for e in ['Restauració', 'Franquisme', 'Democràcia', 'Isabel II', 'Antic Règim']), 'configuració: «Època» posa l’època a la columna')
        pg.click('#obreconfig')
        pg.click('[data-columna=parentiu]'); pg.click('#configuracio [data-tanca] >> nth=0'); pg.wait_for_timeout(200)

    obre('Enric')
    ok(pg.locator('#panelcos [data-acc=fitxagran]').count() == 1, 'botó «Fitxa» al panell')
    pg.click('#panelcos [data-acc=fitxagran]')
    pg.wait_for_selector('#fitxagran .caixa', timeout=5000); pg.wait_for_timeout(500)
    ok(not pg.evaluate("document.querySelector('#fitxagran .bl-notes').open") and 'Notes de recerca' in pg.inner_text('#fitxagran .bl-notes summary'), 'fitxa gran: notes de recerca, plegades')
    ok('tocava l’acordió' in pg.inner_text('#fitxagran .bl-bio') and pg.locator('#fitxagran .frase').count() == 0, 'fitxa gran: biografia, sense la frase automàtica')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-biografia.png')
    pg.click('#fitxagran .bl-notes summary'); pg.wait_for_timeout(200)
    fg = pg.inner_text('#fitxagran')
    fgl = fg.lower()
    bb = pg.locator('#fitxagran .caixa').bounding_box()
    ok(bb['width'] >= (380 if mobil else 1000), f'fitxa gran ({int(bb["width"])}×{int(bb["height"])})')
    ok('Enric' in pg.inner_text('#fitxagran h2') and 'Generació' in fg and 'llinatge' in fgl, 'capçalera: nom, generació i llinatge')
    ok('cases on ha viscut' in fgl and 'c/ Major, 3' in fg and 'des de cap a 1980' in fg, 'fitxa gran: cases on ha viscut')
    ok('teixidor' in fg and 'Accident' in fg and 'Pagès a Caldes' in fg, 'fitxa gran: professions, causa de la mort i notes')
    ok('Divorciats el 1985' in fg and 'família' in fgl and 'la vida' in fgl, 'fitxa gran: parelles amb el divorci, família i la vida')
    enl = pg.locator('#fitxagran .bl-fonts a')
    ok(enl.count() == 1 and enl.inner_text() == 'Padró de prova' and enl.get_attribute('target') == '_blank' and 'Records de família' in fg, 'fitxa gran: fonts, amb l’enllaç en una pestanya nova')
    nf = pg.locator('#fitxagran .arbref button.nf[data-fg]').count(); ok(nf >= 3 and pg.locator('#fitxagran .nf.jo').count() == 1, f'família dibuixada, amb persones clicables ({nf})')
    xoc = pg.evaluate('''() => { const r = [...document.querySelectorAll('#fitxagran .arbref .nf')].map(e => e.getBoundingClientRect()), c = document.querySelector('#fitxagran .arbref').getBoundingClientRect(); return r.some(a => a.left < c.left - 1 || a.right > c.right + 1 || a.bottom > c.bottom + 1) || r.some((a, i) => r.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); }''')
    ok(not xoc and pg.evaluate("(e => e.scrollWidth <= e.clientWidth)(document.querySelector('#fitxagran .cosg'))"), 'família: cap persona trepitjada ni fora')
    ok(pg.locator('#fitxagran .vidal svg circle').count() >= 2 and 'neix' in (pg.get_attribute('#fitxagran .vidal svg', 'aria-label') or ''), 'la vida en una línia')
    try:
        pg.wait_for_selector('#fitxagran .minimapa.leaflet-container', timeout=10000)
        ok(pg.locator('#fitxagran .leaflet-interactive').count() >= 1, f'minimapa amb els seus llocs ({pg.locator("#fitxagran .leaflet-interactive").count()} punts)')
    except Exception:
        ok(False, 'minimapa amb els seus llocs')
    if mobil:
        ordre = pg.evaluate("['bl-bio','bl-familia','bl-linia','bl-vida','bl-cases','bl-llocs','bl-fonts','bl-notes'].map(c => document.querySelector('#fitxagran .' + c)?.getBoundingClientRect().top ?? -1)")
        ok(all(a < b for a, b in zip([o for o in ordre if o >= 0], [o for o in ordre if o >= 0][1:])), 'al mòbil, una columna: biografia, família, línia, dades, cases, llocs, fonts, notes de recerca')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-fitxagran.png')
    pg.locator('#fitxagran .caixa .cosg').evaluate('e => e.scrollTo(0, e.scrollHeight)'); pg.wait_for_timeout(300)
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-fitxagran-baix.png')
    pare = pg.locator('#fitxagran .arbref button.pare[data-fg]').first
    nom_pare = pare.inner_text().split('\n')[0]
    pare.click(); pg.wait_for_timeout(500)
    ok(nom_pare.split(' ')[0] in pg.inner_text('#fitxagran h2'), f'una relació porta a la seva fitxa gran ({nom_pare})')
    ok(nom_pare.split(' ')[0] in pg.inner_text('#panelcos'), 'i el mapa (panell) la segueix')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok(not pg.is_visible('#fitxagran'), 'Esc tanca la fitxa gran')

    # doble clic (o doble toc) a la fitxa del mapa
    obre('Laia'); pg.wait_for_timeout(300)
    if mobil and pg.is_visible('#tancapanel'): pg.click('#tancapanel'); pg.wait_for_timeout(400)
    carta = pg.locator('#map .p', has_text='Laia').first
    cb = carta.bounding_box()
    cx, cy = cb['x'] + cb['width'] / 2, cb['y'] + cb['height'] / 2
    if mobil:
        pg.touchscreen.tap(cx, cy); pg.wait_for_timeout(80); pg.touchscreen.tap(cx, cy)
    else:
        pg.mouse.dblclick(cx, cy)
    try:
        pg.wait_for_selector('#fitxagran .caixa', timeout=4000)
        ok('Laia' in pg.inner_text('#fitxagran h2'), 'doble ' + ('toc' if mobil else 'clic') + ' a la fitxa del mapa obre la fitxa gran')
    except Exception:
        ok(False, 'doble ' + ('toc' if mobil else 'clic') + ' a la fitxa del mapa obre la fitxa gran')
        obre('Laia'); pg.click('#panelcos [data-acc=fitxagran]'); pg.wait_for_selector('#fitxagran .caixa', timeout=5000)
    pg.wait_for_timeout(600)
    tira = pg.inner_text('#fitxagran .bl-fotos')
    ok(pg.locator('#fitxagran .tira figure').count() == 4 and '30 anys · ~2017' in tira and pg.locator('#fitxagran .tira figure.principal').count() == 1, 'fitxa gran: les 4 fotos amb l’edat o l’any i la principal')
    ok(pg.locator('#fitxagran .retrat img').count() == 1, 'capçalera amb la foto principal')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-fitxagran-fotos.png')
    pg.locator('#fitxagran .tira figure.cos button').click(); pg.wait_for_selector('#visorfoto', timeout=5000)
    ok('Cos sencer' in pg.inner_text('#visorfoto'), 'una foto s’obre a pantalla sencera')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    ok(not pg.is_visible('#visorfoto') and pg.is_visible('#fitxagran'), 'Esc tanca la foto i la fitxa gran es queda')
    # 22/12: afegir coses des de la fitxa mateix
    pg.click('#fitxagran .faltag [data-camp=nota], #fitxagran .bl-notes [data-camp=nota]'); pg.wait_for_timeout(400)
    ok(pg.is_visible('#editor') and pg.evaluate("!!document.activeElement.closest('[data-llista=nota] .targeta.nova')"), '«+ Nota» obre l’editor a la nota nova')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-fitxagran-mesnota.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    ok(not pg.is_visible('#editor') and pg.is_visible('#fitxagran'), 'Esc tanca l’editor i la fitxa gran es queda')
    pg.click('#fitxagran .bl-familia [data-rel=fill]'); pg.wait_for_timeout(400)
    ok(pg.evaluate("(e => !!e && e.closest('#editor, #panelcos, dialog, form') !== null && document.elementFromPoint(e.getBoundingClientRect().x + 5, e.getBoundingClientRect().y + 5) === e)(document.activeElement)"), '«+ Fill» obre el formulari, a la vista i a punt per escriure')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-fitxagran-mesfill.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    if not pg.is_visible('#fitxagran'): ok(False, 'la fitxa gran es queda després de cancel·lar')
    pg.click('#fitxagran .botsg [data-fga=edita]'); pg.wait_for_timeout(400)
    ok(pg.is_visible('#editor') and 'Laia' in pg.input_value('#editor input[data-k=noms]'), '«Edita» obre la finestra d’edició gran a sobre')
    pg.fill('#editor input[data-k=professio]', 'Infermera')
    desa()
    pg.wait_for_timeout(300)
    ok(pg.is_visible('#fitxagran') and 'Infermera' in pg.inner_text('#fitxagran'), 'en desar, la fitxa gran es refà amb les dades noves')
    pg.click('#fitxagran [data-fga=tanca]'); pg.wait_for_timeout(200)
    ok(not pg.is_visible('#fitxagran'), '× tanca la fitxa gran')
    # 4.9: pantalla «Mapa»
    pg.goto(URL); pg.wait_for_selector('body.llest', timeout=30000); pg.wait_for_timeout(800)
    if mobil:
        ok(not pg.is_visible('#botmapa'), 'mapa: al mòbil el botó és al menú ⋯')
        pg.click('#menumes summary'); pg.locator('#menumes .opcions button', has_text=re.compile('^Mapa')).click()
    else:
        ok(pg.is_visible('#botmapa'), 'mapa: botó «Mapa» a la capçalera')
        pg.click('#botmapa')
    pg.wait_for_selector('#mapagran .puntm', timeout=10000); pg.wait_for_timeout(500)
    compte = pg.inner_text('#mapagran .compte')
    ok('persones' in compte and 'lloc' in compte, f'mapa: comptador ({compte})')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-mapa.png')
    ok(pg.locator('#mapagran .puntm').count() >= 1, f'mapa: punts ({pg.locator("#mapagran .puntm").count()})')
    # tocar un grup fa zoom fins que se separa
    for _ in range(4):
        g = pg.locator('#mapagran .puntm.grup')
        if not g.count(): break
        g.first.click(); pg.wait_for_timeout(900)
        if pg.is_visible('#mapagran .panellm'): break
    if not pg.is_visible('#mapagran .panellm'):
        pg.locator('#mapagran .puntm[title^="Sabadell"]').click(); pg.wait_for_timeout(500)
    ok(pg.is_visible('#mapagran .panellm') and pg.locator('#mapagran .panellm li').count() > 0, 'mapa: tocar un punt obre la llista')
    li = pg.locator('#mapagran .panellm li').first.inner_text()
    ok('Generació' in li and 'Fitxa' in li and 'Mostra-la a l’arbre' in li, 'mapa: cada persona amb generació, fets i botons')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-mapa-panell.png')
    pg.locator('#mapagran .panellm [data-fitxa]').first.click(); pg.wait_for_selector('#fitxagran .caixa', timeout=5000)
    ok(pg.is_visible('#fitxagran'), 'mapa: «Fitxa» obre la fitxa gran a sobre')
    pg.click('#fitxagran [data-fga=tanca]'); pg.wait_for_timeout(200)
    ok(pg.is_visible('#mapagran'), 'en tancar la fitxa es torna al mapa')
    pg.click('#mapagran [data-tancapanell]'); pg.wait_for_timeout(200)
    # filtres
    def obre_filtres():
        if mobil and not pg.is_visible('#mapagran .filtresm'): pg.click('#mapagran .obrefiltres'); pg.wait_for_timeout(200)
    def n_persones():
        return int(pg.inner_text('#mapagran .compte').split()[0])
    obre_filtres()
    tot = n_persones()
    pg.click('#mapagran [data-tipus=naixement]'); pg.wait_for_timeout(300)
    ok(n_persones() <= tot and pg.get_attribute('#mapagran [data-tipus=naixement]', 'aria-pressed') == 'false', f'filtre de tipus ({n_persones()} de {tot})')
    pg.click('#mapagran [data-neteja]'); pg.wait_for_timeout(200)
    pg.click('#mapagran [data-gen="2"]'); pg.wait_for_timeout(300)
    ok(0 < n_persones() < tot, f'filtre de generació ({n_persones()})')
    pg.click('#mapagran [data-gen="2"]'); pg.wait_for_timeout(200)
    pg.click('#mapagran [data-ll="0"]'); pg.wait_for_timeout(300)
    ok(n_persones() < tot, f'filtre de llinatge ({n_persones()})')
    pg.click('#mapagran [data-neteja]'); pg.wait_for_timeout(200)
    pg.check('#mapagran [data-avant]'); pg.wait_for_timeout(300)
    ok(0 < n_persones() < tot and 'Xavier' in pg.inner_text('#mapagran .avant'), f'només els avantpassats de l’arrel ({n_persones()})')
    pg.fill('#mapagran [data-cercade]', 'enri'); pg.wait_for_timeout(200)
    pg.locator('#mapagran .sugg button', has_text='Enric').first.click(); pg.wait_for_timeout(300)
    ok('Enric' in pg.inner_text('#mapagran .avant .marca'), 'avantpassats d’una altra persona')
    pg.click('#mapagran [data-neteja]'); pg.wait_for_timeout(200)
    pg.click('#mapagran [data-color=generacio]'); pg.wait_for_timeout(300)
    ok(pg.locator('#mapagran [data-gen] i').count() > 0 and pg.locator('#mapagran [data-ll] i').count() == 0, 'color per generació')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-mapa-filtres.png')
    pg.click('#mapagran [data-color=llinatge]')
    if mobil:
        pg.click('#mapagran [data-tancafiltres]'); pg.wait_for_timeout(200)
        ok(not pg.is_visible('#mapagran .filtresm'), 'mòbil: «Fet» plega els filtres')
    # «Mostra-la a l'arbre»
    for _ in range(4):
        if pg.is_visible('#mapagran .panellm'): break
        pg.locator('#mapagran .puntm').first.click(); pg.wait_for_timeout(900)
    nom = pg.locator('#mapagran .panellm li b').first.inner_text()
    pg.locator('#mapagran .panellm [data-arbre]').first.click(); pg.wait_for_timeout(700)
    ok(not pg.is_visible('#mapagran') and nom.split()[0] in pg.inner_text('#panelcos'), f'«Mostra-la a l’arbre» ({nom})')
    # «Obre al mapa» des de la fitxa gran
    pg.click('#panelcos [data-acc=fitxagran]'); pg.wait_for_selector('#fitxagran .caixa', timeout=5000)
    pg.click('#fitxagran [data-fga=mapa]'); pg.wait_for_timeout(900)
    ok(pg.is_visible('#mapagran') and not pg.is_visible('#fitxagran') and nom.split()[0] in pg.inner_text('#mapagran .xippersona') and pg.inner_text('#mapagran .compte').startswith('1 persona'), '«Obre al mapa»: només els llocs d’aquesta persona')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-mapa-persona.png')
    pg.click('#mapagran [data-tothom]'); pg.wait_for_timeout(300)
    ok(not pg.is_visible('#mapagran .xippersona') and n_persones() == tot, '«Mostra’ls tots»')
    # 4.10: vista «Migracions» (mateixos filtres)
    ok(not pg.is_visible('#mapagran .temps'), 'a «Llocs» no hi ha línia del temps')
    pg.click('#mapagran [data-vista=migracions]'); pg.wait_for_timeout(500)
    ok(pg.get_attribute('#mapagran .vistes [data-vista=migracions]', 'aria-pressed') == 'true' and 'altre poble' in pg.inner_text('#mapagran .compte'), f'migracions: vista i comptador ({pg.inner_text("#mapagran .compte")})')
    for _ in range(4):
        if pg.locator('#mapagran .toc').count() >= 2: break
        pg.click('#mapagran .leaflet-control-zoom-in'); pg.wait_for_timeout(600)
    ok(pg.locator('#mapagran .toc').count() >= 2, f'migracions: fletxes ({pg.locator("#mapagran .toc").count()})')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-migracions.png')
    def mogudes():
        return int(re.search(r'els pares: (\d+)', pg.inner_text('#mapagran .compte')).group(1))
    mog = mogudes()
    # tocar de debò una fletxa, al mig de l'arc
    def toca_fletxa():
        pts = pg.evaluate("""() => [...document.querySelectorAll('#mapagran .toc')].map(e => { const q = e.getPointAtLength(e.getTotalLength() * .5), m = e.getScreenCTM(); return [q.x * m.a + m.e, q.y * m.d + m.f] })""")
        for x, y in pts:
            if not pg.evaluate("([x, y]) => !!document.elementFromPoint(x, y)?.closest('.toc')", [x, y]): continue
            if mobil: pg.touchscreen.tap(x, y)
            else: pg.mouse.click(x, y)
            pg.wait_for_timeout(400)
            return True
        return False
    ok(toca_fletxa() and pg.is_visible('#mapagran .panellm'), 'migracions: tocar una fletxa obre el panell')
    pg.wait_for_timeout(400)
    vis = pg.evaluate("() => { const e = document.querySelector('#mapagran .fletxa.triada path:not(.halo)').getBoundingClientRect(), p = document.querySelector('#mapagran .panellm').getBoundingClientRect(); const x = (e.left + e.right) / 2, y = (e.top + e.bottom) / 2; return !(x > p.left && y > p.top) && x > 0 && y > 0 }")
    ok(vis, 'migracions: el panell no tapa la fletxa triada')
    txt = pg.inner_text('#mapagran .panellm')
    ok('→' in txt and 'km en línia recta' in txt and 'De ' in txt and 'Fitxa' in txt, 'migracions: llocs, distància, qui va arribar i de qui venia')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-migracions-panell.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok(pg.is_visible('#mapagran') and not pg.is_visible('#mapagran .panellm'), 'Esc tanca la llista, no el mapa')
    # línia del temps
    ok(pg.inner_text('#mapagran .temps output') == 'Tot', 'línia del temps: de sortida, tot')
    pg.click('#mapagran [data-play]'); pg.wait_for_timeout(200)
    d0, n0 = pg.inner_text('#mapagran .temps output'), mogudes()
    ok(re.match(r'\d{4}–\d\d$', d0) is not None and n0 < mog, f'▶ comença per la primera dècada ({d0}, {n0} de {mog})')
    pg.click('#mapagran [data-rapid]'); pg.wait_for_timeout(1700)
    d1 = pg.inner_text('#mapagran .temps output')
    ok(int(d1[:4]) - int(d0[:4]) >= 20, f'×2: avança ({d1})')
    pg.click('#mapagran [data-play]'); d2 = pg.inner_text('#mapagran .temps output'); pg.wait_for_timeout(1300)
    ok(pg.inner_text('#mapagran .temps output') == d2, 'pausa')
    pg.locator('#mapagran .temps input').evaluate("e => { e.value = 1960; e.dispatchEvent(new Event('input', { bubbles: true })) }"); pg.wait_for_timeout(300)
    ok(pg.inner_text('#mapagran .temps output') == '1960–69' and n0 <= mogudes() <= mog, f'lliscador ({mogudes()} el 1960)')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-migracions-1960.png')
    pg.locator('#mapagran .temps input').evaluate("e => { e.value = e.max; e.dispatchEvent(new Event('input', { bubbles: true })) }"); pg.wait_for_timeout(300)
    ok(pg.inner_text('#mapagran .temps output') == 'Tot' and mogudes() == mog, 'al final, tot')
    # filtres i trasllats d'una vida
    obre_filtres()
    ok(pg.locator('#mapagran [data-tipus]').count() == 0 and pg.locator('#mapagran [data-mov]').count() == 2, 'migracions: filtre de moviments')
    pg.click('#mapagran [data-gen="2"]'); pg.wait_for_timeout(300)
    ok(mogudes() < mog, f'migracions: filtre de generació ({mogudes()} de {mog})')
    pg.click('#mapagran [data-gen="2"]'); pg.check('#mapagran [data-avant]'); pg.wait_for_timeout(300)
    ok(0 < mogudes() < mog, f'migracions: només els avantpassats ({mogudes()})')
    pg.click('#mapagran [data-neteja]'); pg.click('#mapagran [data-mov=vida]'); pg.wait_for_timeout(300)
    ok('es van traslladar' in pg.inner_text('#mapagran .compte'), f'trasllats dins d’una vida ({pg.inner_text("#mapagran .compte")})')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-migracions-filtres.png')
    pg.click('#mapagran [data-neteja]')
    if mobil: pg.click('#mapagran [data-tancafiltres]')
    pg.click('#mapagran [data-vista=llocs]'); pg.wait_for_timeout(300)
    ok(n_persones() == tot and pg.locator('#mapagran .toc').count() == 0, 'tornar a «Llocs»: tot com abans')
    # 4.11: vista «Metro»
    pg.click('#mapagran [data-vista=metro]'); pg.wait_for_timeout(400)
    cm = pg.inner_text('#mapagran .compte')
    ok('Orígens de Xavier' in cm and 'pobles' in cm, f'metro: vista i comptador ({cm})')
    ok(pg.is_visible('#mapagran .planol') and not pg.is_visible('#mapagran .temps') and not pg.is_visible('#mapagran .leaflet-container'), 'metro: el plànol, sense mapa ni línia del temps')
    nl = pg.locator('#mapagran .tocl').count()
    ok(nl >= 4 and pg.locator('#mapagran .es').count() > nl, f'metro: {nl} línies i {pg.locator("#mapagran .es").count()} estacions')
    ok(pg.locator('#mapagran .buida').count() > 0, 'metro: estacions buides on no en sabem el lloc')
    caixes = pg.evaluate("""() => { const r = s => document.querySelector('#mapagran ' + s).getBoundingClientRect(); const m = r('.metro'), n = r('.noms'), p = [...document.querySelectorAll('#mapagran .es')].at(-1).getBoundingClientRect(), e = document.querySelector('#mapagran .metro'); return { esq: n.left - m.left, dins: p.right <= m.right + 1 && p.left >= n.right - 1 && p.bottom <= m.bottom + 1 && p.top >= m.top, despl: e.scrollWidth > e.clientWidth, w: m.width } }""")
    ok(abs(caixes['esq']) < 1 and caixes['dins'], f'metro: noms a l’esquerra i la persona a la vista ({caixes})')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-metro.png')
    if not mobil:
        ok(not caixes['despl'], 'metro: a l’ordinador hi cap d’ample')
        pg.set_viewport_size({'width': 1300, 'height': 420}); pg.wait_for_timeout(300)
        pg.click('#mapagran [data-vista=llocs]'); pg.click('#mapagran [data-vista=metro]'); pg.wait_for_timeout(400)
        baix = pg.evaluate("""() => { const e = document.querySelector('#mapagran .metro'), m = e.getBoundingClientRect(), p = [...document.querySelectorAll('#mapagran .es')].at(-1).getBoundingClientRect(); return [e.scrollHeight > e.clientHeight, e.scrollWidth > e.clientWidth, p.bottom <= m.bottom && p.top >= m.top] }""")
        ok(baix == [True, False, True], f'metro: en una finestra baixa, només desplaçament vertical i la persona a la vista ({baix})')
        pg.set_viewport_size({'width': 1300, 'height': 850}); pg.wait_for_timeout(300)
    if mobil:
        ok(caixes['despl'], 'metro: al mòbil es desplaça de costat')
        pg.evaluate("document.querySelector('#mapagran .metro').scrollLeft = 0"); pg.wait_for_timeout(200)
        ok(pg.evaluate("Math.abs(document.querySelector('#mapagran .noms').getBoundingClientRect().left) < 1"), 'metro: en desplaçar-se, els noms dels pobles es queden fixos')
        pg.screenshot(path=f'{OUT}/e2e-{MODE}-metro-esquerra.png')
        pg.evaluate("document.querySelector('#mapagran .metro').scrollLeft = 9999"); pg.wait_for_timeout(200)
    def toca(x, y):
        if mobil: pg.touchscreen.tap(x, y)
        else: pg.mouse.click(x, y)
        pg.wait_for_timeout(400)
    # una estació: el punt ha de ser visible i tocable de debò
    pt = pg.evaluate("""() => { for (const e of [...document.querySelectorAll('#mapagran .es:not(.buida)')].reverse()) { const r = e.querySelector('.ca').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (document.elementFromPoint(x, y)?.closest('.es') === e) return [x, y, e.getAttribute('aria-label')] } }""")
    toca(pt[0], pt[1])
    txt = pg.inner_text('#mapagran .panellm') if pg.is_visible('#mapagran .panellm') else ''
    ok('en aquesta generació' in txt and 'Fitxa' in txt and 'Mostra-la a l’arbre' in txt, f'metro: tocar una estació n’obre la gent ({pt[2]})')
    ok(pg.locator('#mapagran .es.triada').count() == 1, 'metro: l’estació queda marcada')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-metro-estacio.png')
    pg.locator('#mapagran .panellm [data-fitxa]').first.click(); pg.wait_for_selector('#fitxagran .caixa', timeout=5000)
    pg.click('#fitxagran [data-fga=tanca]'); pg.wait_for_timeout(200)
    ok(pg.is_visible('#mapagran .planol'), 'metro: en tancar la fitxa es torna al plànol')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    ok(pg.is_visible('#mapagran .planol') and not pg.is_visible('#mapagran .panellm'), 'metro: Esc tanca la llista, no el mapa')
    # una línia
    pt = pg.evaluate("""() => { for (const e of document.querySelectorAll('#mapagran .tocl')) { const L = e.getTotalLength(), m = e.getScreenCTM(); for (let k = 1; k < 60; k++) { const q = e.getPointAtLength(L * k / 60), x = q.x * m.a + m.e, y = q.y * m.d + m.f; if (document.elementFromPoint(x, y) === e && [[16, 0], [-16, 0], [0, 16], [0, -16]].every(([i, j]) => !document.elementFromPoint(x + i, y + j)?.closest('.es'))) return [x, y, e.getAttribute('aria-label')] } } }""")
    toca(pt[0], pt[1])
    txt = pg.inner_text('#mapagran .panellm') if pg.is_visible('#mapagran .panellm') else ''
    ok(txt.count('Fitxa') > 1 and 'Línia ' in txt and 'avantpassat' in txt, f'metro: tocar una línia n’obre el recorregut ({pt[2]})')
    ok(pg.locator('#mapagran .li[opacity="0.16"]').count() > 0, 'metro: les altres línies s’apaguen')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-metro-linia.png')
    pg.click('#mapagran [data-tancapanell]'); pg.wait_for_timeout(200)
    # filtres: només els que tenen sentit
    obre_filtres()
    ok(all(pg.locator(f'#mapagran .filtresm [data-{k}]').count() == 0 for k in ('color', 'tipus', 'mov', 'gen', 'avant')) and pg.locator('#mapagran .filtresm [data-ll]').count() == nl, 'metro: només els filtres de persona i llinatge')
    pg.locator('#mapagran .filtresm [data-ll]').first.click(); pg.wait_for_timeout(300)
    ok(pg.locator('#mapagran .tocl').count() == 1 and pg.locator('#mapagran .filtresm [data-ll]').count() == nl, 'metro: filtre de llinatge')
    pg.click('#mapagran [data-neteja]'); pg.wait_for_timeout(200)
    ok(pg.locator('#mapagran .tocl').count() == nl, 'metro: «Treu els filtres»')
    pg.fill('#mapagran [data-cercade]', 'jordi'); pg.wait_for_timeout(200)
    pg.locator('#mapagran .sugg button', has_text='Jordi').first.click(); pg.wait_for_timeout(300)
    ok('Orígens de Jordi' in pg.inner_text('#mapagran .compte') and pg.locator('#mapagran .tocl').count() >= 1, f'metro: una altra persona ({pg.inner_text("#mapagran .compte")})')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-metro-altra.png')
    pg.fill('#mapagran [data-cercade]', 'laia'); pg.wait_for_timeout(200)
    pg.locator('#mapagran .sugg button', has_text='Laia').first.click(); pg.wait_for_timeout(300)
    ok('Encara no hi ha plànol' in pg.inner_text('#mapagran .metro'), 'metro: sense avantpassats coneguts, un missatge')
    pg.screenshot(path=f'{OUT}/e2e-{MODE}-metro-buit.png')
    pg.click('#mapagran .filtresm [data-neteja] >> nth=-1'); pg.wait_for_timeout(200)
    if mobil: pg.click('#mapagran [data-tancafiltres]')
    pg.click('#mapagran [data-vista=llocs]'); pg.wait_for_timeout(300)
    ok(n_persones() == tot and pg.is_visible('#mapagran .leaflet-container') and not pg.is_visible('#mapagran .metro'), 'del metro a «Llocs»: tot com abans')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok(not pg.is_visible('#mapagran'), 'Esc tanca el mapa')
    ok(not fallades, f'cap error de JavaScript {fallades[:2]}')
    b.close()

print(f'\n{len(fets)} correctes, {len(errors)} errors')
for e in errors: print('  ', e)
sys.exit(1 if errors else 0)
