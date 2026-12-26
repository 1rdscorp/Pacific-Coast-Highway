"""Rocks in the sea.

The elevation model is levelled wherever its makers saw water, and most rocks off the shore were levelled with it.
They are found again in the laser points it was made from: what stands out of the water in the same place each time the
plane came by is rock, what does not is a wave. Islets that no plane has measured get a plain shape from their outline.

The result is a list of patches: heights at whole metres of the section's grid, with sides that go on under water.
"""
import json

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_closing, binary_opening, distance_transform_edt, gaussian_filter, maximum_filter, minimum_filter, percentile_filter, uniform_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from . import fetch
from .osm import Osm
from .pointcloud import WATER, PointCloud

REACH = 350                 # how far from the shore to look, metres
FROM_ROAD = 1600            # and how far from the road
BLOCK = 16                  # the area to look at is put together from squares of this size
STRIP = 256                 # rows of the coast worked on at a time
CLEAR = 0.5                 # metres above the water that count as dry
AGREE = 0.6                 # share of the flights that must have met something dry in the same square metre
SPREAD = 0.5                # metres that the heights of two flights may differ: 0.15 is usual on rocks, 1.3 on waves
ONTO_LAND = 6               # metres of the land's edge measured anew, or a trench would stay between it and rocks that touch it
SMALLEST = 20               # rocks of fewer square metres than this are left out
LOWEST = 1.6                # so are those that end lower than this above the mean sea level, metres
LONELY = {"top": 2.6, "solid": 0.35}   # where only one flight has looked, a rock must be higher, and solid instead of tattered
GAP = 2.9                   # parts this close belong to one rock, metres
SKIRT = 24                  # metres that the sides are followed under water
BEACH = {"height": 2.0, "relief": 0.5}  # smooth ground beside land lower than this is the foot of a beach that the model cuts off, metres
SIDE, ROCK, SAND = 1, 2, 3  # kinds of places in a patch: sides of a rock as far down as they show, measured rock, and measured sand


class SeaRocks:
    """Patches (x0, z0, heights, kinds). Heights are metres above the mean sea level."""

    def __init__(self, patches):
        self.patches = patches
        self.boxes = np.array([(x, z, x + h.shape[1] - 1, z + h.shape[0] - 1) for x, z, h, _ in patches], int).reshape(-1, 4)

    def touching(self, x0, z0, x1, z1):
        """The patches that reach into this box."""
        b = self.boxes
        return [self.patches[k] for k in np.flatnonzero((b[:, 0] <= x1) & (b[:, 2] >= x0) & (b[:, 1] <= z1) & (b[:, 3] >= z0))]

    def lay_on(self, ground, x0, z0):
        """Raises `ground`, heights at every metre from (x0, z0) on, wherever a rock is higher."""
        rows, cols = ground.shape
        for x, z, h, _ in self.touching(x0, z0, x0 + cols - 1, z0 + rows - 1):
            r0, r1 = max(z - z0, 0), min(z - z0 + h.shape[0], rows)
            c0, c1 = max(x - x0, 0), min(x - x0 + h.shape[1], cols)
            part = ground[r0:r1, c0:c1]
            np.maximum(part, h[r0 + z0 - z:r1 + z0 - z, c0 + x0 - x:c1 + x0 - x], out=part)

    def bare(self, x, z):
        """True where these places are rock: on one of the patches or on its sides."""
        out = np.zeros(np.shape(x), bool)
        for x0, z0, h, kind in self.touching(np.min(x), np.min(z), np.max(x), np.max(z)):
            c, r = np.round(x - x0).astype(int), np.round(z - z0).astype(int)
            hit = (c >= 0) & (r >= 0) & (c < h.shape[1]) & (r < h.shape[0])
            out[hit] |= np.isin(kind[r[hit], c[hit]], (SIDE, ROCK))
        return out

    def extents(self, area, top):
        """Boxes (x0, z0, x1, z1) round all rocks of at least `area` square metres and `top` metres."""
        out = []
        for x0, z0, h, kind in self.patches:
            r, c = np.nonzero(kind == ROCK)
            if len(r) >= area and h[r, c].max() >= top:
                out.append((x0 + c.min(), z0 + r.min(), x0 + c.max(), z0 + r.max()))
        return np.array(out, float).reshape(-1, 4)


def cache_file(sec):
    return sec.cache / "searocks.npz"


def load(sec, fine):
    """The rocks of a section. `fine` is its 1 m surface, still without them.

    They are kept in a file and only looked for again when the settings that they follow from have changed: those of the section and the numbers above.
    """
    path = cache_file(sec)
    numbers = {name: value for name, value in globals().items() if name.isupper()}
    asked = {"points": json.dumps([sec.raw.get("point_cloud"), numbers]), "outlines": json.dumps([sec.raw.get("sea_rocks"), numbers], sort_keys=True)}
    known = _kept(path, asked)
    if "points" not in known:
        known = {"points": _from_points(sec, fine) if sec.raw.get("point_cloud") else []}
    if "outlines" not in known:
        known["outlines"] = _from_outlines(sec, fine, SeaRocks(known["points"]))
        _keep(path, asked, known)
    return SeaRocks(known["points"] + known["outlines"])


def _keep(path, asked, known):
    patches = [p for part in asked for p in known[part]]
    np.savez_compressed(path, asked=np.array(list(asked.values())), count=np.array([len(known[part]) for part in asked]),
                        at=np.array([p[:2] for p in patches], int).reshape(-1, 2), shape=np.array([p[2].shape for p in patches], int).reshape(-1, 2),
                        heights=np.concatenate([np.zeros(0)] + [p[2].ravel() for p in patches]).astype(np.float32),
                        kinds=np.concatenate([np.zeros(0)] + [p[3].ravel() for p in patches]).astype(np.uint8))


def _kept(path, asked):
    """The parts of the file, `points` and `outlines`, that were made from what is asked for now."""
    d = np.load(path) if path.exists() else {}
    if "asked" not in d:
        return {}
    heights, kinds, ends = d["heights"], d["kinds"], np.concatenate([[0], np.cumsum(d["shape"].prod(1))])
    patches = [(int(x), int(z), heights[a:b].reshape(s), kinds[a:b].reshape(s)) for (x, z), s, a, b in zip(d["at"], d["shape"], ends, ends[1:])]
    first = int(d["count"][0])
    parts = zip(asked, (patches[:first], patches[first:]), d["asked"])
    return {part: found for part, found, made_from in parts if made_from == asked[part]}


# ------------------------------------------------------------- from laser points
def _search_area(sec, fine):
    """Squares of sea near the shore and the road as a grid of true and false, and a quick test for boxes in map coordinates."""
    h, w = fine.raw.shape
    half = BLOCK // 2
    sea = np.concatenate([fine.sea_pixels(r, min(r + 1024, h), 0, w)[half::BLOCK, half::BLOCK] for r in range(0, h, 1024)])
    r, c = np.indices(sea.shape)
    route = np.load(sec.cache / "route.npz")
    middle = np.column_stack([fine.x0 + c.ravel() * BLOCK + half, fine.z0 + r.ravel() * BLOCK + half])
    road = cKDTree(np.column_stack([route["x"], route["z"]])[::8]).query(middle)[0].reshape(sea.shape)
    area = (distance_transform_edt(sea) * BLOCK < REACH) & (distance_transform_edt(~sea) * BLOCK < 3 * BLOCK) & (road < FROM_ROAD)
    total = np.pad(area.astype(np.int64).cumsum(0).cumsum(1), ((1, 0), (1, 0)))

    def wanted(e0, n0, e1, n1):
        c0, c1 = (int(np.clip(v, 0, area.shape[1])) for v in ((e0 - fine.e0) // BLOCK, (e1 - fine.e0) // BLOCK + 1))
        r0, r1 = (int(np.clip(v, 0, area.shape[0])) for v in ((fine.n1 - n1) // BLOCK, (fine.n1 - n0) // BLOCK + 1))
        return total[r1, c1] - total[r0, c1] - total[r1, c0] + total[r0, c0] > 0
    return area, wanted


def _from_points(sec, fine):
    area, wanted = _search_area(sec, fine)
    parts = []
    for e, n, y, kind, flight in PointCloud(sec.raw["point_cloud"], sec.crs).read(wanted):
        r, c = np.floor((fine.n1 - n) / BLOCK).astype(int), np.floor((e - fine.e0) / BLOCK).astype(int)
        ok = (r >= 0) & (c >= 0) & (r < area.shape[0]) & (c < area.shape[1])
        ok[ok] = area[r[ok], c[ok]]
        x, z = sec.to_game(e[ok], n[ok])
        parts.append((np.round(x).astype(np.int32), np.round(z).astype(np.int32), y[ok].astype(np.float32), kind[ok] == WATER, flight[ok]))
    x, z, y, water, flight = (np.concatenate([p[k] for p in parts]) for k in range(5))
    parts.clear()
    dry = ~water
    for f in np.unique(flight):                         # each flight met the sea at a tide of its own
        m = flight == f
        tide = np.median(y[m & water]) if (m & water).any() else sec.sea
        dry[m] &= y[m] > tide + CLEAR
    y -= sec.sea

    order = np.argsort(z, kind="stable")
    x, z, y, dry, flight = (a[order] for a in (x, z, y, dry, flight))
    found = []
    for z0 in range(int(z[0]), int(z[-1]) + 1, STRIP):
        a, b = np.searchsorted(z, [z0 - 4, z0 + STRIP + 4])
        if dry[a:b].any():
            found.append(_standing(fine, x[a:b], z[a:b], y[a:b], dry[a:b], flight[a:b], z0))
    return _rocks(*(np.concatenate([p[k] for p in found]) for k in range(5))) if found else []


def _standing(fine, x, z, y, dry, flight, z0):
    """Square metres of one strip of coast where all flights met something dry that the elevation model does not know.

    Returns x, z, height, how far the flights disagree about the height (NaN where one only has looked), and whether it is off the land.
    """
    left, top = x.min() - 3, z.min() - 3
    shape = (z.max() - top + 4, x.max() - left + 4)
    r, c = z - top, x - left
    looked, met = np.zeros(shape, np.uint8), np.zeros(shape, np.uint8)
    pair = (shape[0] // 2 + 1, shape[1] // 2 + 1)       # squares of 2 m, to compare heights
    high, low, times = np.full(pair, -np.inf), np.full(pair, np.inf), np.zeros(pair, np.uint8)
    for f in np.unique(flight):
        m = flight == f
        at = np.ravel_multi_index((r[m] // 2, c[m] // 2), pair)
        count = np.bincount(at, minlength=high.size).reshape(pair)
        mean = np.bincount(at, weights=y[m], minlength=high.size).reshape(pair) / np.maximum(count, 1)
        high, low = np.where(count, np.maximum(high, mean), high), np.where(count, np.minimum(low, mean), low)
        times += count > 0
        here = np.zeros(shape, bool)
        here[r[m], c[m]] = True
        looked += binary_closing(here, np.ones((3, 3)), iterations=2)
        m &= dry
        here = np.zeros(shape, bool)
        here[r[m], c[m]] = True
        met += binary_closing(here, np.ones((3, 3)))
    # nearly the highest point of each square metre: the very highest may be a bird
    cell, y = (r * shape[1] + c)[dry], y[dry]
    order = np.lexsort((y, cell))
    cell, y = cell[order], y[order]
    cell, first, count = np.unique(cell, return_index=True, return_counts=True)
    y = y[first + (0.85 * (count - 1)).astype(int)]
    r, c = np.divmod(cell, shape[1])
    ground, sea = fine.measured(int(left), int(top), shape[1], shape[0])
    edge = distance_transform_edt(~sea) <= ONTO_LAND
    ok = (met[r, c] >= AGREE * looked[r, c]) & (sea[r, c] | (edge[r, c] & (y > ground[r, c] + CLEAR)))
    ok &= (r + top >= z0) & (r + top < z0 + STRIP)
    spread = np.where(times > 1, high - low, np.nan)[r // 2, c // 2]
    return c[ok] + left, r[ok] + top, y[ok], spread[ok], sea[r, c][ok]


def _rocks(x, z, y, spread, sea):
    """Puts square metres together to rocks and drops what is too small, too low or not solid enough."""
    if not sea.any():
        return []
    sx, sz = x[sea], z[sea]
    tree = cKDTree(np.column_stack([sx, sz]))
    a, b = tree.query_pairs(GAP, output_type="ndarray").T
    count, group = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(len(sx), len(sx))), directed=False)
    order = np.argsort(group, kind="stable")
    ends = np.concatenate([[0], np.cumsum(np.bincount(group, minlength=count))])
    known = np.flatnonzero(sea)[order]
    patches, area = [], 0
    for k in range(count):
        m = known[ends[k]:ends[k + 1]]
        if len(m) < SMALLEST:
            continue
        patch = np.zeros((np.ptp(z[m]) + 1, np.ptp(x[m]) + 1), bool)
        patch[z[m] - z[m].min(), x[m] - x[m].min()] = True
        solid = binary_opening(patch, np.ones((3, 3))).sum() / len(m)
        top = np.percentile(y[m], 98)
        differ = spread[m][np.isfinite(spread[m])]
        lonely = len(differ) < 0.4 * len(m)
        if top < LOWEST or (lonely and (top < LONELY["top"] or solid < LONELY["solid"])) or (not lonely and np.median(differ) > SPREAD):
            continue
        # where a rock touches the land, the land's own edge is taken from the points as well
        box = ~sea & (x > x[m].min() - ONTO_LAND) & (x < x[m].max() + ONTO_LAND) & (z > z[m].min() - ONTO_LAND) & (z < z[m].max() + ONTO_LAND)
        rim = np.flatnonzero(box)
        beach = False
        if len(rim):
            rim = rim[cKDTree(np.column_stack([x[m], z[m]])).query(np.column_stack([x[rim], z[rim]]))[0] <= ONTO_LAND]
            beach = len(rim) > 0 and np.median(y[rim]) < BEACH["height"]
            m = np.concatenate([m, rim])
        patches.append(_patch(x[m], z[m], y[m], beach))
        area += len(m)
    print(f"  {len(patches)} rocks in the sea found in the laser points, {area} m2 in all")
    return patches


def _patch(x, z, y, beach):
    """One rock from its square metres: holes closed, birds taken off, sides added."""
    pad = SKIRT + 1
    x0, z0 = int(x.min()) - pad, int(z.min()) - pad
    top = np.full((int(z.max()) - z0 + pad + 1, int(x.max()) - x0 + pad + 1), np.nan, np.float32)
    top[z - z0, x - x0] = y
    known = np.isfinite(top)
    rock = binary_closing(known, np.ones((3, 3)), iterations=2)
    r, c = distance_transform_edt(~known, return_distances=False, return_indices=True)
    top = np.where(known, top, gaussian_filter(top[r, c], 1.0))
    top = np.minimum(top, percentile_filter(top, 80, size=3) + 0.7)
    heights, kinds = _with_sides(top, rock)
    if beach:
        relief = maximum_filter(top, 5) - minimum_filter(top, 5)
        kinds[rock & (top < BEACH["height"]) & (uniform_filter(relief, 5) < BEACH["relief"])] = SAND
    return x0, z0, heights, kinds


def _with_sides(top, rock):
    """Lets the sides fall off steeply from the edge of the rock down to the sea floor."""
    out, (r, c) = distance_transform_edt(~rock, return_indices=True)
    foot = gaussian_filter(np.minimum(top[r, c], 1.0), 1.5)
    side = foot - 0.9 * out - 0.025 * out ** 2
    heights = np.where(rock, top, side).astype(np.float32)
    return heights, np.where(rock, ROCK, np.where(side > -4, SIDE, 0)).astype(np.uint8)


# ---------------------------------------------------------------- from outlines
def _from_outlines(sec, fine, known):
    """Plain shapes for islets of OpenStreetMap that neither the elevation model nor the laser points have.

    `sea_rocks` in the section's settings may give the height of their tops, by way or node number.
    """
    o = Osm(fetch.osm(sec), sec.crs)
    tops = sec.raw.get("sea_rocks", {})
    outlines = {w: o.line(w) for w, (nodes, t) in o.ways.items() if t.get("natural") == "coastline" and nodes[0] == nodes[-1]}
    for node, t in o.node_tags.items():
        if t.get("place") == "islet":                   # a name without an outline: a few metres of rock
            turn = np.linspace(0, 2 * np.pi, 12)
            outlines[node] = np.array(o.pos[node]) + 5.5 * np.column_stack([np.cos(turn), np.sin(turn)])
    road = np.load(sec.cache / "route.npz")
    tree = cKDTree(np.column_stack([road["x"], road["z"]])[::8])
    patches = []
    for name, line in outlines.items():
        x, z = sec.to_game(line[:, 0], line[:, 1])
        pad = SKIRT + 1
        x0, z0 = int(x.min()) - pad, int(z.min()) - pad
        shape = (int(z.max()) - z0 + pad + 1, int(x.max()) - x0 + pad + 1)
        if tree.query([x.mean(), z.mean()])[0] > FROM_ROAD or not fine.contains(x0, z0, x0 + shape[1], z0 + shape[0]):
            continue
        im = Image.new("L", (shape[1], shape[0]))
        ImageDraw.Draw(im).polygon(list(zip(x - x0, z - z0)), fill=1)
        rock = np.asarray(im) > 0
        gz, gx = np.indices(shape)
        reach = 60 if name in o.node_tags else 0        # a name may stand some way from its rock
        near = known.touching(x0 + pad - reach, z0 + pad - reach, x0 + shape[1] - pad + reach, z0 + shape[0] - pad + reach)
        if near or fine.measured(x0, z0, shape[1], shape[0])[1][rock].mean() < 0.5:
            continue
        inside = distance_transform_edt(rock)
        height = tops.get(name, float(np.clip(0.45 * inside.max(), 2, 10)))
        rng = np.random.default_rng(int(name))
        rough = gaussian_filter(rng.standard_normal(shape), 2.5) + 0.6 * gaussian_filter(rng.standard_normal(shape), 1.0)
        rise = 1 - np.exp(-inside / (0.35 * inside.max()))
        lean = ((gx - gx[rock].mean()) + (gz - gz[rock].mean())) / np.hypot(*shape)
        top = rise * np.clip(1.05 + 0.35 * lean + 0.5 * rough, 0.5, 1.2)
        top = 0.5 + top * (height - 0.5) / top[rock].max()
        patches.append((x0, z0, *_with_sides(top, rock)))
        print(f"  plain shape for islet {name}: {rock.sum()} m2, {top[rock].max():.1f} m high")
    return patches
