# Adding a stretch of coast

The game reads `public/maps/index.json`, loads the section it is told to, and streams the terrain around the car. Adding
Monterey or San Simeon means building a new folder of map files and switching its entry from `planned` to `ready`.
Nearly everything that is special about a stretch of coast is in those files. What is not, such as the direction of the
swell, is listed under [What else goes by Big Sur](#6-what-else-goes-by-big-sur).

You only need this page to build map data. Playing the game needs none of it.

## 1. Set up once

Python 3.11 or newer, about 6 GB of free memory and 5 GB of disk for the downloads.

```bash
pip install -r tools/map/requirements.txt
```

## 2. Draft the settings

Give the helper an id, a name, and the latitude and longitude where the drive starts and ends. It asks the public
catalogs which lidar and photos exist and writes `tools/map/sections/<id>.json`.

```bash
python tools/map/new_section.py san-simeon "San Simeon" --from 35.7800,-121.3290 --to 35.6430,-121.1900 --direction south --subtitle "Ragged Point to San Simeon"
```

`--direction` is the way you travel from start to end: `south`, `north`, `east` or `west`. The ocean is on the right
when that is south or east.

## 3. Build it

```bash
python tools/map/build.py san-simeon
```

The steps are `fetch`, `route`, `features`, `terrain` and `validate`. Add a step name to run just that one. Downloads
are kept in `tools/map/.cache/`, so later runs take two to five minutes. `validate` compares the result with
OpenStreetMap, the lidar and the official mileposts, and stops with a message if something is off.

If you change the tool itself, `python -m unittest discover tests/map` tells in a few seconds whether the parts that need no downloads still work.

## 4. Fill in the local knowledge

Edit `tools/map/sections/<id>.json`, then run `features` and `terrain` again. If you have only changed `towns` or
`rock_kinds`, one quick step is enough: `python tools/map/build.py san-simeon about`. For `side_roads` alone it is the step `side_roads`.

| Setting | What it does |
|---|---|
| `landmarks` | Places offered on the start screen. `at` is the place, `start` is where the car is put down, both `[lat, lon]` |
| `bridge_names` | Names and style (`arch`, `arch-pylons`, `girder`) by OpenStreetMap way number |
| `speed_zones` | Posted limits in mph; each applies from its `from` point onwards |
| `signs` | Guide signs that cannot be worked out from the road shape |
| `towns` | Towns whose lights make the sky glow at night: `at` is their middle, `[lat, lon]`, and `people` is how many live there. The glow grows with the number of people and fades with distance. Without it the nights are as dark as far from any town |
| `rock_kinds` | What the rock beside the road is like, at up to 8 places: `pm` is the postmile, or `at` the place as `[lat, lon]`, and `blocks`, `slabs` and `crumble` are the shares of angular blocks, of large slabs between joints, and of rock that crumbles. Between two places one kind turns into the other. Without it the whole road has the same mixture |
| `side_roads` | Small roads where traffic turns off the highway and comes from: `pm` is the postmile, `side` is `l` or `r` as seen when driving the route, `length` is how many meters of it traffic uses. OpenStreetMap has their lines, and the tool moves each onto the level strip that the lidar survey shows there, because the lines miss the real road by up to 8 m. Where a car could not drive on, it ends the road and says so. Take those that can be seen in the photo as well, best with trees or a hill around them, and one near each end of the route: there the highway is closed, and everybody turns off |
| `byways` | Real roads that leave the highway and can be driven like it, for example up into the mountains. `ways` are their pieces by OpenStreetMap way number, in the order in which one drives from the highway on. `kind` is `paved`, `narrow` (paved, for one car) or `dirt`; `returns` says that it comes back to the highway, `from` that it leaves another one of these roads, `stops` how many meters before the end of its line it ends. `turn` makes a paved space to turn around at a dead end: `wide` and `long`, its middle so many meters `before` the end and `aside` to the right. A car needs about 16 by 20 m, which `tests/unit/turningSpaces.test.ts` checks by driving. The 1 m survey has to reach that far. The tool moves each onto the road bed that the survey shows, draws bends wider than 8.5 m in radius, keeps it below 17% and shapes the land to fit it. The list in `big-sur.json` explains the rest. Run `terrain` after a change |
| `light_station` | Only if there is a lighthouse: the first part of the names of its two models, for example `point-sur` for `point-sur-lighthouse` and `point-sur-station` in `public/models/models.json` |
| `naip.seam_latitudes` | Latitudes where the aerial photos change flight day and show a line across the hills |
| `point_cloud` | The laser survey in which rocks in the sea are looked for, see below. The helper fills it in |
| `sea_rocks` | Only for islets that no plane has measured: the height of their tops in meters, by OpenStreetMap way number |

Curve warnings, advisory speeds, speed limit reminders, bridge signs, pullouts, guardrails and postmiles are worked out
from the data. Chevrons and rockfall signs are not: add those under `signs`.

### Trails for 4x4s

Trails are not in OpenStreetMap, so they have a file of their own, `tools/map/sections/<id>.trails.json`. A section without that file has none. After a change of that file alone there is a quick step, which makes only the land
around the trails anew: `python tools/map/build.py san-simeon trails`. After anything else run `terrain`. For each trail the file has:

| Setting | What it does |
|---|---|
| `id`, `name`, `short` | `short` is for a small button |
| `level` | `easy`, `medium` or `difficult`: how wide, steep and crooked the trail may be. The numbers are at the top of `tools/map/pch_map/trails.py` |
| `line` | `[x, z]` on the map about every 10 m, from the middle of the road that it leaves. The tool draws a smooth line through the points. It does not look for a better way, but it draws bends wider that are tighter than 7.8 m in radius |
| `from` | The byway that it leaves, if that is not the highway |
| `returns` | It comes back to the highway at its end |
| `turn` | The space to turn around at a dead end, as for a byway |
| `places` | Wider spots, so many meters along the trail and so many meters `long`: `l` and `r` say how far they reach to both sides of the middle. With `level` they are hardly steeper than a parking lot. The first one is the trailhead |
| `fords` | Where a creek crosses: its id, the height of the `bed` above the sea, how `deep` the water is, how `long` the level part is, and how `steep` the ways in and out are |

The heights come from the lidar survey. The tool smooths them, keeps the trail below the steepest grade of its level, lets it lean with the slope as far as the level allows, and prints how much it had to cut into the land. Much more than
2.5 m looks like a road cut, not like a trail: then another line is better.

`creeks` in the same file are small rivers and rills, as lines downstream. The survey shows the surface of a river but not what is under it, and a rill is only a fold in the land. So each has a `width` and a `depth`, and `above`
says how far its water lies above the lowest ground of the survey. With `measured` the width is what the survey shows. Where a creek runs beside a trail, points of its line can have a third number, the height of the water above the sea: then the survey is not asked. The water never rises on its way down. Carry a creek on until nobody on the trail sees where it ends, and let it begin at the foot of a rock rather than at the top: a rill that comes down a cliff looks like a chute.

`overgrown` are old tracks in the aerial photo that a driver would take for the trail beside them. Each has a `line`, and is covered `wide` meters wide with the ground that lies `from` (`[x, z]` meters) away from it.

Ruts, rocks, ledges and signs are not made by the tool. They are in `public/maps/<id>/trails.json`, and what you change there shows when you reload the page: [MAP_FORMAT.md](MAP_FORMAT.md#trailsjson). Name that file in `index.json`:
`"trails": "san-simeon/trails.json"`. Checkpoints, start and finish are in `course.json`: [MODES.md](MODES.md).

### Rocks in the sea

The terrain of the USGS is flattened wherever its makers saw water, and most rocks off the shore were flattened with it. The tool
finds them again in the laser points that the terrain was made from: it looks at the sea within 350 m of the shore and 1,600 m of
the road, and whatever stands out of the water at the same height each time the plane came by is rock. What does not is a wave.
Rocks of less than 20 square meters or lower than 1.6 m are left out. For Big Sur that finds 501 rocks. The tallest stands 28 m out of the sea.

Islets that OpenStreetMap knows but the survey does not reach get a plain shape from their outline, and a rock of a few meters if
there is only a name. Guess their height from the photo and write it under `sea_rocks`.

Going through the laser points takes a while, so the tool keeps what it has found in its cache. It looks again by itself when you have
changed `point_cloud` or one of the numbers at the top of `tools/map/pch_map/searocks.py`. A change of `sea_rocks` takes only a moment.

The coarse terrain farther from the road has false land in the sea: where two surveys met at different tides there is a strip of 100 m,
miles long and less than 1.8 m high. So the tool takes land for sea if it stands by itself and nowhere rises above that.

## 5. Switch it on

In `public/maps/index.json` set the entry to `"status": "ready"` and add `"path": "san-simeon/section.json"`. The start
screen then lets you choose it. It also opens directly with `?map=san-simeon` at the end of the address.
Bridge models are built to fit their canyons, so run `npm run models` as well. And copy `LICENSE.txt` from `public/maps/big-sur` into the
new folder, with the new name in its first line: the credit for OpenStreetMap has to go along with the map.

Deliveries and lessons for the new section go into a file of their own, `course.json`, beside its `section.json`. Name it in the same entry: `"course": "san-simeon/course.json"`. Take that of Big Sur as a pattern: [MODES.md](MODES.md#change-them-or-add-your-own). Without them
the start screen offers only Free Drive.

## 6. What else goes by Big Sur

The tool tells the game where on earth the new section is, so the sun, the moon and the stars are right. A few other things are the same for all
sections and were chosen for Big Sur. For Monterey and San Simeon, which are close and much alike, they can stay as they are. For Malibu and Santa
Monica they need a look:

| What | Where |
|---|---|
| **Where the swell comes from:** the west-northwest, 292 degrees on the compass. All of it reaches a beach that faces west, but only a tenth a beach that faces south, as in Malibu and Santa Monica. They would have hardly any surf | `SWELL_FROM` at the top of `tools/map/pch_map/shoreline.py`; change it before you run `terrain`. The game needs the opposite direction (112) as `SWELL.towards` in `src/world/ocean/seaSettings.ts`. `WIND_WAVES.towards` beside it is for the short waves |
| Where water full of foam drifts to: southeast | `DRIFT_TO` at the top of `tools/map/pch_map/surf.py` |
| How high the fog reaches (135 m, so one drives out of it at Hurricane Point), the wind, and the date, June 4 | `src/config/conditions.ts` |
| The lamps of squid boats on the horizon at night | `BOATS` at the top of `src/world/ocean/SquidBoats.ts` |
| Which plants grow where, and their colors in June | `src/world/plants/habitats.ts` and `species.ts` |

Each of these is one number or list for the whole game, so a change for Malibu changes Big Sur as well. Before both can be in the game with a sea of
their own, the direction of the swell has to move into the settings of the section, as `towns` and `rock_kinds` have.

## What is still limited

- One road, two lanes. Most of Monterey to San Simeon fits. Malibu and Santa Monica have four or more lanes,
  a center turn lane and traffic signals, so the road builder and markings need a multi-lane profile first.
- The kinds of rock are looked up by how far south a place is. That works for a road that runs north and south. For Malibu, where it runs
  east and west, `src/world/terrain/rockKinds.ts` has to go by the way along the road instead.
- One section is loaded at a time. Driving from one into the next without a loading screen needs the neighboring
  section to use the same UTM zone (Monterey, Big Sur and San Simeon all use zone 10; Malibu and Santa Monica use 11).
- If USGS has no 1 m lidar for an area, download the 1/3 arc-second terrain from
  [The National Map](https://apps.nationalmap.gov/downloader/) and expect to smooth the road by hand.

## Data sources

| Data | Source | License |
|---|---|---|
| Road, bridges, pullouts, buildings, coastline | [OpenStreetMap](https://www.openstreetmap.org/copyright) | ODbL 1.0, credit required |
| Terrain near the road, 1 m | [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) | Public domain |
| Terrain far away, 1/3 arc-second | USGS 3DEP | Public domain |
| Rocks in the sea | [USGS laser points](https://registry.opendata.aws/usgs-lidar/) as Entwine Point Tiles | Public domain |
| Ground color, breaking waves | [USDA NAIP](https://naip-usdaonline.hub.arcgis.com/) | Public domain |
| Sea floor | [NOAA NCEI](https://www.ncei.noaa.gov/) | Public domain |
