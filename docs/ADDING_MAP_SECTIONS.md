# Adding a stretch of coast

The game never mentions Big Sur by name. It reads `public/maps/index.json`, loads the section it is told to, and
streams the terrain around the car. Adding Monterey or San Simeon means building a new folder of map files and
switching its entry from `planned` to `ready`.

You only need this page to build map data. Playing the game needs none of it.

## 1. Set up once

Python 3.11 or newer, about 6 GB of free memory and 5 GB of disk for the downloads.

```bash
pip install -r tools/map/requirements.txt
```

## 2. Draft the settings

Give the helper an id, a name, and the latitude and longitude where the drive starts and ends. It asks the public
catalogues which lidar and photos exist and writes `tools/map/sections/<id>.json`.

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

## 4. Fill in the local knowledge

Edit `tools/map/sections/<id>.json`, then run `features` and `terrain` again:

| Setting | What it does |
|---|---|
| `landmarks` | Places offered on the start screen. `at` is the place, `start` is where the car is put down, both `[lat, lon]` |
| `bridge_names` | Names and style (`arch`, `arch-pylons`, `girder`) by OpenStreetMap way number |
| `speed_zones` | Posted limits in mph; each applies from its `from` point onwards |
| `signs` | Guide signs that cannot be worked out from the road shape |
| `light_station` | Only if there is a lighthouse: the first part of the names of its two models, for example `point-sur` for `point-sur-lighthouse` and `point-sur-station` in `public/models/models.json` |
| `naip.seam_latitudes` | Latitudes where the aerial photos change flight day and show a line across the hills |

Curve warnings, advisory speeds, speed limit reminders, bridge signs, pullouts, guardrails and postmiles are worked out
from the data. Chevrons and rockfall signs are not: add those under `signs`.

## 5. Switch it on

In `public/maps/index.json` set the entry to `"status": "ready"` and add `"path": "san-simeon/section.json"`. The start
screen then lets you choose it. It also opens directly with `?map=san-simeon` at the end of the address.
Bridge models are built to fit their canyons, so run `npm run models` as well.

## What is still limited

- One road, two lanes. Most of Monterey to San Simeon fits. Malibu and Santa Monica have four or more lanes,
  a centre turn lane and traffic signals, so the road builder and markings need a multi-lane profile first.
- One section is loaded at a time. Driving from one into the next without a loading screen needs the neighbouring
  section to use the same UTM zone (Monterey, Big Sur and San Simeon all use zone 10; Malibu and Santa Monica use 11).
- If USGS has no 1 m lidar for an area, download the 1/3 arc-second terrain from
  [The National Map](https://apps.nationalmap.gov/downloader/) and expect to smooth the road by hand.

## Data sources

| Data | Source | Licence |
|---|---|---|
| Road, bridges, pullouts, buildings, coastline | [OpenStreetMap](https://www.openstreetmap.org/copyright) | ODbL 1.0, credit required |
| Terrain near the road, 1 m | [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) | Public domain |
| Terrain far away, 1/3 arc-second | USGS 3DEP | Public domain |
| Ground colour | [USDA NAIP](https://naip-usdaonline.hub.arcgis.com/) | Public domain |
| Sea floor | [NOAA NCEI](https://www.ncei.noaa.gov/) | Public domain |
