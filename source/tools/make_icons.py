"""Draw icon B (category ring on white) as PNGs at the sizes a PWA needs."""
import math
import sys
from PIL import Image, ImageDraw

OUT = sys.argv[1]
# (colour, start fraction, length fraction) of the ring, matching the design preview
SEGS = [("#3E5F96", 0, 94), ("#C47A2C", 98, 62), ("#6F5BB0", 164, 38), ("#23887C", 206, 30), ("#C25576", 240, 58)]
CIRC = 2 * math.pi * 48  # ring circumference in the 180-unit design


def draw(size, maskable=False, rounded=False):
    s = 4  # supersample for smooth edges
    W = size * s
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, W - 1, W - 1], radius=int(W * 40 / 180), fill="#FFFFFF")
    else:
        d.rectangle([0, 0, W, W], fill="#FFFFFF")
    scale = W / 180 * (0.8 if maskable else 1.0)  # maskable icons keep content in the safe zone
    cx = cy = W / 2
    r, width = 48 * scale, 20 * scale
    box = [cx - r - width / 2, cy - r - width / 2, cx + r + width / 2, cy + r + width / 2]
    for colour, start, length in SEGS:
        a0 = -90 + start / CIRC * 360
        a1 = a0 + length / CIRC * 360
        d.arc(box, a0, a1, fill=colour, width=int(width))
    return img.resize((size, size), Image.LANCZOS)


draw(180).save(f"{OUT}/apple-touch-icon.png")
draw(192).save(f"{OUT}/icon-192.png")
draw(512).save(f"{OUT}/icon-512.png")
draw(512, maskable=True).save(f"{OUT}/icon-maskable-512.png")
draw(64, rounded=True).save(f"{OUT}/favicon.png")
print("ok")
