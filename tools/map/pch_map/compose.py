"""Joins the height sources into one surface and fits the road into it.

The result is a set of height grids, one per terrain level, sampled at the exact vertex positions
the game uses (whole metres from the section origin), in metres above mean sea level.
"""
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

import numpy as np
from scipy.ndimage import binary_closing, binary_opening, distance_transform_edt, label, map_coordinates, maximum, uniform_filter
from scipy.spatial import cKDTree

from . import fetch, searocks
from .config import LEVELS, STATION, smoothstep, tile_size
from .creeks import carve_creeks

ROAD_DROP = 0.40            # terrain is pushed this far below the road so it can never show through
VERGE = 2.0                 # strip beyond the gravel that the road mesh drapes onto the terrain
BLEND = 5.0                 # distance over which the graded edge meets the natural slope


class Lattice:
    """Heights at whole multiples of `step` metres; [row, col] = [z, x] from (x0, z0)."""

    def __init__(self, data, x0, z0, step):
        self.data, self.x0, self.z0, self.step = data, int(x0), int(z0), int(step)

    @property
    def x1(self):
        return self.x0 + (self.data.shape[1] - 1) * self.step

    @property
    def z1(self):
        return self.z0 + (self.data.shape[0] - 1) * self.step

    def window(self, x0, z0, count_x, count_z):
        """A copy of samples starting at world (x0, z0); samples off the edge repeat the border."""
        c = (int(x0) - self.x0) // self.step + np.arange(count_x)
        r = (int(z0) - self.z0) // self.step + np.arange(count_z)
        h, w = self.data.shape
        return self.data[np.ix_(np.clip(r, 0, h - 1), np.clip(c, 0, w - 1))]

    def contains(self, x0, z0, x1, z1):
        return x0 >= self.x0 and z0 >= self.z0 and x1 <= self.x1 and z1 <= self.z1

    def at(self, x, z):
        return map_coordinates(self.data, [(np.asarray(z) - self.z0) / self.step, (np.asarray(x) - self.x0) / self.step],
                               order=1, mode="nearest")


def grid_to_lattice(sec, g, step, x0, z0, nx, nz, order=1):
    """Samples a pixel-centred raster at lattice points."""
    x = x0 + np.arange(nx) * step
    z = z0 + np.arange(nz) * step
    e, n = sec.to_utm(x, z)
    r, c = g.rc(e[0], n)[0], g.rc(e, n[0])[1]
    out = np.empty((nz, nx), np.float32)
    for i in range(0, nz, 1024):
        rr = r[i:i + 1024]
        r0 = max(int(np.floor(rr.min())) - 1, 0)
        win = np.asarray(g.data[r0:int(np.ceil(rr.max())) + 2])
        if win.ndim == 3:
            raise ValueError("use the imagery helpers for photos")
        rgrid, cgrid = np.meshgrid(rr - r0, c, indexing="ij")
        out[i:i + 1024] = map_coordinates(win, [rgrid, cgrid], order=order, mode="nearest")
    return out


def sea_floor(dist, deep):
    """Depth from distance to shore, easing into the coarse NOAA survey further out."""
    near = -(0.35 + 0.055 * dist + 0.00012 * dist ** 2)
    t = np.clip((dist - 250) / 900, 0, 1)
    t = t * t * (3 - 2 * t)
    return near * (1 - t) + np.minimum(deep, -8) * t


class FineSurface:
    """The 1 m surface round the road, worked out a window at a time so it never has to fit in memory.

    Behaves like a Lattice of step 1. Without `road` it returns the natural ground.
    """

    step = 1

    def __init__(self, sec, h8, deep, dist8):
        self.sec = sec
        self.e0, self.n0, self.e1, self.n1 = fetch.corridor_bounds(sec)
        self.raw = fetch.lidar(sec, (self.e0, self.n0, self.e1, self.n1)).data
        x0, z0 = sec.to_game(self.e0, self.n1)
        self.x0, self.z0 = int(x0), int(z0)
        self.x1, self.z1 = self.x0 + int(self.e1 - self.e0), self.z0 + int(self.n1 - self.n0)
        self.deep, self.dist8 = deep, dist8
        self.road = self.bridge = None
        self.byways = []           # RoadFields of the smaller roads, see byways.py and trails.py
        self.creeks = []           # see creeks.py
        self._cache = {}
        self.sea_levels = self._find_sea_levels()
        self.near_sea = self._open_water()
        self.rocks = searocks.load(sec, self)

    def contains(self, x0, z0, x1, z1):
        return x0 >= self.x0 and z0 >= self.z0 and x1 <= self.x1 and z1 <= self.z1

    def _find_sea_levels(self):
        """Lidar surveys leave the sea perfectly flat at the tide level of each flight; find those levels."""
        a = np.asarray(self.raw[::8, ::8])
        values, count = np.unique(np.round(a[np.isfinite(a) & (a < 3.0) & (a > -2.0)], 3), return_counts=True)
        return [float(v) for v, c in zip(values, count) if c > 1500]

    def _flat_sea(self, raw):
        sea = ~np.isfinite(raw)
        for v in self.sea_levels:
            sea |= np.abs(raw - v) < 0.004
        return sea

    def _open_water(self):
        """Coarse (4 m) mask of real open sea, so flat specks on beaches are not mistaken for it."""
        core = np.concatenate([self._flat_sea(np.asarray(self.raw[i:i + 1024])[::4, ::4])
                               for i in range(0, self.raw.shape[0], 1024)])
        core = binary_opening(core, iterations=2)
        lab, k = label(core)
        big = np.bincount(lab.ravel())
        big[0] = 0
        return distance_transform_edt(~(big > 4000)[lab]) < 4

    def sea_pixels(self, r0, r1, c0, c1):
        """Which 1 m samples are open sea."""
        m = 6                          # closing gaps is unsure this close to the edge of what it is given
        a, c = max(r0 - m, 0), max(c0 - m, 0)
        raw = np.asarray(self.raw[a:r1 + m, c:c1 + m])
        sea = self._flat_sea(raw)
        if len(self.sea_levels) > 1:
            # where two survey flights met at different tides, a strip a few metres wide slopes from one level to the other
            sea |= binary_closing(sea, iterations=4) & (raw < max(self.sea_levels) + 0.02)
        sea = sea[r0 - a:r1 - a, c0 - c:c1 - c]
        rr, cc = np.arange(r0, r1) // 4, np.arange(c0, c1) // 4
        return sea & self.near_sea[np.ix_(rr, cc)]

    def measured(self, x0, z0, nx, nz):
        """Ground heights of the elevation model at lattice points (x0.., z0..), and which of them it shows as open sea."""
        h, w = self.raw.shape
        r0, c0 = z0 - self.z0, x0 - self.x0
        rows = np.clip(np.arange(r0 - 1, r0 + nz), 0, h - 1)
        cols = np.clip(np.arange(c0 - 1, c0 + nx), 0, w - 1)
        a, b, c, d = rows[0], rows[-1] + 1, cols[0], cols[-1] + 1
        raw = np.asarray(self.raw[a:b, c:d])[np.ix_(rows - a, cols - c)]
        sea = self.sea_pixels(a, b, c, d)[np.ix_(rows - a, cols - c)]
        land = (~sea).astype(np.float32)
        z = np.where(sea, 0, np.nan_to_num(raw)).astype(np.float32)
        four = lambda q: q[1:, 1:] + q[1:, :-1] + q[:-1, 1:] + q[:-1, :-1]
        cnt = four(land)
        return four(z) / np.maximum(cnt, 1) - self.sec.sea, cnt < 2

    def natural(self, x0, z0, nx, nz):
        """Ground heights at lattice points (x0.., z0..), rocks in the sea and sea floor included."""
        pad = 44
        ground, is_sea = self.measured(x0 - pad, z0 - pad, nx + 2 * pad, nz + 2 * pad)
        if not is_sea.any():
            return ground[pad:-pad, pad:-pad]
        x = x0 - pad + np.arange(nx + 2 * pad)
        zz = z0 - pad + np.arange(nz + 2 * pad)
        gz, gx = np.meshgrid(zz, x, indexing="ij")
        far = self.dist8.at(gx, gz)
        fine = distance_transform_edt(is_sea) if not is_sea.all() else np.full(is_sea.shape, 1e3)
        dist = np.where(fine < 40, fine, np.maximum(far, 40))
        out = np.where(is_sea, sea_floor(dist, self.deep.at(gx, gz)), ground)
        # soften the survey's step at the water line so waves meet a slope, not a kerb
        edge = ((distance_transform_edt(~is_sea) < 5) | (fine < 9)) & (out < 1.2)
        out = np.where(edge, uniform_filter(out, 5), out)
        out = out[pad:-pad, pad:-pad].astype(np.float32)
        self.rocks.lay_on(out, x0, z0)
        return out

    def window(self, x0, z0, count_x, count_z):
        w = self.natural(int(x0), int(z0), count_x, count_z)
        if self.road is not None:
            lat = Lattice(w, x0, z0, 1)
            carve(0, lat, self.road, self.bridge)
            carve_byways(0, lat, self.byways, self.road)
            carve_creeks(0, lat, self.creeks, [self.road, *self.byways])
            w = lat.data
        return w

    def at(self, x, z):
        x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
        out = np.empty(x.shape)
        key = np.stack([np.floor(x / 256), np.floor(z / 256)], -1).astype(int)
        for k in np.unique(key.reshape(-1, 2), axis=0):
            m = (key == k).all(-1)
            t = tuple(k)
            if t not in self._cache:
                self._cache[t] = Lattice(self.window(k[0] * 256, k[1] * 256, 258, 258), k[0] * 256, k[1] * 256, 1)
            out[m] = self._cache[t].at(x[m], z[m])
        return out


def sea_cells(far):
    """Which samples of the coarse terrain are sea. It carries strips of sea frozen at the tide level of each survey, and gentle slopes where two of these levels meet."""
    low = far[np.isfinite(far) & (far > -1) & (far < 1.8)]
    values, count = np.unique(np.round(low, 3), return_counts=True)
    sea = ~np.isfinite(far) | (far < 0.35)
    for v in values[count > 2500]:
        sea |= np.abs(far - v) < 0.012
    sea |= binary_closing(sea, iterations=3) & (far < 1.8)        # hairlines where two strips meet
    # land by itself that nowhere rises above the tides is a leftover too, however large: such a slope runs along the coast for miles
    pieces, many = label(~sea)
    awash = np.asarray(maximum(np.nan_to_num(far, nan=-9), pieces, np.arange(many + 1))) < 1.8
    awash[0] = False
    return sea | awash[pieces]


def base_surface(sec):
    """An 8 m surface for everything and a lazy 1 m surface near the road, before the road is added."""
    full = _full_lattice(sec)
    fx0, fz0, fnx, fnz = full
    far = grid_to_lattice(sec, fetch.load_grid(sec.cache / "dem13.npy"), 8, *full)
    deep = Lattice(grid_to_lattice(sec, fetch.load_grid(sec.cache / "bathy.npy"), 8, *full), fx0, fz0, 8)
    fine = FineSurface(sec, None, deep, None)

    # shoreline on the 8 m grid: the 1 m survey where we have it, the coarse terrain elsewhere
    ce, cn = sec.to_utm(fx0 + np.arange(fnx) * 8, fz0 + np.arange(fnz) * 8)
    in_x = np.where((ce > fine.e0 + 8) & (ce < fine.e1 - 8))[0]
    in_z = np.where((cn > fine.n0 + 8) & (cn < fine.n1 - 8))[0]
    sea8 = sea_cells(far)
    sr, sc = (fine.n1 - cn[in_z]).astype(int) // 4, (ce[in_x] - fine.e0).astype(int) // 4
    sea8[np.ix_(in_z, in_x)] = fine.near_sea[np.ix_(sr, sc)]
    lab, _ = label(sea8)
    big = np.bincount(lab.ravel())
    big[0] = 0
    sea8 = (big > 2000)[lab]
    dist8 = distance_transform_edt(sea8).astype(np.float32) * 8
    land8 = distance_transform_edt(~sea8).astype(np.float32) * 8
    h8 = np.where(sea8, sea_floor(dist8, deep.data), np.nan_to_num(far, nan=0.5) - sec.sea).astype(np.float32)
    fine.dist8 = Lattice(dist8, fx0, fz0, 8)
    print(f"  survey tide levels {[round(v, 2) for v in fine.sea_levels]} m; sea covers {sea8.mean() * 100:.0f}% of the map, land rises to {h8.max():.0f} m")
    return fine, Lattice(h8, fx0, fz0, 8), Lattice(np.where(sea8, dist8, -land8), fx0, fz0, 8)


def _strip(job):
    fine, r, nx, rows = _strip.fine, *job
    w = fine.natural(fine.x0 - 1, fine.z0 + r - 1, nx + 2, rows + 2)
    f = (w[:-2] + 2 * w[1:-1] + w[2:]) / 4
    f = (f[:, :-2] + 2 * f[:, 1:-1] + f[:, 2:]) / 4
    return r, f[::2, ::2].astype(np.float32)


def halve_fine(fine):
    """2 m lattice of the whole corridor, built from the 1 m surface in strips and cached."""
    path = fine.sec.cache / "natural_2m.npy"
    if path.exists() and path.stat().st_mtime > searocks.cache_file(fine.sec).stat().st_mtime:
        return Lattice(np.load(path), fine.x0, fine.z0, 2)
    nx, nz = fine.x1 - fine.x0 + 1, fine.z1 - fine.z0 + 1
    out = np.empty(((nz + 1) // 2, (nx + 1) // 2), np.float32)
    assert fine.x0 % 2 == 0 and fine.z0 % 2 == 0
    _strip.fine = fine                                 # inherited by forked workers
    jobs = [(r, nx, min(256, nz - r)) for r in range(0, nz, 256)]
    with ProcessPoolExecutor(4, mp_context=get_context("fork")) as ex:
        for r, g in ex.map(_strip, jobs):
            out[r // 2:r // 2 + g.shape[0]] = g
    np.save(path, out)
    return Lattice(out, fine.x0, fine.z0, 2)


def _full_lattice(sec):
    e0, n0, e1, n1 = fetch.sec_full_bounds(sec)
    x0, z0 = sec.to_game(e0, n1)
    pad = 128                          # samples beyond the last tile, for normals and filtering
    return int(x0) - pad, int(z0) - pad, int((e1 - e0) / 8) + 1 + 2 * pad // 8, int((n1 - n0) / 8) + 1 + 2 * pad // 8


# --------------------------------------------------------------------- road
class RoadField:
    """Answers 'which station, how far sideways' for points near the road. The finest terrain is pushed `drop` metres below it. On terrain coarser than level `shown` nobody draws the road itself."""

    def __init__(self, r, drop=ROAD_DROP, shown=LEVELS):
        self.r, self.drop, self.shown = r, drop, shown
        self.p = np.column_stack([r["x"], r["z"]])
        self.tree = cKDTree(self.p)
        t = np.gradient(self.p, axis=0)
        self.t = t / np.linalg.norm(t, axis=1)[:, None]
        self.right = np.column_stack([-self.t[:, 1], self.t[:, 0]])   # x east, z south

    def locate(self, x, z, reach):
        q = np.column_stack([np.ravel(x), np.ravel(z)])
        dist, i = self.tree.query(q, distance_upper_bound=reach)
        hit = np.isfinite(dist) & (i < len(self.p))
        i = np.where(hit, i, 0)
        v = q - self.p[i]
        along = np.clip((v * self.t[i]).sum(1) / STATION, -1, 1)
        f = np.clip(i + along, 0, len(self.p) - 1)
        i0 = np.minimum(f.astype(int), len(self.p) - 2)
        w = (f - i0)[:, None]
        base = self.p[i0] * (1 - w) + self.p[i0 + 1] * w
        rt = self.right[i0] * (1 - w) + self.right[i0 + 1] * w
        d = ((q - base) * rt).sum(1)
        # points past either end of the road do not belong to it
        ends = ((i == 0) & ((v * self.t[i]).sum(1) < -0.5)) | ((i == len(self.p) - 1) & ((v * self.t[i]).sum(1) > 0.5))
        return hit & ~ends, f, d

    def lerp(self, name, f):
        a = self.r[name]
        i = np.minimum(f.astype(int), len(a) - 2)
        w = f - i
        return a[i] * (1 - w) + a[i + 1] * w

    def surface(self, f, d):
        """Height of the finished road, extended past its edge at the shoulder slope."""
        left = d < 0
        ad = np.abs(d)
        paved = np.where(left, self.lerp("paved_l", f), self.lerp("paved_r", f))
        slope = np.where(left, self.lerp("slope_l", f), self.lerp("slope_r", f))
        gravel = np.where(left, self.lerp("gslope_l", f), self.lerp("gslope_r", f))
        return self.lerp("y", f) + slope * np.minimum(ad, paved) + gravel * np.maximum(ad - paved, 0)

    def edge(self, f, d):
        """Distance from the centreline to the outer edge of the gravel on this side."""
        return np.where(d < 0, self.lerp("gravel_l", f), self.lerp("gravel_r", f))

    def graded(self, f, d, land):
        """Three things for places beside the road: how far they are beyond its edge, the height of the road carried on to there, and that of the `land` once it has been shaped to meet it."""
        edge = self.edge(f, d)
        out = np.abs(d) - edge
        surf = self.surface(f, np.sign(d) * np.minimum(np.abs(d), edge)) - 0.05 * np.clip(out, 0, 3)
        return out, surf, np.where(out < BLEND + 0.5, surf + (land - surf) * smoothstep((out - 0.5) / BLEND), land)


def carve_byways(level, lat, fields, highway):
    """Fits the terrain to the smaller roads, but never lifts it into a road that is there already."""
    done = [highway]
    for road in fields:
        carve(level, lat, road, np.zeros(len(road.p), bool), done)
        done.append(road)


def carve(level, lat, road, bridge_mask, others=()):
    """Fits the terrain to the road at one level of detail. It is not lifted under the `others`."""
    step = lat.step
    reach = 40.0 + step
    pts = road.p
    x1, z1 = lat.x0 + (lat.data.shape[1] - 1) * step, lat.z0 + (lat.data.shape[0] - 1) * step
    pts = pts[(pts[:, 0] > lat.x0 - reach - 4) & (pts[:, 0] < x1 + reach + 4) &
              (pts[:, 1] > lat.z0 - reach - 4) & (pts[:, 1] < z1 + reach + 4)]
    if not len(pts):
        return
    # candidate lattice points near the road
    c0 = np.floor((pts[:, 0] - lat.x0) / step).astype(int)
    r0 = np.floor((pts[:, 1] - lat.z0) / step).astype(int)
    k = int(np.ceil(reach / step)) + 1
    mask = np.zeros(lat.data.shape, bool)
    for a in range(0, len(pts), max(1, int(step / STATION) + 2)):
        mask[max(r0[a] - k, 0):max(r0[a] + k + 1, 0), max(c0[a] - k, 0):max(c0[a] + k + 1, 0)] = True
    rr, cc = np.where(mask)
    x, z = lat.x0 + cc * step, lat.z0 + rr * step
    hit, f, d = road.locate(x, z, reach)
    on_bridge = bridge_mask[np.clip(np.round(f).astype(int), 0, len(bridge_mask) - 1)]
    # the ground at an abutment can reach above the deck: keep it below the slab
    deck = hit & on_bridge
    deck[deck] = np.abs(d[deck]) < road.edge(f[deck], d[deck]) + max(1.0, step * 1.45)
    slab = road.surface(f[deck], d[deck]) - ROAD_DROP * (1.0 if level == 0 else 1.0 + 0.35 * level)
    lat.data[rr[deck], cc[deck]] = np.minimum(lat.data[rr[deck], cc[deck]], slab)
    hit = hit & ~on_bridge
    rr, cc, f, d = rr[hit], cc[hit], f[hit], d[hit]
    nat = lat.data[rr, cc].astype(float)
    out, surf, new = road.graded(f, d, nat)
    # sink it under the road itself, and a little further for coarse levels whose triangles are long. That cuts a wide notch into a steep slope, so only where the road covers it
    margin = 0.8 if level == 0 else step * 1.45 if level <= road.shown else 0
    drop = ROAD_DROP * (1.0 if level == 0 else 1.0 + 0.35 * level)
    inner = out < margin
    if level == 0:
        new = np.where(inner, np.minimum(new, surf - road.drop * (1 - smoothstep((out - 0.1) / 0.7))), new)
    else:
        new = np.where(inner, np.minimum(new, surf - drop), new)
    for other in others:
        there, g, e = other.locate(x[hit], z[hit], reach)
        under = there & (np.abs(e) - other.edge(g, e) < max(margin, 1.6))
        new = np.where(under, np.minimum(new, nat), new)
    lat.data[rr, cc] = new


def halve(lat):
    """Next coarser lattice (double spacing) with a small filter so detail fades instead of aliasing."""
    d = lat.data
    pad = np.pad(d, 1, mode="edge")
    f = (pad[:-2] + 2 * pad[1:-1] + pad[2:]) / 4
    f = (f[:, :-2] + 2 * f[:, 1:-1] + f[:, 2:]) / 4
    step = lat.step * 2
    r0 = (-(lat.z0 // lat.step)) % 2
    c0 = (-(lat.x0 // lat.step)) % 2
    return Lattice(f[r0::2, c0::2].astype(np.float32).copy(), lat.x0 + c0 * lat.step, lat.z0 + r0 * lat.step, step)


def build_levels(sec, road, bridges, byways=(), creeks=()):
    """Returns the seven height lattices, finest first, plus signed distance to the mainland. `road` is the RoadField of the highway, and `byways` those of the smaller roads and trails."""
    r = road.r
    mask = np.zeros(len(r["x"]), bool)
    for b in bridges:
        mask[b["i0"] + 1:b["i1"]] = True
    fine, h8, shore = base_surface(sec)
    natural = [fine, halve_fine(fine)]
    natural.append(halve(natural[1]))
    # drop the corridor's detail into the 8 m grid, feathered at its rim
    fine8 = halve(natural[2])
    ox, oz = (fine8.x0 - h8.x0) // 8, (fine8.z0 - h8.z0) // 8
    hh, ww = fine8.data.shape
    rim = np.minimum.outer(np.minimum(np.arange(hh), np.arange(hh)[::-1]), np.minimum(np.arange(ww), np.arange(ww)[::-1]))
    t = smoothstep(rim / 24.0)
    sub = h8.data[oz:oz + hh, ox:ox + ww]
    sub[:] = sub * (1 - t) + fine8.data * t
    natural.append(h8)
    for lv in range(4, LEVELS):
        natural.append(halve(natural[-1]))
    fine.road, fine.bridge, fine.byways, fine.creeks = road, mask, list(byways), list(creeks)      # level 0 is carved window by window
    for lv in (1, 2, 3):
        carve(lv, natural[lv], road, mask)
        carve_byways(lv, natural[lv], byways, road)
        carve_creeks(lv, natural[lv], creeks, [road, *byways])
    for lv, lat in enumerate(natural):
        assert lat.step == 1 << lv, (lv, lat.step)
        assert lat.x0 % lat.step == 0 and lat.z0 % lat.step == 0
    return natural, shore
