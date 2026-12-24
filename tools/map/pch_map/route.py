"""Fits a smooth, drivable centreline to the real road.

1. Chain the OpenStreetMap ways of the route into one line.
2. Slide that line sideways onto the road bench seen in the 1 m lidar.
3. Smooth it so curvature changes gradually, as on a real road.
4. Read elevation and cross-slope (banking) from the lidar, bridging the gaps where bare-earth
   lidar drops into the canyons under the bridges.

`s` is metres from the start of the route. `d` is metres sideways, positive to the RIGHT of the
direction of travel. Big Sur runs north to south, so +d is the ocean side.
"""
import json

import numpy as np
from scipy import sparse
from scipy.ndimage import binary_closing, label, gaussian_filter1d, map_coordinates, median_filter, uniform_filter1d
from scipy.sparse.linalg import spsolve

from . import fetch
from .config import STATION
from .osm import Osm

HALF_BENCH = 3.6            # half-width of pavement looked for in the lidar
LATERAL_STIFFNESS = 280.0   # higher = straighter straights, but follows the lidar bench less closely


# ------------------------------------------------------------------ geometry
def arclen(p):
    return np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]


def resample(p, step):
    s = arclen(p)
    n = int(np.floor(s[-1] / step))
    q = np.arange(n + 1) * step
    return np.column_stack([np.interp(q, s, p[:, 0]), np.interp(q, s, p[:, 1])])


def frame(p):
    """Unit tangent and right-hand vector (UTM axes: east, north)."""
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    return t, np.column_stack([t[:, 1], -t[:, 0]])


def curvature(p, step):
    """Signed curvature, positive when the road bends to the right."""
    t = np.gradient(p, step, axis=0)
    a = np.gradient(t, step, axis=0)
    return -(t[:, 0] * a[:, 1] - t[:, 1] * a[:, 0]) / np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-9) ** 3


def smooth_fit(y, w, step, length):
    """Weighted fit that penalises the third derivative: bends ease in and out like a spiral.

    `length` is roughly the distance over which detail is removed, in metres.
    """
    n = len(y)
    d3 = sparse.diags([-1.0, 3.0, -3.0, 1.0], [0, 1, 2, 3], shape=(n - 3, n), format="csc")
    lam = (length / step / (2 * np.pi)) ** 6 * 1.0
    a = sparse.diags(w) + lam * (d3.T @ d3)
    return spsolve(a.tocsc(), np.asarray(w)[:, None] * y if y.ndim == 2 else w * y)


def road_fit(y, w, step, lam, soften=26.0, rounds=14):
    """Like smooth_fit, but prefers straights and steady bends joined by short transitions.

    Real roads are drawn that way, whereas a plain least-squares fit wobbles along the straights.
    Reweighting turns the penalty on changing curvature into an absolute-value (L1) penalty.
    """
    n = len(y)
    d3 = sparse.diags([-1.0, 3.0, -3.0, 1.0], [0, 1, 2, 3], shape=(n - 3, n), format="csc")
    dw = sparse.diags(w)
    p = smooth_fit(y, w, step, 45.0)
    eps = step ** 3 * 2e-7
    for _ in range(rounds):
        g = d3 @ p
        irls = 1.0 / np.maximum(np.hypot(g[:, 0], g[:, 1]), eps)
        p = spsolve((dw + lam * (d3.T @ sparse.diags(irls) @ d3)).tocsc(), np.asarray(w)[:, None] * y)
    return smooth_fit(p, np.ones(n), step, soften)


# ------------------------------------------------------------------- lidar
class Heights:
    """Bilinear height lookup that reads the big memory-mapped mosaic in small windows."""

    def __init__(self, grid):
        self.g = grid

    def __call__(self, e, n):
        e, n = np.asarray(e, float), np.asarray(n, float)
        out = np.empty(e.shape, np.float32)
        flat_e, flat_n, o = e.reshape(len(e), -1), n.reshape(len(n), -1), out.reshape(len(e), -1)
        for i in range(0, len(e), 100):
            r, c = self.g.rc(flat_e[i:i + 100], flat_n[i:i + 100])
            r0, c0 = max(int(r.min()) - 1, 0), max(int(c.min()) - 1, 0)
            win = np.asarray(self.g.data[r0:int(r.max()) + 3, c0:int(c.max()) + 3])
            o[i:i + 100] = map_coordinates(win, [r - r0, c - c0], order=1, mode="nearest")
        return out


class Photo:
    """Aerial photo lookup (red, green, blue, near-infrared) in small windows."""

    def __init__(self, grid):
        self.g = grid

    def across(self, p, right, lat):
        out = np.empty((len(p), len(lat), 4), np.float32)
        for i in range(0, len(p), 100):
            e = p[i:i + 100, 0, None] + right[i:i + 100, 0, None] * lat
            n = p[i:i + 100, 1, None] + right[i:i + 100, 1, None] * lat
            r, c = self.g.rc(e, n)
            r0, c0 = max(int(r.min()) - 1, 0), max(int(c.min()) - 1, 0)
            win = np.asarray(self.g.data[r0:int(r.max()) + 3, c0:int(c.max()) + 3]).astype(np.float32)
            for b in range(4):
                out[i:i + 100, :, b] = map_coordinates(win[..., b], [r - r0, c - c0], order=1, mode="nearest")
        return out


def paint_cost(p, right, photo, cand, step):
    """How badly each sideways offset matches the asphalt and painted lines in the aerial photo."""
    lat = np.arange(-15, 15.01, 0.5)
    im = photo.across(p, right, lat)
    im = median_filter(im, size=(max(3, int(18 / step) | 1), 1, 1))          # removes cars
    im = uniform_filter1d(im, max(1, int(16 / step)), axis=0)
    ndvi = (im[..., 3] - im[..., 0]) / np.maximum(im[..., 3] + im[..., 0], 1)
    lum = im[..., :3].mean(axis=2)
    mid = len(lat) // 2

    def at(a, d):
        return a[:, mid + np.round(d / 0.5).astype(int)]

    inside = np.mean([at(ndvi, cand + d) for d in np.arange(-3, 3.01, 1.0)], axis=0)
    paved = (inside - inside.min(axis=1, keepdims=True)) / 0.05
    centre, lanes = at(lum, cand), (at(lum, cand - 2) + at(lum, cand + 2)) / 2
    edges = np.max([(at(lum, cand - w) + at(lum, cand + w)) / 2 for w in (3.5, 4.0)], axis=0)
    lines = np.clip((0.5 * centre + 0.5 * edges - lanes) / 14.0, -1.5, 1.5)
    return np.minimum(paved, 5) - 1.6 * lines


def bench_offset(p, step, h, bridge, photo=None):
    """For each station, how far sideways the real road lies from the current line, and how uneven the lanes are now.

    With a photo it looks for asphalt and paint as well as flat ground; without, for flat ground alone.
    """
    _, right = frame(p)
    lat = np.arange(-11, 11.01, 0.5)
    prof = h(p[:, 0, None] + right[:, 0, None] * lat, p[:, 1, None] + right[:, 1, None] * lat)
    prof = uniform_filter1d(prof - prof[:, [len(lat) // 2]], max(1, int(12 / step)), axis=0)
    k = int(round(HALF_BENCH / 0.5))
    cand = np.arange(-6, 6.01, 0.5)
    x = np.arange(-k, k + 1) * 0.5
    basis = np.column_stack([np.ones_like(x), x, np.abs(x)])      # a crowned or tilted road surface
    proj = np.eye(len(x)) - basis @ np.linalg.pinv(basis)
    cost, rough = np.empty((len(p), len(cand))), np.empty((len(p), len(cand)))
    mid = len(lat) // 2
    for j, c in enumerate(cand):
        m = mid + int(round(c / 0.5))
        w = prof[:, m - k:m + k + 1]
        rough[:, j] = np.sqrt(((w @ proj) ** 2).mean(axis=1))
        slope = np.abs(w @ (x / (x @ x)))
        cost[:, j] = 0.5 * np.minimum(rough[:, j] / 0.03, 8) + np.maximum(slope - 0.09, 0) * 40 + (c / 4.0) ** 2
    cost += 200 * np.maximum(rough - 0.045, 0) if photo is None else paint_cost(p, right, photo, cand, step)
    cost[bridge] = 0.02 * cand ** 2
    # cheapest smooth path through all stations (dynamic programming)
    trans = 6.0 * np.abs(cand[:, None] - cand[None, :]) / step
    acc, back = cost[0].copy(), np.zeros(cost.shape, int)
    for i in range(1, len(p)):
        tot = acc[:, None] + trans
        back[i] = tot.argmin(axis=0)
        acc = tot.min(axis=0) + cost[i]
    path = np.empty(len(p), int)
    path[-1] = acc.argmin()
    for i in range(len(p) - 1, 0, -1):
        path[i - 1] = back[i, path[i]]
    return cand[path], rough[:, len(cand) // 2]


def runs(flag, least):
    """Keeps only the stretches of a flag that are at least `least` stations long, bridging short gaps."""
    lab, _ = label(binary_closing(flag, iterations=4))
    return (np.bincount(lab) >= least)[lab] & (lab > 0)


class Decks:
    """Surveyed bridge decks: where they exist the road follows them exactly."""

    def __init__(self, raw):
        self.raw = raw
        rows = [np.array(d["points"], float) for d in raw.values()]
        self.pts = np.concatenate(rows) if rows else np.empty((0, 4))
        self.part = np.concatenate([np.full(len(r), k) for k, r in enumerate(rows)]) if rows else np.empty(0)

    def snap(self, p, reach=11.0):
        """For each point: is it alongside a deck, and the deck's position, height and cross slope there."""
        hit = np.zeros(len(p), bool)
        out = np.zeros((len(p), 4))
        for k in np.unique(self.part):
            q = self.pts[self.part == k]
            near = np.where(np.hypot(*(p - q[:, :2].mean(0)).T) < 400)[0]
            for i in near:
                a, b = q[:-1, :2], q[1:, :2]
                ab = b - a
                t = ((p[i] - a) * ab).sum(1) / (ab ** 2).sum(1)
                j = np.argmin(np.hypot(*(p[i] - a - ab * np.clip(t, 0, 1)[:, None]).T))
                if (j == 0 and t[j] < 0) or (j == len(ab) - 1 and t[j] > 1):
                    continue                                    # past the end of the deck
                f = np.clip(t[j], 0, 1)
                row = q[j] * (1 - f) + q[j + 1] * f
                if np.hypot(*(p[i] - row[:2])) < reach:
                    hit[i], out[i] = True, row
        return hit, out


# --------------------------------------------------------------------- main
def build(sec):
    o = Osm(fetch.osm(sec), sec.crs)
    nodes, tags = o.route(sec.raw["route_ref"], sec.raw["route_direction"])
    pts = np.array([o.pos[n] for n in nodes])
    s_all = arclen(pts)

    # where along the OSM line the section starts and ends
    dense = np.arange(0, s_all[-1], 0.5)
    dense_xy = np.column_stack([np.interp(dense, s_all, pts[:, k]) for k in (0, 1)])
    s_from, s_to = (float(dense[np.hypot(*(dense_xy - o.locate(*sec.raw[k])).T).argmin()]) for k in ("route_start", "route_end"))
    if s_to <= s_from:
        raise SystemExit("route_start must come before route_end when travelling " + sec.raw["route_direction"])
    print(f"  route {s_from:.0f}..{s_to:.0f} m of {s_all[-1]:.0f} m in the OSM extract")

    step = STATION
    pad = 60.0
    q = np.arange(max(0, s_from - pad), min(s_all[-1], s_to + pad), step)
    p = np.column_stack([np.interp(q, s_all, pts[:, 0]), np.interp(q, s_all, pts[:, 1])])
    near = np.abs(q[:, None] - s_all[None, :]).min(axis=1)

    # bridges from OSM tags, in the same s
    spans = []
    i = 0
    while i < len(tags):
        if "bridge" in o.ways[tags[i]][1]:
            j = i
            while j < len(tags) and tags[j] == tags[i]:
                j += 1
            if s_all[j] > s_from and s_all[i] < s_to:
                spans.append([tags[i], s_all[i], s_all[j]])
            i = j
        else:
            i += 1

    h = Heights(fetch.lidar(sec, fetch.corridor_bounds(sec)))
    photo = Photo(fetch.load_grid(sec.cache / "naip_near1.npy"))

    # pass 1: OSM corners rounded off, trusting surveyed nodes more than the chords between them
    w = np.exp(-(near / 12.0) ** 2) + 0.05
    p = smooth_fit(p, w, step, 45.0)
    on_bridge = np.zeros(len(p), bool)
    for _, a, b in spans:
        on_bridge |= (q > a - 4) & (q < b + 4)

    # then slide onto the road seen in the lidar and photo, and smooth again
    decks = Decks(sec.raw["decks"])
    for k in range(3):
        off, _ = bench_offset(p, step, h, on_bridge, photo)
        _, r = frame(p)
        target = p + r * gaussian_filter1d(off, 10 / step)[:, None]
        w = np.where(on_bridge, 0.15, 1.0)
        on_deck, deck = decks.snap(p)
        target[on_deck] = deck[on_deck, :2]
        w[on_deck] = 25.0
        p = road_fit(target, w, step, LATERAL_STIFFNESS)
        print(f"  bench fit {k + 1}: moved {np.abs(off).mean():.2f} m on average, {np.abs(off).max():.1f} m at most")

    # Beside steep hills the photo can lie a metre or two off. Where its paint pulled the line so far over that a bank
    # or a drop is inside the lanes for 50 m or more, slide on to the flat road that the lidar shows.
    off, rough = bench_offset(p, step, h, on_bridge)
    by_bridge = np.convolve(on_bridge, np.ones(2 * int(30 / step) + 1), "same") > 0
    wrong = runs((rough > 0.045) & ~by_bridge, int(50 / step))
    if wrong.any():
        _, r = frame(p)
        near_wrong = np.convolve(wrong, np.ones(2 * int(30 / step) + 1), "same") > 0
        target = p + r * gaussian_filter1d(np.where(wrong, off, 0.0), 6 / step)[:, None]
        p = road_fit(target, np.where(near_wrong, 1.0, 100.0), step, LATERAL_STIFFNESS)
        print(f"  photo out of place on {wrong.sum() * step:.0f} m of road: moved up to {np.abs(off[wrong]).max():.1f} m")

    # even spacing, then trim the padding
    s0 = arclen(p)
    keep = int(round((s_from - q[0]) / step))
    p = resample(p, step)
    end = len(p) - int(round((q[-1] - s_to) / step))
    p = p[keep:end]
    s = np.arange(len(p)) * step
    t, r = frame(p)
    kappa = gaussian_filter1d(curvature(p, step), 2)
    rad = 1 / np.maximum(np.abs(kappa), 1e-6)
    print(f"  {len(p)} stations, {s[-1] / 1000:.2f} km, tightest radius {rad.min():.0f} m")

    # cross-sections
    lat_off = np.arange(-24, 24.01, 0.5)
    sect = h(p[:, 0, None] + r[:, 0, None] * lat_off, p[:, 1, None] + r[:, 1, None] * lat_off)
    mid = len(lat_off) // 2

    # find the real bridge ends: where bare-earth lidar drops away under the deck
    ground = np.median(sect[:, mid - 3:mid + 4], axis=1)
    from scipy.spatial import cKDTree
    tree = cKDTree(p)
    bridges = []
    for way, a, b in spans:
        tg = o.ways[way][1]
        known = sec.raw["decks"].get(way)
        if known:
            c = tree.query(known["centre"])[1]
            i0, i1 = (int(round(c + u / step)) for u in known["ends"])
        else:
            ea = tree.query([np.interp(a, s_all, pts[:, 0]), np.interp(a, s_all, pts[:, 1])])[1]
            eb = tree.query([np.interp(b, s_all, pts[:, 0]), np.interp(b, s_all, pts[:, 1])])[1]
            lo_i, hi_i = max(0, ea - 15), min(len(p) - 1, eb + 15)
            # straight line between solid ground on both sides, then mark where the ground is well below it
            ga, gb = np.median(ground[lo_i - 8:lo_i + 1]), np.median(ground[hi_i:hi_i + 9])
            line = np.interp(np.arange(lo_i, hi_i + 1), [lo_i, hi_i], [ga, gb])
            low = np.where(ground[lo_i:hi_i + 1] < line - 1.2)[0]
            i0, i1 = lo_i + low[0] - 2, lo_i + low[-1] + 2
        bridges.append({"way": way, "osm_name": tg.get("name"), "i0": int(i0), "i1": int(i1), "year": tg.get("start_date")})
        print(f"  bridge {tg.get('name')}: s {s[i0]:.0f}..{s[i1]:.0f} ({s[i1] - s[i0]:.0f} m), ground {ground[i0:i1].min():.0f} m"
              f"{'' if known else ', ends taken from the lidar gap'}")

    # elevation profile
    raw = sect[:, mid - 2:mid + 3].mean(axis=1).astype(float)
    wt = np.ones(len(p))
    gap = np.zeros(len(p), bool)
    for b in bridges:
        gap[b["i0"] - 2:b["i1"] + 3] = True
    on_deck, deck = decks.snap(p, reach=4.0)
    raw[on_deck] = deck[on_deck, 2]
    gap &= ~on_deck
    ok = ~gap & np.isfinite(raw)
    raw = np.interp(s, s[ok], raw[ok])
    wt[gap] = 1e-4
    y = smooth_fit(raw, wt, step, 38.0)
    # a second pass ignores lidar bumps such as parked cars or signs left in the surface
    wt2 = wt / (1 + (np.abs(raw - y) / 0.06) ** 2)
    y = smooth_fit(raw, wt2, step, 38.0)
    err = np.abs(raw - y)[ok]
    grade = np.gradient(y, step)
    print(f"  profile follows lidar within {np.percentile(err, 95):.2f} m (95%), steepest grade {np.abs(grade).max() * 100:.1f}%")

    # banking: slope of each lane, up-positive towards its outer edge
    def lane_slope(d0, d1):
        cols = np.where((lat_off >= d0 - 1e-6) & (lat_off <= d1 + 1e-6))[0]
        x = lat_off[cols]
        z = sect[:, cols]
        x0 = x - x.mean()
        return (z * x0).sum(axis=1) / (x0 ** 2).sum()

    sl, sr = -lane_slope(-3.0, -0.5), lane_slope(0.5, 3.0)       # both measured outwards from the centre
    sl, sr = np.where(on_deck, -deck[:, 3], sl), np.where(on_deck, deck[:, 3], sr)
    good = ok & (np.abs(sl) < 0.14) & (np.abs(sr) < 0.14)
    out = []
    for v in (sl, sr):
        v = np.interp(s, s[good], np.asarray(v, float)[good])
        v = np.clip(gaussian_filter1d(v, 9 / step * 2), -0.12, 0.12)
        out.append(v)
    slope_l, slope_r = out
    for b in bridges:                                            # decks without a survey: gentle crown, eased in
        if b["way"] in sec.raw["decks"]:
            continue
        m = np.zeros(len(p))
        m[b["i0"]:b["i1"] + 1] = 1
        m = np.clip(gaussian_filter1d(m, 8), 0, 1)
        slope_l = slope_l * (1 - m) - 0.012 * m
        slope_r = slope_r * (1 - m) - 0.012 * m
    print(f"  banking: left {slope_l.min() * 100:.1f}..{slope_l.max() * 100:.1f}%, right {slope_r.min() * 100:.1f}..{slope_r.max() * 100:.1f}%")

    x, z = sec.to_game(p[:, 0], p[:, 1])
    np.savez(sec.cache / "route.npz", s=s, x=x, z=z, y=y - sec.sea, kappa=kappa, slope_l=slope_l, slope_r=slope_r,
             e=p[:, 0], n=p[:, 1], sect=sect, lat_off=lat_off, gap=gap)
    (sec.cache / "bridges.json").write_text(json.dumps(bridges, indent=1))
