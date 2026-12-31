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
| `byways/*.bin` | Smaller roads that can be driven like the highway, each in the format of `road.bin`. Optional |
| `features.json` | Landmarks, bridges, signs, guardrails, pullouts, bends, buildings, side roads |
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

### features.json

Most lists in it are places along the road: `s` (or `s0` to `s1`) in meters from its start, and `side`, `l` or `r`, as seen when you drive away from there. `src/map/types.ts` lists every
entry. One list is optional:

- `sideRoads`: small roads where traffic turns off and comes from. `points` is the middle of such a road as `[x, z]`, from the middle of the highway on. It has to lie
  where a car can drive: vehicles stand on the ground there, whatever its shape. The game rounds off the corners, works out how a car gets around the junction, and keeps plants and rocks off the way.
  Without the list everybody stays on the highway.
- `solids`: boxes that nothing gets through, for buildings that a model draws and that are not in `buildings`.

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
Under the road the ground is pushed down 40 cm; the road mesh covers it and drapes 2 m onto the natural ground beside it.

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
