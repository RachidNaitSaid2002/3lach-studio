"""Build 3lach.ai logo SVGs. The mark is traced 1:1 from brand/logo/3lach-logo-transparent.png
(ring r 370-420, disc #0B0B10, gradient TL->BR, "AI" glyphs). Wordmark text is outlined from Cairo (OFL).
Run: uv run --with fonttools --with uharfbuzz python brand/tools/make_logo.py"""
import json, pathlib
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = pathlib.Path(__file__).resolve().parents[1]
T = json.loads((ROOT / "tokens.json").read_text())
C = T["colors"]; g0, g1 = C["gradient"]

MARK = f'''<defs><linearGradient id="ring" x1="120" y1="120" x2="960" y2="960" gradientUnits="userSpaceOnUse">
<stop offset="0" stop-color="{g0}"/><stop offset="1" stop-color="{g1}"/></linearGradient></defs>
<circle cx="540" cy="540" r="420" fill="url(#ring)"/>
<circle cx="540" cy="540" r="370" fill="{C['bg']}"/>
<path fill="{C['accent']}" fill-rule="evenodd" d="M344 666L430 432H517L603 666H523L513 633H431L421 666ZM447 580L472 497L497 580Z"/>
<rect x="635" y="432" width="75" height="234" fill="{C['accent']}"/>'''

def mark_svg(size=1080):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 1080 1080">{MARK}</svg>\n'

def text_path(text, font_path, wght, size):
    vf = TTFont(font_path)
    axes = {a.axisTag: a for a in vf["fvar"].axes}
    loc = {"wght": wght}
    if "slnt" in axes: loc["slnt"] = 0
    f = instantiateVariableFont(vf, loc)
    tmp = ROOT / "fonts" / f".tmp-{wght}.ttf"; f.save(tmp)
    blob = hb.Blob.from_file_path(str(tmp)); face = hb.Face(blob); font = hb.Font(face)
    buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties(); hb.shape(font, buf)
    upem = face.upem; s = size / upem
    gs = f.getGlyphSet(); order = f.getGlyphOrder()
    pen = SVGPathPen(gs); x = 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]
        tp = TransformPen(pen, (s, 0, 0, -s, (x + pos.x_offset) * s, 0))
        gs[name].draw(tp); x += pos.x_advance
    tmp.unlink()
    asc = f["hhea"].ascent * s
    return pen.getCommands(), x * s, asc

def wordmark(fg, dim, bgfill=None):
    d, w, asc = text_path("3lach", ROOT / "fonts/Cairo-VF.ttf", 1000, 300)
    d2, w2, _ = text_path(".ai", ROOT / "fonts/Cairo-VF.ttf", 1000, 300)
    pad = 60; mark = 380; gap = 50
    W = int(pad + mark + gap + w + w2 + pad); H = int(mark + 2 * pad)
    base = pad + mark / 2 + 105
    x0 = pad + mark + gap
    bg = f'<rect width="{W}" height="{H}" fill="{bgfill}"/>' if bgfill else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{bg}'
            f'<g transform="translate({pad},{pad}) scale({mark/1080})">{MARK}</g>'
            f'<path fill="{fg}" transform="translate({x0:.1f},{base:.1f})" d="{d}"/>'
            f'<path fill="{C["accent"]}" transform="translate({x0 + w:.1f},{base:.1f})" d="{d2}"/></svg>\n')

out = ROOT / "logo"
(out / "3lach-mark.svg").write_text(mark_svg())
(out / "3lach-wordmark-on-dark.svg").write_text(wordmark(C["text"], C["muted"]))
(out / "3lach-wordmark-on-light.svg").write_text(wordmark(C["ink"], C["muted"]))
print("ok")
