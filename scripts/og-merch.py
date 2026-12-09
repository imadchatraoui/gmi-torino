# Anteprima dei link a gmitorino.org/merch (1200x630): stessa impaginazione di og-home.jpg,
# al posto del titolo il tabellone a palette «MERCH / INCOMING» della pagina con la password.
# Sul Mac (usa il font di sistema SF Pro e Pillow):
#   python3 scripts/og-merch.py public/og-merch.jpg public/brand/gmi-torino-640.png
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = sys.argv[1]
LOGO = sys.argv[2]
S = 2  # disegno a doppia risoluzione, poi riduco: bordi morbidi
W, H = 1200 * S, 630 * S
CREAM = (255, 252, 235)
SF = '/System/Library/Fonts/SFNS.ttf'


def font(size, weight, opsz=None):
    f = ImageFont.truetype(SF, size * S)
    f.set_variation_by_axes([100, opsz or min(96, max(17, size)), 400, weight])
    return f


img = Image.new('RGB', (W, H), CREAM)
d = ImageDraw.Draw(img)

# testi come in og-home: etichetta oro, sotto la riga, in fondo il filo d'oro e l'indirizzo
X = 80 * S
d.text((X, 182 * S), 'GMI Torino', font=font(26, 600), fill=(138, 95, 18))
d.text((X, 458 * S), 'Giovani Musulmani d’Italia, sezione di Torino', font=font(24, 400), fill=(106, 80, 78))
d.rounded_rectangle((X, 561 * S, X + 120 * S, 565 * S), radius=2 * S, fill=(201, 148, 52))
d.text((222 * S, 551 * S), 'gmitorino.org/merch', font=font(22, 400), fill=(106, 80, 78))

# il tabellone: palette bordeaux, metà alta più chiara, filo scuro in mezzo, ombra sotto
TW, TH, GAP, RGAP, R = 64 * S, 86 * S, 7 * S, 13 * S, 7 * S
rows = [('MERCH', (255, 243, 218)), ('INCOMING', (236, 203, 127))]
top = 238 * S
board_w = len(rows[1][0]) * TW + (len(rows[1][0]) - 1) * GAP


def grad(w, h, c0, c1):
    g = Image.new('RGB', (w, h))
    gd = ImageDraw.Draw(g)
    for y in range(h):
        k = y / max(1, h - 1)
        gd.line([(0, y), (w, y)], fill=tuple(round(a + (b - a) * k) for a, b in zip(c0, c1)))
    return g


def tile(letter, color):
    t = Image.new('RGBA', (TW, TH), (0, 0, 0, 0))
    mask = Image.new('L', (TW, TH), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, TW - 1, TH - 1), radius=R, fill=255)
    body = Image.new('RGB', (TW, TH))
    body.paste(grad(TW, TH // 2, (154, 55, 60), (138, 22, 28)), (0, 0))
    body.paste(grad(TW, TH - TH // 2, (104, 12, 17), (83, 10, 14)), (0, TH // 2))
    t.paste(body, (0, 0), mask)
    td = ImageDraw.Draw(t)
    f = font(52, 700, 96)
    bb = td.textbbox((0, 0), letter, font=f, anchor='mm')
    td.text((TW / 2, TH / 2 + S), letter, font=f, fill=color, anchor='mm')
    # filo in mezzo, dove la paletta si piega
    td.rectangle((0, TH // 2 - S // 2, TW, TH // 2 + S // 2), fill=(24, 3, 5, 150))
    return t, mask


shadow = Image.new('L', (W, H), 0)
sd = ImageDraw.Draw(shadow)
tiles = []
for r, (word, color) in enumerate(rows):
    row_w = len(word) * TW + (len(word) - 1) * GAP
    x0 = X + (board_w - row_w) // 2
    y0 = top + r * (TH + RGAP)
    for i, ch in enumerate(word):
        x = x0 + i * (TW + GAP)
        tiles.append((x, y0, ch, color))
        # ombra larga: 0 12px 20px -14px
        sp = 14 * S
        sd.rounded_rectangle((x + sp, y0 + 12 * S + sp, x + TW - sp, y0 + TH + 12 * S - sp), radius=R, fill=190)
shadow = shadow.filter(ImageFilter.GaussianBlur(10 * S))
img.paste(Image.new('RGB', (W, H), (43, 10, 12)), (0, 0), shadow)
# ombra stretta: 0 1px 1px
tight = Image.new('L', (W, H), 0)
td2 = ImageDraw.Draw(tight)
for x, y0, _, _ in tiles:
    td2.rounded_rectangle((x, y0 + S, x + TW, y0 + TH + S), radius=R, fill=56)
tight = tight.filter(ImageFilter.GaussianBlur(S))
img.paste(Image.new('RGB', (W, H), (43, 10, 12)), (0, 0), tight)
for x, y0, ch, color in tiles:
    t, m = tile(ch, color)
    img.paste(t, (x, y0), t)

# il logo a destra, come in og-home (PNG trasparente, mai dentro cerchi o riquadri)
logo = Image.open(LOGO).convert('RGBA')
lw = 330 * S
lh = round(logo.height * lw / logo.width)
logo = logo.resize((lw, lh), Image.LANCZOS)
img.paste(logo, (1112 * S - lw, (H - lh) // 2 + 4 * S), logo)

img = img.resize((1200, 630), Image.LANCZOS)
img.save(OUT, quality=88, optimize=True, progressive=True)
print('scritta', OUT, img.size)
