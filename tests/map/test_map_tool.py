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
from pch_map import byways, about, searocks, shoreline, sideroads  # noqa: E402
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


class SideRoads(InFolder):
    """A highway that goes straight south, with a road to each side."""

    class Map:
        pos = {"a": (0, 1000), "j": (0, 500), "b": (0, 0), "l1": (40, 500), "l2": (80, 520), "alley": (80, 440), "r1": (-60, 500)}
        ways = {"1": (["a", "j", "b"], {"highway": "primary", "ref": "CA 1"}), "2": (["j", "l1", "l2"], {"highway": "residential"}),
                "3": (["l1", "alley"], {"highway": "service"}), "4": (["r1", "j"], {"highway": "track"}), "5": (["j", "a"], {"highway": "footway"})}

    @staticmethod
    def level(x, z):
        return np.zeros(np.shape(x))

    def roads(self, *wanted, land=None):
        sec = self.section(origin={"e": 0, "n": 1000}, side_roads=[dict(zip(("pm", "side", "length"), q)) for q in wanted])
        z = np.arange(0, 1001, 2.0)
        return sideroads.side_roads(sec, self.Map(), np.zeros(len(z)), z, 10 - z / 1609.344, land or self.level)

    def test_follows_the_straightest_way_on(self):
        left, right = self.roads((9.7, "l", 300), (9.7, "r", 50))
        self.assertEqual([left["side"], right["side"]], ["l", "r"])
        self.assertEqual(right["points"], [[0, 500], [-50, 500]])
        self.assertEqual(left["points"][0], [0, 500])
        # on level ground nothing pulls it aside, but no road has a corner
        bend, end = np.array([40, 500]), np.array([80, 480])
        self.assertLess(min(np.hypot(*(np.array(p) - bend)) for p in left["points"]), 3)
        self.assertLess(np.hypot(*(left["points"][-1] - end)), 3)

    @staticmethod
    def hillside(x, z):
        """A slope of 40 percent that falls to the south, into which a road 5 m wide has been cut, 6 m north of the line on the map. It begins at the highway."""
        middle = 500 - 6 * np.clip((np.abs(x) - 10) / 25, 0, 1)
        off = np.abs(z - middle)
        return 0.4 * (500 - z) * np.clip((off - 2.5) / 2, 0, 1) + 0.4 * (500 - middle) * (1 - np.clip((off - 2.5) / 2, 0, 1))

    def test_moves_onto_the_level_strip(self):
        right, = self.roads((9.7, "r", 60), land=self.hillside)
        points = np.array(right["points"])
        self.assertEqual(right["points"][0], [0, 500])
        self.assertAlmostEqual(points[-1][1], 494, delta=0.6)
        self.assertLess(points[-1][0], -57)

    def test_ends_where_a_car_cannot_go_on(self):
        def bank(x, z):
            return np.where(x < -50, 0.5 * (-50 - x), 0.0)

        right, = self.roads((9.7, "r", 60), land=bank)
        self.assertAlmostEqual(right["points"][-1][0], -49, delta=2)
        with self.assertRaises(SystemExit):
            self.roads((9.7, "r", 60), land=lambda x, z: 0.3 * np.asarray(z))

    def test_says_when_there_is_none(self):
        with self.assertRaises(SystemExit):
            self.roads((9.4, "l", 100))

    def test_the_game_has_those_of_the_settings(self):
        features = json.loads((ROOT / "public/maps/big-sur/features.json").read_text())
        self.assertEqual([q["side"] for q in features["sideRoads"]], [q["side"] for q in SETTINGS["side_roads"]])


class Byways(unittest.TestCase):
    """The smaller roads that can be driven."""

    def test_unties_knots_but_keeps_hairpins(self):
        there = np.array([[0, 0], [60, 0], [80, 20], [60, 30], [50, -10], [50, -80]], float)
        line = byways.untied(there)
        self.assertLess(np.hypot(*np.diff(line, axis=0).T).sum(), 150)
        hairpin = np.array([[0, 0], [70, 0], [76, 5], [70, 10], [0, 10]], float)
        self.assertGreater(np.hypot(*np.diff(byways.untied(hairpin), axis=0).T).sum(), 150)

    def test_draws_tight_bends_wider(self):
        corner = sideroads.evenly(np.array([[0, 0], [40, 0], [40, 40]], float))
        line = byways.equal(byways.rounded(corner))
        r = {"x": line[:, 0], "z": line[:, 1]}
        self.assertGreater(byways.tightest(r), 7.5)
        np.testing.assert_allclose(line[[0, -1]], corner[[0, -1]], atol=0.01)

    def test_never_gets_too_steep(self):
        y = byways.eased(np.r_[np.zeros(40), np.full(40, 9.0)])
        self.assertLess(np.abs(np.diff(y)).max(), byways.STEEPEST * 2 + 0.02)

    def test_opens_the_guardrails(self):
        class Highway:
            def locate(self, x, z, reach):
                return np.array([True]), np.array([100.0]), np.array([-4.0])

        class Field:
            p = np.zeros((5, 2))
        one = {"from": None, "returns": False, "field": Field(), "r": {"gravel_l": np.full(5, 5.0)}}
        rails = [{"side": "l", "i0": 60, "i1": 102}, {"side": "r", "i0": 60, "i1": 102}, {"side": "l", "i0": 200, "i1": 240}]
        self.assertEqual(byways.opened(rails, [one], Highway()), [{"side": "l", "i0": 60, "i1": 96}, rails[1], rails[2]])

    def test_the_game_has_those_of_the_settings(self):
        section = json.loads((ROOT / "public/maps/big-sur/section.json").read_text())
        self.assertEqual([(q["id"], q["name"]) for q in section["byways"]], [(q["id"], q["name"]) for q in SETTINGS["byways"]])
        for q in section["byways"]:
            self.assertTrue((ROOT / "public/maps/big-sur" / q["road"]["file"]).exists())


if __name__ == "__main__":
    unittest.main()
