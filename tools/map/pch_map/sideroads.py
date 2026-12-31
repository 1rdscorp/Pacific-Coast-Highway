"""The small roads that leave the highway and that traffic uses: where vehicles turn off and come from. The section's settings name them (`side_roads`), and OpenStreetMap has their lines.

Those lines are drawn by hand from photos, often under trees, and miss the road by up to 8 m: on a hillside a car would drive through the bank. But a real road is a level strip that has been cut into the
slope, and the lidar survey shows it even under trees. So each line is moved sideways onto that strip, and it ends where there is none.

They go into features.json. The step `side_roads` does that alone, into a map that has been built before.
"""
import json
import math

import numpy as np
from scipy.ndimage import gaussian_filter1d, map_coordinates

from . import fetch
from .about import read_road
from .config import STATION
from .osm import Osm

KINDS = {"service", "residential", "track", "unclassified", "tertiary", "secondary"}
NEAR = 120                  # metres along the highway around the given postmile in which the junction is looked for
LENGTH = 300                # metres of a side road, if the settings do not say
OTHER_WAY = 0.6             # radians: where a road splits, going on along the same way of OpenStreetMap counts like so much less of a turn

# --- The level strip that a road is ----------------------------------------
STEP = 2.0                  # metres between two points of the line while it is moved
REACH = 9.0                 # it is looked for so many metres to either side, at places so far apart
APART = 0.5
STRIP = (-2, -1, 1, 2)      # metres from its middle where the ground has to be as high as there
JOINT = 8.0                 # so many metres from the middle of the highway the line stays where it is
CALM = 3                    # points over which the line is smoothed
STRAYS = 2e-5               # what a metre away from the line of OpenStreetMap costs, squared, and a step sideways from one point to the next: compared with squares of slopes
SWERVES = 0.004
TILTS = 0.15                # a road that is steeper than this from side to side, or that uphill or downhill, is none: rise per metre
STEEP = 0.25
MOUTH = 14.0                # metres from the middle of the highway where that does not count yet, because the edge of the highway is there
SHORTEST = 45.0             # metres that a side road needs, so that a car can leave the highway and stand there
EXACT = 0.15                # points that change the line by less than this are left out, metres


def side_roads(sec, osm, x, z, postmile, land):
    """The entry `sideRoads` of features.json. The line of the highway and its postmiles have one value for each station; `land` gives heights for places of the game."""
    here = {i: np.array(sec.to_game(*p)) for i, p in osm.pos.items()}
    ref = sec.raw["route_ref"]
    highway = {n for nodes, t in osm.ways.values() if ref in t.get("ref", "").split(";") for n in nodes}
    links = {}
    for way, (nodes, t) in osm.ways.items():
        if t.get("highway") not in KINDS or ref in t.get("ref", "").split(";"):
            continue
        for a, b in zip(nodes, nodes[1:]):
            links.setdefault(a, []).append((b, way))
            links.setdefault(b, []).append((a, way))
    junctions = []
    for a in highway & links.keys():
        d = np.hypot(x - here[a][0], z - here[a][1])
        k = int(np.argmin(d))
        tangent = np.array([x[min(k + 1, len(x) - 1)] - x[max(k - 1, 0)], z[min(k + 1, len(z) - 1)] - z[max(k - 1, 0)]])
        for b, way in links[a]:
            if b in highway:
                continue
            line = follow(a, b, way, links, highway, here, 18)
            out = line[-1] - line[0]
            junctions.append({"k": k, "side": "r" if tangent[0] * out[1] - tangent[1] * out[0] > 0 else "l", "start": (a, b, way)})
    result = []
    for q in sec.raw.get("side_roads", []):
        k = int(np.argmin(np.abs(postmile - q["pm"])))
        near = [j for j in junctions if j["side"] == q["side"] and abs(j["k"] - k) * STATION < NEAR]
        if not near:
            raise SystemExit(f"side_roads: OpenStreetMap has none at postmile {q['pm']} on the side '{q['side']}'")
        line = follow(*min(near, key=lambda j: abs(j["k"] - k))["start"], links, highway, here, q.get("length", LENGTH))
        line = onto_strip(np.array(line), land)
        whole = (len(line) - 1) * STEP
        line, done = drivable(line, land)
        if done < SHORTEST:
            raise SystemExit(f"side_roads: nobody can drive along the one at postmile {q['pm']} on the side '{q['side']}' for longer than {done:.0f} m")
        if done < whole:
            print(f"  the side road at postmile {q['pm']} ends after {done:.0f} m: nobody can drive on from there")
        result.append({"side": q["side"], "points": [[round(float(px), 1), round(float(pz), 1)] for px, pz in line]})
    return result


def along_byway(short, small):
    """A side road that is one of the finished smaller roads (byways.py) has the very line of that one, or traffic would drive beside it."""
    points = np.array(short["points"])
    long = np.hypot(*np.diff(points, axis=0).T).sum()
    for one in small:
        lines = [one["field"].p] + ([one["field"].p[::-1]] if one["returns"] else [])
        for line in lines:
            if one["from"] or np.hypot(*(line[0] - points[0])) > 20:
                continue
            line = np.concatenate([points[:1], line[:int(long / STATION)]])
            return {**short, "points": [[round(float(px), 1), round(float(pz), 1)] for px, pz in needed(line)]}
    return short


def follow(a, b, way, links, highway, here, length):
    """The straightest way on from node a over node b, so many metres long."""
    points, seen, done = [here[a]], {a, b}, 0.0
    while True:
        step = here[b] - here[a]
        far = float(np.hypot(*step))
        if done + far >= length:
            points.append(here[a] + step * (length - done) / far)
            return points
        done += far
        points.append(here[b])
        options = [(c, w) for c, w in links.get(b, []) if c not in seen and c not in highway]
        if not options:
            return points

        def turn(option):
            c, w = option
            ahead = here[c] - here[b]
            return abs(math.atan2(step[0] * ahead[1] - step[1] * ahead[0], float(step @ ahead))) + (0 if w == way else OTHER_WAY)

        c, way = min(options, key=turn)
        seen.add(c)
        a, b = b, c


def onto_strip(line, land, reach=REACH, strays=STRAYS):
    """The line, moved sideways onto the level strip of ground beside it, with points `STEP` metres apart."""
    line = evenly(line)
    line[1:-1] = gaussian_filter1d(line, CALM, axis=0, mode="nearest")[1:-1]
    side = right(line)
    away = np.arange(-reach, reach + APART / 2, APART)
    places = line[:, None] + side[:, None] * away[:, None]              # [point of the line, place beside it, x or z]
    middle = land(places[..., 0], places[..., 1])
    cost = np.tile(strays * away ** 2, (len(line), 1))
    for w in STRIP:
        there = places + side[:, None] * w
        slope = np.abs(land(there[..., 0], there[..., 1]) - middle) / abs(w)
        cost += np.where(np.isfinite(slope), np.minimum(slope, 0.5), 0.5) ** 2
    cost[:int(JOINT / STEP)] += 10 * (np.abs(away) > APART / 2)
    # the cheapest way along the whole line: from each place one goes on straight, or one place to the left or right
    best, back = cost[0], []
    for row in cost[1:]:
        padded = np.pad(best, 1, constant_values=np.inf)
        ways = np.stack([padded[:-2] + SWERVES, padded[1:-1], padded[2:] + SWERVES])
        back.append(np.argmin(ways, axis=0) - 1)
        best = np.min(ways, axis=0) + row
    k = int(np.argmin(best))
    taken = [k]
    for turns in reversed(back):
        k += turns[k]
        taken.append(k)
    moved = gaussian_filter1d(away[taken[::-1]], CALM, mode="nearest")
    moved[0] = 0
    return line + side * moved[:, None]


def drivable(line, land):
    """The line as far as a car can drive along it, without the points that it does not need, and its length."""
    side = right(line) * 0.8                                            # to the wheels
    left_wheel, right_wheel = (land(*(line + side * k).T) for k in (-1, 1))
    tilt = np.abs(right_wheel - left_wheel) / 1.6
    climb = np.abs(np.gradient((left_wheel + right_wheel) / 2)) / STEP
    fails = (np.arange(len(line)) * STEP > MOUTH) & ~((tilt < TILTS) & (climb < STEEP))
    end = int(np.argmax(fails)) if fails.any() else len(line)
    return needed(line[:end]), (end - 1) * STEP


def evenly(line, step=STEP):
    """The same line with points `STEP` metres apart."""
    ends = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    along = np.arange(0, ends[-1] + 1e-6, step)
    return np.stack([np.interp(along, ends, line[:, 0]), np.interp(along, ends, line[:, 1])], axis=1)


def right(line):
    """One metre to the right of each point, as seen along the line."""
    ahead = np.gradient(line, axis=0)
    ahead /= np.hypot(*ahead.T)[:, None]
    return np.stack([-ahead[:, 1], ahead[:, 0]], axis=1)


def needed(line):
    """Only the points without which the line would be another one."""
    if len(line) < 3:
        return line
    ahead = line[-1] - line[0]
    off = np.abs((line[:, 0] - line[0, 0]) * ahead[1] - (line[:, 1] - line[0, 1]) * ahead[0]) / np.hypot(*ahead)
    k = int(np.argmax(off))
    return np.concatenate([needed(line[:k + 1])[:-1], needed(line[k:])]) if off[k] > EXACT else line[[0, -1]]


def bare_land(sec):
    """Heights from the lidar survey for places of the game, without trees and houses."""
    grid = fetch.lidar(sec, fetch.corridor_bounds(sec))

    def land(x, z):
        row, col = grid.rc(*sec.to_utm(x, z))
        r0, c0 = max(int(row.min()) - 1, 0), max(int(col.min()) - 1, 0)
        window = np.asarray(grid.data[r0:int(row.max()) + 3, c0:int(col.max()) + 3], float)
        return map_coordinates(window, [row - r0, col - c0], order=1, cval=np.nan)
    return land


def write(sec):
    """Puts the side roads of the settings of today into a features.json that is there already."""
    path = sec.out / "features.json"
    features = json.loads(path.read_text())
    x, z, postmile = read_road(sec, "x", "z", "postmile")
    features["sideRoads"] = side_roads(sec, Osm(fetch.osm(sec), sec.crs), x, z, postmile, bare_land(sec))
    path.write_text(json.dumps(features, separators=(",", ":")))
    print(f"  {len(features['sideRoads'])} side roads, features.json {path.stat().st_size // 1024} KB")
