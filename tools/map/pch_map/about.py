"""What the game has to know about a stretch of coast besides its shape: where on earth it is, which towns light up its nights, and of what kind its rock is.

All of it comes from the section's settings and goes into section.json. It takes a second, so the step `about` can do it alone.
"""
import json
import zlib

import numpy as np
from pyproj import Transformer

from .config import STATION

MOST_KINDS = 8              # the game's shaders have room for so many places with a kind of rock of their own: MOST_STOPS in src/world/terrain/rockKinds.ts
KINDS = ("blocks", "slabs", "crumble")


def about(sec, x, z, postmile):
    """The entries `place` and `rocks` of section.json. The line of the road and its postmiles have one value for each station."""
    to_utm = Transformer.from_crs(4326, sec.crs, always_xy=True)

    def spot(lat, lon):
        return sec.to_game(*to_utm.transform(lon, lat))

    def station(q):
        if "pm" in q:
            return int(np.argmin(np.abs(postmile - q["pm"])))
        px, pz = spot(*q["at"])
        return int(np.argmin(np.hypot(x - px, z - pz)))

    lat, lon = np.mean([sec.raw["route_start"], sec.raw["route_end"]], axis=0)
    place = {"latitude": round(float(lat), 2), "longitude": round(float(lon), 2)}
    if "towns" in sec.raw:
        px, pz = spot(*sec.raw["towns"]["at"])
        place["towns"] = {"x": round(px, -2), "z": round(pz, -2), "people": sec.raw["towns"]["people"]}
    kinds = sec.raw.get("rock_kinds", [])
    if len(kinds) > MOST_KINDS:
        raise SystemExit(f"rock_kinds has {len(kinds)} places; the game has room for {MOST_KINDS}")
    rocks = []
    for q in kinds:
        shares = [float(q.get(kind, 0)) for kind in KINDS]
        rocks.append({"s": station(q) * STATION, "kind": [round(v / sum(shares), 3) for v in shares]})
    rocks.sort(key=lambda q: q["s"])
    return {"place": place, **({"rocks": rocks} if rocks else {})}


def read_road(sec, *names):
    """Channels of a road.bin that is there already."""
    known = json.loads((sec.out / "section.json").read_text())["road"]["channels"]
    rows = np.frombuffer(zlib.decompress((sec.out / "road.bin").read_bytes(), -15), np.uint8).reshape(4, -1).T
    channels = np.frombuffer(rows.tobytes(), "<f4").reshape(len(known), -1)
    return [channels[known.index(name)] for name in names]


def write(sec):
    """Puts the settings of today into a section.json that is there already."""
    path = sec.out / "section.json"
    section = json.loads(path.read_text())
    x, z, postmile = read_road(sec, "x", "z", "postmile")
    for name in ("place", "rocks"):
        section.pop(name, None)
    # in the same place as when the whole map is built
    parts = list(section.items())
    k = list(section).index("origin") + 1
    path.write_text(json.dumps(dict(parts[:k] + list(about(sec, x, z, postmile).items()) + parts[k:]), separators=(",", ":")))
