"""Checks parts of the map tool that need no downloads:  python -m unittest discover tests/map

It needs what tools/map/requirements.txt lists.
"""
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "map"))
from pch_map import about, searocks, shoreline  # noqa: E402
from pch_map.config import Section  # noqa: E402

SETTINGS = json.loads((ROOT / "tools/map/sections/big-sur.json").read_text())


class InFolder(unittest.TestCase):
    def setUp(self):
        self.folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.folder)

    def section(self, **changes):
        return Section(raw={**SETTINGS, **changes}, cache=self.folder, out=self.folder)


class About(InFolder):
    """What the game has to know about a stretch of coast besides its shape."""

    def setUp(self):
        super().setUp()
        for name in ("section.json", "road.bin"):
            shutil.copy(ROOT / "public/maps/big-sur" / name, self.folder)
        self.file = self.folder / "section.json"

    def test_the_game_has_what_the_settings_say(self):
        before = self.file.read_text()
        about.write(self.section())
        self.assertEqual(self.file.read_text(), before)

    def test_changes_arrive_and_nothing_else_is_touched(self):
        before = json.loads(self.file.read_text())
        # a place given by latitude and longitude, shares that are not yet parts of one whole, and out of order
        kinds = [{"pm": 60, "crumble": 1}, {"at": SETTINGS["route_start"], "blocks": 30, "slabs": 10}]
        about.write(self.section(rock_kinds=kinds, towns={"at": [36.68, -121.65], "people": 160000}))
        after = json.loads(self.file.read_text())
        self.assertEqual([q["kind"] for q in after["rocks"]], [[0.75, 0.25, 0], [0, 0, 1]])
        self.assertLess(after["rocks"][0]["s"], 100)
        self.assertAlmostEqual(after["rocks"][1]["s"], (67.757 - 60) * 1609.344, delta=60)
        towns = after["place"]["towns"]                             # Salinas: 34 km to the north and 23 km to the east
        self.assertEqual((round(towns["x"] / 1000), round(towns["z"] / 1000), towns["people"]), (23, -34, 160000))
        for name in ("place", "rocks"):
            del before[name], after[name]
        self.assertEqual(after, before)

    def test_a_section_may_do_without(self):
        sec = self.section()
        del sec.raw["rock_kinds"], sec.raw["towns"]
        about.write(sec)
        after = json.loads(self.file.read_text())
        self.assertEqual(after["place"], {"latitude": 36.39, "longitude": -121.91})
        self.assertNotIn("rocks", after)


class SeaRocks(InFolder):
    """Rocks are looked for again when the settings that they follow from have changed, and only then."""

    def load(self, **changes):
        """The heights that come out, and what has been looked for on the way."""
        looked = []
        patch = lambda height: (3, -5, np.full((2, 3), height, np.float32), np.full((2, 3), searocks.ROCK, np.uint8))

        def points(sec, _):
            looked.append("points")
            return [patch(11), patch(12)]

        def outlines(sec, _, known):
            looked.append("outlines")
            self.assertEqual(len(known.patches), 2 if sec.raw["point_cloud"] else 0)
            return [patch(v) for v in sec.raw["sea_rocks"].values()]

        with mock.patch.object(searocks, "_from_points", points), mock.patch.object(searocks, "_from_outlines", outlines):
            rocks = searocks.load(self.section(**changes), None)
        for x, z, heights, kinds in rocks.patches:
            self.assertEqual((x, z, heights.shape, set(kinds.flat)), (3, -5, (2, 3), {searocks.ROCK}))
        return [float(p[2].max()) for p in rocks.patches], looked

    def test_heights_of_islets(self):
        self.assertEqual(self.load(), ([11, 12, 7, 8.5], ["points", "outlines"]))
        self.assertEqual(self.load(), ([11, 12, 7, 8.5], []))
        higher = {"1068296334": 20, "1068296335": 25}
        self.assertEqual(self.load(sea_rocks=higher), ([11, 12, 20, 25], ["outlines"]))
        self.assertEqual(self.load(sea_rocks=higher), ([11, 12, 20, 25], []))
        self.assertEqual(self.load(sea_rocks={}), ([11, 12], ["outlines"]))

    def test_another_survey_or_other_numbers(self):
        self.load()
        self.assertEqual(self.load(point_cloud="https://example.com/ept.json")[1], ["points", "outlines"])
        with mock.patch.object(searocks, "SMALLEST", 40):
            self.assertEqual(self.load(point_cloud="https://example.com/ept.json")[1], ["points", "outlines"])
        self.assertEqual(self.load(point_cloud=None), ([7, 8.5], ["outlines"]))

    def test_a_file_of_an_older_version(self):
        np.savez_compressed(self.folder / "searocks.npz", at=np.zeros((0, 2), int), shape=np.zeros((0, 2), int), heights=np.zeros(0), kinds=np.zeros(0))
        self.assertEqual(self.load()[1], ["points", "outlines"])


class Swell(unittest.TestCase):
    """docs/ADDING_MAP_SECTIONS.md says how much of the swell reaches a beach."""

    def test_reaches_the_west_and_hardly_the_south(self):
        land = np.zeros((400, 400), bool)
        land[:200] = True                                           # the north
        south = shoreline.openness(land, 16)[205, 200]
        land = np.zeros((400, 400), bool)
        land[:, 200:] = True                                        # the east
        west = shoreline.openness(land, 16)[200, 195]
        self.assertGreater(west, 0.95)
        self.assertAlmostEqual(south, 0.1, delta=0.05)


if __name__ == "__main__":
    unittest.main()
