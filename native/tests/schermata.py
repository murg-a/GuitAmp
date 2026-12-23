"""Controlla che in una schermata si veda l'interfaccia di GuitAmp e non una finestra vuota.

Alla prima apertura c'è il preset Default: fondo viola di Eclipse e la fascia chiara delle manopole.
I confronti sono larghi, perché ogni sistema mostra i colori un po' a modo suo.
"""
import sys

from PIL import Image

image = Image.open(sys.argv[1]).convert("RGB")
image.thumbnail((400, 400), Image.Resampling.NEAREST)
data = image.tobytes()
pixels = [tuple(data[i : i + 3]) for i in range(0, len(data), 3)]


def share(colour, tolerance=16):
    near = sum(all(abs(a - b) <= tolerance for a, b in zip(p, colour)) for p in pixels)
    return 100 * near / len(pixels)


background, panel = share((0x35, 0x2A, 0x4E)), share((0xC5, 0xBC, 0xDC))
print(f"::notice::{sys.platform}: fondo di Eclipse {background:.1f}%, fascia delle manopole {panel:.1f}% dello schermo")
sys.exit(background < 5 or panel < 2)
