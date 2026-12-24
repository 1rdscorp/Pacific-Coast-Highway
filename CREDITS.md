# Credits and licences

Everything in this project may be used commercially. This page lists every outside source, what it is used for and what
its licence asks of you.

**You must keep one credit visible in the game:** "© OpenStreetMap contributors", with a link to
<https://www.openstreetmap.org/copyright>. It is on the start screen and the route map. Do not remove it.

## Map data

| Source | Used for | Licence |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Road line, bridges, building footprints, milepost and landmark positions | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Credit required. A changed copy of the map database (`road.bin`, `features.json`) must be shared under the same licence; the game code and art need not be |
| [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program), 1 m lidar, project CA_AZ_FEMA_R9_Lidar_2017_D18 | Terrain, road height, banking and grades | Public domain. Credit: "U.S. Geological Survey" |
| USGS 3D Elevation Program, 1/3 arc-second | Distant hills | Public domain |
| [USDA NAIP](https://naip-usdaonline.hub.arcgis.com/) aerial photos, 2024, through the [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/naip) | Ground colour, land cover, finding pullouts | Public domain. Credit: "USDA Farm Service Agency" |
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

Licence pages: [ambientCG](https://docs.ambientcg.com/license/), [Poly Haven](https://polyhaven.com/license).

## Models

Every GLB in `public/models`, with the leaf, steel and timber pictures inside them, is original work made for this project by
the scripts in `tools/models`. No real vehicle brands,
logos or names are used. The lettering on the ROAD CLOSED signs is drawn from the Overpass font (see below). The positions and
footprints of the Point Sur light station buildings, and of all houses, come from OpenStreetMap (ODbL, see above).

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
screen and the relief on the route map are computed from the USGS elevation data listed above.

## Font

[Overpass](https://github.com/RedHatOfficial/Overpass), copyright 2021 The Overpass Project Authors,
[SIL Open Font License 1.1](https://openfontlicense.org/), through the npm package `@fontsource/overpass`.

## Software in the game

| Package | Licence |
|---|---|
| [three.js](https://threejs.org/) 0.188 | MIT |
| [Rapier](https://rapier.rs/) 0.21 (`@dimforge/rapier3d-compat`) | Apache 2.0 |

Small parts of the game's own code are adapted from others: the shadow slices in `SunShadows.ts` from three.js (MIT), and the
film curve in `FinalPass.ts` from AgX by Troy Sobotka in the minimal version by Benjamin Wrensch (MIT). Other parts were
written for this game after published methods: the sky after S. Hillaire (2020), the shine of distant water after E. Bruneton
and others (2010), edge smoothing on Low after FXAA by Timothy Lottes (NVIDIA), and the fine grain that hides bands in the sky
after J. Jimenez (2014). Waves, foam, kelp and sky are computed; no pictures are used.

The full licence texts for the software and font ship with the game in `public/THIRD_PARTY_LICENSES.txt`.

## Tools used to build it (not shipped with the game)

Vite, Vitest, TypeScript, glTF Transform (MIT or Apache 2.0); Python with NumPy, SciPy, Rasterio, pyproj and Pillow (BSD, MIT
and MIT-CMU).
