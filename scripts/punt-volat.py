# El punt volat (U+00B7) d'Overpass té amplada zero: va bé a «l·l» però enganxa «1956 · Vic» a la paraula del costat.
# Aquest script en fa una versió amb amplada, només amb aquest caràcter (uns 500 bytes per pes), a page/fonts/.
#   pip install fonttools brotli && python3 scripts/punt-volat.py
from pathlib import Path
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

APP = Path(__file__).resolve().parent.parent
for pes in (300, 400, 700):
    f = TTFont(APP / f'node_modules/@fontsource/overpass/files/overpass-latin-{pes}-normal.woff2')
    o = Options(layout_features=[], hinting=False, notdef_outline=False, name_IDs=[])
    s = Subsetter(o); s.populate(unicodes=[0xB7]); s.subset(f)
    nom = f.getBestCmap()[0xB7]
    g = f['glyf'][nom]
    ample = (g.xMax - g.xMin) + round(f['head'].unitsPerEm * 0.09)
    dx = (ample - (g.xMax - g.xMin)) // 2 - g.xMin
    g.coordinates.translate((dx, 0)); g.recalcBounds(f['glyf'])
    f['hmtx'][nom] = (ample, g.xMin)
    # A Overpass consta com a marca (GDEF): el navegador li posaria amplada zero igualment
    for t in ('GDEF', 'GPOS', 'GSUB'):
        if t in f: del f[t]
    f.flavor = 'woff2'
    d = APP / f'page/fonts/punt-volat-{pes}.woff2'; f.save(d)
    print(d.name, d.stat().st_size, 'bytes, amplada', ample, '/', f['head'].unitsPerEm)
