"""Downloads and caches the raw public data. Every step is skipped if its cache file exists.

Sources (all allow commercial use, see CREDITS.md):
  OpenStreetMap  - road line, bridges, pullouts, coastline, buildings (ODbL)
  USGS 3DEP      - 1 m lidar terrain near the road, 1/3 arc-second terrain beyond (public domain)
  NOAA NCEI      - sea-floor depth (public domain)
  USDA NAIP      - aerial photos used for ground colour (public domain)
"""
import json
import os
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

import numpy as np

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".tif")
os.environ.setdefault("GDAL_HTTP_MULTIRANGE", "YES")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "5")
os.environ.setdefault("GDAL_HTTP_RETRY_DELAY", "2")

import rasterio  # noqa: E402
from rasterio.enums import Resampling  # noqa: E402
from rasterio.vrt import WarpedVRT  # noqa: E402
from rasterio.windows import from_bounds  # noqa: E402

UA = "map-tool/1.0"


def _get(url, data=None, headers=None, tries=5, timeout=120):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as ex:  # noqa: BLE001 - retried, then re-raised
            if k == tries - 1:
                raise
            print(f"  retry {k + 1} after {type(ex).__name__}: {ex}")
            time.sleep(2 * (k + 1))


# --------------------------------------------------------------------- grids
class Grid:
    """A north-up raster: row 0 is the north edge, values sit at pixel centres."""

    def __init__(self, data, e0, n1, px):
        self.data, self.e0, self.n1, self.px = data, float(e0), float(n1), float(px)

    @property
    def shape(self):
        return self.data.shape[:2]

    @property
    def bounds(self):
        h, w = self.shape
        return self.e0, self.n1 - h * self.px, self.e0 + w * self.px, self.n1

    def rc(self, e, n):
        """Fractional row/column of a UTM position (pixel centres at integers)."""
        return (self.n1 - np.asarray(n)) / self.px - 0.5, (np.asarray(e) - self.e0) / self.px - 0.5


def load_grid(path):
    meta = json.loads(path.with_suffix(".json").read_text())
    return Grid(np.load(path, mmap_mode="r"), meta["e0"], meta["n1"], meta["px"])


def _new_grid(path, bounds, px, dtype, bands=None, fill=np.nan):
    e0, n0, e1, n1 = bounds
    w, h = int(round((e1 - e0) / px)), int(round((n1 - n0) / px))
    shape = (h, w) if bands is None else (h, w, bands)
    a = np.lib.format.open_memmap(str(path) + ".part.npy", mode="w+", dtype=dtype, shape=shape)
    a[:] = fill
    return a, Grid(a, e0, n1, px)


def _finish(path, g):
    g.data.flush()
    path.with_suffix(".json").write_text(json.dumps({"e0": g.e0, "n1": g.n1, "px": g.px}))
    os.replace(str(path) + ".part.npy", path)


# ----------------------------------------------------------------------- osm
def osm(sec):
    path = sec.cache / "osm.xml"
    if not path.exists():
        w, s, e, n = sec.raw["osm_bbox"]
        print("OpenStreetMap", (w, s, e, n))
        path.write_bytes(_get(f"https://api.openstreetmap.org/api/0.6/map?bbox={w},{s},{e},{n}"))
    return ET.parse(path).getroot()


# --------------------------------------------------------------------- lidar
def lidar(sec, bounds):
    """1 m bare-earth lidar mosaic covering `bounds` (e0, n0, e1, n1), NaN where there is no data."""
    path = sec.cache / "lidar_1m.npy"
    if path.exists():
        return load_grid(path)
    a, g = _new_grid(path, bounds, 1.0, np.float32)
    e0, n0, e1, n1 = bounds
    jobs = []
    for url in sec.raw["lidar_1m"]:
        # USGS names a 10 km cell by its west and NORTH edge, for example x59y402
        ce, cn = (int(v) * 10000 for v in re.search(r"_x(\d+)y(\d+)_", url).groups())
        cn -= 10000
        a0, a1 = max(e0, ce), min(e1, ce + 10000)
        b0, b1 = max(n0, cn), min(n1, cn + 10000)
        if a0 >= a1 or b0 >= b1:
            continue
        for y in range(int(b0), int(b1), 1000):
            jobs.append((url, a0, y, a1, min(b1, y + 1000)))

    def read(j):
        url, x0, y0, x1, y1 = j
        with rasterio.open("/vsicurl/" + url) as ds:
            z = ds.read(1, window=from_bounds(x0, y0, x1, y1, ds.transform))
            return j, np.where(z == ds.nodata, np.nan, z)

    print("USGS 1 m lidar:", len(jobs), "windows")
    with ThreadPoolExecutor(8) as ex:
        for (_, x0, y0, x1, y1), z in ex.map(read, jobs):
            dst = a[int(n1 - y1):int(n1 - y0), int(x0 - e0):int(x1 - e0)]
            ok = np.isfinite(z)
            dst[ok] = z[ok]
    _finish(path, g)
    return load_grid(path)


# ----------------------------------------------------------- 1/3 arc-second
def dem13(sec, bounds, px=8.0):
    path = sec.cache / "dem13.npy"
    if path.exists():
        return load_grid(path)
    a, g = _new_grid(path, bounds, px, np.float32)
    e0, n0, e1, n1 = bounds
    h, w = a.shape
    rows = list(range(0, h, 512))

    def read(job):
        url, r = job
        with rasterio.open("/vsicurl/" + url) as ds, WarpedVRT(
            ds, crs=f"EPSG:{sec.crs}", resampling=Resampling.bilinear, nodata=-9999.0,
            transform=rasterio.transform.from_origin(e0, n1, px, px), width=w, height=h) as v:
            hh = min(512, h - r)
            return r, v.read(1, window=rasterio.windows.Window(0, r, w, hh))

    print("USGS 1/3 arc-second terrain:", (w, h))
    with ThreadPoolExecutor(6) as ex:
        for r, z in ex.map(read, [(u, r) for u in sec.raw["dem_13"] for r in rows]):
            ok = z > -500
            a[r:r + z.shape[0]][ok] = z[ok]
    _finish(path, g)
    return load_grid(path)


# ---------------------------------------------------------------- sea floor
def bathymetry(sec, bounds, px=8.0):
    path = sec.cache / "bathy.npy"
    if path.exists():
        return load_grid(path)
    a, g = _new_grid(path, bounds, px, np.float32)
    e0, n0, e1, n1 = bounds
    h, w = a.shape
    step = 1000
    jobs = [(r, c) for r in range(0, h, step) for c in range(0, w, step)]

    def read(rc):
        r, c = rc
        hh, ww = min(step, h - r), min(step, w - c)
        box = (e0 + c * px, n1 - (r + hh) * px, e0 + (c + ww) * px, n1 - r * px)
        q = urllib.parse.urlencode({
            "bbox": ",".join(f"{v:.3f}" for v in box), "bboxSR": sec.crs, "imageSR": sec.crs,
            "size": f"{ww},{hh}", "format": "tiff", "pixelType": "F32",
            "interpolation": "RSP_BilinearInterpolation", "f": "image"})
        raw = _get(sec.raw["bathymetry"] + "/exportImage?" + q)
        with rasterio.MemoryFile(raw) as m, m.open() as ds:
            return r, c, ds.read(1)

    print("NOAA sea floor:", len(jobs), "requests")
    with ThreadPoolExecutor(3) as ex:
        for r, c, z in ex.map(read, jobs):
            a[r:r + z.shape[0], c:c + z.shape[1]] = np.where(np.abs(z) > 5000, np.nan, z)
    _finish(path, g)
    return load_grid(path)


# --------------------------------------------------------------------- naip
def _naip_items(sec, bounds):
    path = sec.cache / "naip_items.json"
    if path.exists():
        return json.loads(path.read_text())
    from pyproj import Transformer
    t = Transformer.from_crs(sec.crs, 4326, always_xy=True)
    e0, n0, e1, n1 = bounds
    ll = [t.transform(e, n) for e, n in ((e0, n0), (e1, n0), (e0, n1), (e1, n1))]
    box = [min(p[0] for p in ll), min(p[1] for p in ll), max(p[0] for p in ll), max(p[1] for p in ll)]
    y = sec.raw["naip"]["year"]
    body = {"collections": ["naip"], "bbox": box, "limit": 200, "datetime": f"{y}-01-01T00:00:00Z/{y}-12-31T23:59:59Z"}
    d = json.loads(_get(sec.raw["naip"]["stac"], json.dumps(body).encode(), {"Content-Type": "application/json"}))
    items = []
    for f in d["features"]:
        href = f["assets"]["image"]["href"]
        items.append({"id": f["id"], "href": href, "date": f["properties"]["datetime"][:10]})
    path.write_text(json.dumps(items, indent=1))
    return items


def naip(sec, name, bounds, px, only=None):
    """RGB+near-infrared mosaic at `px` metres; all zero where there is no photo.

    With `only` (a list of UTM boxes) just those windows are filled; the file stays sparse on disk.
    """
    path = sec.cache / f"naip_{name}.npy"
    if path.exists():
        return load_grid(path)
    items = _naip_items(sec, sec_full_bounds(sec))
    token = json.loads(_get(sec.raw["naip"]["sas"]))["token"]
    e0, n0, e1, n1 = bounds
    w, h = int(round((e1 - e0) / px)), int(round((n1 - n0) / px))
    a = np.lib.format.open_memmap(str(path) + ".part.npy", mode="w+", dtype=np.uint8, shape=(h, w, 4))
    g = Grid(a, e0, n1, px)
    jobs = []
    for it in items:
        with rasterio.open(f"/vsicurl/{it['href']}?{token}") as ds:
            if ds.crs.to_epsg() != sec.crs:
                raise SystemExit(f"{it['id']} is in EPSG:{ds.crs.to_epsg()}, expected {sec.crs}")
            b = ds.bounds
        areas = only or [(e0, n0, e1, n1)]
        for (u0, v0, u1, v1) in areas:
            x0, x1 = max(u0, np.ceil(b.left / px) * px), min(u1, np.floor(b.right / px) * px)
            y0, y1 = max(v0, np.ceil(b.bottom / px) * px), min(v1, np.floor(b.top / px) * px)
            if x0 >= x1 or y0 >= y1:
                continue
            y = y0
            while y < y1:
                jobs.append((it, x0, y, x1, min(y1, y + 1024 * px)))
                y += 1024 * px

    def read(j):
        it, x0, y0, x1, y1 = j
        with rasterio.open(f"/vsicurl/{it['href']}?{token}") as ds:
            w, h = int(round((x1 - x0) / px)), int(round((y1 - y0) / px))
            z = ds.read([1, 2, 3, 4], window=from_bounds(x0, y0, x1, y1, ds.transform), out_shape=(4, h, w),
                        resampling=Resampling.average if px > 0.9 else Resampling.cubic).astype(np.float32)
        ok = z.any(axis=0)
        return j, np.moveaxis(np.clip(z, 1, 255) * ok, 0, 2).astype(np.uint8), ok

    print(f"NAIP aerial photo '{name}' at {px} m:", len(jobs), "windows from", len(items), "photos")
    with ThreadPoolExecutor(8) as ex:
        for (_, x0, y0, x1, y1), z, ok in ex.map(read, jobs):
            r, c = int(round((n1 - y1) / px)), int(round((x0 - e0) / px))
            a[r:r + z.shape[0], c:c + z.shape[1]][ok] = z[ok]
    _finish(path, g)
    return load_grid(path)


def road_squares(sec):
    """Squares (i, j) of 256 m, the terrain tiles of level 1, that the road touches or passes closely."""
    from .config import tile_size
    p = np.load(sec.cache / "route.npz")
    size, reach = tile_size(1), 170
    return {(int((x + dx) // size), int((z + dz) // size)) for x, z in zip(p["x"][::8], p["z"][::8])
            for dx in (-reach, 0, reach) for dz in (-reach, 0, reach)}


def naip_squares(sec, name, squares, px=0.5):
    """Full-resolution photo of some squares of 256 m."""
    from .config import tile_size
    size = tile_size(1)
    only = [(sec.e0 + i * size, sec.n0 - (j + 1) * size, sec.e0 + (i + 1) * size, sec.n0 - j * size) for i, j in sorted(squares)]
    return naip(sec, name, corridor_bounds(sec), px, only)


# -------------------------------------------------------------------- extents
def sec_full_bounds(sec):
    """The outermost area, snapped to the coarsest terrain tiles. Set in the section config."""
    from .config import tile_size
    s = tile_size(6)
    f = sec.raw.get("full_tiles", {"i": [-1, 1], "j": [-3, 2]})
    x0, x1 = f["i"][0] * s, (f["i"][1] + 1) * s
    z0, z1 = f["j"][0] * s, (f["j"][1] + 1) * s
    return (sec.e0 + x0, sec.n0 - z1, sec.e0 + x1, sec.n0 - z0)


def corridor_bounds(sec):
    b = sec.raw["corridor"]
    return (b["e0"], b["n0"], b["e1"], b["n1"])


def everything(sec):
    osm(sec)
    c, f = corridor_bounds(sec), sec_full_bounds(sec)
    lidar(sec, c)
    pad = 256
    fp = (f[0] - pad, f[1] - pad, f[2] + pad, f[3] + pad)
    dem13(sec, fp)
    bathymetry(sec, fp)
    naip(sec, "full16", fp, 16.0)
    naip(sec, "mid4", (c[0] - 1000, c[1] - 1000, c[2] + 3000, c[3] + 1000), 4.0)
    naip(sec, "near1", c, 1.0)
