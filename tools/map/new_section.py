#!/usr/bin/env python3
"""Drafts the config for a new stretch of coast by asking the public catalogues what data exists.

  python tools/map/new_section.py san-simeon "San Simeon" --from 35.7800,-121.3290 --to 35.6430,-121.1900 \\
         --direction south --subtitle "Ragged Point to San Simeon"

Then check tools/map/sections/<id>.json, add landmarks and speed zones, and run
  python tools/map/build.py <id>
docs/ADDING_MAP_SECTIONS.md walks through it.
"""
import argparse
import json
import math
import re
import sys
import urllib.parse
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
from pyproj import Transformer  # noqa: E402

from pch_map.config import TOOLS, tile_size  # noqa: E402
from pch_map.fetch import _get  # noqa: E402


def point(text):
    lat, lon = (float(v) for v in text.split(","))
    return lat, lon


def lidar_tiles(box, zone):
    """Newest 1 m lidar tile for every 10 km cell the corridor touches (older ones fill gaps)."""
    q = urllib.parse.urlencode({"datasets": "Digital Elevation Model (DEM) 1 meter", "bbox": ",".join(f"{v:.5f}" for v in box),
                                "max": 200, "outputFormat": "JSON"})
    items = json.loads(_get("https://tnmaccess.nationalmap.gov/api/v1/products?" + q))["items"]
    cells = defaultdict(list)
    for it in items:
        m = re.search(r"USGS_1M_(\d+)_(x\d+y\d+)_", it["downloadURL"])
        if m and int(m.group(1)) == zone:
            cells[m.group(2)].append((it["publicationDate"], it["downloadURL"]))
    # oldest first: later files overwrite earlier ones where they overlap
    return [u for c in sorted(cells) for _, u in sorted(cells[c])]


def inside(ring, x, y):
    """Which points lie inside a closed line: those from which a ray to the east crosses it an odd number of times."""
    a, b = np.asarray(ring, float)[:-1, :2], np.asarray(ring, float)[1:, :2]
    odd = np.zeros(x.shape, bool)
    for (x0, y0), (x1, y1) in zip(a, b):
        if y0 != y1:
            odd ^= ((y0 > y) != (y1 > y)) & (x < x0 + (y - y0) * (x1 - x0) / (y1 - y0))
    return odd


def point_cloud(box, ends):
    """The newest public laser survey that covers both ends and at least half as much of the box as any other."""
    x, y = (a.ravel() for a in np.meshgrid(np.linspace(box[0], box[2], 25), np.linspace(box[1], box[3], 25)))
    x, y = np.append(x, [p[1] for p in ends]), np.append(y, [p[0] for p in ends])
    found = []
    for f in json.loads(_get("https://usgs.entwine.io/boundaries/resources.geojson"))["features"]:
        shape = f["geometry"]
        parts = shape["coordinates"] if shape["type"] == "MultiPolygon" else [shape["coordinates"]]
        hit = np.zeros(x.shape, bool)
        for rings in parts:
            line = np.asarray(rings[0], float)
            if line[:, 0].max() < box[0] or line[:, 0].min() > box[2] or line[:, 1].max() < box[1] or line[:, 1].min() > box[3]:
                continue
            hit |= inside(rings[0], x, y)
        if hit[-2:].all():
            year = max([int(v) for v in re.findall(r"(?<!\d)(20\d\d)(?!\d)", f["properties"]["name"])] or [0])
            found.append((year, float(hit.mean()), f["properties"]["url"]))
    most = max((share for _, share, _ in found), default=0)
    return max((f for f in found if f[1] >= most / 2), default=(0, 0, ""))[2]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("id")
    ap.add_argument("name")
    ap.add_argument("--from", dest="start", required=True, type=point)
    ap.add_argument("--to", dest="end", required=True, type=point)
    ap.add_argument("--direction", choices=["south", "north", "east", "west"], default="south")
    ap.add_argument("--subtitle", default="")
    ap.add_argument("--ref", default="CA 1", help="road number as written in OpenStreetMap")
    a = ap.parse_args()

    zone = int((a.start[1] + 180) // 6) + 1
    crs = 26900 + zone                                         # NAD83 / UTM, what USGS uses
    to_map = Transformer.from_crs(4326, crs, always_xy=True)
    to_ll = Transformer.from_crs(crs, 4326, always_xy=True)
    ends = [to_map.transform(lon, lat) for lat, lon in (a.start, a.end)]
    es, ns = [p[0] for p in ends], [p[1] for p in ends]

    size = tile_size(6)
    snap = lambda v, k: int(round(v / k) * k)
    e0, n0 = snap(sum(es) / 2, 128), snap(sum(ns) / 2, 128)
    # corridor of fine data: 3 km to the side of the road is enough for the near rings
    margin = 2600
    fit = lambda lo, hi, o: (o + math.floor((lo - margin - o) / 256) * 256, o + math.ceil((hi + margin - o) / 256) * 256)
    ce, cn = fit(min(es), max(es), e0), fit(min(ns), max(ns), n0)
    far = 11000
    ti = [math.floor((min(es) - far - e0) / size), math.ceil((max(es) + far - e0) / size) - 1]
    tj = [math.floor((n0 - max(ns) - far) / size), math.ceil((n0 - min(ns) + far) / size) - 1]

    lon0, lat0 = to_ll.transform(ce[0], cn[0])
    lon1, lat1 = to_ll.transform(ce[1], cn[1])
    tiles = lidar_tiles((min(lon0, lon1), min(lat0, lat1), max(lon0, lon1), max(lat0, lat1)), zone)
    if not tiles:
        raise SystemExit("USGS has no 1 m lidar here. See docs/ADDING_MAP_SECTIONS.md for alternatives.")

    fe = [e0 + ti[0] * size, e0 + (ti[1] + 1) * size]
    fn = [n0 - (tj[1] + 1) * size, n0 - tj[0] * size]
    corners = [to_ll.transform(e, n) for e in fe for n in fn]
    lons, lats = [c[0] for c in corners], [c[1] for c in corners]
    dem = [f"https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n{la}w{lo:03d}/USGS_13_n{la}w{lo:03d}.tif"
           for la in range(math.ceil(min(lats)), math.ceil(max(lats)) + 1)
           for lo in range(math.ceil(-max(lons)), math.ceil(-min(lons)) + 1)]

    pad = 0.012
    road = [min(a.start[1], a.end[1]) - pad, min(a.start[0], a.end[0]) - pad, max(a.start[1], a.end[1]) + pad, max(a.start[0], a.end[0]) + pad]
    body = json.dumps({"collections": ["naip"], "bbox": road, "limit": 100}).encode()
    found = json.loads(_get("https://planetarycomputer.microsoft.com/api/stac/v1/search", body, {"Content-Type": "application/json"}))
    year = max(int(f["properties"]["datetime"][:4]) for f in found["features"])

    cloud = point_cloud(road, (a.start, a.end))

    config = {
        "id": a.id, "name": a.name, "subtitle": a.subtitle, "crs": crs, "origin": {"e": e0, "n": n0}, "sea_level_navd88": 0.9,
        "corridor": {"e0": ce[0], "n0": cn[0], "e1": ce[1], "n1": cn[1]}, "full_tiles": {"i": ti, "j": tj},
        "osm_bbox": [round(v, 4) for v in road], "route_ref": a.ref, "route_direction": a.direction,
        "route_start": list(a.start), "route_end": list(a.end), "lidar_1m": tiles, "point_cloud": cloud, "dem_13": dem,
        "bathymetry": "https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer",
        "naip": {"stac": "https://planetarycomputer.microsoft.com/api/stac/v1/search",
                 "sas": "https://planetarycomputer.microsoft.com/api/sas/v1/token/naip", "year": year, "seam_latitudes": []},
        "bridge_names": {}, "speed_zones": [{"mph": 55}],
        "landmarks": [{"id": "start", "name": a.name, "blurb": a.subtitle or "Start of the section", "at": list(a.start), "start": list(a.start)}],
        "signs": [],
    }
    path = TOOLS / "sections" / f"{a.id}.json"
    if path.exists():
        raise SystemExit(f"{path} already exists")
    path.write_text(json.dumps(config, indent=1))
    print(f"Wrote {path.relative_to(TOOLS.parents[1])}: UTM zone {zone}, {len(tiles)} lidar tiles, {len(dem)} coarse tiles, photos from {year}, "
          f"laser points {cloud.split('/')[-2] if cloud else 'not found: rocks in the sea may be missing'}")


if __name__ == "__main__":
    main()
