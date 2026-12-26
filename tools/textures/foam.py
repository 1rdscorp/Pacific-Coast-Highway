#!/usr/bin/env python3
"""Packs three CC0 scans of sea foam into one picture for the sea: public/textures/foam.webp.

    python tools/textures/foam.py            (needs numpy, pillow)

Each of red, green and blue is one scan: bright where the foam is thick, dark in its holes. Large blotches are evened out, and the
values are spread evenly between 0 and 1. So "brighter than 1 - x" covers a share x of the water, and foam that dissolves
turns into a lace whose holes grow. Sources are listed in CREDITS.md.
"""
import io
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
CACHE = HERE / ".cache"
OUT = HERE.parents[1] / "public" / "textures" / "foam.webp"
SCANS = ("Foam001", "Foam002", "Foam003")
SIZE = 512
GRAIN = 0.9         # pixels over which the grain of the photo is smoothed
BLOTCH = SIZE / 9   # blotches larger than this many pixels are taken out, or every repeat would show


def scan(asset):
    path = CACHE / f"{asset}_1K-JPG.zip"
    if not path.exists():
        CACHE.mkdir(exist_ok=True)
        req = urllib.request.Request(f"https://ambientcg.com/get?file={path.name}", headers={"User-Agent": "texture-tool/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            path.write_bytes(r.read())
    with zipfile.ZipFile(path) as z:
        im = Image.open(io.BytesIO(z.read(f"{asset}_1K-JPG_Opacity.jpg"))).convert("L")
    return np.asarray(im.resize((SIZE, SIZE), Image.LANCZOS)).astype(np.float64) / 255


def blur(a, sigma):
    """Soft copy of a picture that repeats."""
    f = np.fft.fftfreq(SIZE)
    keep = np.exp(-2 * (np.pi * sigma) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * keep))


def even(a):
    """The rank of every pixel, 0 to 1."""
    out = np.empty(a.size)
    out[np.argsort(a, axis=None)] = np.linspace(0, 1, a.size)
    return out.reshape(a.shape)


def main():
    planes = []
    for asset in SCANS:
        a = blur(scan(asset), GRAIN)
        broad = blur(a, BLOTCH)
        planes.append(even(a / (0.4 * a.mean() + broad)))
    Image.fromarray(np.round(np.dstack(planes) * 255).astype(np.uint8)).save(OUT, "WEBP", quality=82, method=6)
    print(f"foam.webp {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
