# Genera les icones (4.13) a page/icones a partir d'un sol dibuix: quatre línies de colors que s'ajunten en un tronc.
# Ús: python3 scripts/icones.py   (necessita playwright i un Chrome; només cal si es canvia el dibuix)
import pathlib, sys
from playwright.sync_api import sync_playwright
OUT = pathlib.Path(__file__).resolve().parent.parent / 'page/icones'
CHROME = sys.argv[1] if len(sys.argv) > 1 else '/usr/bin/google-chrome'
FONS = '#2E2744'
COLORS = ['#F2B632', '#F0637A', '#5FA2EE', '#5CC585']
def linies(ds, w): return ''.join(f'<path d="{d}" stroke="{c}" stroke-width="{w}" fill="none"/>' for d, c in zip(ds, COLORS))
GRAN = linies(['M11 10v10c0 14 13 9 13 22v14', 'M24.5 10v14c0 9 4.8 9 4.8 18v14', 'M39.5 10v14c0 9-4.8 9-4.8 18v14', 'M53 10v10c0 14-13 9-13 22v14'], 5.4)
# A 16 px, dibuixada sobre la quadrícula de píxels perquè surti nítida.
PETITA = linies(['M3 2v3c0 3 2 2 2 5v4', 'M6 2v5c0 1 1 1 1 3v4', 'M10 2v5c0 1-1 1-1 3v4', 'M13 2v3c0 3-2 2-2 5v4'], 2)
def svg(vb, rx, dins, escala=1):
    g = dins if escala == 1 else f'<g transform="translate({vb*(1-escala)/2} {vb*(1-escala)/2}) scale({escala})">{dins}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb} {vb}"><rect width="{vb}" height="{vb}" rx="{rx}" fill="{FONS}"/>{g}</svg>'
logo = svg(64, 15, GRAN)
(OUT / 'logo.svg').write_text(logo + '\n')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME); pg = b.new_page()
    for nom, n, s in [('favicon-16', 16, svg(16, 3.5, PETITA)), ('favicon-32', 32, logo), ('favicon-48', 48, logo), ('icona-192', 192, logo), ('icona-512', 512, logo),
                      ('maskable-512', 512, svg(64, 0, GRAN, .74)), ('apple-touch-icon', 180, svg(64, 0, GRAN, .88))]:
        pg.set_viewport_size({'width': n, 'height': n})
        pg.set_content(f'<body style="margin:0;background:transparent">{s.replace("<svg ", f"<svg width={n} height={n} style=display:block ")}')
        pg.screenshot(path=str(OUT / f'{nom}.png'), omit_background=True)
    b.close()
