"""Controlla che in una schermata si veda l'interfaccia di GuitAmp e non una finestra vuota.

Alla prima apertura c'è il preset Default: fondo viola di Eclipse e la fascia chiara delle manopole.
I confronti sono larghi, perché ogni sistema mostra i colori un po' a modo suo.
"""
import sys

from PIL import Image

BACKGROUND, PANEL = (0x35, 0x2A, 0x4E), (0xC5, 0xBC, 0xDC)


def near(pixel, colour, tolerance=16):
    return all(abs(a - b) <= tolerance for a, b in zip(pixel, colour))


def rows(image, width, height):
    data = image.resize((width, height), Image.Resampling.NEAREST).tobytes()
    line = [tuple(data[i : i + 3]) for i in range(0, len(data), 3)]
    return [line[i : i + width] for i in range(0, len(line), width)]


def letter(pixel):
    """Una mappa grossolana, per capire dal registro cosa c'era sullo schermo."""
    if near(pixel, BACKGROUND):
        return "V"
    if near(pixel, PANEL):
        return "F"
    return "." if max(pixel) < 64 else "#" if min(pixel) > 200 else "o"


image = Image.open(sys.argv[1]).convert("RGB")
pixels = sum(rows(image, 400, 300), [])
background, panel = (100 * sum(near(p, c) for p in pixels) / len(pixels) for c in (BACKGROUND, PANEL))
picture = "%0A".join("".join(map(letter, row)) for row in rows(image, 48, 18))
print(f"::notice::{sys.platform} {image.size}: fondo di Eclipse {background:.1f}%, fascia delle manopole {panel:.1f}%%0A{picture}")
sys.exit(background < 5 or panel < 2)
