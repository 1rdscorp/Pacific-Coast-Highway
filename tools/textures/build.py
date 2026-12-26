#!/usr/bin/env python3
"""Downloads the CC0 surface scans the game uses and packs them for the web.

    python tools/textures/build.py            (needs numpy, scipy, pillow)

For each surface it writes two WebP files into public/textures/:
    <name>_c.webp   colour (sRGB) with ambient occlusion folded in
    <name>_n.webp   red/green = normal map x/y (OpenGL style), blue = roughness, or height for the scans in HEIGHT
Large blotches are evened out so repeats are harder to spot; the average colour is kept.
A scan that shows cracks is laid out anew from its good parts (quilt.py), or the same crack would come again with every repeat.
`relief` in place of a name writes relief.webp: the heights of three rock scans in red, green and blue, from which the
game shapes rock faces.
Sources and licences are listed in CREDITS.md.
"""
import io
import sys
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from quilt import quilt

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(__file__).resolve().parent / ".cache"
OUT = ROOT / "public" / "textures"

# name: (site, asset id, how strongly to even out blotches 0..1, ambient occlusion strength 0..1, size in metres)
SURFACES = {
    "asphalt": ("polyhaven", "asphalt_02", 0.9, 0, 1.52),
    "concrete": ("polyhaven", "concrete_wall_007", 0.6, 0.6, 2.16),
    "gravel": ("ambientcg", "Ground079S", 0.7, 0.7, 1.6),
    "sand": ("ambientcg", "Ground054", 0.4, 0.6, 3.5),
    "earth": ("polyhaven", "forest_ground_04", 0.7, 0.7, 3.15),
    "drygrass": ("polyhaven", "withered_grass", 0.85, 0.7, 2.0),
    "greengrass": ("polyhaven", "grass_ground", 0.85, 0.7, 2.51),
    "rock": ("polyhaven", "marble_cliff_05", 0.6, 0.8, 20.0),
    "blocks": ("polyhaven", "marble_cliff_06", 0.75, 0.5, 8.14),
    "crumble": ("polyhaven", "marble_cliff_02", 0.75, 1.0, 6.8),
    "cobbles": ("polyhaven", "ganges_river_pebbles", 0.6, 0.9, 2.16),
}
# Scans of which the height matters more than the roughness: deep cracks stay dark and wet, and loose soil fills them first.
HEIGHT = {"asphalt", "rock", "blocks", "crumble", "cobbles"}
# Scans with cracks in them, and rectangles without any: left, top, right, bottom, as shares of the picture. These are fetched twice as large, which leaves pixels of 1.5 mm.
WHOLE = {"asphalt": [(0.164, 0, 0.478, 1), (0.164, 0.069, 0.607, 0.841), (0.838, 0, 1, 1)]}
# The rock faces beside the road get their shape from these: angular blocks, large slabs between joints, crumbling rock. And the size of the picture.
RELIEF = ("marble_cliff_06", "marble_cliff_03", "marble_cliff_02")
RELIEF_SIZE = 512
# Share of each spot's own hue that is kept; the rest takes the average hue. River stones are too gaudy for a road's edge.
HUE = {"gravel": 0.35, "blocks": 0.6, "crumble": 0.6, "cobbles": 0.6}
SIZE = 1024


def fetch(url):
    CACHE.mkdir(exist_ok=True)
    path = CACHE / url.split("/")[-1].split("=")[-1]
    if not path.exists():
        print("  downloading", url)
        req = urllib.request.Request(url, headers={"User-Agent": "texture-tool/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            path.write_bytes(r.read())
    return path.read_bytes()


def polyhaven(asset, kind, size="1k"):
    return fetch(f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/{size}/{asset}/{asset}_{kind}_{size}.jpg")


def maps(site, asset):
    if site == "ambientcg":
        z = zipfile.ZipFile(io.BytesIO(fetch(f"https://ambientcg.com/get?file={asset}_1K-JPG.zip")))
        pick = lambda kind: z.read(f"{asset}_1K-JPG_{kind}.jpg")
        files = pick("Color"), pick("NormalGL"), pick("Roughness"), pick("AmbientOcclusion")
    else:
        files = tuple(polyhaven(asset, k) for k in ("diff", "nor_gl", "rough", "ao"))
    return [np.asarray(Image.open(io.BytesIO(f)).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)).astype(np.float32) / 255 for f in files]


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def heights(asset, size):
    """Height map of a scan, stretched so that one in a hundred places lies at the bottom and one in a hundred at the top."""
    im = Image.open(io.BytesIO(polyhaven(asset, "disp"))).convert("L").resize((size, size), Image.LANCZOS)
    h = np.asarray(im).astype(np.float32)
    low, high = np.percentile(h, [1, 99])
    return np.clip((h - low) / (high - low), 0, 1)


def whole(asset, even, rectangles):
    """Colour (linear) and normal map with the height in its blue, laid out anew from the parts of a scan that have no cracks."""
    scan = [np.asarray(Image.open(io.BytesIO(polyhaven(asset, k, "2k"))).convert("RGB")).astype(np.float32) / 255 for k in ("diff", "nor_gl", "disp")]
    lin, normal, h = to_linear(scan[0]), scan[1], scan[2][..., 0]
    n = len(lin)
    free = np.zeros((n, n), bool)
    for x0, y0, x1, y1 in rectangles:
        free[int(y0 * n):int(y1 * n), int(x0 * n):int(x1 * n)] = True
    broad = np.stack([gaussian_filter(lin[..., k], n / 17, mode="wrap") for k in range(3)], -1)
    lin = lin * (1 - even + even * lin.mean(axis=(0, 1)) / np.maximum(broad, 1e-3))
    h = h - gaussian_filter(h, n / 85, mode="wrap")  # only the stones, not how the road waves
    low, high = np.percentile(h[free], [1, 99])
    out = quilt(np.dstack([to_srgb(lin), normal[..., :2], np.clip((h - low) / (high - low), 0, 1)]).astype(np.float32), free, SIZE, pieces=8, overlap=40)
    return out[..., :3], out[..., 3:]


def relief():
    h = np.dstack([heights(asset, RELIEF_SIZE) for asset in RELIEF])
    # large swells would lift or sink a whole rock face with every repeat
    h = h - np.stack([gaussian_filter(h[..., k], RELIEF_SIZE / 5, mode="wrap") for k in range(3)], -1)
    low, high = np.percentile(h, [0.5, 99.5], axis=(0, 1))
    h = np.clip((h - low) / (high - low), 0, 1)
    Image.fromarray(np.round(h * 255).astype(np.uint8)).save(OUT / "relief.webp", "WEBP", quality=90, method=6)
    print(f"relief      {(OUT / 'relief.webp').stat().st_size // 1024} KB, mean height {np.round(h.mean(axis=(0, 1)), 2)}")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    only = sys.argv[1:]
    if not only or "relief" in only:
        relief()
    for name, (site, asset, even, ao_k, metres) in SURFACES.items():
        if only and name not in only:
            continue
        if name in WHOLE:
            c, n = whole(asset, even, WHOLE[name])
            save(name, asset, metres, np.round(np.clip(c, 0, 1) * 255).astype(np.uint8), n, to_linear(c))
            continue
        colour, normal, rough, ao = maps(site, asset)
        lin = to_linear(colour) * (1 - ao_k + ao_k * ao[..., :1] / max(ao[..., :1].mean(), 1e-3))
        broad = np.stack([gaussian_filter(lin[..., k], SIZE / 14, mode="wrap") for k in range(3)], -1)
        mean = lin.mean(axis=(0, 1), keepdims=True)
        lin = lin * (1 - even + even * mean / np.maximum(broad, 1e-3))
        lin *= mean / lin.mean(axis=(0, 1), keepdims=True)
        luma = np.array([0.2126, 0.7152, 0.0722])
        plain = (lin @ luma)[..., None] / (mean @ luma)[..., None] * mean
        lin = plain + HUE.get(name, 1) * (lin - plain)
        c = np.round(to_srgb(lin) * 255).astype(np.uint8)
        save(name, asset, metres, c, np.dstack([normal[..., 0], normal[..., 1], heights(asset, SIZE) if name in HEIGHT else rough[..., 0]]), lin)


def save(name, asset, metres, c, n, lin):
    Image.fromarray(c).save(OUT / f"{name}_c.webp", "WEBP", quality=82, method=6)
    Image.fromarray(np.round(np.clip(n, 0, 1) * 255).astype(np.uint8)).save(OUT / f"{name}_n.webp", "WEBP", quality=86, method=6)
    kb = [(OUT / f"{name}_{k}.webp").stat().st_size // 1024 for k in "cn"]
    print(f"{name:11s} {asset:20s} {metres:5.2f} m tile  colour {kb[0]} KB, normal map {kb[1]} KB, "
          f"mean linear colour {tuple(round(float(v), 3) for v in lin.mean(axis=(0, 1)))}, mean of blue {n[..., 2].mean():.2f}")


if __name__ == "__main__":
    main()
