"""Loads a section config and works out shared paths and grid constants."""
import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
TOOLS = REPO / "tools" / "map"

# --- Terrain quadtree ------------------------------------------------------
# Level 0 is the finest: 128 m tiles with a height every 1 m. Every level up
# doubles both. All tiles have 129 x 129 heights, so neighbours share an edge.
TILE_CELLS = 128
TILE_VERTS = TILE_CELLS + 1
LEVELS = 7                      # 0..6  ->  128 m .. 8192 m tiles
# Tiles are bundled into packs. Each ring covers some levels and has its own cell size, so the game can
# fetch detail only near the car: (name, levels, level whose tile size is the cell)
PACK_RINGS = [("base", (5, 6), None), ("mid", (3, 4), 6), ("near", (0, 1, 2), 4)]

# --- Road sampling ---------------------------------------------------------
STATION = 2.0                   # metres between road stations


def tile_size(level: int) -> int:
    return TILE_CELLS << level


def smoothstep(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


@dataclass
class Section:
    raw: dict
    cache: Path
    out: Path
    e0: float = field(init=False)
    n0: float = field(init=False)

    def __post_init__(self):
        self.e0 = float(self.raw["origin"]["e"])
        self.n0 = float(self.raw["origin"]["n"])

    @property
    def id(self) -> str:
        return self.raw["id"]

    @property
    def crs(self) -> int:
        return int(self.raw["crs"])

    @property
    def sea(self) -> float:
        return float(self.raw["sea_level_navd88"])

    # Game axes: x = east, z = south, y = metres above mean sea level.
    def to_game(self, e, n):
        return e - self.e0, self.n0 - n

    def to_utm(self, x, z):
        return self.e0 + x, self.n0 - z


def load(section_id: str) -> Section:
    raw = json.loads((TOOLS / "sections" / f"{section_id}.json").read_text())
    decks = TOOLS / "sections" / f"{section_id}.decks.json"          # optional surveyed bridge decks
    raw["decks"] = json.loads(decks.read_text())["decks"] if decks.exists() else {}
    cache = TOOLS / ".cache" / section_id
    cache.mkdir(parents=True, exist_ok=True)
    out = REPO / "public" / "maps" / section_id
    return Section(raw=raw, cache=cache, out=out)
