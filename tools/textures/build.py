#!/usr/bin/env python3
"""Downloads the CC0 surface scans the game uses and packs them for the web.

    python tools/textures/build.py            (needs numpy, scipy, pillow)

For each surface it writes two WebP files into public/textures/:
    <name>_c.webp   colour (sRGB) with ambient occlusion folded in
    <name>_n.webp   red/green = normal map x/y (OpenGL style), blue = roughness
Large blotches are evened out so repeats are harder to spot; the average colour is kept.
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

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(__file__).resolve().parent / ".cache"
OUT = ROOT / "public" / "textures"

# name: (site, asset id, how strongly to even out blotches 0..1, ambient occlusion strength 0..1, size in metres)
SURFACES = {
    "asphalt": ("ambientcg", "Asphalt023L", 0.5, 0.5, 2.5),
    "concrete": ("polyhaven", "concrete_wall_007", 0.6, 0.6, 2.16),
    "gravel": ("ambientcg", "Ground079S", 0.7, 0.7, 1.6),
    "sand": ("ambientcg", "Ground054", 0.4, 0.6, 3.5),
    "earth": ("polyhaven", "forest_ground_04", 0.7, 0.7, 3.15),
    "drygrass": ("polyhaven", "withered_grass", 0.85, 0.7, 2.0),
    "greengrass": ("polyhaven", "grass_ground", 0.85, 0.7, 2.51),
    "rock": ("polyhaven", "marble_cliff_05", 0.6, 0.8, 20.0),
}
# Share of each spot's own hue that is kept; the rest takes the average hue. River stones are too gaudy for a road's edge.
HUE = {"gravel": 0.35}
SIZE = 1024


def fetch(url):
    CACHE.mkdir(exist_ok=True)
    path = CACHE / url.split("/")[-1].split("=")[-1]
    if not path.exists():
        print("  downloading", url)
        req = urllib.request.Request(url, headers={"User-Agent": "pch-texture-tool/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            path.write_bytes(r.read())
    return path.read_bytes()


def maps(site, asset):
    if site == "ambientcg":
        z = zipfile.ZipFile(io.BytesIO(fetch(f"https://ambientcg.com/get?file={asset}_1K-JPG.zip")))
        pick = lambda kind: z.read(f"{asset}_1K-JPG_{kind}.jpg")
        files = pick("Color"), pick("NormalGL"), pick("Roughness"), pick("AmbientOcclusion")
    else:
        base = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{asset}_"
        files = tuple(fetch(f"{base}{k}_1k.jpg") for k in ("diff", "nor_gl", "rough", "ao"))
    return [np.asarray(Image.open(io.BytesIO(f)).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)).astype(np.float32) / 255 for f in files]


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    only = sys.argv[1:]
    for name, (site, asset, even, ao_k, metres) in SURFACES.items():
        if only and name not in only:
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
        n = np.dstack([normal[..., 0], normal[..., 1], rough[..., 0]])
        Image.fromarray(c).save(OUT / f"{name}_c.webp", "WEBP", quality=82, method=6)
        Image.fromarray(np.round(n * 255).astype(np.uint8)).save(OUT / f"{name}_n.webp", "WEBP", quality=86, method=6)
        kb = [(OUT / f"{name}_{k}.webp").stat().st_size // 1024 for k in "cn"]
        print(f"{name:11s} {asset:20s} {metres:5.2f} m tile  colour {kb[0]} KB, normal+roughness {kb[1]} KB, "
              f"mean linear colour {tuple(round(float(v), 3) for v in lin.mean(axis=(0, 1)))}, roughness {rough.mean():.2f}")


if __name__ == "__main__":
    main()
