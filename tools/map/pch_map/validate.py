"""Checks a finished map section against its sources and against common sense. Fails loudly."""
import json

import numpy as np

from . import fetch
from .config import STATION
from .osm import Osm
from .route import Heights


class Report:
    def __init__(self):
        self.bad = 0

    def check(self, ok, text):
        print(f"  {'ok  ' if ok else 'FAIL'} {text}")
        self.bad += not ok


def run(sec):
    rep = Report()
    r = np.load(sec.cache / "route.npz")
    f = np.load(sec.cache / "features.npz")
    feats = json.loads((sec.out / "features.json").read_text())
    section = json.loads((sec.out / "section.json").read_text())
    e, n, s, y = r["e"], r["n"], r["s"], r["y"]
    bridge = f["on_bridge"]

    # the road against OpenStreetMap
    o = Osm(fetch.osm(sec), sec.crs)
    nodes, _ = o.route(sec.raw["route_ref"], sec.raw["route_direction"])
    from scipy.spatial import cKDTree
    tree = cKDTree(np.column_stack([e, n]))
    pts = np.array([o.pos[k] for k in nodes])
    d, i = tree.query(pts)
    inside = (i > 0) & (i < len(e) - 1)
    rep.check(np.percentile(d[inside], 95) < 4.5, f"95% of OSM road points lie within {np.percentile(d[inside], 95):.1f} m of the fitted line (worst {d[inside].max():.1f} m)")

    # the road against the lidar
    h = Heights(fetch.lidar(sec, fetch.corridor_bounds(sec)))
    ground = h(e[:, None], n[:, None])[:, 0] - sec.sea
    err = np.abs(ground - y)[~bridge]
    rep.check(np.percentile(err, 99) < 0.25, f"road height is within {np.percentile(err, 50) * 100:.0f} cm of the lidar at the median, {np.percentile(err, 99) * 100:.0f} cm at the 99th percentile")
    grade = np.gradient(y, STATION)
    rep.check(np.abs(grade).max() < sec.raw.get("max_grade", 0.10), f"steepest grade {np.abs(grade).max() * 100:.1f}%")
    vertical = np.gradient(grade, STATION)
    rep.check(np.abs(vertical).max() < 0.012, f"sharpest crest or dip has a radius of {1 / np.abs(vertical).max():.0f} m")
    radius = 1 / np.maximum(np.abs(r["kappa"][5:-5]), 1e-6)
    rep.check(radius.min() > 12, f"tightest bend {radius.min():.0f} m")
    step = np.hypot(np.diff(r["x"]), np.diff(r["z"]))
    rep.check(np.abs(step - STATION).max() < 0.02, "stations are evenly spaced")

    # postmiles against distance
    pm = f["postmile"]
    if np.isfinite(pm).all() and np.ptp(pm) > 1:
        ratio = np.ptp(pm) * 1609.344 / s[-1]
        rep.check(abs(ratio - 1) < 0.01, f"length agrees with Caltrans postmiles to {abs(ratio - 1) * 100:.2f}%")

    # what stands beside it
    gl, gr = f["gravel_l"], f["gravel_r"]
    for q in feats["signs"]:
        k = int(q["s"] / STATION)
        dd, _ = tree.query([sec.e0 + q["x"], sec.n0 - q["z"]])
        edge = (gl if q["side"] == "l" else gr)[k]
        if dd < min(edge, 5.0) - 0.05:
            rep.check(False, f"sign {' + '.join(q['plates'])} at s={q['s']} stands on the road ({dd:.1f} m from the centre)")
    rep.check(True, f"{len(feats['signs'])} signs clear of the road")
    drops = [q for q in feats["guardrails"]]
    rep.check(len(drops) > 0, f"{len(drops)} guardrails, {sum(q['s1'] - q['s0'] for q in drops) / 1000:.1f} km")

    # files
    total = 0
    for p in section["terrain"]["packs"]:
        size = (sec.out / p["file"]).stat().st_size
        total += size
        if size != p["bytes"]:
            rep.check(False, f"{p['file']} is {size} bytes, manifest says {p['bytes']}")
    rep.check(True, f"{len(section['terrain']['packs'])} terrain packs, {total / 1e6:.1f} MB")
    names = [q["name"] for q in feats["landmarks"]]
    rep.check(all(a["s"] < b["s"] for a, b in zip(feats["landmarks"], feats["landmarks"][1:])), "landmarks in order: " + ", ".join(names))
    if rep.bad:
        raise SystemExit(f"{rep.bad} checks failed")
