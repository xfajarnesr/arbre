# Ventall de qui és en dos arbres. Servidor: DOS=1 npx tsx tests/e2e/servidor.ts. Ús: python3 tests/e2e/prova_ventall.py [ordinador|mobil] [carpeta]
import sys
from playwright.sync_api import sync_playwright
MODE = sys.argv[1] if len(sys.argv) > 1 else 'ordinador'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp'
URL = 'http://localhost:8766/?api=http://localhost:8766/api'
errors = []
def ok(c, que):
    print(('✓ ' if c else '✗ ') + que)
    if not c: errors.append(que)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome'); mobil = MODE == 'mobil'
    def entra(codi):
        pg = b.new_context(viewport={'width': 390, 'height': 800} if mobil else {'width': 1300, 'height': 850}, has_touch=mobil, is_mobile=mobil).new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(URL); pg.fill('#codi', codi); pg.click('#entra'); pg.wait_for_selector('body.llest', timeout=30000); pg.wait_for_selector('#porta', state='detached')
        return pg
    def ventall(pg, nom):
        if mobil and pg.is_visible('#botocerca'): pg.click('#botocerca')
        pg.fill('#cerca', nom); pg.wait_for_timeout(200); pg.keyboard.press('Enter'); pg.wait_for_timeout(600)
        pg.click('[data-acc=ventall]'); pg.wait_for_timeout(2500)
        return ' '.join(pg.locator('#ventall path.seg[data-id] title').all_text_contents())
    pg = entra('dos'); n = ventall(pg, 'Pau')
    ok(all(x in n for x in ('Jordi', 'Montse', 'Oriol', 'Berta', 'Narcís', 'Neus')), 'des de l’arbre del pare: les dues branques')
    pg.screenshot(path=f'{OUT}/ventall-dos-{MODE}.png')
    pg.locator('#ventall path.seg[data-id^="mare:"]').first.click(force=True); pg.wait_for_timeout(200)
    ok('Mostra-la a l’arbre' in pg.inner_text('.peu-ventall'), 'una persona de l’altre arbre: hi porta')
    pg.click('#ventall [data-centra]'); pg.wait_for_timeout(200); ok('Ventall d’ascendents de' in pg.inner_text('#ventalltitol') and pg.locator('#ventall path.seg[data-id]').count() == 2, 's’hi pot centrar el ventall')
    pg.locator('#ventall path.seg[data-id]').first.click(force=True); pg.click('#ventall [data-mapa]'); pg.wait_for_timeout(2500)
    ok('Mare' in pg.inner_text('#titol') and 'Narcís' in pg.inner_text('#panelcos'), f'obre l’altre arbre ({pg.inner_text("#titol")})')
    n = ventall(pg, 'Jana'); ok(all(x in n for x in ('Jordi', 'Montse', 'Oriol', 'Narcís', 'Joan')), 'des de l’arbre de la mare: les dues branques')
    pg = entra('edi'); n = ventall(pg, 'Pau')
    ok('Jordi' in n and 'Oriol' not in n and 'cal tenir-ne el codi' in pg.inner_text('.peu-ventall'), 'sense el codi de l’altre arbre: ho diu i no ensenya res')
    b.close()
print(errors or 'tot bé'); sys.exit(bool(errors))
