# Map section files

Everything in `public/maps/<id>/` is written by `tools/map`. The TypeScript types are in `src/map/types.ts` and the
readers in `src/map/decode.ts`.

## Axes

`x` is meters east, `z` meters **south**, `y` meters above mean sea level. The origin is a point near the middle of the
section, given in `section.json` as a UTM easting and northing (NAD83): `x = easting - e`, `z = n - northing`.

Along the road, `s` is meters from the start and `d` meters sideways, positive to the right when traveling from start to
end. In Big Sur that is the ocean side.

## Files

| File | Contents |
|---|---|
| `section.json` | Name, direction of travel from start to end, origin, place on earth, kinds of rock, list of terrain packs and the tiles in each |
| `road.bin` | The road, one record every 2 m |
| `course.json` | Deliveries and lessons, written by hand: [MODES.md](MODES.md#change-them-or-add-your-own). `index.json` names it, not `section.json`, which the map tool writes anew |
| `trails.json` | The ruts, rocks, ledges and signs of the trails for 4x4s, written by hand: [below](#trailsjson). `index.json` names it, too. Optional |
| `byways/*.bin` | Smaller roads and trails that can be driven like the highway, each in the format of `road.bin`. Optional |
| `features.json` | Landmarks, bridges, signs, guardrails, pullouts, bends, buildings, side roads, creeks |
| `shore.bin` | Distance to the shoreline of the mainland on an 8 m grid, for the whole section |
| `surf.bin` | More about the water near the shore on a 4 m grid: the water line, where waves break, milky water, shelter. Optional |
| `packs/*.bin` | Terrain, in three rings: `base` (far hills, loaded first), `mid`, `near` |

`road.bin`, `shore.bin` and `surf.bin` are raw deflate streams (`DecompressionStream('deflate-raw')`).

### section.json

Two entries are about the coast and not about files. You can change them by hand and reload the page. To keep a change, make it in
`tools/map/sections/<id>.json` too: [ADDING_MAP_SECTIONS.md](ADDING_MAP_SECTIONS.md#4-fill-in-the-local-knowledge) tells how.

- `place`: `latitude` and `longitude` in degrees, for the way of the sun, the moon and the stars. `towns` is optional: the place on the map
  (`x`, `z`) and the number of `people` of the towns whose lights make the sky glow at night.
- `rocks`: optional, up to 8 places along the road. `s` is meters from the start, `kind` has the shares of angular blocks, of large slabs between
  joints, and of rock that crumbles. Together they are 1.

### Byways

`byways` in `section.json` lists the smaller roads that leave the highway: `id`, `name`, `short` (for a small button), `kind` (`paved` or `dirt`), `returns` (it comes back to the highway at its end) and
`road`, which says the same about its file as `road` does about that of the highway. `from` is there if it leaves another byway, which has to stand before it in the list. Each has an `s` and a `d` of its own.
Where it leaves another road the game gives it the height of that one: `src/map/Byway.ts`. A dirt road has no asphalt: `paved_l` and `paved_r` are 0, and all of it lies between `gravel_l` and `gravel_r`.

A trail for 4x4s is a byway as well, of the kind `trail`. It has a `level`: `easy`, `medium` or `difficult`. Its file holds only the smooth path, which the land is fitted to; everything rough comes from `trails.json`. Nowhere is it
narrower than 1.7 m to either side of its middle, because the net of corners that the game lays over it needs that much.

| | Easy | Medium | Difficult |
|---|---|---|---|
| Half width | 2.2 m | 1.9 m | 1.8 m |
| Steepest | 17% | 32% | 44% |
| Leans with the land up to | 3 degrees | 8 degrees | 20 degrees |

### features.json

Most lists in it are places along the road: `s` (or `s0` to `s1`) in meters from its start, and `side`, `l` or `r`, as seen when you drive away from there. `src/map/types.ts` lists every
entry. One list is optional:

- `sideRoads`: small roads where traffic turns off and comes from. `points` is the middle of such a road as `[x, z]`, from the middle of the highway on. It has to lie
  where a car can drive: vehicles stand on the ground there, whatever its shape. The game rounds off the corners, works out how a car gets around the junction, and keeps plants and rocks off the way.
  Without the list everybody stays on the highway.
- `solids`: boxes that nothing gets through, for buildings that a model draws and that are not in `buildings`.
- `creeks`: small creeks and rivers, one where each trail has a ford. `points` has one every meter, downstream: `[x, z, level, width, depth]`, where `level` is the height of the water above the sea, `width` how wide it is there, and `depth` how
  deep it is in the middle, all in meters. The water never rises on its way, and it is level where a trail goes through. Its bed is cut into the land, so the ground tells how deep the water is at any place: `Ground.creek()`.

### trails.json

One entry for each trail, by its id. You can change it with any text editor and reload the page; nothing has to be built. All `s`, `from`, `to` and `at` are meters along the trail, `d` is meters to the right of its middle.

- `rough`: meters between the highest and the lowest spots where nothing else is. 0.03 is a graded road, 0.1 a bad trail.
- `grass`: how much of the ground beside the two wheel tracks is covered with grass, 0 to 1. 0.35 if it is not there.
- `obstacles`: see below.
- `posts`: posts for the winch, where neither a tree nor a boulder stands.
- `board`: the board at the trailhead. It faces whoever sets out.
- `turnoffs`: signs that show the way to the trail, beside the highway, or beside the byway whose id is in `road`. With `face` 1 they are read by those who drive away from the start of that road, with -1 by those who come back. `turn` says
  which way they point, `l` or `r`, as whoever reads them sees it.
- `corners`: the same for the two small signs at the mouth itself, with only the symbol and an arrow.

Every obstacle has a `kind`. All but one cover the trail `from` one place `to` another, and are `high` meters high or deep:

| `kind` | What it is | `high` on an easy, medium, difficult trail |
|---|---|---|
| `ruts` | Two grooves where the wheels go. They wander a little, and their depth varies | 0.05-0.10, 0.10-0.20, 0.20-0.25 |
| `wash` | A channel that the rain has cut: it winds down the trail from one side to the other | 0.08, 0.15-0.25, 0.25-0.30 |
| `gully` | A washout across, with loose stones in it | 0.08, 0.20, 0.30 |
| `holes` | Left and right in turns, 2.6 m apart, and each reaches nearly to the middle of the trail: they lift one wheel after another off the ground. With 0.58 over 15 m or more on a grade of 30% nobody gets over them without lockers, neither slowly nor fast. On 44% more than 0.4 is too much for the SUV with its one locker. No two are equally deep: that comes of `seed`. Where a very deep one on the left is followed by a very deep one on the right, the SUV hangs even with its locker. The other way round, as with 562, only those without one do | -, 0.15-0.20, 0.30-0.58 |
| `ledge` | A step up in bare rock, half way between `from` and `to`. It is 1.3 times as high on one side of the trail and 0.7 times on the other, so there is a better line; the `seed` says which. On the low side its foot has broken off and lies in front as a step of its own | -, 0.20-0.25, 0.30-0.45 |
| `slab` | Bedrock with low steps | -, 0.10, 0.15-0.20 |
| `rocks` | A field of rocks, half buried. `high` is how far the largest stands out. Two lanes for the wheels wind through it, in which the rocks are about half as high | -, 0.16-0.20, 0.30-0.40 |
| `stones` | Loose stones | 0.04, 0.08, 0.10 |
| `bar` | A low wall of earth across that leads the rain off the trail | 0.08-0.10, 0.15-0.18, 0.20 |
| `lean` | The trail leans to one side. Here `high` is the rise per meter to the right | 0.05, 0.10, 0.10 |
| `ford` | The stony bed of a creek. How deep the water is follows from the path, not from this | 0.05, 0.10, - |
| `boulder` | One rock `at` a place, `d` to the side, `high` meters out of the ground. `size` is half its width, and more if it would be too flat for that, `shape` is the number of the model (1 to 6), `turn` how far it is turned, in degrees. Beside deep holes a few of them along both edges keep everybody from sneaking past. They belong beside the middle of a hole: at its far end the nose dips, and the bumper runs into them | -, 0.30, 0.50 |
| `grass` | Nothing in the way: here `high` is the share of the ground beside the tracks that is covered with grass | 0 to 1 |
| `leaves` | Nothing either: fallen leaves under trees, and `high` is the share of the ground that they cover | 0 to 1 |

A ledge needs 8 m or more from `from` to `to`, because the ground comes down by its height over that length: a step adds nothing to the climb of the whole trail. Gullies and bars need 4 m. Optional are `seed` (another number gives another shape
of the same kind), `skew` (meters that a gully, bar or ledge runs along the trail for every meter across it: then the wheels of an axle meet it one after the other) and `size` (meters: half the width of the largest rock, or of a
rut, gully, wash or bar; of a ledge how far its face leans back, 0.3 if it is not there). Nothing goes deeper than 0.6 m, or the land would show
through the bottom. `src/map/trail/obstacles.ts` has the formulas, and `tests/unit/trailShapes.test.ts` checks the list.

### road.bin

32-bit floats, one array after another in the order of `road.channels`, with bytes regrouped by significance (all first
bytes, then all second bytes...) because that compresses better. Slopes are rise per meter measured outwards from the
centerline, so a crowned road has two negative slopes and a banked bend one of each.

### Terrain tiles

Tiles form a quadtree. Level 0 tiles are 128 m wide with a height every meter; each level up doubles both, to 8192 m at
level 6. Tile `(level, i, j)` covers `x = i * size .. (i + 1) * size` and `z = j * size .. (j + 1) * size`. Fine levels exist
only near the road.

A pack is the text `PCHT`, a version number, the header length, a JSON header and then the data. Each tile has:

- `h`: 131 x 131 heights (129 plus a one-sample border, for smooth lighting across edges), as 16-bit steps of `step`
  meters above `base`, stored as the difference from a prediction, low bytes then high bytes, deflated
- `m`: 129 x 129 ground materials in four planes, 0 to 15 each: rock, sand, bare earth, green cover, deflated
- `c`: a 512 x 512 WebP photo; level 0 tiles use a quarter of their parent's

Where a neighbor is missing at the same level, that edge already has the coarser level's heights, so nothing cracks.
Rocks in the sea stand alone and are small, so they have finer tiles than the land at the same distance from the road.
Under the road the ground is pushed down 40 cm; the road mesh covers it and drapes 2 m onto the natural ground beside it. Under a trail it is 75 cm in the finest level, because ruts and holes go deep.
Around a trail the finest level reaches 60 m out instead of 30.

### shore.bin

One byte `v` per cell: `meters = sign(v - 90) * ((v - 90) / 5)^2`, positive over water. Each row is stored as differences
from the cell to its left. The value of column `c` and row `r` belongs to the point `x0 + c * step`, `z0 + r * step`.

This is the distance to the mainland. The sea floor falls with it. Rocks in the sea do not count here: they stand on that floor with
steep sides, and swell runs past them. `surf.bin` has the water line around them. From both files the game works out at the start when a
wave gets where (`src/world/ocean/swellPaths.ts`): waves slow down over shallow water, so they turn toward the beach and bend around rocks.

The horizon is much farther away than the rim of this map. Beyond the rim the game takes everything for open sea, and the land hides it where
there is any. Only the side with the most land counts as inland: there no sea begins (`src/world/ocean/mapEnds.ts`). `surf.bin` ends
sooner. A shore that leaves it gets a narrow belt of surf, by its distances in `shore.bin` alone.

### surf.bin

For drawing the sea near the road. `surf` in `section.json` says where it lies, in the same way as `shore`. Four values per cell,
0 to 255 each, stored one after the other for the whole grid:

| Value | Meaning | Cells |
|---|---|---|
| Water line | `meters = (v - 128) / 4`, positive over water, 31.5 at most: farther out, use `shore.bin` | all, 4 m apart |
| Breakers | How likely waves break here: 0 never, 255 with every wave. 100 is a place where only the larger ones break | all |
| Milky water | How much of the water is stirred up, turquoise and full of bubbles. It drifts southeast from the breakers, and lies over sand | every other one in both directions, 8 m apart |
| Openness | Share of the swell that gets here, 255 for all of it. Headlands and rocks up the swell take some away | every other one in both directions |

Every row is stored as differences from the row above. `src/map/surf.ts` puts the four together into one picture of four bytes per
cell. Breakers and milky water go on a few meters under the land, so that a smoothed value keeps its strength right up to a rock.

Breakers and milky water come from the aerial photo, which shows the sea of one day. They are a chance and not a picture:
passing whitecaps are left out, edges are soft, and they are mixed with what follows from the coast itself (a wide belt on open
beaches, a narrow collar around cliffs and rocks, little behind them). Where sun glitter covers the photo, the coast counts for more.
The rules and their numbers are at the top of `tools/map/pch_map/surf.py`.

A section without `surf` still works: the game then draws an even belt of surf along the whole shore.
