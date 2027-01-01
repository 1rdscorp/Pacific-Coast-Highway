"""Small creeks and rivers that a trail crosses. The survey has no water in it: where a river runs it shows its surface, and a rill is only a fold in the land.

Each has a line in sections/<id>.trails.json, downstream. Its water follows the survey and never rises on its way; where a trail goes through it, it stands level. The bed is cut into the land, and features.json gets the
water: a point every metre, with its height, width and depth. The game draws it and lets it wet whoever drives through it.
"""
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d, minimum_filter1d
from scipy.spatial import cKDTree

from . import sideroads
from .config import smoothstep

STEP = 1.0                  # metres between two points
BANK = (1.2, 0.5)           # so steep the land beside it may rise from the water, metres per metre, and so much steeper with every metre away from it: on a hillside only the foot of the slope is cut
SHORE = 0.02                # and begins this far above the water
BEYOND = 0.8                # the water is level until all of the creek is so many metres beside a trail: many come to it at an angle
NARROWS = 2.0               # and has its own width and depth so many metres beside it: a pool that is still wide where the creek falls already would hang in the air
FOLD = 2.5                  # the bottom of the fold in which a rill runs is looked for so many metres to both sides of its line
LEVEE, OVER = 1.0, 0.12     # and where the land beside it is lower than the water, it is raised over so many metres, to so far above that
REACH = 30.0                # no bank is wider, metres
SHALLOW = 0.10              # nowhere is the water in the middle less deep than this, metres
FLAT = 0.12                 # a river is as wide as the survey is this flat, metres


def creeks(settings, land, trails):
    """All creeks of a section. `land` gives heights above the sea, `trails` are finished ones with their fords."""
    lines = {one["id"]: one for one in trails}

    def shaped(x, z):
        """The land as it is where a trail has been cut into it."""
        y = land(x, z)
        for one in trails:
            hit, f, d = one["field"].locate(x, z, 12.0)
            y = np.where(hit, one["field"].graded(f, d, y)[2], y)
        return y
    made = []
    for q in settings["creeks"]:
        control = np.array(q["line"], float)
        ends = np.r_[0, np.cumsum(np.hypot(*np.diff(control[:, :2], axis=0).T))]
        line = sideroads.evenly(CubicSpline(ends, control[:, :2])(np.arange(0, ends[-1], 0.25)), STEP)
        if control.shape[1] < 3 and not q.get("measured"):
            fords = [lines[t["id"]]["field"].p[int(round(f["s"] / 2))] for t in settings["trails"] for f in t.get("fords", []) if f["creek"] == q["id"]]
            line = into_fold(line, land, fords)
        n, side = len(line), sideroads.right(line)
        half = q["width"] / 2
        # the survey shows the surface of a river, and a bed that a trail has in it does not count there; a rill follows the land as the trail has left it
        low = np.stack([(land if q.get("measured") else shaped)(*(line + side * d).T) for d in np.linspace(-half * 0.6, half * 0.6, 5)]).min(axis=0)
        level = (gaussian_filter1d(minimum_filter1d(low, 3), 2, mode="nearest") if q.get("measured") else gaussian_filter1d(low, 1, mode="nearest")) + q.get("above", 0)
        if control.shape[1] > 2:                                        # somebody says how high it stands, because it runs beside a trail that is cut into the land
            level = np.interp(np.linspace(0, ends[-1], n), ends, control[:, 2])
        width, depth = measured(line, side, land, low, half) if q.get("measured") else np.full(n, float(q["width"])), np.full(n, float(q["depth"]))
        for trail in settings["trails"]:
            for ford in trail.get("fords", []):
                if ford["creek"] != q["id"]:
                    continue
                field = lines[trail["id"]]["field"]
                at = field.p[int(round(ford["s"] / 2))]
                k = int(np.argmin(np.hypot(*(line - at).T)))
                water = ford["bed"] + ford["deep"]
                hit, f, d = field.locate(*line.T, REACH)
                beside = np.where(hit & (np.abs(np.arange(n) - k) * STEP < REACH), np.abs(d) - field.edge(f, d), np.inf)
                here = 1 - smoothstep(beside / NARROWS)
                level = np.where(np.arange(n) < k, np.maximum(level, water), np.minimum(level, water))
                level = np.where(beside <= width / 2 + BEYOND, water, level)
                width = width * (1 - here) + (ford["long"] + 2 * ford["deep"] / ford["steep"]) * here
                depth = depth * (1 - here) + ford["deep"] * here
        level = np.minimum.accumulate(level)
        ahead = np.gradient(line, axis=0)
        made.append({"id": q["id"], "line": line, "ahead": ahead / np.hypot(*ahead.T)[:, None], "level": level, "width": width, "depth": depth, "tree": cKDTree(line)})
        print(f"  {q['id']}: {n * STEP:.0f} m, {level[0]:.1f} to {level[-1]:.1f} m above the sea, {width.min():.1f} to {width.max():.1f} m wide, up to {depth.max():.2f} m deep")
    return made


def into_fold(line, land, fords):
    """The line of a rill, moved sideways to the lowest places beside it, but not where it has to meet a ford."""
    away = np.arange(-FOLD, FOLD + 0.1, 0.5)
    for _ in range(3):
        side = sideroads.right(line)
        height = np.stack([land(*(line + side * d).T) for d in away], axis=1) + 0.02 * away ** 2
        shift = gaussian_filter1d(away[np.argmin(height, axis=1)], 2, mode="nearest")
        for place in fords:
            shift = shift * smoothstep((np.hypot(*(line - place).T) - 4) / 8)
        line = sideroads.evenly(gaussian_filter1d(line + side * shift[:, None], 1.5, axis=0, mode="nearest"), STEP)
    return line


def measured(line, side, land, low, half):
    """How wide the survey shows a river: as far as it is flat on both sides of the line."""
    away = np.arange(0, 1.5 * half + 0.1, 0.5)
    wide = np.zeros(len(line))
    for sign in (-1, 1):
        flat = np.stack([land(*(line + side * sign * d).T) < low + FLAT for d in away])
        wide += np.where(flat.all(axis=0), away[-1], away[np.argmin(flat, axis=0)])
    return np.clip(gaussian_filter1d(wide, 4, mode="nearest"), 1.2 * half, 3 * half)


def carve_creeks(level, lat, all_of_them, roads):
    """Cuts the beds into the land at one level of detail, but leaves it as it is under the `roads`: a ford has the shape of its trail."""
    step = lat.step
    x1, z1 = lat.x0 + (lat.data.shape[1] - 1) * step, lat.z0 + (lat.data.shape[0] - 1) * step
    for creek in all_of_them:
        a, b = creek["line"].min(axis=0) - REACH, creek["line"].max(axis=0) + REACH
        if a[0] > x1 or a[1] > z1 or b[0] < lat.x0 or b[1] < lat.z0:
            continue
        c0, c1 = (int(np.clip((v - lat.x0) // step, 0, lat.data.shape[1] - 1)) for v in (a[0], b[0]))
        r0, r1 = (int(np.clip((v - lat.z0) // step, 0, lat.data.shape[0] - 1)) for v in (a[1], b[1]))
        rr, cc = (v.ravel() for v in np.meshgrid(np.arange(r0, r1 + 1), np.arange(c0, c1 + 1), indexing="ij"))
        x, z = lat.x0 + cc * step, lat.z0 + rr * step
        away, k = creek["tree"].query(np.column_stack([x, z]), distance_upper_bound=REACH)
        near = np.isfinite(away)
        rr, cc, x, z, away, k = (v[near] for v in (rr, cc, x, z, away, k))
        # between two points of the line: where a rill falls steeply, the next one stands much lower
        along = ((np.column_stack([x, z]) - creek["line"][k]) * creek["ahead"][k]).sum(axis=1) / STEP
        last = len(creek["line"]) - 1
        past = ((k == 0) & (along < -0.5)) | ((k == last) & (along > 0.5))      # above a spring the land stays as it is, and where the line ends as well
        along = np.clip(along, -0.5, 0.5)
        water, half, deep = (np.interp(k + along, np.arange(last + 1), creek[name]) for name in ("level", "width", "depth"))
        half = half / 2
        out = np.maximum(away - (0.35 * step if level else 0), 0)       # corners far apart must not miss a narrow bed
        bed = np.where(out < half, water - deep * (1 - (out / half) ** 2), water + SHORE + (BANK[0] + BANK[1] * (out - half)) * (out - half))
        bed = np.where(past, np.inf, bed)
        for road in roads:
            hit, f, d = road.locate(x, z, 12.0 + step)
            bed = np.where(hit & (np.abs(d) - road.edge(f, d) < 0.8 * step), np.inf, bed)
        new = np.minimum(lat.data[rr, cc], bed)
        if level == 0:
            beside = np.isfinite(bed) & (out >= half) & (out < half + LEVEE)
            for other in all_of_them:
                if other is not creek:
                    far_off, i = other["tree"].query(np.column_stack([x, z]), distance_upper_bound=REACH)
                    beside &= far_off > other["width"][np.minimum(i, len(other["width"]) - 1)] / 2 + LEVEE
            new = np.where(beside, np.maximum(new, water + OVER), new)
        lat.data[rr, cc] = new


def far(tree, xx, zz, reach):
    """Quickly says that no point of a line comes this close to any of these places."""
    middle = [(xx.min() + xx.max()) / 2, (zz.min() + zz.max()) / 2]
    return tree.query(middle)[0] > np.hypot(np.ptp(xx), np.ptp(zz)) / 2 + reach


def settled(all_of_them, heights):
    """The creeks with water wherever their bed is: a step in the land, as below the edge of a trail, is a metre wide there, and the water has to come down over all of it. `heights` gives the finished land."""
    for creek in all_of_them:
        least = heights(*creek["line"].T) + SHALLOW
        creek["level"] = np.maximum.accumulate(np.maximum(creek["level"], least)[::-1])[::-1]
    return all_of_them


class Paint:
    """Wet stones in the photo where the water is. The photo shows the real river, or nothing at all, beside where ours runs."""

    STONES = np.array([96, 92, 84], np.float32)
    MOST = 0.85             # some of the photo stays, or a river is one even band
    SOFT = 0.8              # the paint fades within so many metres beside the water

    def __init__(self, all_of_them):
        self.creeks = all_of_them

    def share(self, xx, zz):
        """How much of each place is bed, 0 to 1."""
        places = np.column_stack([xx.ravel(), zz.ravel()])
        most = np.zeros(xx.size)
        for creek in self.creeks:
            if far(creek["tree"], xx, zz, 12.0):
                continue
            away, k = creek["tree"].query(places, distance_upper_bound=12.0)
            half = creek["width"][np.minimum(k, len(creek["width"]) - 1)] / 2
            most = np.maximum(most, np.clip(1 - (away - half) / self.SOFT, 0, 1))
        return most.reshape(xx.shape)

    def __call__(self, rgb, xx, zz):
        share = self.share(xx, zz)[..., None] * self.MOST
        return rgb * (1 - share) + self.STONES * share


def features(all_of_them):
    """The entry `creeks` of features.json."""
    return [{"id": c["id"], "points": [[round(float(v), 2) for v in p] for p in np.column_stack([c["line"], c["level"], c["width"], c["depth"]])]} for c in all_of_them]
