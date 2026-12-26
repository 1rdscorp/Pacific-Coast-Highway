"""Packs the stars that eyes can see into public/sky/stars.bin.

    python tools/sky/stars.py catalog.dat.gz

The list is the Henry Draper Catalogue (A. J. Cannon and E. C. Pickering, Annals of Harvard College Observatory, volumes 91 to 99, 1918 to 1924),
which is in the public domain, in the machine-readable version of NASA's Astronomical Data Center (1989):
https://vizier.cfa.harvard.edu/ftp/cats/III/135A/catalog.dat.gz. Lists that are newer and better known, such as the Yale Bright Star Catalogue,
Hipparcos or Gaia, may not be used in a game that is sold.

Six bytes per star, little endian, the brightest first:
    uint16  right ascension, 0 to 65535 for 0 to 360 degrees
    int16   declination, -32767 to 32767 for -90 to 90 degrees
    uint8   (magnitude + 1.6) x 30
    uint8   temperature in kelvin / 200
"""
import gzip
import math
import struct
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "public" / "sky" / "stars.bin"
FAINTEST = 6.0
# The catalogue gives places for the year 1900. Since then the axis of the earth has turned a little: centuries from there to June 2024.
CENTURIES = 1.2443
# Stars that change their brightness have no magnitude in the catalogue: their usual one, rounded, by their number in it.
CHANGING = {
    19356: 2.1, 31964: 3.0, 42995: 3.3, 19058: 3.4, 174638: 3.5, 25204: 3.5, 84810: 3.7, 213306: 3.9, 52973: 3.9, 138917: 3.8, 187929: 3.9,
    18242: 4.0, 175865: 4.1, 206936: 4.1, 161592: 4.5,
}
# Kelvin at the beginning and at the end of each class of spectrum.
KELVIN = {
    "O": (40000, 30000), "B": (30000, 9900), "A": (9700, 7300), "F": (7200, 6000), "G": (5900, 5200), "K": (5100, 3900), "M": (3800, 3000),
    "N": (2900, 2900), "R": (4500, 4500), "S": (3000, 3000),
}


def turn(t: float) -> list[list[float]]:
    """Turns directions of the year 1900 into those of so many centuries later (S. Newcomb's numbers)."""
    first = math.radians((2304.25 * t + 0.302 * t**2 + 0.018 * t**3) / 3600)
    last = first + math.radians(0.791 * t**2 / 3600)
    tilt = math.radians((2004.682 * t - 0.426 * t**2 - 0.042 * t**3) / 3600)
    c, s = math.cos, math.sin
    return [
        [c(first) * c(tilt) * c(last) - s(first) * s(last), -s(first) * c(tilt) * c(last) - c(first) * s(last), -s(tilt) * c(last)],
        [c(first) * c(tilt) * s(last) + s(first) * c(last), -s(first) * c(tilt) * s(last) + c(first) * c(last), -s(tilt) * s(last)],
        [c(first) * s(tilt), -s(first) * s(tilt), c(tilt)],
    ]


def temperature(spectrum: str) -> float:
    hot, cool = KELVIN.get(spectrum[0].upper(), (9000, 9000))
    step = int(spectrum[1]) if spectrum[1:2].isdigit() else {"a": 1, "b": 4, "c": 7}.get(spectrum[1:2], 3)
    return hot + (cool - hot) * step / 9


def read(path: str) -> list[tuple[float, float, float, float]]:
    """Magnitude, right ascension, declination (degrees) and temperature of every star that is bright enough."""
    turned = turn(CENTURIES)
    stars = []
    for line in gzip.open(path, "rt", encoding="latin-1"):
        try:
            magnitude = float(line[29:34])
        except ValueError:
            magnitude = 99.0
        magnitude = CHANGING.get(int(line[0:6]), magnitude)
        if magnitude > FAINTEST or line[47:48] == "D":  # the fainter one of a pair is part of the other
            continue
        ascension = math.radians((int(line[18:20]) + int(line[20:23]) / 600) * 15)
        declination = math.radians(int(line[24:26]) + int(line[26:28]) / 60) * (-1 if line[23] == "-" else 1)
        old = (math.cos(declination) * math.cos(ascension), math.cos(declination) * math.sin(ascension), math.sin(declination))
        x, y, z = (sum(turned[i][j] * old[j] for j in range(3)) for i in range(3))
        stars.append((magnitude, math.degrees(math.atan2(y, x)) % 360, math.degrees(math.asin(z)), temperature(line[42:45].strip() or "A0")))
    return sorted(stars)


def main() -> None:
    stars = read(sys.argv[1])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(b"".join(
        struct.pack("<HhBB", round(a / 360 * 65535), round(d / 90 * 32767), max(0, min(255, round((m + 1.6) * 30))), round(t / 200)) for m, a, d, t in stars
    ))
    print(f"{OUT}: {len(stars)} stars, {OUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
