"""Draws the five world names into one distance-field strip for the brass plate."""
import base64, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = ["SILENT NIGHT", "POLAR LIGHTS", "LAST LIGHTHOUSE", "SAKURA SNOW", "MIDNIGHT"]
W, ROW, UP, REACH = 512, 64, 4, 5.0
font = ImageFont.truetype(f"{HERE}/../assets/Marcellus-Regular.ttf", 47 * UP)

def spaced(name, track):
    img = Image.new("L", (W * UP, ROW * UP), 0)
    d = ImageDraw.Draw(img)
    total = sum(d.textlength(c, font) for c in name) + track * (len(name) - 1)
    x = (W * UP - total) / 2
    for c in name:
        d.text((x, ROW * UP / 2 + 16 * UP), c, 255, font, anchor="ls")
        x += d.textlength(c, font) + track
    return img, total

rows = []
for name in NAMES:
    track = 7 * UP
    img, total = spaced(name, track)
    if total > (W - 12) * UP:
        track -= (total - (W - 12) * UP) / (len(name) - 1)
        img, total = spaced(name, track)
    a = np.asarray(img) > 127
    r = int(REACH * UP)
    best = np.full(a.shape, r * 1.0)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            k = (dx * dx + dy * dy) ** 0.5
            if 0 < k < r:
                s = np.roll(a, (dy, dx), (0, 1))
                best = np.where((s != a) & (k < best), k, best)
    sd = np.where(a, best, -best) / UP
    small = sd.reshape(ROW, UP, W, UP).mean((1, 3))
    rows.append(np.clip(small / REACH * 0.5 + 0.5, 0, 1))
out = (np.vstack(rows) * 255).astype(np.uint8)
b = base64.b64encode(out.tobytes()).decode()
open(f"{HERE}/../src/engine/names.ts", "w").write(f"""// Made by tools/names.py. The world names as a distance field, one row each.
export const NAME_W = {W};
export const NAME_H = {ROW * len(NAMES)};
export const nameAtlas = () => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
const data = '{b}';
""")
