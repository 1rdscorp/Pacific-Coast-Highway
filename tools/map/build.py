#!/usr/bin/env python3
"""Builds one map section:  python tools/map/build.py big-sur [step ...]

Steps, in order: fetch route features terrain validate   (default: all)
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pch_map import config  # noqa: E402

STEPS = ["fetch", "route", "features", "terrain", "validate"]


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    sec = config.load(sys.argv[1])
    steps = sys.argv[2:] or STEPS
    for s in steps:
        if s not in STEPS:
            raise SystemExit(f"Unknown step '{s}'. Steps: {' '.join(STEPS)}")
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
        elif s == "terrain":
            from pch_map import fetch, terrain
            fetch.naip_along_road(sec)
            terrain.build(sec)
        elif s == "validate":
            from pch_map import validate
            validate.run(sec)
        print(f"   {time.time() - t:.1f}s")


if __name__ == "__main__":
    main()
