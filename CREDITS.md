# Credits and licenses

Everything in this project may be used commercially. This page lists every outside source, what it is used for and what
its license asks of you.

**You must keep one credit visible in the game:** "© OpenStreetMap contributors", with a link to
<https://www.openstreetmap.org/copyright>. It is on the start screen and the route map. Do not remove it.

## Map data

| Source | Used for | License |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Road line, bridges, building footprints, milepost and landmark positions | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Credit required. A changed copy of the map database (`road.bin`, `features.json`) must be shared under the same license; the game code and art need not be |
| [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program), 1 m lidar, project CA_AZ_FEMA_R9_Lidar_2017_D18 | Terrain, road height, banking and grades | Public domain. Credit: "U.S. Geological Survey" |
| USGS 3D Elevation Program, 1/3 arc-second | Distant hills | Public domain |
| [USDA NAIP](https://naip-usdaonline.hub.arcgis.com/) aerial photos, 2024, through the [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/naip) | Ground color, land cover, finding pullouts | Public domain. Credit: "USDA Farm Service Agency" |
| [NOAA NCEI](https://www.ncei.noaa.gov/) coastal elevation mosaic | Sea-floor depth offshore | Public domain |

## Surface textures

All are CC0 1.0 (no rights reserved, commercial use allowed, credit not required). Each was resized, had its large blotches
evened out and was repacked by `tools/textures/build.py`.

| File | Original | Author |
|---|---|---|
| `asphalt` | [Asphalt 023 L](https://ambientcg.com/a/Asphalt023L) | ambientCG |
| `gravel` | [Ground 079 S](https://ambientcg.com/a/Ground079S) | ambientCG |
| `sand` | [Ground 054](https://ambientcg.com/a/Ground054) | ambientCG |
| `earth` | [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) | Rob Tuytel, Rico Cilliers, Poly Haven |
| `concrete` | [Concrete Wall 007](https://polyhaven.com/a/concrete_wall_007) | Dario Barresi, Rico Cilliers, Charlotte Baglioni, Poly Haven |
| `drygrass` | [Withered Grass](https://polyhaven.com/a/withered_grass) | Charlotte Baglioni, Poly Haven |
| `greengrass` | [Grass Ground](https://polyhaven.com/a/grass_ground) | Charlotte Baglioni, Poly Haven |
| `rock` | [Marble Cliff 05](https://polyhaven.com/a/marble_cliff_05) | Amal Kumar, Poly Haven |

License pages: [ambientCG](https://docs.ambientcg.com/license/), [Poly Haven](https://polyhaven.com/license).

## Models

Every GLB in `public/models`, with the leaf, steel and timber pictures inside them, is original work made for this project by
the scripts in `tools/models`. No real vehicle brands, logos or names are used: the shapes of the sedan, the tractor and the trailer,
their brand and model names and their license plates are invented. The lettering on all of them, and on the ROAD CLOSED signs, is drawn
from the Overpass font (see below). The positions and footprints of the Point Sur light station buildings, and of all houses, come from
OpenStreetMap (ODbL, see above).

## The car

Its weight, springs, tires, engine and gears are facts and measurements looked up in the reports, papers and road tests listed in
[docs/CAR.md](docs/CAR.md#where-the-numbers-come-from), most of them published by US government agencies. No files, texts or
pictures from them are in the game. Its brand and model name are invented: they were compared with long lists of real makes and
models, which is not a trademark search.

## The tractor

Its measurements are facts: widths, heights and places of parts from the body builder manuals of several truck makers, from data
sheets of fifth wheels, tires and wheels, and from a laser scan that the US Environmental Protection Agency published
([tractor-trailer geometries](https://www.epa.gov/verified-diesel-tech/tractor-trailer-geometries-computational-fluid-dynamics)).
Lamps and reflecting tape are where US law (49 CFR 571.108) wants them. No file, drawing or picture from these sources is in the
game; the shape, with its grille and its lamps, was drawn for this project. Like that of the car, its brand and model name are
invented and were compared with lists of real ones, which is not a trademark search.

## The trailer

Its measurements are facts taken from makers' data sheets and drawings of 53 ft vans and measured in a laser scan that the US
Environmental Protection Agency published
([tractor-trailer geometries](https://www.epa.gov/verified-diesel-tech/tractor-trailer-geometries-computational-fluid-dynamics)).
Lamps and reflecting tape are where US law (49 CFR 571.108, 571.223 and 571.224) wants them. No file, drawing or picture from these
sources is in the game. The paint is invented and carries no name; so is the license plate.

## The cabins

Where the eyes, seats, steering wheels, gauges and mirrors are follows measurements from crash test reports of the US National Highway Traffic
Safety Administration, from studies by the University of Michigan Transportation Research Institute and the Federal Highway
Administration, and from US law (49 CFR 571.101, 571.111 and 571.121 on gauges, warning lamps, mirrors and air brakes). What a gauge reads in normal
driving was looked up in makers' manuals. These are facts; no file, drawing or picture from them is in the game. Dashboards, seats, symbols, grain and
stitching were drawn for this project by the scripts in `tools/models`, and the lettering is the Overpass font. The warning lamps have the shapes that
drivers know from any dashboard and were drawn for this project.

## Gamepads and steering wheels

`src/config/wheels.ts` lists which part of a steering wheel does what. These are facts, collected from the source code of drivers and browsers and
from readings that owners have published; every source is named at the top of that file, and no code from them is in the game. The names of makers and
models are there only so that the game can recognize what you have plugged in and call it by its name. They belong to their owners, who have nothing to do
with this game. The drawings of a gamepad, its buttons and a steering wheel were made for this project.

## Road signs

The faces in `public/signs` follow the California MUTCD 2026 and Caltrans' sign specifications. The manual states: "Traffic
control device design or application provisions contained in this Manual shall be in the public domain." Symbols come from its
figures; the rest is drawn to the published dimensions. Caltrans' own logo and the Interstate shield, which are protected, are
not used.

Which signs stand where was noted by looking at street-level photos on [KartaView](https://kartaview.org/) (CC BY-SA 4.0).
No photo, or part of one, is included.

## Bridges

Shapes and dimensions were measured in USGS lidar point clouds (project CA_FEMA_Z4_B1_2018, public domain) and taken from
published figures listed in [docs/BRIDGES.md](docs/BRIDGES.md). No drawings or photos are included.

## Interface

The Highway 1 shield is drawn from Caltrans' published dimensions (public domain sign design). The skyline on the loading
screen and the relief on the route map are computed from the USGS elevation data listed above. The symbols of the warning
lamps (`src/ui/lamps.ts`) were drawn for this game in the shapes usual on dashboards; no icon font or picture is used.

## Font

[Overpass](https://github.com/RedHatOfficial/Overpass), copyright 2021 The Overpass Project Authors,
[SIL Open Font License 1.1](https://openfontlicense.org/), through the npm package `@fontsource/overpass`.

## Software in the game

| Package | License |
|---|---|
| [three.js](https://threejs.org/) 0.188 | MIT |
| [Rapier](https://rapier.rs/) 0.21 (`@dimforge/rapier3d-compat`) | Apache 2.0 |

Small parts of the game's own code are adapted from others: the shadow slices in `SunShadows.ts` from three.js (MIT), and the
film curve in `FinalPass.ts` from AgX by Troy Sobotka in the minimal version by Benjamin Wrensch (MIT). Other parts were
written for this game after published methods: the sky after S. Hillaire (2020), the shine of distant water after E. Bruneton
and others (2010), edge smoothing on Low after FXAA by Timothy Lottes (NVIDIA), and the fine grain that hides bands in the sky
after J. Jimenez (2014). Waves, foam, kelp and sky are computed; no pictures are used.

The full license texts for the software and font ship with the game in `public/THIRD_PARTY_LICENSES.txt`.

## Tools used to build it (not shipped with the game)

Vite, Vitest, TypeScript, glTF Transform (MIT or Apache 2.0); Python with NumPy, SciPy, Rasterio, pyproj and Pillow (BSD, MIT
and MIT-CMU).
