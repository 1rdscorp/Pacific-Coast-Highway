"""The two maps that the sea is drawn with.

shore.bin has the distance to the mainland everywhere. The sea floor falls with it, and rows of waves follow it. Rocks in the
sea do not count there: they stand on that floor with steep sides, and swell runs past them.

surf.bin is about the water near the road: the water line round every rock, where waves break and where the water behind them
turns milky. The last two are read from the aerial photo. That is the sea of one day, so it counts as a chance and not as a
picture: single whitecaps are dropped, edges are softened, and it is blended with what the shape of the coast says.
"""
import zlib

import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, label, maximum_filter, percentile_filter, uniform_filter, zoom
from scipy.spatial import cKDTree

from .shoreline import distances, openness

STEP = 4                    # metres per cell of surf.bin
REACH = 340                 # how far from the shore the map knows something, metres
FROM_ROAD = 1200            # rocks and shores farther than this from the road are left out
EDGE = 4                    # steps per metre of the distance to the water line; 128 is the line itself
LEVELS = 51                 # steps of the other values, 0 to 255: finer ones cost much download and nobody sees them
# Colours in the photo, 0 to 255. "Usual" is the water between the waves a little way out
WHITE = 232                 # what the darkest of red, green and blue reaches in dense foam
FOAM_FROM = (60, 110)       # foam begins this much above the usual red, but not below the second number
SAND_TINT = 22              # more red than blue by this much is sand or pale rock, not foam
MILKY = {"green": (22, 60), "hue": (28, 30)}    # milky water: green above the usual, and above red; from where on, and over how much it grows
SHALLOWS = {"hue": (60, 45), "most": 0.35}      # where the usual water itself is greener than red by this much, it is milky over sand
TRUST = ((90, 150, 190), (0.85, 0.65, 0.4))     # how much the photo counts, by the red of the sea between the waves: dark is clear, bright is sun glitter
ALONE = {"area": 60, "away": 50}    # white patches smaller than this (square metres) and farther from any shore (metres) are passing waves
SURF_WIDTH = {"beach": 95, "cliff": 18}     # how far out waves break on open shores, metres
BEACH_BELOW, CLIFF_ABOVE = 3, 7     # height of the land just behind the water line, metres
BEACH_LAND = (0.22, 0.38)   # share of land within 40 m of the water line: a rock in the sea has less, a beach more
DRIFT_TO, DRIFT = 135, 45   # compass direction that milky water drifts to, and how far until a third is left, metres


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def _cells(lat, x0, z0, w, h):
    """Every STEP metres of a finer lattice."""
    k = STEP // lat.step
    r, c = (z0 - lat.z0) // lat.step, (x0 - lat.x0) // lat.step
    return lat.data[r:r + h * k:k, c:c + w * k:k]


def _frame(near, road):
    """The smallest box of whole 256 m squares round all shores near the road: x0, z0, columns, rows. None if the road is nowhere near the sea."""
    k = 16 // near.step
    r, c = np.nonzero(np.abs(near.data[::k, ::k]) < REACH)
    x, z = near.x0 + c * 16, near.z0 + r * 16
    ok = road.query(np.column_stack([x, z]))[0] < FROM_ROAD
    if not ok.any():
        return None
    lo = [max(int(np.floor(v[ok].min() / 256)) * 256, first) for v, first in ((x, near.x0), (z, near.z0))]
    hi = [min(int(np.ceil(v[ok].max() / 256)) * 256, last) for v, last in ((x, near.x1), (z, near.z1))]
    return lo[0], lo[1], (hi[0] - lo[0]) // STEP, (hi[1] - lo[1]) // STEP


def _photo(sec, photo, x0, z0, wanted):
    """Red, green and blue of the photo, two cells for each of ours, with the sparkle of single waves taken out. Zero where there is none."""
    h, w = wanted.shape
    out = np.zeros((h * 2, w * 2, 3), np.uint8)
    px = STEP // 2                                      # photo pixels to a half cell; the photo has one to a metre
    e, n = sec.to_utm(x0 - STEP / 2, z0 - STEP / 2)
    r0, c0 = int(round(photo.n1 - n)), int(round(e - photo.e0))
    block, pad = 64, 2
    for r in range(0, h, block):
        for c in range(0, w, block):
            if not wanted[r:r + block, c:c + block].any():
                continue
            rows = np.clip(np.arange((r * 2 - pad) * px, (min(r + block, h) * 2 + pad) * px) + r0, 0, photo.shape[0] - 1)
            cols = np.clip(np.arange((c * 2 - pad) * px, (min(c + block, w) * 2 + pad) * px) + c0, 0, photo.shape[1] - 1)
            a = np.asarray(photo.data[rows[0]:rows[-1] + 1, cols[0]:cols[-1] + 1, :3])[np.ix_(rows - rows[0], cols - cols[0])].astype(np.float32)
            a = a.reshape(len(rows) // px, px, len(cols) // px, px, 3).mean(axis=(1, 3))
            a = np.stack([percentile_filter(a[..., b], 30, size=3) for b in range(3)], -1)[pad:-pad, pad:-pad]
            out[r * 2:r * 2 + a.shape[0], c * 2:c * 2 + a.shape[1]] = np.round(a)
    return out


def _usual(rgb, sea):
    """Colour of the water between the waves, from the sea a little way out, for every half cell."""
    k = 64                                              # half cells to a block: 128 m
    h, w = (int(np.ceil(v / k)) for v in sea.shape)
    total, weight = np.zeros((h, w, 3), np.float32), np.zeros((h, w), np.float32)
    for r in range(h):
        for c in range(w):
            m = sea[r * k:(r + 1) * k, c * k:(c + 1) * k]
            if m.sum() > 200:
                total[r, c], weight[r, c] = np.median(rgb[r * k:(r + 1) * k, c * k:(c + 1) * k][m], axis=0), 1
    out = np.zeros_like(total)
    for s in (6, 2, 0.8):                               # blocks without open sea borrow from their neighbours, near ones first
        have = gaussian_filter(weight, s)
        for b in range(3):
            out[..., b] = np.where(have > 0.02, gaussian_filter(total[..., b] * weight, s) / np.maximum(have, 1e-6), out[..., b])
    grid = np.stack([zoom(out[..., b], k, order=1, grid_mode=True, mode="nearest") for b in range(3)], -1)
    return grid[:sea.shape[0], :sea.shape[1]]


def _drift(a):
    """Carries values down the drift; after DRIFT metres a third is left."""
    turn = np.radians(DRIFT_TO)
    h, w = a.shape
    out = a.copy()
    reach = STEP
    while reach < 4 * DRIFT:
        dx, dz = int(round(np.sin(turn) * reach / STEP)), int(round(-np.cos(turn) * reach / STEP))
        moved = np.zeros_like(out)
        moved[max(dz, 0):h + min(dz, 0), max(dx, 0):w + min(dx, 0)] = out[max(-dz, 0):h - max(dz, 0), max(-dx, 0):w - max(dx, 0)]
        out = np.maximum(out, moved * np.exp(-np.hypot(dx, dz) * STEP / DRIFT))
        reach *= 2
    return out


def _onto_land(a, sea):
    """Lets values run on under the land, or they would fade out before they reach the rock."""
    away, (r, c) = distance_transform_edt(~sea, return_indices=True)
    return np.where(sea, a, np.where(away < 6, a[r, c], 0))


def build(sec, near, two, photo, frame):
    """Returns the four planes of surf.bin as bytes: water line, breakers, milky water, openness."""
    x0, z0, w, h = frame
    line = _cells(near, x0, z0, w, h)
    height = _cells(two, x0, z0, w, h)
    sea = line > 0
    known = np.abs(line) < REACH
    land = near.data[:near.data.shape[0] // 4 * 4, :near.data.shape[1] // 4 * 4] < 0
    land = land.reshape(land.shape[0] // 4, 4, land.shape[1] // 4, 4).mean(axis=(1, 3)) > 0.3
    open_to = np.repeat(np.repeat(openness(land, 4 * near.step), 2, 0), 2, 1)
    open_to = gaussian_filter(open_to[(z0 - near.z0) // STEP:, (x0 - near.x0) // STEP:][:h, :w], 1)

    # what the coast says: a wide belt of surf on open beaches, a narrow collar round cliffs and rocks, little in their lee
    _, (r, c) = distance_transform_edt(sea, return_indices=True)
    beach = smooth((CLIFF_ABOVE - maximum_filter(height, 7)) / (CLIFF_ABOVE - BEACH_BELOW))
    beach *= smooth((uniform_filter((~sea).astype(np.float32), 21) - BEACH_LAND[0]) / (BEACH_LAND[1] - BEACH_LAND[0]))
    beach = gaussian_filter(beach[r, c], 5)
    width = (SURF_WIDTH["beach"] * beach + SURF_WIDTH["cliff"] * (1 - beach)) * (0.35 + 0.65 * open_to)
    guess = (0.12 + 0.88 * open_to) * smooth((width - line) / (0.65 * width)) * sea

    # what the photo says
    rgb = _photo(sec, photo, x0, z0, known & (line > -30))
    twice = lambda a: np.repeat(np.repeat(a, 2, 0), 2, 1)
    half = lambda a: a.reshape(h, 2, w, 2).mean(axis=(1, 3))
    there = rgb.any(axis=2)
    usual = _usual(rgb, twice((line > 120) & known) & there)
    red, green, blue = (rgb[..., b].astype(np.float32) for b in range(3))
    grows = lambda a, rule: np.clip((a - rule[0]) / rule[1], 0, 1)
    start = np.clip(usual[..., 0] + FOAM_FROM[0], FOAM_FROM[1], WHITE - 20)
    white = np.clip((rgb.min(axis=2) - start) / (WHITE - start), 0, 1) * (red - blue < SAND_TINT) * twice(sea)
    lab, _ = label(white > 0.35)
    small = np.bincount(lab.ravel()) * (STEP / 2) ** 2 < ALONE["area"]
    white[small[lab] & (lab > 0) & twice(line > ALONE["away"])] = 0
    milk = grows(green - usual[..., 1], MILKY["green"]) * grows(green - red, MILKY["hue"])
    milk = np.maximum(milk, SHALLOWS["most"] * grows(usual[..., 1] - usual[..., 0], SHALLOWS["hue"]))
    trust = np.interp(half(usual[..., 0]), *TRUST) * half(there.astype(np.float32))

    blur = lambda a, s: gaussian_filter(a, s) / np.maximum(gaussian_filter(sea.astype(np.float32), s), 0.05)
    seen = half(white) * sea
    seen = np.clip(1.15 * (blur(seen, 1.4) * (1 - beach) + blur(seen, 6) * beach), 0, 1)     # gaps in the surf of a beach wander
    breaks = np.maximum(trust * seen + (1 - trust) * guess, 0.35 * guess)
    drifting = blur(_drift(breaks) * sea, 1.5)
    milky = blur(np.maximum(half(milk), 0.6 * half(white)) * sea, 2.0)
    milky = np.maximum(trust * milky + (1 - trust) * 0.7 * drifting, 0.3 * drifting)

    out_there = smooth((REACH - line) / 80)             # nothing ends with an edge
    line = np.where(known, np.clip(np.round(line * EDGE / 2) * 2 + 128, 0, 254), np.where(sea, 254, 0)).astype(np.uint8)
    byte = lambda a: np.round(np.round(np.clip(a, 0, 1) * LEVELS) * 255 / LEVELS).astype(np.uint8)
    return line, byte(_onto_land(breaks * out_there, sea)), byte(_onto_land(milky * out_there, sea)), byte(_onto_land(open_to, sea))


def _deflate(raw):
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    return c.compress(raw) + c.flush()


def write(sec, mainland, two, photo, road):
    """Writes both files and returns what the manifest says about them. `mainland` has distances to it, `road` the points of the road."""
    x0, z0 = (int(np.floor((road[:, k].min() - out) / 512) * 512) for k, out in ((0, 3600), (1, 4000)))
    x1, z1 = (int(np.ceil((road[:, k].max() + out) / 512) * 512) for k, out in ((0, 1200), (1, 4000)))
    size = {"w": (x1 - x0) // mainland.step, "h": (z1 - z0) // mainland.step}
    d = mainland.window(x0, z0, size["w"], size["h"])
    code = np.clip(np.sign(d) * np.sqrt(np.abs(d)) * 5 + 90, 0, 255).astype(np.uint8)
    (sec.out / "shore.bin").write_bytes(_deflate(np.diff(code.astype(np.int16), axis=1, prepend=0).astype(np.uint8).tobytes()))
    maps = {"shore": {"file": "shore.bin", "x0": x0, "z0": z0, "step": mainland.step, **size}}
    near = distances(two)
    frame = _frame(near, cKDTree(road))
    if frame:
        line, breaks, milky, open_to = build(sec, near, two, photo, frame)
        # each row as differences from the one above, which leaves mostly zeros
        planes = [np.diff(p.astype(np.int16), axis=0, prepend=0).astype(np.uint8).tobytes() for p in (line, breaks, milky[::2, ::2], open_to[::2, ::2])]
        (sec.out / "surf.bin").write_bytes(_deflate(b"".join(planes)))
        maps["surf"] = {"file": "surf.bin", **dict(zip(("x0", "z0", "w", "h"), frame)), "step": STEP}
    print("  " + ", ".join(f"{m['file']} {(sec.out / m['file']).stat().st_size // 1024} KB" for m in maps.values()))
    return maps
