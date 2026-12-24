"""Reads the roadside from the real data: shoulder widths, pullouts and where guardrail is needed."""
import numpy as np
from scipy.ndimage import binary_closing, binary_opening, gaussian_filter1d, label, median_filter, uniform_filter1d

from . import fetch
from .config import STATION
from .route import Photo, frame

LANE = 3.5                  # centreline to edge line
PAVED = 4.25                # centreline to edge of asphalt
PAVED_BRIDGE = 3.66         # half of 24 ft between kerbs, as on the 1930s decks (config can override)
SHOULDER_MIN = 4.9          # narrowest strip of gravel beyond the asphalt
SHOULDER_MAX = 5.8          # wider than this counts as a pullout
PULLOUT_MIN = 7.2
PULLOUT_CAP = 20.0


def runs(mask):
    lab, k = label(mask)
    for i in range(1, k + 1):
        w = np.where(lab == i)[0]
        yield int(w[0]), int(w[-1])


def widths(sec, r, bridges):
    """Distance from the centreline to the outer edge of drivable gravel, each side, per station."""
    p = np.column_stack([r["e"], r["n"]])
    _, right = frame(p)
    lat = r["lat_off"]
    n = len(p)
    sect = median_filter(r["sect"], size=(5, 1))
    im = Photo(fetch.load_grid(sec.cache / "naip_near1.npy")).across(p, right, lat)
    im = uniform_filter1d(median_filter(im, size=(9, 1, 1)), 3, axis=0)
    ndvi = (im[..., 3] - im[..., 0]) / np.maximum(im[..., 3] + im[..., 0], 1)
    y = r["y"] + sec.sea
    mid = len(lat) // 2
    out, info = {}, {}
    for side, sgn in (("l", -1), ("r", 1)):
        cols = [mid + sgn * int(round(d / 0.5)) for d in np.arange(PAVED, 23.51, 0.5)]
        d = np.abs(lat[cols])
        ref = y[:, None] + r[f"slope_{side}"][:, None] * d
        z = uniform_filter1d(sect[:, cols], 3, axis=1)
        step_slope = np.abs(np.gradient(z, 0.5, axis=1) - r[f"slope_{side}"][:, None])
        flat = (np.abs(z - ref) < 0.28 + 0.055 * (d - PAVED)) & (step_slope < 0.17)
        bare = ndvi[:, cols] < 0.12
        good = flat & bare
        # allow one bad half-metre sample (a parked car, a clump of grass)
        good[:, 1:-1] |= good[:, :-2] & good[:, 2:]
        extent = np.where(good.all(axis=1), len(cols), (~good).argmax(axis=1))
        w = PAVED + 0.5 * extent
        w = median_filter(w, 7)
        out[side] = w
        # colour of the outer strip tells asphalt from dirt
        sel = (d > 6) & (d < 11)
        rgb = im[:, cols][:, sel, :3].mean(axis=1)
        lane = im[:, np.abs(np.abs(lat) - 2) < 1.1, :3].mean(axis=(1, 2))
        info[side] = {"warm": (rgb[:, 0] - rgb[:, 2]) / np.maximum(rgb.mean(axis=1), 1), "bright": rgb.mean(axis=1) / np.maximum(lane, 1)}

    kappa = r["kappa"]
    bridge = np.zeros(n, bool)
    for b in bridges:
        bridge[b["i0"]:b["i1"] + 1] = True
    near_bridge = np.convolve(bridge, np.ones(13), "same") > 0
    pullouts = []
    gravel = {}
    for side, sgn in (("l", -1), ("r", 1)):
        w = out[side].copy()
        # the inside of a bend cannot be wider than its radius allows
        inside = np.maximum(kappa * sgn, 0)
        w = np.minimum(w, 0.7 / np.maximum(inside, 1e-4))
        w[near_bridge] = np.minimum(w[near_bridge], 5.2)
        wide = binary_closing(w > PULLOUT_MIN, iterations=6)
        wide = binary_opening(wide, iterations=5)
        base = np.clip(gaussian_filter1d(np.minimum(w, SHOULDER_MAX), 6), SHOULDER_MIN, SHOULDER_MAX)
        g = base.copy()
        for a, b in runs(wide):
            if (b - a) * STATION < 24:
                continue
            seg = np.minimum(gaussian_filter1d(w[a:b + 1], 5), PULLOUT_CAP)
            seg = np.maximum(seg, PULLOUT_MIN)
            # ease in and out over at least 10 m so cars can roll in
            ramp = np.minimum(np.arange(len(seg)), np.arange(len(seg))[::-1]) * STATION / 14.0
            ramp = np.clip(ramp, 0, 1)
            ramp = ramp * ramp * (3 - 2 * ramp)
            g[a:b + 1] = np.maximum(g[a:b + 1], base[a:b + 1] + (seg - base[a:b + 1]) * ramp)
            warm = float(np.median(info[side]["warm"][a:b + 1]))
            bright = float(np.median(info[side]["bright"][a:b + 1]))
            paved_look = warm < 0.045 and bright > 0.85         # grey like the lane beside it, not just in shade
            pullouts.append({"side": side, "i0": a, "i1": b, "width": float(np.percentile(seg, 80) - PAVED),
                             "surface": "asphalt" if paved_look else "gravel"})
        gravel[side] = g
    pullouts.sort(key=lambda q: q["i0"])

    paved = np.full(n, PAVED)
    for b in bridges:
        half = sec.raw["bridge_names"].get(b["way"], {}).get("half_width", PAVED_BRIDGE)
        # the road narrows to the deck over the last few metres before it
        k = np.arange(n)
        t = np.clip(1 - np.maximum(b["i0"] - k, k - b["i1"]) * STATION / 14.0, 0, 1)
        t = t * t * (3 - 2 * t)
        paved = paved * (1 - t) + half * t
        for side in "lr":                                       # on decks there is no gravel, the kerb starts at once
            near = np.clip(1 - np.maximum(b["i0"] - k, k - b["i1"]) * STATION / 10.0, 0, 1)
            near = np.where((k >= b["i0"]) & (k <= b["i1"]), 1, near * near)
            gravel[side] = gravel[side] * (1 - near) + (half + 0.02) * near
    for side in "lr":
        gravel[side] = np.maximum(gravel[side], paved + 0.02)
    return paved, gravel, pullouts, bridge


def drop_beyond(r, sec, gravel, side, reach):
    """How far the natural ground falls below the road `reach` metres beyond the gravel."""
    lat, sect = r["lat_off"], r["sect"]
    sgn = -1 if side == "l" else 1
    want = np.clip(sgn * (gravel[side] + reach), lat[0], lat[-1])
    col = (want - lat[0]) / 0.5
    i = np.clip(col.astype(int), 0, len(lat) - 2)
    f = col - i
    row = np.arange(len(sect))
    z = sect[row, i] * (1 - f) + sect[row, i + 1] * f
    return r["y"] + sec.sea - z


def guardrails(r, sec, gravel, pullouts, bridges):
    n = len(r["s"])
    rails = []
    for side, sgn in (("l", -1), ("r", 1)):
        d4, d8, d14 = (drop_beyond(r, sec, gravel, side, q) for q in (4, 8, 14))
        curve_out = -r["kappa"] * sgn                    # positive when this side is the outside of a bend
        k = np.abs(gaussian_filter1d(r["kappa"], 8))
        hazard = (d4 > 1.8) | (d8 > 3.6) | (d14 > 7.5)
        severe = (d8 > 4.2) | (d14 > 8.5)
        want = (hazard & ((curve_out > 1 / 500) | (k > 1 / 320))) | severe
        want = median_filter(want.astype(np.uint8), 9) > 0
        for b in bridges:                                # rails lead on to every bridge
            want[max(0, b["i0"] - 14):b["i0"] - 1] = True
            want[b["i1"] + 2:min(n, b["i1"] + 15)] = True
        for q in pullouts:                               # pullouts stay open
            if q["side"] == side:
                want[max(0, q["i0"] - 2):q["i1"] + 3] = False
        for b in bridges:
            want[b["i0"] - 1:b["i1"] + 2] = False
        want = binary_closing(want, iterations=8) & want | _fill(want, 14)
        for q in pullouts:
            if q["side"] == side:
                want[max(0, q["i0"] - 2):q["i1"] + 3] = False
        for b in bridges:
            want[b["i0"] - 1:b["i1"] + 2] = False
        for a, b in runs(want):
            if (b - a) * STATION >= 30 or any(abs(a - q["i1"]) < 4 or abs(b - q["i0"]) < 4 for q in bridges):
                rails.append({"side": side, "i0": a, "i1": b, "drop": float(np.median(d8[a:b + 1]))})
    rails.sort(key=lambda q: q["i0"])
    return rails


def _fill(mask, gap):
    """Closes gaps shorter than `gap` stations."""
    out = mask.copy()
    for a, b in runs(~mask):
        if b - a + 1 < gap and a > 0 and b < len(mask) - 1:
            out[a:b + 1] = True
    return out
