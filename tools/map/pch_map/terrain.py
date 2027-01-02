"""Writes the streaming terrain: height tiles, ground-material weights and photo colour, in packs.

A pack (.bin) is:  4-byte magic 'PCHT', uint32 version, uint32 header length, JSON header, payload.
The header lists every tile with offsets into the payload. Heights and materials are deflate-compressed;
colour is a WebP image. docs/MAP_FORMAT.md describes every field.
"""
import io
import json
import struct
import zlib
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates, minimum_filter1d, uniform_filter
from scipy.spatial import cKDTree

from . import creeks, fetch, kept, surf
from .about import about
from .byways import byways, covers, opened, write as write_byways
from .compose import VERGE, RoadField, build_levels
from .config import LEVELS, PACK_RINGS, STATION, TILE_CELLS, TILE_VERTS, tile_size
from .osm import Osm
from .rockpaint import RockPaint
from .sideroads import along_byway, bare_land, side_roads
from .trails import settings, trails

VERSION = 1
HEIGHT_STEP = [0.01, 0.02, 0.03, 0.06, 0.12, 0.25, 0.5]     # metres per stored unit, by level
REACH = [52, 170, 620, 1800, 4600, 9500, 1e9]              # a tile exists if the road passes this close
BYWAY_REACH = [30, 150, 480, 1500, 0, 0, 0]                 # the same for the smaller roads: the coarse levels are there anyway
TRAIL_REACH = [60, 150, 480, 1500, 0, 0, 0]                 # and for trails: a 4x4 that has left one still drives on fine ground
# Rocks in the sea are small and stand alone, so they get finer tiles than the land at their distance. By level: how close the
# road must pass, and the least area (square metres) and height (metres) of a rock that is worth it
ROCK_REACH = {0: (260, 400, 4), 1: (620, 60, 2), 2: (1800, 60, 2)}
PHOTO_PX = 512
SEA_BED = np.array([84, 80, 66], np.float32)
TRACK_SOFT = 1.5                                            # the edge of what is laid over an old track is so many metres wide
PHOTO_QUALITY = [0, 76, 76, 74, 74, 74, 74]                 # level 0 borrows its parent's photo


# ------------------------------------------------------------------- photos
class Photos:
    """Picks the right photo mosaic for each tile, in game coordinates."""

    def __init__(self, sec):
        self.sec = sec
        self.src = [fetch.load_grid(sec.cache / f"naip_{k}.npy") for k in ("road05", "rocks05", "near1", "mid4", "full16")]
        self.seams = [self._seam(lat) for lat in sec.raw["naip"].get("seam_latitudes", [])]
        self.overgrown = [(np.array(one["line"], float), one["wide"], one["from"]) for one in settings(sec).get("overgrown", [])]

    def _seam(self, latitude):
        """NAIP changes flight day along some latitudes, which shows as a line across the hills.

        Compares the land just north and south of the line and returns the gain that hides it.
        """
        from pyproj import Transformer
        g = self.src[3]
        e0, _, e1, _ = g.bounds
        lon, _ = Transformer.from_crs(self.sec.crs, 4326, always_xy=True).transform([e0, e1], [g.n1, g.n1])
        e, n = Transformer.from_crs(4326, self.sec.crs, always_xy=True).transform(lon, [latitude] * 2)
        k = (n[1] - n[0]) / (e[1] - e[0])
        r0 = int((g.n1 - max(n) - 460) / g.px)
        w = np.asarray(g.data[max(r0, 0):r0 + int(1000 / g.px)]).astype(np.float32)
        rr, cc = np.meshgrid(np.arange(w.shape[0]) + max(r0, 0), np.arange(w.shape[1]), indexing="ij")
        ee, nn = g.e0 + (cc + 0.5) * g.px, g.n1 - (rr + 0.5) * g.px
        above = nn - (n[0] + (ee - e[0]) * k)
        land = (w[..., 3] > 75) & (w[..., 3] > w[..., 2] * 0.9)
        a, b = w[land & (above > 40) & (above < 440)], w[land & (above < -40) & (above > -440)]
        gain = np.clip(b.std(0) / a.std(0), 0.8, 1.25)
        off = b.mean(0) - a.mean(0) * gain
        print(f"  photo seam at {latitude}: gain {gain.round(2)}, offset {off.round(1)}")
        x0, z0 = self.sec.to_game(e[0], n[0])
        return x0, z0, k, gain, off

    def _balance(self, im, x, z):
        """`x`, `z` broadcast against the image rows and columns."""
        for x0, z0, k, gain, off in self.seams:
            t = np.clip(((z0 - (x - x0) * k) - z) / 60 + 0.5, 0, 1)[..., None]
            ok = im.sum(axis=-1, keepdims=True) > 8
            im = np.where(ok, im * (1 - t) + np.clip(im * gain + off, 1, 255) * t, im)
        return im

    def _pick(self, x0, z0, size, want):
        """The coarsest mosaic that is still sharp enough, else the sharpest that covers the square."""
        a, b = self.sec.to_utm(x0, z0 + size)
        fits = []
        for g in self.src:
            e0, n0, e1, n1 = g.bounds
            if a < e0 or b < n0 or a + size > e1 or b + size > n1:
                continue
            if g.px < 1 and not self._filled(g, a, b, size):       # the road photo only covers some tiles
                continue
            fits.append(g)
        sharp = [g for g in fits if g.px <= want * 1.01]
        return max(sharp, key=lambda g: g.px) if sharp else min(fits or self.src[-1:], key=lambda g: g.px)

    @staticmethod
    def _filled(g, a, b, size):
        r0, c0 = int((g.n1 - b - size) / g.px), int((a - g.e0) / g.px)
        k = int(size / g.px)
        return bool(np.asarray(g.data[r0:r0 + k:16, c0:c0 + k:16]).any(axis=2).all())

    def read(self, x0, z0, size, px):
        """RGB+NIR float image of px * px pixels covering a square of `size` metres, without the tracks over which grass has grown."""
        im = self._read(x0, z0, size, px)
        q = (np.arange(px) + 0.5) * size / px
        for line, wide, (dx, dz) in self.overgrown:
            if (line.min(0) - wide > (x0 + size, z0 + size)).any() or (line.max(0) + wide < (x0, z0)).any():
                continue
            zz, xx = np.meshgrid(z0 + q, x0 + q, indexing="ij")
            away = np.min([_from_line(xx, zz, a, b) for a, b in zip(line, line[1:])], axis=0)
            t = np.clip((wide / 2 - away) / TRACK_SOFT + 0.5, 0, 1)[..., None]
            im = im * (1 - t) + self._read(x0 + dx, z0 + dz, size, px) * t
        return im

    def _read(self, x0, z0, size, px):
        want = size / px
        sec = self.sec
        best = self._pick(x0, z0, size, want)
        k = max(1, int(round(want / best.px)))
        e, n = sec.to_utm(x0, z0)
        r0, c0 = (best.n1 - n) / best.px, (e - best.e0) / best.px
        if k >= 1 and abs(r0 - round(r0)) < 1e-6 and abs(c0 - round(c0)) < 1e-6 and want / best.px == k:
            w = np.asarray(best.data[int(r0):int(r0) + px * k, int(c0):int(c0) + px * k]).astype(np.float32)
            if w.shape[:2] == (px * k, px * k):
                q = (np.arange(px) + 0.5) * want
                return self._balance(w.reshape(px, k, px, k, 4).mean(axis=(1, 3)), x0 + q[None, :], z0 + q[:, None])
        q = (np.arange(px) + 0.5) * want
        rr, cc = best.rc(e + q[None, :].repeat(px, 0), n - q[:, None].repeat(px, 1))
        lo_r, lo_c = max(int(rr.min()) - 1, 0), max(int(cc.min()) - 1, 0)
        w = np.asarray(best.data[lo_r:int(rr.max()) + 3, lo_c:int(cc.max()) + 3]).astype(np.float32)
        im = np.stack([map_coordinates(w[..., b], [rr - lo_r, cc - lo_c], order=1, mode="nearest") for b in range(4)], -1)
        return self._balance(im, x0 + q[None, :], z0 + q[:, None])


def _from_line(x, z, a, b):
    """Metres from places to the straight line between two points."""
    (ax, az), (ux, uz) = a, b - a
    t = np.clip(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1)
    return np.hypot(x - ax - t * ux, z - az - t * uz)


def tidy_photo(im, sea_mask):
    """Evens out haze and keeps the sea from tinting the shore."""
    rgb = im[..., :3]
    missing = im.sum(axis=2) < 8
    rgb = np.clip((rgb - np.array([14, 18, 22])) * np.array([1.05, 1.04, 1.02]), 0, 255)
    if missing.any():
        rgb[missing] = np.array([92, 88, 70])
    if sea_mask is not None and sea_mask.any() and not sea_mask.all():
        # carry the nearest land colour a little way under the water, fading to plain sea bed,
        # so no blue or foam from the photo shows on wet rock
        dist, idx = distance_transform_edt(sea_mask, return_indices=True)
        t = np.clip(dist / 22, 0, 1)[..., None]
        rgb = np.where(sea_mask[..., None], rgb[idx[0], idx[1]] * 0.72 * (1 - t) + SEA_BED * t, rgb)
    elif sea_mask is not None and sea_mask.all():
        rgb = np.broadcast_to(SEA_BED, rgb.shape)
    return rgb


# ------------------------------------------------------------------- packing
def encode_heights(h, step):
    """16-bit heights, predicted from their neighbours, bytes split, then deflated."""
    # the base is a multiple of the step, so every tile rounds to the same grid and shared edges match exactly
    low = int(np.floor(h.min() / step))
    base = round(low * step, 4)
    q = np.round(h / step).astype(np.int64) - low
    if q.max() > 65535:
        raise ValueError("tile too tall for its height step")
    p = np.zeros_like(q)
    p[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]
    p[0, 1:] = q[0, :-1]
    p[1:, 0] = q[:-1, 0]
    d = q - p
    zz = np.where(d >= 0, 2 * d, -2 * d - 1).astype(np.uint32)
    if zz.max() > 65535:
        raise ValueError("height change too large")
    zz = zz.astype(np.uint16).ravel()
    raw = (zz & 255).astype(np.uint8).tobytes() + (zz >> 8).astype(np.uint8).tobytes()
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    return base, c.compress(raw) + c.flush()


def deflate(raw):
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    return c.compress(raw) + c.flush()


def materials(h, step, im, sea_rock, trodden):
    """Weights per height sample: rock, sand, bare earth, and how green and bushy the cover is. `sea_rock` marks samples on rocks in the sea, `trodden` is the share of each that is a trail or the bed of a creek."""
    gy, gx = np.gradient(h, step)
    slope = np.hypot(gx, gy)[1:-1, 1:-1]
    z = h[1:-1, 1:-1]
    r, g, b, nir = (im[..., k] for k in range(4))
    ndvi = (nir - r) / np.maximum(nir + r, 1)
    lum = (r + g + b) / 3
    green = np.clip((ndvi - 0.08) / 0.30, 0, 1)
    bare = np.clip((0.12 - ndvi) / 0.10, 0, 1)
    rock = np.clip((slope - 0.75) / 0.55, 0, 1)
    rock = np.maximum(rock, bare * np.clip((slope - 0.35) / 0.35, 0, 1))
    low = np.clip((5.5 - z) / 2.5, 0, 1)
    sand = low * np.clip((0.30 - slope) / 0.12, 0, 1) * np.maximum(bare, np.where(z < 0.6, 1, 0))
    sand = np.maximum(sand, np.clip((lum - 150) / 40, 0, 1) * bare * np.clip((9 - z) / 4, 0, 1) * (slope < 0.35))
    sand = sand * (1 - rock)
    rock = np.maximum(rock, low * (1 - sand) * np.clip(1.2 - green * 1.5, 0, 1) * (z < 4))
    earth = bare * (1 - rock) * (1 - sand)
    if sea_rock.any():                      # the photo shows them in foam or in their own shadow
        rock, sand, earth, green = np.where(sea_rock, 1, rock), *(np.where(sea_rock, 0, v) for v in (sand, earth, green))
    if trodden.any():
        rock, sand, green, earth = *(v * (1 - trodden) for v in (rock, sand, green)), np.maximum(earth, trodden)
    q = np.stack([rock, sand, earth, green], -1)
    return np.round(np.clip(q, 0, 1) * 15).astype(np.uint8)


_W = {}


def _init(shared):
    _W.update(shared)


@lru_cache(maxsize=400)
def final_heights(lv, i, j):
    """Bordered heights of one tile exactly as stored.

    Where a neighbour does not exist at this level the next coarser tile is drawn beside it, so that
    edge (and any corner touching a missing tile) takes the coarser tile's own final surface.
    """
    size, step = tile_size(lv), 1 << lv
    x0, z0 = i * size, j * size
    h = _W["levels"][lv].window(x0 - step, z0 - step, TILE_VERTS + 2, TILE_VERTS + 2).astype(np.float64)
    if lv + 1 < LEVELS:
        half = TILE_CELLS // 2
        r, c = 1 + (j & 1) * half, 1 + (i & 1) * half
        p = final_heights(lv + 1, i >> 1, j >> 1)[r:r + half + 1, c:c + half + 1]
        f = np.empty((TILE_VERTS, TILE_VERTS))
        f[::2, ::2] = p
        f[1::2, ::2] = (p[:-1] + p[1:]) / 2
        f[::2, 1::2] = (p[:, :-1] + p[:, 1:]) / 2
        f[1::2, 1::2] = (p[:-1, 1:] + p[1:, :-1]) / 2
        core = h[1:-1, 1:-1]
        have = _W["have"]
        gone = lambda di, dj: (lv, i + di, j + dj) not in have
        for di, dj, at in ((0, -1, np.s_[0]), (0, 1, np.s_[-1]), (-1, 0, np.s_[:, 0]), (1, 0, np.s_[:, -1])):
            if gone(di, dj):
                core[at] = f[at]
        for di in (-1, 1):
            for dj in (-1, 1):
                if gone(di, dj) or gone(di, 0) or gone(0, dj):
                    at = (0 if dj < 0 else -1, 0 if di < 0 else -1)
                    core[at] = f[at]
    q = HEIGHT_STEP[lv]
    return np.round(h / q) * q


def _tile(job):
    lv, i, j, has_photo = job
    lat, photos = _W["levels"][lv], _W["photos"]
    size, step = tile_size(lv), 1 << lv
    x0, z0 = i * size, j * size
    h = final_heights(lv, i, j)
    base, hb = encode_heights(h, HEIGHT_STEP[lv])
    q = (np.arange(TILE_VERTS)) * step
    zz, xx = np.meshgrid(z0 + q, x0 + q, indexing="ij")
    im = photos.read(x0 - step / 2, z0 - step / 2, TILE_VERTS * step, TILE_VERTS)
    trodden = np.maximum.reduce([paint.share(xx, zz) for paint in _W["bare"]]) if lv <= 3 else np.zeros(xx.shape)
    mb = deflate(np.moveaxis(materials(h, step, im, _W["rocks"].bare(xx, zz), trodden), 2, 0).tobytes())
    pb = b""
    if has_photo:
        px = PHOTO_PX
        im = photos.read(x0, z0, size, px)
        q = (np.arange(px) + 0.5) * size / px
        zz, xx = np.meshgrid(z0 + q, x0 + q, indexing="ij")
        sea = lat.at(xx, zz) < 0.25
        rgb = tidy_photo(im, sea)
        if lv <= 4:
            rgb = _W["rock_paint"](rgb, xx, zz)
        if lv <= 2:
            for paint in _W["paint"]:
                rgb = paint(rgb, xx, zz)
        buf = io.BytesIO()
        Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(buf, "WEBP", quality=PHOTO_QUALITY[lv], method=5)
        pb = buf.getvalue()
    core = h[1:-1, 1:-1]
    return job, base, float(core.min()), float(core.max()), hb, mb, pb


class RoadPaint:
    """Removes the photographed road next to ours, so no second road shows beside it."""

    def __init__(self, road, photos, on_bridge):
        self.road = road
        r = road.r
        n = len(r["x"])
        # photos show a bridge deck (and its lean) spread over the canyon floor, so clean a wider strip there
        self.extra = np.clip(gaussian_filter(on_bridge.astype(float), 4), 0, 1) * 9.0
        side_col = {}
        for side, sgn in (("l", -1), ("r", 1)):
            acc = np.zeros((n, 3))
            wsum = np.zeros((n, 1))
            for extra in (4.0, 6.0, 8.0, 10.0):
                d = sgn * (r[f"gravel_{side}"] + extra + self.extra * 1.4)
                x, z = r["x"] + road.right[:, 0] * d, r["z"] + road.right[:, 1] * d
                col = photos.sample(x, z)[:, :3]
                w = (col.sum(1, keepdims=True) > 8) * 1.0
                acc += tidy_photo(np.concatenate([col, col[:, :1]], 1)[None], None)[0] * w
                wsum += w
            c = acc / np.maximum(wsum, 1)
            side_col[side] = gaussian_filter(c, (9, 0))
        self.col = side_col

    def __call__(self, rgb, xx, zz):
        hit, f, d = self.road.locate(xx, zz, 40.0)
        if not hit.any():
            return rgb
        out = rgb.reshape(-1, 3).copy()
        i = np.clip(np.round(f).astype(int), 0, len(self.road.p) - 1)
        edge = self.road.edge(f, d)
        ad = np.abs(d)
        t = np.clip((edge + 4.5 + self.extra[i] - ad) / 2.5, 0, 1)
        t = np.where(hit, t, 0)[:, None]
        col = np.where((d < 0)[:, None], self.col["l"][i], self.col["r"][i])
        return (out * (1 - t) + col * t).reshape(rgb.shape)


class TrailPaint:
    """Draws the trails into the photo, for whoever sees them from afar: close by the game covers them with ground of its own. Plants keep away from them because of it, too."""

    EARTH = np.array([171, 143, 112], np.float32)       # after the tone curve of the game (landTone.ts) this is the colour that it gives to trodden earth
    SOFT = 0.5                                          # its edge is so many metres wide
    MOST = 0.85                                         # some of the photo stays: nobody rakes a trail

    def __init__(self, fields):
        self.fields = fields

    def share(self, xx, zz):
        """How much of each place is trail, 0 to 1."""
        most = np.zeros(xx.size)
        for one in self.fields:
            if creeks.far(one.tree, xx, zz, 16.0):
                continue
            hit, f, d = one.locate(xx, zz, 16.0)
            most = np.maximum(most, np.where(hit, np.clip((one.edge(f, d) - np.abs(d)) / self.SOFT, 0, 1), 0))
        return most.reshape(xx.shape)

    def __call__(self, rgb, xx, zz):
        share = self.share(xx, zz)[..., None] * self.MOST
        return rgb * (1 - share) + self.EARTH * share


def _sample_photo(self, x, z):
    e, n = self.sec.to_utm(x, z)
    g = self.src[2]
    rr, cc = g.rc(e, n)
    out = np.empty((len(rr), 4), np.float32)
    for a in range(0, len(rr), 100):
        r, c = rr[a:a + 100], cc[a:a + 100]
        r0, c0 = max(int(r.min()) - 1, 0), max(int(c.min()) - 1, 0)
        w = np.asarray(g.data[r0:int(r.max()) + 3, c0:int(c.max()) + 3]).astype(np.float32)
        for b in range(4):
            out[a:a + 100, b] = map_coordinates(uniform_filter(w[..., b], 3), [r - r0, c - c0], order=1, mode="nearest")
    return self._balance(out, np.asarray(x), np.asarray(z))


Photos.sample = _sample_photo


# ------------------------------------------------------------------ main step
def _rock_tiles(rocks, road):
    """Tiles (level, i, j) that exist for the sake of rocks in the sea, and those above them."""
    tiles = set()
    for lv, (reach, area, top) in ROCK_REACH.items():
        size = tile_size(lv)
        for x0, z0, x1, z1 in rocks.extents(area, top):
            if road.query([(x0 + x1) / 2, (z0 + z1) / 2])[0] > reach:
                continue
            for i in range(int(x0 // size), int(x1 // size) + 1):
                for j in range(int(z0 // size), int(z1 // size) + 1):
                    tiles.update((up, i >> (up - lv), j >> (up - lv)) for up in range(lv, LEVELS))
    return tiles


def _passes(tree, reach, cx, cz, size):
    """Whether one of these points lies this close to a tile."""
    near = tree.query([cx, cz], distance_upper_bound=reach + size * 0.75 if reach < 1e8 else np.inf)[1]
    if near >= len(tree.data):
        return False
    q = tree.data[near]
    return np.hypot(max(abs(q[0] - cx) - size / 2, 0), max(abs(q[1] - cz) - size / 2, 0)) <= reach


def build(sec, everything=True):
    """The whole step, or only what a change of the trails has touched: see kept.py."""
    r = dict(np.load(sec.cache / "route.npz"))
    f = dict(np.load(sec.cache / "features.npz"))
    feats = json.loads((sec.cache / "features.json").read_text())
    r["paved_l"] = r["paved_r"] = f["paved"]
    for k in ("gravel_l", "gravel_r", "gslope_l", "gslope_r"):
        r[k] = f[k]
    road, osm, land = RoadField(r), Osm(fetch.osm(sec), sec.crs), bare_land(sec)
    small = byways(sec, osm, land, road)
    rough = trails(sec, land, road, small)
    water = creeks.creeks(settings(sec), lambda x, z: land(x, z) - sec.sea, rough)
    fields = [one["field"] for one in small + rough]
    levels, mainland = build_levels(sec, road, feats["bridges"], fields, water)

    # which tiles exist
    e0, n0, e1, n1 = fetch.sec_full_bounds(sec)
    x0, z1 = sec.to_game(e0, n0)
    x1, z0 = sec.to_game(e1, n1)
    tree = cKDTree(road.p[::4])
    others = [(cKDTree(np.concatenate([one["field"].p[::4] for one in group])), reach) for group, reach in ((small, BYWAY_REACH), (rough, TRAIL_REACH)) if group]
    rocks = levels[0].rocks
    rock_tiles = _rock_tiles(rocks, tree)
    fetch.naip_squares(sec, "rocks05", {(i, j) for lv, i, j in rock_tiles if lv == 1} - fetch.road_squares(sec))
    photos = Photos(sec)
    have = set()
    for lv in range(LEVELS - 1, -1, -1):
        size = tile_size(lv)
        lat = levels[lv]
        for j in range(int(z0 // size), int(-(-z1 // size))):
            for i in range(int(x0 // size), int(-(-x1 // size))):
                if lv < LEVELS - 1 and (lv + 1, i >> 1, j >> 1) not in have:
                    continue
                cx, cz = (i + 0.5) * size, (j + 0.5) * size
                if (lv, i, j) not in rock_tiles:
                    if not (_passes(tree, REACH[lv], cx, cz, size) or any(_passes(near, reach[lv], cx, cz, size) for near, reach in others)):
                        continue
                if lv < 3 and not lat.contains(i * size, j * size, (i + 1) * size, (j + 1) * size):
                    continue
                w = lat.window(i * size, j * size, TILE_VERTS, TILE_VERTS)
                if w.max() < (-3.0 if lv < 5 else -30.0):        # nothing but open water
                    continue
                have.add((lv, i, j))
    done = {}
    if not everything:
        section, features = kept.last(sec)
        lines = kept.lines(sec, section, features) + [one["field"].p for one in rough] + [one["line"] for one in water]
        if not lines:
            raise SystemExit("This section has no trails: nothing to do")
        have = kept.steady(section, have, lines, TRAIL_REACH)
        done = kept.tiles(sec, section, have, lines)
        print(f"  {len(done)} of {len(have)} tiles stay as they are")
    print("  tiles per level:", [sum(1 for t in have if t[0] == lv) for lv in range(LEVELS)])

    bare = [TrailPaint([one["field"] for one in rough]), creeks.Paint(water)]
    shared = {"sec": sec, "levels": levels, "rocks": rocks, "photos": photos, "have": have,
              "paint": [RoadPaint(road, photos, f["on_bridge"])] + [RoadPaint(one["field"], photos, np.zeros(len(one["field"].p), bool)) for one in small] + bare, "bare": bare,
              "rock_paint": RockPaint(rocks, lambda x, z: tidy_photo(photos.sample(x, z)[None], None)[0])}
    jobs = sorted((*t, t[0] > 0) for t in have if t not in done)
    _init(shared)                                             # forked workers inherit this without copying
    import multiprocessing as mp
    with ProcessPoolExecutor(4, mp_context=mp.get_context("fork")) as ex:
        for res in ex.map(_tile, jobs, chunksize=8):
            done[res[0][:3]] = res
    out = sec.out
    packs_dir = out / "packs"
    packs_dir.mkdir(parents=True, exist_ok=True)

    ring_of = {lv: (name, cell) for name, lvs, cell in PACK_RINGS for lv in lvs}
    groups = {}
    for lv, i, j in have:
        name, cell = ring_of[lv]
        key = (name, 0, 0) if cell is None else (name, i >> (cell - lv), j >> (cell - lv))
        groups.setdefault(key, []).append((lv, i, j))
    order = {name: k for k, (name, _, _) in enumerate(PACK_RINGS)}
    packs = []
    total = 0
    for key, tiles in sorted(groups.items(), key=lambda kv: (order[kv[0][0]], kv[0][2], kv[0][1])):
        tiles.sort(key=lambda t: (-t[0], t[2], t[1]))
        payload = bytearray()
        head = []
        for t in tiles:
            (_, _, _, _), base, lo, hi, hb, mb, pb = done[t]
            rec = {"l": t[0], "i": t[1], "j": t[2], "base": base, "step": HEIGHT_STEP[t[0]],
                   "h": [len(payload), len(hb)]}
            payload += hb
            rec["m"] = [len(payload), len(mb)]
            payload += mb
            if pb:
                rec["c"] = [len(payload), len(pb)]
                payload += pb
            head.append(rec)
        hj = json.dumps({"tiles": head}, separators=(",", ":")).encode()
        hj += b" " * (-len(hj) % 4)
        ring, ci, cj = key
        cell = next(c for n, _, c in PACK_RINGS if n == ring)
        name = "base.bin" if cell is None else f"{ring}_{ci}_{cj}.bin".replace("-", "m")
        blob = b"PCHT" + struct.pack("<II", VERSION, len(hj)) + hj + bytes(payload)
        (packs_dir / name).write_bytes(blob)
        total += len(blob)
        packs.append({"file": f"packs/{name}", "bytes": len(blob),
                      "ring": ring, "cell": None if cell is None else [ci * tile_size(cell), cj * tile_size(cell), tile_size(cell)],
                      "tiles": [[t[0], t[1], t[2], round(done[t][2], 1), round(done[t][3], 1)] for t in tiles]})
    for ring, _, _ in PACK_RINGS:
        q = [p["bytes"] for p in packs if p["ring"] == ring]
        print(f"  {ring}: {len(q)} packs, {sum(q) / 1e6:.1f} MB, largest {max(q) / 1e6:.1f} MB")

    # Files are overwritten rather than deleted first: a running `npm run dev` loses sight of files that vanish.
    for old in packs_dir.glob("*.bin"):
        if f"packs/{old.name}" not in {p["file"] for p in packs}:
            old.unlink()
    if everything:
        sea = surf.write(sec, mainland, levels[1], fetch.load_grid(sec.cache / "naip_near1.npy"), road.p)
    else:
        sea = {k: section[k] for k in ("shore", "surf") if k in section}
    write_road(sec, r, f, feats, levels, road, packs, sea, side_roads(sec, osm, r["x"], r["z"], f["postmile"], land), small, rough, water)


def write_road(sec, r, f, feats, levels, road, packs, sea, short, small, rough, water):
    n = len(r["x"])
    # terrain height where the road mesh ends, so its skirt lands exactly on the ground
    verge = {}
    for side, sgn in (("l", -1), ("r", 1)):
        d = sgn * (r[f"gravel_{side}"] + VERGE)
        verge[side] = levels[0].at(r["x"] + road.right[:, 0] * d, r["z"] + road.right[:, 1] * d)
    flags = np.zeros(n, np.float32)
    flags[f["on_bridge"]] = 1
    paved_out = {"l": np.zeros(n), "r": np.zeros(n)}
    for q in feats["pullouts"]:
        if q["surface"] == "asphalt":
            paved_out[q["side"]][q["i0"]:q["i1"] + 1] = 1
    names = ["x", "y", "z", "slope_l", "slope_r", "paved_l", "paved_r", "gravel_l", "gravel_r", "gslope_l", "gslope_r",
             "verge_l", "verge_r", "bridge", "hard_l", "hard_r", "limit", "postmile"]
    cols = [r["x"], r["y"], r["z"], r["slope_l"], r["slope_r"], r["paved_l"], r["paved_r"], r["gravel_l"], r["gravel_r"],
            r["gslope_l"], r["gslope_r"], verge["l"], verge["r"], flags, paved_out["l"], paved_out["r"], f["limit"], f["postmile"]]
    raw = np.concatenate([np.asarray(c, np.float32) for c in cols])
    # split bytes by significance: neighbouring floats share their high bytes, which deflates well
    (sec.out / "road.bin").write_bytes(deflate(np.frombuffer(raw.tobytes(), np.uint8).reshape(-1, 4).T.tobytes()))

    def pos(i, side, d):
        sgn = -1 if side == "l" else 1
        return (r["x"][i] + road.right[i, 0] * sgn * d, r["z"][i] + road.right[i, 1] * sgn * d)

    landmarks = []
    for q in feats["landmarks"]:
        landmarks.append({**{k: q[k] for k in ("id", "name", "blurb")}, "s": q["i"] * STATION, "start": q["start"] * STATION})
    signs = []
    for q in feats["signs"]:
        x, z = pos(q["i"], q["side"], q["d"])
        if covers(small + rough, x, z):
            continue
        t = road.t[q["i"]]
        y = float(np.ravel(levels[0].at(x, z))[0])
        surf = float(road.surface(np.array([float(q["i"])]), np.array([(-1 if q["side"] == "l" else 1) * q["d"]]))[0])
        rec = {k: v for k, v in q.items() if k not in ("i", "d")}
        rec.update(s=q["i"] * STATION, x=round(float(x), 2), z=round(float(z), 2), y=round(min(y, surf + 0.4), 2),
                   heading=round(float(np.arctan2(t[0], -t[1])), 4), road_y=round(float(r["y"][q["i"]]), 2))
        signs.append(rec)
    bld = []
    for q in feats["buildings"]:
        c, s = np.cos(q["yaw"]), np.sin(q["yaw"])
        cx = [q["x"] + a * q["w"] / 2 * c + b * q["l"] / 2 * s for a in (-1, 1) for b in (-1, 1)]
        cz = [q["z"] - a * q["w"] / 2 * s + b * q["l"] / 2 * c for a in (-1, 1) for b in (-1, 1)]
        lat = levels[1] if levels[1].contains(q["x"], q["z"], q["x"], q["z"]) else levels[3]
        g = lat.at(np.array(cx), np.array(cz))
        if g.max() < 1.5:
            continue
        bld.append({**{k: v for k, v in q.items() if v is not None}, "y": round(float(g.max()), 2), "foot": round(float(g.min()) - 0.6, 2)})
    bridges = []
    for b in feats["bridges"]:
        ii = np.arange(b["i0"], b["i1"] + 1)
        # lowest ground across the whole width: on a hillside one leg stands far lower than the other
        across = np.arange(-8, 8.5)[:, None]
        low = levels[0].at(r["x"][ii] + road.right[ii, 0] * across, r["z"][ii] + road.right[ii, 1] * across).min(axis=0)
        low = minimum_filter1d(low, 3)
        bridges.append({**{k: b[k] for k in ("id", "name", "year", "style")}, "s0": b["i0"] * STATION, "s1": b["i1"] * STATION,
                        "origin": round(b["origin"] * STATION, 2),
                        "ground": [round(float(v), 1) for v in levels[0].at(r["x"][ii], r["z"][ii])],
                        "low": [round(float(v), 1) for v in low]})
    features = {
        "landmarks": landmarks, "bridges": bridges, "signs": signs, "buildings": bld,
        "guardrails": [{"side": q["side"], "s0": q["i0"] * STATION, "s1": q["i1"] * STATION} for q in opened(feats["guardrails"], small + rough, road)],
        "pullouts": [{"side": q["side"], "s0": q["i0"] * STATION, "s1": q["i1"] * STATION, "width": round(q["width"], 1),
                      "surface": q["surface"]} for q in feats["pullouts"]],
        "curves": [{"s0": c["i0"] * STATION, "s1": c["i1"] * STATION, "radius": round(c["radius"]), "turn": c["turn"], "mph": c["mph"]}
                   for c in feats["curves"]],
        "sideRoads": [along_byway(q, small) for q in short],
        **({"solids": sec.raw["solids"]} if "solids" in sec.raw else {}),
        **({"creeks": creeks.features(creeks.settled(water, levels[0].at))} if water else {}),
    }
    (sec.out / "features.json").write_text(json.dumps(features, separators=(",", ":")))
    section = {
        "format": VERSION, "id": sec.id, "name": sec.raw["name"], "subtitle": sec.raw["subtitle"], "direction": sec.raw["route_direction"],
        "origin": {"epsg": sec.crs, "e": sec.e0, "n": sec.n0, "note": "x = east - e, z = n - north, y = metres above mean sea level"},
        **about(sec, r["x"], r["z"], f["postmile"]),
        "road": {"file": "road.bin", "stations": n, "spacing": STATION, "channels": names, "verge": VERGE},
        **write_byways(sec, small + rough, levels[0].at, VERGE),
        **sea,
        "features": "features.json",
        "terrain": {"cells": TILE_CELLS, "levels": LEVELS, "photo_px": PHOTO_PX, "packs": packs},
        "attribution": ["Map data (c) OpenStreetMap contributors, ODbL 1.0", "Terrain: U.S. Geological Survey 3D Elevation Program",
                        "Aerial imagery: USDA National Agriculture Imagery Program", "Sea floor: NOAA NCEI"],
    }
    (sec.out / "section.json").write_text(json.dumps(section, separators=(",", ":")))
    print("  road.bin", (sec.out / "road.bin").stat().st_size // 1024, "KB, features.json", (sec.out / "features.json").stat().st_size // 1024, "KB")
