# Map section files

Everything in `public/maps/<id>/` is written by `tools/map`. The TypeScript types are in `src/map/types.ts` and the
readers in `src/map/decode.ts`.

## Axes

`x` is metres east, `z` metres **south**, `y` metres above mean sea level. The origin is a point near the middle of the
section, given in `section.json` as a UTM easting and northing (NAD83): `x = easting - e`, `z = n - northing`.

Along the road, `s` is metres from the start and `d` metres sideways, positive to the right when travelling from start to
end. In Big Sur that is the ocean side.

## Files

| File | Contents |
|---|---|
| `section.json` | Name, direction of travel from start to end, origin, list of terrain packs and the tiles in each |
| `road.bin` | The road, one record every 2 m |
| `features.json` | Landmarks, bridges, signs, guardrails, pullouts, bends, buildings |
| `shore.bin` | Distance to the shoreline on an 8 m grid |
| `packs/*.bin` | Terrain, in three rings: `base` (far hills, loaded first), `mid`, `near` |

`road.bin` and `shore.bin` are raw deflate streams (`DecompressionStream('deflate-raw')`).

### road.bin

32-bit floats, one array after another in the order of `road.channels`, with bytes regrouped by significance (all first
bytes, then all second bytes...) because that compresses better. Slopes are rise per metre measured outwards from the
centreline, so a crowned road has two negative slopes and a banked bend one of each.

### Terrain tiles

Tiles form a quadtree. Level 0 tiles are 128 m wide with a height every metre; each level up doubles both, to 8192 m at
level 6. Tile `(level, i, j)` covers `x = i * size .. (i + 1) * size` and `z = j * size .. (j + 1) * size`. Fine levels exist
only near the road.

A pack is the text `PCHT`, a version number, the header length, a JSON header and then the data. Each tile has:

- `h`: 131 x 131 heights (129 plus a one-sample border, for smooth lighting across edges), as 16-bit steps of `step`
  metres above `base`, stored as the difference from a prediction, low bytes then high bytes, deflated
- `m`: 129 x 129 ground materials in four planes, 0 to 15 each: rock, sand, bare earth, green cover, deflated
- `c`: a 512 x 512 WebP photo; level 0 tiles use a quarter of their parent's

Where a neighbour is missing at the same level, that edge already has the coarser level's heights, so nothing cracks.
Under the road the ground is pushed down 40 cm; the road mesh covers it and drapes 2 m onto the natural ground beside it.

### shore.bin

One byte `v` per cell: `metres = sign(v - 90) * ((v - 90) / 5)^2`, positive over water. Each row is stored as differences
from the cell to its left.
