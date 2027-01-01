"""Trails for 4x4s: narrow, steep and rough ways off the highway, or off a smaller road.

Their lines are not in OpenStreetMap. They stand in sections/<id>.trails.json, a point about every 10 m. The heights come from the lidar survey: a trail follows the land, is cut into it where that is too steep for it,
and leans with it as far as its class allows. The result has the channels of a byway (byways.py), so the land is fitted to it in the same way.

This is the smooth path only. Ruts, rocks and ledges are laid on top of it by the game, from trails.json in the section's folder.
"""
import json
from dataclasses import dataclass

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d

from . import sideroads
from .byways import FINE, MOUTH, begun_at, equal, levelled, meet, rounded, space, straight_at, tightest
from .compose import RoadField
from .config import STATION, TOOLS, smoothstep


@dataclass(frozen=True)
class Class:
    wide: float             # half the width of what one drives on, metres. The net of the game needs 1.7 at least
    steepest: float         # rise per metre
    lean: float             # most that it leans to one side with the land, rise per metre
    even: float             # points over which its heights are smoothed
    limit: float            # speed that auto-drive and the signs go by, mph


CLASSES = {
    "easy": Class(2.2, 0.17, 0.06, 5.0, 15),
    "medium": Class(1.9, 0.32, 0.14, 4.0, 10),
    "difficult": Class(1.8, 0.44, 0.36, 2.5, 5),
}
TILTS = 0.5                 # where it is steep it leans less: both together are no more than this, rise per metre
TWISTS = 3.0                # points over which its lean is smoothed
ACROSS = 7                  # so many places across the trail tell how high the land is there, and how it leans
SINKS = 0.75                # the land is pushed this far below the trail: the game's ruts and holes go down to 0.6
SHOWN = 1                   # the coarsest terrain on which the game still draws it: world/trails/farStrip.ts
LEAST = 7.8                 # no bend is tighter than this radius, metres
IN_BENDS = (1 / 18, 1 / 8, 0.8)    # from the first bend on (1 / radius) a trail is wider on both sides, and in the second one by so many metres: the rear wheels cut the corner
WIDER = 3.0                 # where it leaves a road it is wider by so many metres on each side: byways.py has the same for larger roads
AT_FORD = (14.0, 30.0)      # so close to a ford its heights are hardly smoothed, and from so far on as usual: metres. A river bank is short
RAMPS = 26.0                # no way into a ford is longer, metres
CREST = 0.15                # beside a ford the trail is at least this far above the water, metres
HOLDS = 0.5                 # up to so many metres beside the other road it has the height of that, whatever the land does
EDGE, MIDDLE = 0.4, 1.0     # it begins so far inside the edge of the other road's asphalt, or so close to the middle of a dirt road, metres


def settings(sec):
    path = TOOLS / "sections" / f"{sec.id}.trails.json"
    return json.loads(path.read_text()) if path.exists() else {"trails": [], "creeks": []}


def trails(sec, land, highway, byways):
    """All of them, as byways. `byways` are the smaller roads that exist, from which a trail may start."""
    done = {one["id"]: one for one in byways}
    made = []
    for q in settings(sec)["trails"]:
        parent = done[q["from"]]["field"] if "from" in q else highway
        made.append(build(q, parent, highway if q.get("returns") else None, lambda x, z: land(x, z) - sec.sea))
        c = made[-1]["r"]
        grade = np.abs(np.gradient(c["y"], STATION))
        print(f"  {q['name']}: {(len(c['x']) - 1) * STATION:.0f} m, {c['y'].min():.0f} to {c['y'].max():.0f} m above the sea, steepest {grade.max() * 100:.0f}%, tightest bend {tightest(c):.1f} m, "
              f"leans up to {np.degrees(np.arctan(np.abs(c['slope_r']).max())):.0f} degrees, cut up to {made[-1]['cut'].max():.1f} m, fill up to {-made[-1]['cut'].min():.1f} m")
    return made


def build(q, parent, other, land):
    """The channels of one trail. It leaves `parent`, and comes back to `other` if that is given. `land` gives heights above the sea."""
    kind = CLASSES[q["level"]]
    line = begun_at(np.array(q["line"], float), parent)
    if other:
        line = begun_at(line[::-1], other)[::-1]
    ends = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    line = CubicSpline(ends, line)(np.arange(0, ends[-1], FINE))
    line = from_edge(line, parent)
    if other:
        line = from_edge(line[::-1], other)[::-1]
    line = equal(rounded(equal(line), LEAST))
    turn = q.get("turn")
    if turn:
        line = equal(straight_at(line, turn))
    n, side = len(line), sideroads.right(line)
    s = np.arange(n) * STATION

    across = np.linspace(-kind.wide, kind.wide, ACROSS)
    ground = np.stack([land(*(line + side * d).T) for d in across], axis=1)
    middle = ground.mean(axis=1)
    lean = (ground[:, -1] - ground[:, 0]) / (2 * kind.wide)
    y = gaussian_filter1d(middle, kind.even, mode="nearest")
    for ford in q.get("fords", []):
        near = 1 - smoothstep((np.abs(s - ford["s"]) - AT_FORD[0]) / (AT_FORD[1] - AT_FORD[0]))
        y = y * (1 - near) + gaussian_filter1d(middle, 1, mode="nearest") * near
    held = np.zeros(n, bool)
    for place in [{**place, "before": s[-1] - place["s"]} for place in q.get("places", []) if place.get("level")] + ([turn] if turn else []):
        y, lean = levelled(y, lean, s, place)
        held |= np.abs(s[-1] - place["before"] - s) < place["long"] / 2
    for road in [parent, *([other] if other else [])]:
        y = meet(road, line, y)
        hit, f, d = road.locate(line[:, 0], line[:, 1], 30.0)
        held |= hit & (np.abs(d) < road.edge(f, d) + HOLDS)
    y = eased(y, kind.steepest, held)
    if q.get("fords"):
        y, held = forded(y, s, q["fords"], held)
        y = eased(y, kind.steepest, held)
    most = np.minimum(kind.lean, np.sqrt(np.maximum(TILTS ** 2 - np.gradient(y, STATION) ** 2, 0)))
    lean = gaussian_filter1d(np.clip(lean, -most, most), TWISTS, mode="nearest")
    for ford in q.get("fords", []):
        lean = lean * smoothstep((np.abs(s - ford["s"]) - ford["long"] / 2) / 8)

    bend = np.abs(np.gradient(np.unwrap(np.arctan2(*np.gradient(line, axis=0).T[::-1])))) / STATION
    wider = IN_BENDS[2] * smoothstep((gaussian_filter1d(bend, 1.5) - IN_BENDS[0]) / (IN_BENDS[1] - IN_BENDS[0]))
    more = {k: wider.copy() for k in "lr"}
    for from_there in [s] + ([s[::-1]] if other else []):
        for k in "lr":
            more[k] = np.maximum(more[k], WIDER * (1 - smoothstep(from_there / MOUTH)))
    for k, sign in (("l", -1), ("r", 1)):
        for place in q.get("places", []):
            if k in place:
                more[k] = np.maximum(more[k], (place[k] - kind.wide) * smoothstep((place["long"] / 2 - np.abs(s - place["s"])) / 5 + 0.5))
        if turn:
            more[k] = np.maximum(more[k], space(s, turn, sign) - kind.wide)
    r = {"x": line[:, 0], "z": line[:, 1], "y": y, "slope_l": -lean, "slope_r": lean, "gslope_l": -lean, "gslope_r": lean, "paved_l": np.zeros(n), "paved_r": np.zeros(n),
         "gravel_l": kind.wide + more["l"], "gravel_r": kind.wide + more["r"], "limit": np.full(n, kind.limit)}
    cut = ground - y[:, None] - lean[:, None] * across
    return {"id": q["id"], "name": q["name"], "short": q.get("short"), "kind": "trail", "level": q["level"], "from": q.get("from"), "returns": bool(other),
            "r": r, "field": RoadField(r, SINKS, SHOWN), "cut": cut[np.arange(n), np.abs(cut).argmax(axis=1)]}


def from_edge(line, road):
    """The line from where its middle leaves the other road on. On a dirt road that is close to the middle: a trail may leave it at a sharp angle, and its whole width has to begin there."""
    near = line[:int(60 / FINE)]
    hit, f, d = road.locate(near[:, 0], near[:, 1], 40.0)
    paved = np.where(d < 0, road.lerp("paved_l", f), road.lerp("paved_r", f))
    on = np.where(hit & (np.abs(d) < np.where(paved > 0, paved - EDGE, MIDDLE)))[0]
    return line[on[-1] if len(on) else 0:]


def eased(y, steepest, held):
    """The same heights, but nowhere steeper than that: what is too much is cut off above and filled in below alike. Those that are `held` stay as they are."""
    fixed = y.copy()
    for _ in range(20000):
        step = np.diff(y)
        over = np.sign(step) * np.maximum(np.abs(step) - steepest * STATION, 0) / 2
        if np.abs(over).max() < 1e-3:
            break
        y = y.copy()
        y[:-1] += over * 0.9
        y[1:] -= over * 0.9
        y[held] = fixed[held]
    return y


def forded(y, s, fords, held):
    """The heights with the bed of every ford: level in the water, and no steeper on both ways out than it says. Where the trail climbs all the way, it has a crest below the water, or that would run off along it.
    Bed and crests are held from then on."""
    for ford in fords:
        away = np.maximum(np.abs(s - ford["s"]) - ford["long"] / 2, 0)
        y = np.where(away < RAMPS, np.minimum(y, ford["bed"] + away * ford["steep"]), y)
        y = np.where(away == 0, ford["bed"], y)
        rim = ford["deep"] + CREST
        crest = (away >= rim / ford["steep"]) & (away < rim / ford["steep"] + STATION)
        y = np.where(crest, np.maximum(y, ford["bed"] + rim), y)
        held = held | (away == 0) | crest
    return y, held
