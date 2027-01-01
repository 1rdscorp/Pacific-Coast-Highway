"""Tiles of the last build that a change of the trails cannot have touched, so that only the others have to be made again: a minute in place of five.

It looks at where trails and creeks were and where they are now. Everything else has to be as it was: after a change of the tool, of other settings or of the downloads only the whole step `terrain` is right.
"""
import json
import struct
import zlib

import numpy as np
from scipy.spatial import cKDTree

from .config import tile_size

REACH = 48.0                # metres from a trail or a creek to where the land is as it was, in the finest level: compose.carve() and creeks.carve_creeks() reach less far
LEVELS = 4                  # coarser levels are not shaped by any road


def last(sec):
    """section.json and features.json as they are."""
    return tuple(json.loads((sec.out / name).read_text()) for name in ("section.json", "features.json"))


def lines(sec, section, features):
    """Points of the trails and creeks of the last build."""
    points = [np.array(creek["points"])[:, :2] for creek in features.get("creeks", [])]
    for one in section.get("byways", []):
        if one["kind"] == "trail":
            road = one["road"]
            raw = np.frombuffer(zlib.decompress((sec.out / road["file"]).read_bytes(), -15), np.uint8).reshape(4, -1).T.tobytes()
            value = np.frombuffer(raw, np.float32).reshape(len(road["channels"]), road["stations"])
            points.append(np.column_stack([value[road["channels"].index(k)] for k in ("x", "z")]).astype(float))
    return points


def near(tree, lv, i, j, reach):
    """Whether one of the lines comes so close to a tile that is shaped by roads at all."""
    size = tile_size(lv)
    return tree is not None and lv < LEVELS and tree.query([(i + 0.5) * size, (j + 0.5) * size])[0] < size * 0.7072 + reach


def existing(section):
    return {tuple(t[:3]) for p in section["terrain"]["packs"] for t in p["tiles"]}


def steady(section, have, points, reach):
    """The tiles `have` of this build, but only trails bring new ones or take some away: far out, where there is hardly more than water, rounding decides whether a tile is worth it. `reach`: how close a line must pass, by level."""
    before, tree = existing(section), cKDTree(np.concatenate(points))
    return {t for t in before | have if (t in have if near(tree, *t, reach[t[0]]) else t in before)}


def tiles(sec, section, have, points):
    """What `terrain._tile` has made of each tile that can stay, by level and place. `have` are the tiles of this build, `points` all old and new lines."""
    packs = section["terrain"]["packs"]
    before = existing(section)
    tree = cKDTree(np.concatenate(points)) if points else None
    came_or_went = before ^ have

    def touched(lv, i, j):
        if near(tree, lv, i, j, REACH + (2 << lv)):
            return True
        around = {(lv, i + a, j + b) for a in (-1, 0, 1) for b in (-1, 0, 1)}
        if around & came_or_went:
            return True
        # where a neighbour is missing, the edge is that of the coarser tile above
        return (lv + 1, i >> 1, j >> 1) in have and bool(around - have) and touched(lv + 1, i >> 1, j >> 1)
    stay = {t for t in before & have if not touched(*t)}
    done = {}
    for p in packs:
        if not any(tuple(t[:3]) in stay for t in p["tiles"]):
            continue
        data = (sec.out / p["file"]).read_bytes()
        length = struct.unpack("<I", data[8:12])[0]
        head, payload = json.loads(data[12:12 + length]), data[12 + length:]
        for t, ref in zip(head["tiles"], p["tiles"]):
            key = (t["l"], t["i"], t["j"])
            if key in stay:
                part = [payload[t[k][0]:sum(t[k])] if k in t else b"" for k in ("h", "m", "c")]
                done[key] = ((*key, "c" in t), t["base"], ref[3], ref[4], *part)
    return done
