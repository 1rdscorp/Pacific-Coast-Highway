"""Makes the picture of the moon, public/sky/moon.webp, from NASA's color map of it.

    python tools/sky/moon.py            (needs numpy and pillow)

The map shows the whole moon like a map of the world, with the side that faces the earth in the middle. The game needs that side as one sees it: a round disc with north up.
The map is part of the CGI Moon Kit of NASA's Scientific Visualization Studio (https://svs.gsfc.nasa.gov/4720), made from pictures of the Lunar Reconnaissance Orbiter by
Ernie Wright, and like nearly all that NASA publishes it is in the public domain.
"""
import io
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

SOURCE = "https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/lroc_color_poles_1k.jpg"
OUT = Path(__file__).resolve().parents[2] / "public" / "sky" / "moon.webp"
SIZE = 256  # pixels across: twenty times what one sees of it on the screen
FINE = 4  # looks per pixel, each way


def disc(chart: np.ndarray) -> np.ndarray:
    """Looks at the ball from far away: every place of the disc is one of latitude and longitude."""
    height, width, _ = chart.shape
    at = (np.arange(SIZE * FINE) + 0.5) / (SIZE * FINE) * 2 - 1
    x, y = np.meshgrid(at, -at)
    r2 = x**2 + y**2
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    # beyond the edge the last places of the edge go on, so that nothing dark bleeds into it
    edge = np.sqrt(np.maximum(r2, 1))
    longitude, latitude = np.arctan2(x / edge, z), np.arcsin(y / edge)
    column = np.clip((longitude / (2 * np.pi) + 0.5) * width, 0, width - 1).astype(int)
    row = np.clip((0.5 - latitude / np.pi) * height, 0, height - 1).astype(int)
    looks = chart[row, column].reshape(SIZE, FINE, SIZE, FINE, 3)
    return looks.mean(axis=(1, 3))


def main() -> None:
    request = urllib.request.Request(SOURCE, headers={"User-Agent": "texture-tool/1.0"})
    with urllib.request.urlopen(request, timeout=120) as answer:
        chart = np.asarray(Image.open(io.BytesIO(answer.read())).convert("RGB"), dtype=np.float32)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(disc(chart) + 0.5, 0, 255).astype(np.uint8)).save(OUT, quality=86, method=6)
    print(f"{OUT}: {OUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
