"""Turns the fitted road and OSM into the list of things the game places along it."""
import json
import re

import numpy as np
from scipy.ndimage import gaussian_filter1d, uniform_filter1d

from . import fetch
from .config import STATION
from .osm import Osm
from .roadside import PAVED, guardrails, runs, widths

MPH = 0.44704
# comfortable side friction by speed (mph), the usual basis for yellow advisory plates
SIDE_FRICTION = {15: 0.32, 20: 0.27, 25: 0.23, 30: 0.20, 35: 0.18, 40: 0.16, 45: 0.15, 50: 0.14, 55: 0.13, 60: 0.12}


def advisory_mph(radius, bank):
    best = 15
    for v, f in SIDE_FRICTION.items():
        if (v * MPH) ** 2 <= 9.81 * radius * max(bank + f, 0.02):
            best = v
    return best


class Placer:
    """Collects signs and keeps them clear of pullouts, bridges and one another."""

    def __init__(self, n, gravel, rails, never, pullout):
        self.n, self.gravel, self.rails, self.never, self.pullout = n, gravel, rails, never, pullout
        self.signs = []
        self.used = {"l": [], "r": []}

    def add(self, plates, i, face, search=0, gap=16, **extra):
        """`face` +1 is read by traffic heading along the route, -1 by traffic coming back.

        Signs stand on the right of the traffic they are for, `gap` metres or more from the next one, or the
        nearer would hide the further from a driver, and clear of the striped end of a guardrail.
        """
        side = "r" if face > 0 else "l"
        order = [0] + [k * sg for k in range(1, search + 1) for sg in (-face, face)]
        for in_pullout in (False, True):                        # second choice: the far edge of a narrow pullout
            for k in order:
                j = int(round(i)) + k
                if not (6 < j < self.n - 6) or self.never[j]:
                    continue
                if self.pullout[side][j] and not (in_pullout and self.gravel[side][j] < 11.5):
                    continue
                if any(abs(j - u) * STATION < gap for u in self.used[side]):
                    continue
                if any(abs(j - e) * STATION < 6 for q in self.rails if q["side"] == side for e in (q["i0"], q["i1"])):
                    continue
                self.put(plates, j, side, face, **extra)
                return j
        return None

    def put(self, plates, j, side, face, **extra):
        behind = any(q["side"] == side and q["i0"] - 1 <= j <= q["i1"] + 1 for q in self.rails)
        d = float(self.gravel[side][j]) + (1.0 if behind else 0.6)
        self.used[side].append(j)
        self.signs.append({"plates": list(plates), "i": j, "side": side, "d": round(d, 2), "face": face, **extra})


def find_curves(r):
    k = gaussian_filter1d(r["kappa"], 6)
    bank = (r["slope_l"] - r["slope_r"]) / 2
    curves = []
    for sgn in (1, -1):
        for a, b in runs(k * sgn > 1 / 300):
            if (b - a) * STATION < 22:
                continue
            tight = uniform_filter1d(np.abs(k[a:b + 1]), min(15, b - a + 1))
            j = a + int(tight.argmax())
            radius = 1 / max(tight.max(), 1e-6)
            curves.append({"i0": a, "i1": b, "turn": sgn, "radius": float(radius), "apex": j,
                           "mph": advisory_mph(radius, float(np.clip(bank[j] * sgn, 0, 0.09)))})
    curves.sort(key=lambda c: c["i0"])
    return curves


def bend_ahead(curves, i, face, reach=400):
    """The next bend a driver at station `i` meets."""
    best = None
    for c in curves:
        start = c["i0"] if face > 0 else c["i1"]
        gap = (start - i) * face * STATION
        inside = c["i0"] <= i <= c["i1"]
        if (0 <= gap < reach or inside) and (best is None or gap < best[0]):
            best = (gap, c)
    return best[1] if best else None


def curve_signs(place, curves, limit_at, surveyed):
    """Warning signs for slow bends that have none in the survey, grouped the way highway departments do it."""
    added = 0
    for face in (1, -1):
        seq = curves if face > 0 else curves[::-1]
        entry = (lambda c: c["i0"]) if face > 0 else (lambda c: c["i1"])
        leave = (lambda c: c["i1"]) if face > 0 else (lambda c: c["i0"])
        groups = []
        for c in seq:
            if c["mph"] > min(35, limit_at[c["apex"]] - 10):
                continue
            if groups and abs(entry(c) - leave(groups[-1][-1])) * STATION < 180:
                groups[-1].append(c)
            else:
                groups.append([c])
        for g in groups:
            start = entry(g[0])
            if any(q["face"] == face and -60 < (start - q["i"]) * face * STATION < 330 for q in surveyed):
                continue
            hand = "R" if g[0]["turn"] * face > 0 else "L"
            mph = min(c["mph"] for c in g)
            tight = mph <= 30
            shape = ("W1-1" if tight else "W1-2") if len(g) == 1 else "W1-3" if len(g) == 2 and tight else "W1-4" if len(g) == 2 else "W1-5"
            ahead = int((55 + max(0, limit_at[g[0]["apex"]] - mph) * 2.2) / STATION)
            if place.add([shape + hand, f"W13-1P_{mph}"], start - face * ahead, face, search=30) is not None:
                added += 1
    return added


def buildings(o, road_xz, sec, tree):
    out = []
    beacons = [np.array(sec.to_game(*o.line(w)[:-1].mean(axis=0))) for w, (_, t) in o.ways.items() if t.get("man_made") == "lighthouse"]
    for way, (nodes, t) in o.ways.items():
        if "building" not in t and t.get("man_made") not in ("lighthouse", "water_tower", "storage_tank"):
            continue
        pts = o.line(way)
        if len(pts) < 4:
            continue
        x, z = sec.to_game(pts[:, 0], pts[:, 1])
        c = np.array([x[:-1].mean(), z[:-1].mean()])
        dist = tree.query(c)[0]
        lighthouse = t.get("man_made") == "lighthouse"
        if dist > 900 and not lighthouse and "point sur" not in json.dumps(t).lower():
                continue
        # tightest rectangle round the footprint gives a clean, low-cost box with the right orientation
        q = np.column_stack([x, z])[:-1]
        best = None
        for a in np.arctan2(*np.diff(np.column_stack([x, z]), axis=0).T[::-1]):
            rot = np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
            w = (q - c) @ rot.T
            lo, hi = w.min(0), w.max(0)
            area = np.prod(hi - lo)
            if best is None or area < best[0]:
                ctr = c + ((lo + hi) / 2) @ rot
                best = (area, ctr, hi - lo, a)
        _, ctr, size, ang = best
        if size[0] * size[1] < 6:
            continue
        lev = float(re.sub(r"[^0-9.]", "", t.get("building:levels", "") or "1") or 1)
        kind = "lighthouse" if lighthouse else t.get("man_made") or t.get("building")
        model = {"model": sec.raw["light_station"]} if lighthouse and "light_station" in sec.raw else {}
        out.append({"x": round(float(ctr[0]), 2), "z": round(float(ctr[1]), 2), "w": round(float(size[0]), 2),
                    "l": round(float(size[1]), 2), "yaw": round(float(-ang), 4), "h": round(2.9 * lev + 0.4, 2),
                    "kind": kind, "name": t.get("name"), **model})
    return out


def build(sec):
    r = dict(np.load(sec.cache / "route.npz"))
    bridges = json.loads((sec.cache / "bridges.json").read_text())
    o = Osm(fetch.osm(sec), sec.crs)
    n = len(r["s"])
    paved, gravel, pullouts, on_bridge = widths(sec, r, bridges)
    rails = guardrails(r, sec, gravel, pullouts, bridges)

    from scipy.spatial import cKDTree
    xz = np.column_stack([r["x"], r["z"]])
    tree = cKDTree(xz)

    def station_of_ll(lat, lon):
        from pyproj import Transformer
        e, nn = Transformer.from_crs(4326, sec.crs, always_xy=True).transform(lon, lat)
        return int(tree.query(sec.to_game(e, nn))[1])

    def station_of_utm(en):
        """Fractional station nearest to a UTM point."""
        q = np.array(sec.to_game(*en))
        i = min(max(int(tree.query(q)[1]), 1), n - 2)
        t = xz[i + 1] - xz[i - 1]
        return round(i + float((q - xz[i]) @ t / (t @ t)) * 2, 3)

    # slope of the gravel strip, read from the lidar
    lat, sect = r["lat_off"], r["sect"]
    y0 = r["y"] + sec.sea
    row = np.arange(n)
    for side, sgn in (("l", -1), ("r", 1)):
        def height(d):
            c = (sgn * d - lat[0]) / 0.5
            i = np.clip(c.astype(int), 0, len(lat) - 2)
            return sect[row, i] * (1 - (c - i)) + sect[row, i + 1] * (c - i)
        edge = y0 + r[f"slope_{side}"] * paved
        far = np.maximum(gravel[side] - 0.3, paved + 0.6)
        g = (height(far) - edge) / (far - paved)
        g = np.where(on_bridge, -0.012, np.clip(g, -0.085, 0.05))
        r[f"gslope_{side}"] = np.clip(gaussian_filter1d(g, 6), -0.085, 0.05)

    # signs keep off bridge decks altogether and out of pullouts where possible
    never = np.zeros(n, bool)
    for q in bridges:
        never[max(0, q["i0"] - 2):q["i1"] + 3] = True
    in_pullout = {}
    for side in "lr":
        in_pullout[side] = np.zeros(n, bool)
        for q in pullouts:
            if q["side"] == side:
                in_pullout[side][max(0, q["i0"] - 1):q["i1"] + 2] = True

    names = sec.raw["bridge_names"]
    out_bridges = []
    for b in bridges:
        meta = names.get(b["way"], {})
        out_bridges.append({"id": meta.get("id", b["way"]), "name": meta.get("name") or b["osm_name"], "i0": b["i0"], "i1": b["i1"],
                            "year": meta.get("year", b["year"]), "style": meta.get("style", "girder"),
                            "origin": station_of_utm(sec.raw["decks"][b["way"]]["centre"]) if b["way"] in sec.raw["decks"]
                            else (b["i0"] + b["i1"]) / 2})

    postmiles = []
    for i, t in o.node_tags.items():
        if t.get("tourism") == "information" and re.fullmatch(r"\d+\.\d+", t.get("name", "")):
            dist, j = tree.query(sec.to_game(*o.pos[i]))
            if dist < 25:
                postmiles.append((float(t["name"]), int(j)))
    postmiles.sort(key=lambda q: q[1])
    # mileage falls when heading south and grows heading north
    per_station = STATION / 1609.344 * (1 if sec.raw["route_direction"] in ("north", "west") else -1)
    if postmiles:
        pm = np.interp(np.arange(n), [j for _, j in postmiles], [p for p, _ in postmiles])
        first, last = postmiles[0], postmiles[-1]
        k = np.arange(n)
        pm = np.where(k < first[1], first[0] + (k - first[1]) * per_station, pm)
        pm = np.where(k > last[1], last[0] + (k - last[1]) * per_station, pm)
        print(f"  postmiles: {len(postmiles)} surveyed markers, {pm[0]:.2f} to {pm[-1]:.2f}")
    else:                                                       # no markers mapped here: count from a given start
        pm = float(sec.raw.get("postmile_start", 0 if per_station > 0 else n * -per_station)) + np.arange(n) * per_station
        print("  postmiles: none mapped in OpenStreetMap; set postmile_start in the section config")
    def station_of_pm(value):
        return int(np.argmin(np.abs(pm - value)))

    # posted limits
    limit = np.full(n, 55)
    zones = []
    for zone in sec.raw["speed_zones"]:
        a = station_of_pm(zone["from_pm"]) if "from_pm" in zone else station_of_ll(*zone["from"]) if "from" in zone else 0
        limit[a:] = zone["mph"]
        zones.append(a)

    curves = find_curves(r)
    place = Placer(n, gravel, rails, never, in_pullout)

    # 1. small white name plates and striped markers at both ends of every bridge
    for b in bridges:
        plate = names.get(b["way"], {}).get("plate")
        for i, face in ((b["i0"] - 3, 1), (b["i1"] + 3, -1)):
            side = "r" if face > 0 else "l"
            if plate:
                place.put([plate], int(i - face * 5), side, face)
            place.put(["OM3-R"], int(i), side, face)
            place.put(["OM3-L"], int(i), "l" if side == "r" else "r", face)

    # 2. signs from the section config: mostly the real ones, at their real postmiles
    surveyed = []
    wrong = []
    for q in sec.raw["signs"]:
        face = 1 if q["for"] == sec.raw["route_direction"] else -1
        i = station_of_pm(q["pm"]) if "pm" in q else station_of_ll(*q["at"])
        ahead = bend_ahead(curves, i, face)
        plates = []
        for name in q["plates"]:
            if ahead and name.startswith("W1-") and name[-1] in "LR" and not q.get("added"):
                if ("R" if ahead["turn"] * face > 0 else "L") != name[-1]:
                    wrong.append(f"{q['for'][0].upper()}B {q['pm']} {name} (next bend {ahead['radius']:.0f} m radius)")
            mph = min(45, max(20, ahead["mph"])) if ahead else 45
            hand = "R" if ahead and ahead["turn"] * face > 0 else "L"
            plates.append(name.replace("MPH", str(mph)).replace("_BEND", hand))
        extra = {k: v for k, v in q.items() if k in ("text", "lines")}
        j = place.add(plates, i, face, search=40, **extra)
        if j is None:
            print(f"    no room for {plates} at postmile {q.get('pm')}")
        elif plates[0].startswith("W1-"):
            surveyed.append({"i": j, "face": face})
    print(f"  {len(sec.raw['signs'])} signs from the config; {len(wrong)} surveyed curve signs point the other way from the next bend in our road: {'; '.join(wrong)}")

    # 3. postmile paddles, one each way at every whole mile
    for whole in range(int(np.ceil(pm.min())), int(pm.max()) + 1):
        for face in (1, -1):
            place.add(["postmile"], station_of_pm(whole), face, search=8, gap=6, text=f"{sec.raw.get('county', '')} {whole}".strip())

    # 4. speed limits where they change, and a reminder every 5 km or so
    for a, b in zip(zones, zones[1:] + [n]):
        for j in range(a, b, int(5000 / STATION)):
            place.add([f"R2-1_{limit[min(j + 12, n - 1)]}"], j + 12, 1, search=40)
        for j in range(b, a, -int(5000 / STATION)):
            place.add([f"R2-1_{limit[max(j - 12, 0)]}"], j - 12, -1, search=40)

    # 5. bends the survey has no sign for
    extra_bends = curve_signs(place, curves, limit, surveyed)

    # 6. the long paved turnouts tell slow vehicles to use them
    for face in (1, -1):
        side = "r" if face > 0 else "l"
        prev = None
        for q in [p for p in pullouts if p["side"] == side and p["surface"] == "asphalt"][::face]:
            start = q["i0"] if face > 0 else q["i1"]
            if (q["i1"] - q["i0"]) * STATION < 60 or (prev is not None and abs(start - prev) * STATION < 4000):
                continue
            place.add(["R4-13"], start - face * int(300 / STATION), face, search=25)
            place.add(["R4-14"], start - face * 4, face, search=8, gap=8)
            prev = start

    lm = []
    for q in sec.raw["landmarks"]:
        i = station_of_ll(*q["at"])
        start = station_of_ll(*q["start"]) if "start" in q else i
        lm.append({"id": q["id"], "name": q["name"], "blurb": q["blurb"], "i": i, "start": start})
    lm.sort(key=lambda q: q["i"])

    bld = buildings(o, xz, sec, tree)

    np.savez(sec.cache / "features.npz", paved=paved, gravel_l=gravel["l"], gravel_r=gravel["r"],
             gslope_l=r["gslope_l"], gslope_r=r["gslope_r"], limit=limit, postmile=pm, on_bridge=on_bridge)
    (sec.cache / "features.json").write_text(json.dumps({
        "bridges": out_bridges, "pullouts": pullouts, "guardrails": rails, "signs": place.signs,
        "landmarks": lm, "buildings": bld, "curves": curves}, indent=1))
    print(f"  {len(pullouts)} pullouts, {len(rails)} guardrails ({sum(q['i1'] - q['i0'] for q in rails) * STATION / 1000:.1f} km), "
          f"{len(curves)} bends, {len(bld)} buildings, {len(place.signs)} signs ({extra_bends} bend warnings worked out from the road)")
    print("  slowest bends:", sorted({c["mph"] for c in curves}), "mph")
