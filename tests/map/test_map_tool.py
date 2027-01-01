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
from pch_map import byways, about, creeks, kept, searocks, shoreline, sideroads, trails  # noqa: E402
from pch_map.compose import Lattice, RoadField, carve  # noqa: E402
from pch_map.config import Section  # noqa: E402

SETTINGS = json.loads((ROOT / "tools/map/sections/big-sur.json").read_text())
TRAILS = json.loads((ROOT / "tools/map/sections/big-sur.trails.json").read_text())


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
        self.assertEqual([(q["id"], q["name"]) for q in section["byways"]], [(q["id"], q["name"]) for q in SETTINGS["byways"] + TRAILS["trails"]])
        for q in section["byways"]:
            self.assertTrue((ROOT / "public/maps/big-sur" / q["road"]["file"]).exists())


class Trails(unittest.TestCase):
    """Trails for 4x4s and the creeks that they cross, on a hillside that is made up: it climbs 60% to the east, and a creek comes down across it in a fold, over a hump of a metre."""

    FORD = {"creek": "brook", "s": 70, "bed": 19.0, "deep": 0.3, "long": 6, "steep": 0.2}

    def setUp(self):
        n = 200
        flat = {k: np.zeros(n) for k in ("slope_l", "slope_r", "gslope_l", "gslope_r")}
        self.road = RoadField({"x": np.zeros(n), "z": np.arange(n) * 2.0, "y": np.full(n, 5.0), **flat, **{k: np.full(n, w) for k, w in (("paved_l", 4.0), ("paved_r", 4.0), ("gravel_l", 5.0), ("gravel_r", 5.0))}})
        self.land = lambda x, z: 5 + 0.6 * np.maximum(np.asarray(x, float) - 5, 0) - 1.5 * np.exp(-((np.asarray(z, float) - 240) / 5) ** 2) \
            + 2.5 * np.exp(-((np.asarray(x, float) - 60) / 1.5) ** 2)

    def trail(self, **more):
        return trails.build({"id": "t", "name": "T", "level": "medium", "line": [[0, 180], [12, 184], [22, 194], [27, 208], [29, 222], [30, 240], [31, 260], [33, 290], [36, 320]], **more}, self.road, None, self.land)

    def test_is_no_steeper_than_its_class_and_leans_no_more(self):
        for level, kind in trails.CLASSES.items():
            r = self.trail(level=level)["r"]
            grade = np.abs(np.diff(r["y"]) / 2)
            self.assertLess(grade.max(), kind.steepest + 0.002, level)
            self.assertGreater(grade.max(), kind.steepest * 0.9, level)
            self.assertLessEqual(np.abs(r["slope_r"]).max(), kind.lean + 1e-9, level)
            self.assertGreater(np.abs(r["slope_r"]).max(), kind.lean * 0.9, level)
            self.assertLess(np.hypot(np.gradient(r["y"], 2), r["slope_r"]).max(), trails.TILTS + 0.05, level)
            self.assertAlmostEqual(r["gravel_l"][60], kind.wide)

    def test_begins_on_the_other_road_at_the_same_height(self):
        r = self.trail()["r"]
        self.assertAlmostEqual(abs(r["x"][0]), 4 - trails.EDGE, delta=0.3)
        self.assertAlmostEqual(r["y"][0], 5, delta=0.05)
        self.assertGreater(r["gravel_l"][0], trails.CLASSES["medium"].wide + 2)

    def test_has_wider_and_level_places(self):
        r = self.trail(places=[{"s": 90, "long": 16, "l": 8, "level": True}])["r"]
        self.assertAlmostEqual(r["gravel_l"][45], 8, delta=0.1)
        self.assertAlmostEqual(r["gravel_r"][45], trails.CLASSES["medium"].wide)
        self.assertLess(np.abs(np.gradient(r["y"], 2)[43:48]).max(), byways.LEVEL + 0.03)

    def brook(self, one, land=None):
        settings = {"trails": [{"id": "t", "fords": [self.FORD]}], "creeks": [{"id": "brook", "width": 2.2, "depth": 0.2, "above": 0.05, "line": [[80, 240], [60, 240], [40, 240], [30, 240], [20, 240], [8, 240]]}]}
        return creeks.creeks(settings, land or self.land, [one])

    def test_water_never_rises_and_stands_level_in_a_ford(self):
        one = self.trail(fords=[self.FORD])
        at = int(self.FORD["s"] / 2)
        np.testing.assert_allclose(one["r"]["y"][at - 1:at + 2], 19.0, atol=0.01)
        [brook] = self.brook(one)
        self.assertLessEqual(np.diff(brook["level"]).max(), 0)
        on_it = np.hypot(*(brook["line"] - one["field"].p[at]).T) < 3.2
        self.assertGreater(on_it.sum(), 5)
        np.testing.assert_allclose(brook["level"][on_it], 19.3, atol=1e-6)

    def test_the_bed_is_cut_into_the_land_but_not_into_the_trail(self):
        one = self.trail(fords=[self.FORD])
        water = self.brook(one)
        z, x = np.meshgrid(np.arange(200, 281), np.arange(0, 91), indexing="ij")
        lat = Lattice(self.land(x, z).astype(np.float32), 0, 200, 1)
        carve(0, lat, one["field"], np.zeros(len(one["field"].p), bool))
        before = lat.data.copy()
        creeks.carve_creeks(0, lat, water, [one["field"]])
        depth = water[0]["level"] - lat.at(*water[0]["line"].T)
        self.assertGreater(depth[2:-2].min(), 0.03)
        hit, f, d = one["field"].locate(x, z, 30)
        on_it = (hit & (np.abs(d) < one["field"].edge(f, d))).reshape(x.shape)
        np.testing.assert_array_equal(lat.data[on_it], before[on_it])
        self.assertLess((lat.data - before).max(), 1.5)
        sunk = one["field"].surface(f, d).reshape(x.shape) - lat.data
        self.assertGreater(sunk[on_it].min(), trails.SINKS - 0.01)

    def test_a_creek_on_a_side_slope_has_a_bank_below_it(self):
        land = lambda x, z: 5 + 0.3 * np.asarray(x, float) - 0.25 * (np.asarray(z, float) - 240)
        [brook] = self.brook(self.trail(fords=[self.FORD]), land)
        z, x = np.meshgrid(np.arange(200, 281), np.arange(0, 91), indexing="ij")
        lat = Lattice(land(x, z).astype(np.float32), 0, 200, 1)
        creeks.carve_creeks(0, lat, [brook], [])
        middle = slice(5, 20)                                       # above the ford
        for side in (-1.5, 1.5):
            beside = brook["line"][middle] + [0, side]
            self.assertGreater((lat.at(*beside.T) - brook["level"][middle]).min(), -0.05, side)

    def test_above_a_spring_the_land_stays_as_it_is(self):
        land = lambda x, z: self.land(x, z) + 3.0 * np.maximum(np.asarray(x, float) - 76, 0)        # it comes out of the foot of a cliff
        [brook] = self.brook(self.trail(fords=[self.FORD]), land)
        z, x = np.meshgrid(np.arange(200, 281), np.arange(0, 91), indexing="ij")
        lat = Lattice(land(x, z).astype(np.float32), 0, 200, 1)
        before = lat.data.copy()
        creeks.carve_creeks(0, lat, [brook], [])
        np.testing.assert_array_equal(lat.data[x > 81], before[x > 81])      # it begins at x = 80
        self.assertGreater(np.abs(lat.data - before)[x < 79].max(), 0.1)

    def test_lie_where_the_settings_say_and_not_in_the_north(self):
        section = json.loads((ROOT / "public/maps/big-sur/section.json").read_text())
        made = {q["id"]: q for q in section["byways"] if q["kind"] == "trail"}
        self.assertEqual({k: q["level"] for k, q in made.items()}, {q["id"]: q["level"] for q in TRAILS["trails"]})
        for q in TRAILS["trails"]:
            line = np.array(q["line"])
            self.assertGreater(line[:, 1].min(), -5700, q["id"])
            far = np.hypot(*np.diff(line, axis=0).T).sum()
            self.assertAlmostEqual(made[q["id"]]["road"]["stations"] * 2, far, delta=12)


class Kept(unittest.TestCase):
    """What the quick step `trails` takes from the last build."""

    def setUp(self):
        self.sec = Section(raw=SETTINGS, cache=ROOT, out=ROOT / "public/maps/big-sur")
        self.section, self.features = kept.last(self.sec)
        self.have = {tuple(t[:3]) for p in self.section["terrain"]["packs"] for t in p["tiles"]}

    def test_everything_stays_if_nothing_has_changed(self):
        done = kept.tiles(self.sec, self.section, self.have, [])
        self.assertEqual(set(done), self.have)
        parts = sum(len(q) for t in done.values() for q in t[4:])
        self.assertGreater(parts, 0.99 * sum(p["bytes"] for p in self.section["terrain"]["packs"]))

    def test_tiles_near_a_line_are_made_again(self):
        lines = kept.lines(self.sec, self.section, self.features)
        self.assertEqual(len(lines), len(TRAILS["trails"]) + len(TRAILS["creeks"]))
        done = kept.tiles(self.sec, self.section, self.have, lines)
        x, z = lines[-1][0]
        for lv in range(7):
            at = (lv, int(x // (128 << lv)), int(z // (128 << lv)))
            self.assertEqual(at in done, lv >= 4, at)
        self.assertGreater(len(done), len(self.have) * 0.7)

    def test_only_trails_bring_tiles_or_take_them_away(self):
        reach = [60, 150, 480, 1500, 0, 0, 0]
        line = np.array([[668.0, 1573.0], [700.0, 1560.0]])
        here, far, new = (0, 5, 12), max(t for t in self.have if t[0] == 0), (3, -4, 11)
        self.assertIn(here, self.have)
        self.assertNotIn(new, self.have)
        self.assertEqual(kept.steady(self.section, self.have - {here, far} | {new}, [line], reach), self.have - {here})

    def test_so_are_those_beside_a_tile_that_came_or_went(self):
        gone = next(t for t in sorted(self.have) if (0, t[1] + 1, t[2]) in self.have)
        done = kept.tiles(self.sec, self.section, self.have - {gone}, [])
        self.assertNotIn(gone, done)
        self.assertNotIn((0, gone[1] + 1, gone[2]), done)
        self.assertIn(max(self.have), done)


if __name__ == "__main__":
    unittest.main()
