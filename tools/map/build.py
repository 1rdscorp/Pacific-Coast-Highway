#!/usr/bin/env python3
"""Builds one map section:  python tools/map/build.py big-sur [step ...]

Steps, in order: fetch route features terrain validate   (default: all)
For changes of the settings `towns` and `rock_kinds` alone there is the quick step: about
For changes of `side_roads` alone: side_roads
For changes of <id>.trails.json alone: trails
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pch_map import config  # noqa: E402

STEPS = ["fetch", "route", "features", "terrain", "validate"]
QUICK = ["about", "side_roads", "trails"]    # parts of terrain


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    sec = config.load(sys.argv[1])
    steps = sys.argv[2:] or STEPS
    for s in steps:
        if s not in STEPS + QUICK:
            raise SystemExit(f"Unknown step '{s}'. Steps: {' '.join(STEPS + QUICK)}")
        t = time.time()
        print(f"== {s}")
        if s == "fetch":
            from pch_map import fetch
            fetch.everything(sec)
        elif s == "route":
            from pch_map import route
            route.build(sec)
        elif s == "features":
            from pch_map import features
            features.build(sec)
        elif s in ("terrain", "trails"):
            from pch_map import fetch, terrain
            fetch.naip_squares(sec, "road05", fetch.road_squares(sec))
            terrain.build(sec, everything=s == "terrain")
        elif s == "validate":
            from pch_map import validate
            validate.run(sec)
        elif s == "about":
            from pch_map import about
            about.write(sec)
        elif s == "side_roads":
            from pch_map import sideroads
            sideroads.write(sec)
        print(f"   {time.time() - t:.1f}s")


if __name__ == "__main__":
    main()
