"""Real roads that leave the highway and can be driven like it: up to a lighthouse, over the mountains, into a canyon.

The section's settings name them (`byways`), and OpenStreetMap has their lines. As with the short side roads (sideroads.py) each line is moved onto the level strip that a road is in the lidar survey.
Under dense trees that survey has no ground at all: there the road gets a smooth way of its own, cut into the slope. The result has the same channels as the highway, one value every 2 m, so the land is
shaped to fit it, and the game draws it and makes it solid, in the same way.

Each goes into a file of its own, byways/<id>.bin, in the format of road.bin; section.json lists them.
"""
import heapq
import zlib

import numpy as np
from scipy.ndimage import gaussian_filter1d

from . import sideroads
from .compose import RoadField
from .config import STATION, smoothstep

FINE = 0.25                 # metres between the points of a line while its ends are being cut
GAP = 200.0                 # loose ends of its ways that are this close are one road all the same: metres
REACH = 14.0                # the level strip is looked for so many metres to either side of the line
STRAYS = 5e-6               # and this is what a metre away from the line costs, squared: see sideroads.py
ROUND = 2.0                 # points over which the line is smoothed: more would cut the corners of hairpins
EVEN, BRIDGES = 5.0, 14.0   # the same for the heights: where the survey shows a road, and where it does not
TILTED = (0.12, 0.3)        # ground that is as steep as this from side to side is no road: rise per metre
BANK = 0.05                 # most that the road leans, rise per metre
CROWN = 0.015               # and how much a paved one falls to both sides besides
STEEPEST = 0.17             # rise per metre
LEAST = 8.5                 # no bend is tighter than this radius, metres: a car has to get round without backing up
KNOT, KNOTS = 3.0, 160.0    # where the line comes this close to itself again within so many metres it only makes a knot
KINDS = {                   # half the width of the asphalt or of the smooth track, and of all that can be driven on; speed limit, mph
    "paved": (2.6, 3.1, 25),
    "narrow": (2.2, 2.6, 15),
    "dirt": (0.0, 2.6, 20),
}
MOUTH, WIDER = 13.0, 4.0    # where it leaves another road it is wider, by so many metres on each side, and has its own width after so many
END, ENDS_WIDER = 12.0, 3.2 # likewise at an end without a turning space
ROUNDED = 3.0               # how square a turning space is: 2 is an ellipse
FLARE = (2.0, 9.0)          # where the road opens into it it is already so much wider on each side, coming to that within so many metres
LEVEL, RAMP = 0.03, 14.0    # it climbs no more than this, rise per metre, and the road goes over into that within so many metres
CLEAR, SHORTEST_RAIL = 3.0, 14.0    # so many metres beside such a mouth there is no guardrail, and no guardrail is shorter than that
JOINS = 9.0                 # so many metres beyond the edge of the highway it still has part of its height,
ROOM = 0.5                  # where one of these roads leaves another one it goes on at the same height until there is so much room between both, metres; only then does it climb or fall

CHANNELS = ("x", "y", "z", "slope_l", "slope_r", "paved_l", "paved_r", "gravel_l", "gravel_r", "gslope_l", "gslope_r", "verge_l", "verge_r",
            "bridge", "hard_l", "hard_r", "limit", "postmile")


def byways(sec, osm, land, highway):
    """All of them, with the channels of the highway except for `verge`. `highway` is a RoadField, `land` gives bare heights for places of the game."""
    done = {}
    for q in sec.raw.get("byways", []):
        parent = done[q["from"]]["field"] if "from" in q else highway
        line = np.array(way_through(q["ways"], osm, sec, parent))
        done[q["id"]] = one = build(q, line, land, parent, highway if q.get("returns") else None, sec.sea)
        c = one["r"]
        grade = np.abs(np.gradient(c["y"], STATION))
        print(f"  {q['name']}: {(len(c['x']) - 1) * STATION / 1000:.1f} km, {c['y'].min():.0f} to {c['y'].max():.0f} m above the sea, steepest {grade.max() * 100:.0f}%, tightest bend {tightest(c):.0f} m")
    return list(done.values())


def way_through(ways, osm, sec, parent):
    """The points of a road that consists of these ways of OpenStreetMap: from that end of the first one which lies on the other road to the far end of the last one."""
    here = {n: np.array(sec.to_game(*osm.pos[n])) for w in ways for n in osm.ways[w][0] if n in osm.pos}
    links = {}

    def link(a, b, far):
        links.setdefault(a, []).append((b, far))
        links.setdefault(b, []).append((a, far))
    for w in ways:
        nodes = [n for n in osm.ways[w][0] if n in here]
        for a, b in zip(nodes, nodes[1:]):
            link(a, b, float(np.hypot(*(here[a] - here[b]))))
    first, last = ([osm.ways[w][0][k] for k in (0, -1)] for w in (ways[0], ways[-1]))
    loose = [n for n, to in links.items() if len(to) == 1]
    for k, a in enumerate(loose):
        for b in loose[k + 1:]:
            far = float(np.hypot(*(here[a] - here[b])))
            if far < GAP:
                link(a, b, far)
    options = []
    for start in [min(first, key=lambda n: parent.tree.query(here[n])[0])]:
        dist, back, heap = {start: 0.0}, {}, [(0.0, start)]
        while heap:
            d, n = heapq.heappop(heap)
            for m, far in links[n]:
                if d + far < dist.get(m, np.inf):
                    dist[m], back[m] = d + far, n
                    heapq.heappush(heap, (d + far, m))
        for end in last:
            if end in dist:
                path = [end]
                while path[-1] != start:
                    path.append(back[path[-1]])
                options.append((dist[end], path[::-1]))
    if not options:
        raise SystemExit(f"byways: the ways {ways} do not make one road")
    return [here[n] for n in max(options, key=lambda q: q[0])[1]]


def build(q, line, land, parent, other, sea):
    """The channels of one road. It leaves `parent`, and comes back to `other` if that is given."""
    line = begun_at(untied(line), parent)
    if other:
        line = begun_at(line[::-1], other)[::-1]
    line = sideroads.onto_strip(line, land, REACH, STRAYS)
    line = rounded(gaussian_filter1d(line, ROUND, axis=0, mode="nearest"))
    line = from_edge(line, parent)
    if other:
        line = from_edge(line[::-1], other)[::-1]
    elif q.get("stops", 0):
        line = line[:len(line) - int(q["stops"] / FINE)]
    line = equal(line)
    turn = q.get("turn")
    if turn:
        line = equal(straight_at(line, turn))
    n, side = len(line), sideroads.right(line)
    s = np.arange(n) * STATION
    paved, wide, limit = KINDS[q["kind"]]
    if "narrower" in q:
        paved, wide = paved - q["narrower"], wide - q["narrower"]
    half = max(paved, 2.0) * 0.8
    middle, a, b = (land(*(line + side * k).T) - sea for k in (0, -half, half))
    tilt = (b - a) / (2 * half)
    unsure = np.clip((np.abs(tilt) - TILTED[0]) / (TILTED[1] - TILTED[0]), 0, 1)
    unsure = np.clip(gaussian_filter1d(unsure, 4, mode="nearest") * 1.6, 0, 1)
    raw = (middle + a + b) / 3
    y = gaussian_filter1d(raw, EVEN, mode="nearest") * (1 - unsure) + gaussian_filter1d(raw, BRIDGES, mode="nearest") * unsure
    y = eased(gaussian_filter1d(y, 2, mode="nearest"))
    lean = np.clip(gaussian_filter1d(tilt * (1 - unsure), 4, mode="nearest"), -BANK, BANK)
    if turn:
        y, lean = levelled(y, lean, s, turn)
    fall = CROWN if paved else 0.0
    r = {"x": line[:, 0], "z": line[:, 1], "slope_l": -lean - fall, "slope_r": lean - fall}
    ends = [(parent, s)] + ([(other, s[::-1])] if other else [])
    for road, _ in ends:
        y = fork(road, line, y, wide) if "from" in q else meet(road, line, y)
    y = eased(y) if "from" not in q else y
    more = np.zeros(n)
    for _, from_there in ends:
        more = np.maximum(more, q.get("wider", WIDER) * (1 - smoothstep(from_there / MOUTH)))
    if not other and not turn:
        more = np.maximum(more, ENDS_WIDER * (1 - smoothstep(s[::-1] / END)))
    if turn:
        before = s[-1] - turn["before"] - turn["long"] / 2 - s
        more = np.where(before > -3, np.maximum(more, FLARE[0] * (1 - smoothstep(before / FLARE[1]))), more)
    r["y"] = y
    for k, sign in (("l", -1), ("r", 1)):
        here = np.maximum(more, space(s, turn, sign) - wide) if turn else more
        r[f"paved_{k}"] = paved + here if paved else np.zeros(n)
        r[f"gravel_{k}"] = wide + here
        r[f"gslope_{k}"] = r[f"slope_{k}"] - (0.02 if paved else 0.0)
    r["limit"] = np.full(n, float(q.get("limit", limit)))
    return {"id": q["id"], "name": q["name"], "short": q.get("short"), "kind": "dirt" if q["kind"] == "dirt" else "paved", "from": q.get("from"), "returns": bool(other), "r": r, "field": RoadField(r)}


def straight_at(line, turn):
    """The line with a straight end, as long as its turning space: across a bend so wide a road would fold over itself."""
    from_there = np.arange(len(line))[::-1] * STATION
    first = int(np.argmax(from_there <= turn["before"] + turn["long"] / 2))
    a, b = line[first], line[-1]
    line = line.copy()
    line[first:] = a + (b - a) * np.linspace(0, 1, len(line) - first)[:, None]
    soft = gaussian_filter1d(line, 2.5, axis=0, mode="nearest")
    share = np.clip(1 - np.abs(np.arange(len(line)) - first) / 9, 0, 1)[:, None]
    return line * (1 - share) + soft * share


def levelled(y, lean, s, turn):
    """Heights and lean with an almost level piece where the turning space is."""
    along = s - (s[-1] - turn["before"])
    middle = np.interp(0, along, y) + turn.get("up", 0)
    flat = middle + np.clip(np.interp(8, along, y) - np.interp(-8, along, y), -16 * LEVEL, 16 * LEVEL) / 16 * along
    share = 1 - smoothstep((np.abs(along) - turn["long"] / 2) / RAMP)
    return y * (1 - share) + flat * share, lean * (1 - share)


def space(s, turn, sign):
    """How far a turning space reaches from the middle of the road to one side: a rectangle with very round corners. A car needs its length more than its width."""
    along = np.abs(s - (s[-1] - turn["before"])) / (turn["long"] / 2)
    far = turn["wide"] / 2 * np.maximum(1 - along ** ROUNDED, 0) ** (1 / ROUNDED)
    return np.where(far > 0, gaussian_filter1d(far + sign * turn.get("aside", 0) * (far > 0), 0.7, mode="nearest"), 0)


def untied(line):
    """The line without knots, which come from pieces that were drawn by different people."""
    line = sideroads.evenly(line, 1.0)
    least, most = int(6 * KNOT), int(KNOTS)
    k = 0
    while k < len(line) - least:
        far = np.hypot(*(line[k + least:k + most] - line[k]).T)
        # the way back to the same place, and not just a tight hairpin whose legs run side by side
        near = np.where(far < KNOT)[0]
        if len(near) and least + near[0] > 2.2 * np.hypot(*(line[k:k + least + near[0]] - line[k]).T).max():
            line = np.concatenate([line[:k + 1], line[k + least + near[0] + 1:]])
        k += 1
    return line


def rounded(line, least=LEAST):
    """The same line with its tightest bends drawn wider."""
    for turn in range(3000):
        t = np.unwrap(np.arctan2(*np.gradient(line, axis=0).T[::-1]))
        step = np.hypot(*np.diff(line, axis=0).T).mean()
        bend = np.abs(gaussian_filter1d(np.gradient(t), 1.0)) / step
        if bend[3:-3].max() < 1 / least:
            break
        tight = np.clip(gaussian_filter1d((bend > 0.92 / least).astype(float), 3) * 3, 0, 1)
        tight[:2] = tight[-2:] = 0
        inward = np.zeros_like(line)
        inward[1:-1] = (line[:-2] + line[2:]) / 2 - line[1:-1]
        line = line + inward * tight[:, None]
        if turn % 5 == 4:
            line = equal(line)
    return line


def begun_at(line, road):
    """The line from the very middle of the other road on: OpenStreetMap may have that some metres beside where it is."""
    middle = road.p[road.tree.query(line[0])[1]]
    return line if np.hypot(*(line[0] - middle)) < 1 else np.concatenate([[middle], line])


def from_edge(line, road):
    """The line from where its middle leaves the asphalt of the other road on, with points `FINE` metres apart."""
    line = sideroads.evenly(line, FINE)
    near = line[:int(60 / FINE)]
    hit, f, d = road.locate(near[:, 0], near[:, 1], 40.0)
    paved = np.where(d < 0, road.lerp("paved_l", f), road.lerp("paved_r", f))
    on = np.where(hit & (np.abs(d) < paved - 0.4))[0]
    return line[on[-1] if len(on) else 0:]


def equal(line):
    """The same line with points almost exactly `STATION` metres apart, the last one at its end."""
    ends = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    along = np.linspace(0, ends[-1], int(round(ends[-1] / STATION)) + 1)
    return np.stack([np.interp(along, ends, line[:, k]) for k in (0, 1)], axis=1)


def eased(y):
    """The same heights, but nowhere steeper than a car can climb with ease."""
    for _ in range(4000):
        step = np.diff(y)
        over = np.sign(step) * np.maximum(np.abs(step) - STEEPEST * STATION, 0) / 2
        if np.abs(over).max() < 1e-3:
            break
        y = y.copy()
        y[:-1] += over * 0.9
        y[1:] -= over * 0.9
    return y


def fork(road, line, y, wide):
    """The heights of a road that goes on beside the other one for a while, and then goes over into its own as fast as it may."""
    hit, f, d = road.locate(line[:, 0], line[:, 1], 30.0)
    apart = np.where(hit, np.abs(d) - road.edge(f, d) - wide, np.inf)
    level = int(np.argmax(apart > ROOM))
    level_with = road.surface(f, np.sign(d) * np.minimum(np.abs(d), road.edge(f, d)))
    y = np.concatenate([level_with[:level], y[level:]])
    most = STEEPEST * STATION
    for k in range(max(level, 1), len(y)):
        y[k] = np.clip(y[k], y[k - 1] - most, y[k - 1] + most)
    soft = gaussian_filter1d(y, 1.6, mode="nearest")
    share = smoothstep((np.arange(len(y)) - level + 1) / 3)
    return y * (1 - share) + soft * share


def meet(road, line, y):
    """Close to the other road it has the height of that one."""
    hit, f, d = road.locate(line[:, 0], line[:, 1], 30.0)
    out = np.abs(d) - road.edge(f, d)
    share = np.where(hit, 1 - smoothstep(out / JOINS), 0)
    return y * (1 - share) + np.where(hit, road.surface(f, d), 0) * share


def tightest(r):
    t = np.unwrap(np.arctan2(np.gradient(r["z"]), np.gradient(r["x"])))
    return 1 / np.abs(gaussian_filter1d(np.gradient(t), 1.5) / STATION).max()


def opened(rails, all_of_them, highway):
    """The guardrails of the highway with gaps where these roads leave it. A piece that is too short to be one is left out."""
    for one in all_of_them:
        p, wide = one["field"].p, one["r"]["gravel_l"]
        for k in [0, -1] if one["returns"] else [0]:
            hit, f, d = highway.locate(p[k:][:1, 0], p[k:][:1, 1], 40.0)
            if one["from"] or not hit[0]:
                continue
            side, reach = "l" if d[0] < 0 else "r", int(np.ceil((wide[k] + CLEAR) / STATION))
            a, b = int(f[0]) - reach, int(np.ceil(f[0])) + reach
            pieces = []
            for q in rails:
                if q["side"] != side or q["i1"] <= a or q["i0"] >= b:
                    pieces.append(q)
                    continue
                pieces += [{**q, "i0": i0, "i1": i1} for i0, i1 in ((q["i0"], a), (b, q["i1"])) if (i1 - i0) * STATION >= SHORTEST_RAIL]
            rails = pieces
    return rails


def covers(all_of_them, x, z):
    """Whether one of these roads, or its very edge, lies at this place."""
    for one in all_of_them:
        far = np.hypot(one["field"].p[:, 0] - x, one["field"].p[:, 1] - z)
        k = int(np.argmin(far))
        if far[k] < max(one["r"]["gravel_l"][k], one["r"]["gravel_r"][k]) + 0.5:
            return True
    return False


def write(sec, all_of_them, heights, verge):
    """Their files, and their entries for section.json. `heights` gives the finished land."""
    folder = sec.out / "byways"
    folder.mkdir(exist_ok=True)
    entries = []
    for one in all_of_them:
        r, field = one["r"], one["field"]
        n = len(r["x"])
        for side, sign in (("l", -1), ("r", 1)):
            d = sign * (r[f"gravel_{side}"] + verge)
            r[f"verge_{side}"] = heights(r["x"] + field.right[:, 0] * d, r["z"] + field.right[:, 1] * d)
        raw = np.concatenate([np.asarray(r.get(name, np.zeros(n)), np.float32) for name in CHANNELS])
        c = zlib.compressobj(9, zlib.DEFLATED, -15)
        path = folder / f"{one['id']}.bin"
        path.write_bytes(c.compress(np.frombuffer(raw.tobytes(), np.uint8).reshape(-1, 4).T.tobytes()) + c.flush())
        spacing = float(np.hypot(np.diff(r["x"]), np.diff(r["z"])).mean())
        entries.append({"id": one["id"], "name": one["name"], **({"short": one["short"]} if one["short"] else {}), "kind": one["kind"], **({"level": one["level"]} if one["kind"] == "trail" else {}), **({"from": one["from"]} if one["from"] else {}), "returns": one["returns"],
                        "road": {"file": f"byways/{path.name}", "stations": n, "spacing": round(spacing, 5), "channels": list(CHANNELS), "verge": verge}})
    return {"byways": entries} if entries else {}
