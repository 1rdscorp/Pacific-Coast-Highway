# Credits and licenses

Everything in this project may be used commercially. This page lists every outside source, what it is used for and what
its license asks of you. A copy of it goes into every build of the game, so whoever gets the game gets the list too.

**You must keep one credit visible in the game:** "© OpenStreetMap contributors", with a link to
<https://www.openstreetmap.org/copyright>. It is on the start screen and the route map. Do not remove it.

## Map data

| Source | Used for | License |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Road line, bridges, building footprints, milepost and landmark positions, outlines of three islets | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Credit required. A changed copy of the map database (`road.bin`, `features.json`) must be shared under the same license; the game code and art need not be |
| [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program), 1 m lidar, project CA_AZ_FEMA_R9_Lidar_2017_D18 | Terrain, road height, banking and grades | Public domain. Credit: "U.S. Geological Survey" |
| [USGS lidar point cloud](https://registry.opendata.aws/usgs-lidar/), project CA_FEMA_Z4_B1_2018 | Rocks in the sea, which the terrain model lacks | Public domain. Credit: "U.S. Geological Survey" |
| USGS 3D Elevation Program, 1/3 arc-second | Distant hills | Public domain |
| [USDA NAIP](https://naip-usdaonline.hub.arcgis.com/) aerial photos, 2024, through the [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/naip) | Ground color, land cover, finding pullouts | Public domain. Credit: "USDA Farm Service Agency" |
| [NOAA NCEI](https://www.ncei.noaa.gov/) coastal elevation mosaic | Sea-floor depth offshore | Public domain |

## Surface textures

All are CC0 1.0 (no rights reserved, commercial use allowed, credit not required). Each was resized, had its large blotches
evened out and was repacked by `tools/textures/build.py`.

| File | Original | Author |
|---|---|---|
| `asphalt` | [Asphalt 02](https://polyhaven.com/a/asphalt_02), put together anew from the parts without cracks | Rob Tuytel, Poly Haven |
| `gravel` | [Ground 079 S](https://ambientcg.com/a/Ground079S) | ambientCG |
| `sand` | [Ground 054](https://ambientcg.com/a/Ground054) | ambientCG |
| `earth` | [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) | Rob Tuytel, Rico Cilliers, Poly Haven |
| `concrete` | [Concrete Wall 007](https://polyhaven.com/a/concrete_wall_007) | Dario Barresi, Rico Cilliers, Charlotte Baglioni, Poly Haven |
| `drygrass` | [Withered Grass](https://polyhaven.com/a/withered_grass) | Charlotte Baglioni, Poly Haven |
| `greengrass` | [Grass Ground](https://polyhaven.com/a/grass_ground) | Charlotte Baglioni, Poly Haven |
| `rock` | [Marble Cliff 05](https://polyhaven.com/a/marble_cliff_05) | Amal Kumar, Poly Haven |
| `blocks` | [Marble Cliff 06](https://polyhaven.com/a/marble_cliff_06) | Amal Kumar, Poly Haven |
| `crumble` | [Marble Cliff 02](https://polyhaven.com/a/marble_cliff_02) | Amal Kumar, Poly Haven |
| `cobbles` | [Ganges River Pebbles](https://polyhaven.com/a/ganges_river_pebbles) | Amal Kumar, Poly Haven |
| `relief` | Heights only, for the shape of rock faces: Marble Cliff 06, [Marble Cliff 03](https://polyhaven.com/a/marble_cliff_03) and Marble Cliff 02 | Amal Kumar, Poly Haven |
| `foam` | [Foam 001](https://ambientcg.com/a/Foam001), [Foam 002](https://ambientcg.com/a/Foam002) and [Foam 003](https://ambientcg.com/a/Foam003): foam on the sea, packed into one picture by `tools/textures/foam.py` | ambientCG |

The cracks in the asphalt (`cracks`) are drawn by a script made for this project, `tools/textures/cracks.py`.

License pages: [ambientCG](https://docs.ambientcg.com/license/), [Poly Haven](https://polyhaven.com/license).

## The sky

| File in `public/sky` | Original | License |
|---|---|---|
| `stars.bin` | [Henry Draper Catalogue](https://vizier.cfa.harvard.edu/ftp/cats/III/135A/ReadMe), A. J. Cannon and E. C. Pickering, Annals of Harvard College Observatory 91-99 (1918-1924); machine-readable version by the Astronomical Data Center, NASA (1989). Packed by `tools/sky/stars.py` | Public domain in the USA: published before 1931, its authors died in 1919 and 1941 |
| `moon.webp` | [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720), NASA's Scientific Visualization Studio, Ernie Wright. Turned into a round disc by `tools/sky/moon.py` | Public domain, a work of the US government. NASA asks for this credit and does not endorse the game |

The well-known newer star lists (Yale Bright Star Catalogue, Hipparcos, Gaia) are not used: their terms do not allow it in a game that is sold.
Clouds, the Milky Way and the colors of the sky are computed. The shape of the Milky Way follows measurements of the Pioneer 10 space probe
(G. N. Toller 1981, in C. Leinert and others 1998), and how bright day, dusk and moonlight are follows a table of the US Naval Observatory
(Circular 171). These are facts; nothing was copied from there.

## Models

The loose rocks in `public/models/rocks` have the shapes of six real ones, scanned by Kless Gyzen: [Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01)
from Poly Haven, CC0 1.0 (no rights reserved, commercial use allowed, credit not required). `tools/models/parts/rocks.mjs` thinned them out; the
pictures that came with them are not used.

The leaves, twigs and grass on the plants in `public/models/plants` are photographs of scanned plants from Poly Haven, all of them CC0 1.0 (no rights
reserved, commercial use allowed, credit not required). `tools/plants` photographed them, gave them the colors of the plants of this coast, and drew the
flowers and the fat leaves of the ice plant, for which there is no scan. The shapes of the plants were made for this project.

| Scan | Authors | Used for |
|---|---|---|
| [Searsia Burchellii](https://polyhaven.com/a/searsia_burchellii) | James Ray Cock, Jenelle van Heerden | Coyote brush |
| [Searsia Lucida](https://polyhaven.com/a/searsia_lucida) | James Ray Cock, Jenelle van Heerden | Coffeeberry, alder |
| [Wild Rooibos Bush](https://polyhaven.com/a/wild_rooibos_bush) | James Ray Cock, Jenelle van Heerden | Sagebrush, lizard tail, cypress, pine |
| [Othonna Cerarioides](https://polyhaven.com/a/othonna_cerarioides) | James Ray Cock, Jenelle van Heerden | Lupine, monkeyflower, weeds |
| [Grass Medium 01](https://polyhaven.com/a/grass_medium_01), [Grass Medium 02](https://polyhaven.com/a/grass_medium_02) | Rob Tuytel, Rico Cilliers | Grass |
| [Flower Gazania](https://polyhaven.com/a/flower_gazania) | James Ray Cock, Jenelle van Heerden | Leaves of weeds |
| [Flower Ursinia](https://polyhaven.com/a/flower_ursinia) | Jenelle van Heerden, Rico Cilliers | Leaves of poppies and daisies |

Every other GLB in `public/models`, with the steel and timber pictures inside them, is original work made for this project by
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

## Lamps and reflectors

How far headlights reach, how bright each lamp is, and how much light signs, tape, painted lines and road markers throw back follows US law (49 CFR
571.108), a test report on a sedan by the US National Highway Traffic Safety Administration (TRTR-647671, 2022), reports of the Texas A&M Transportation Institute
(0-1796-3, 0-5008-1 and 0-5008-2), figures of the Federal Highway Administration and of Caltrans for signs and markers, and data sheets of makers of reflecting
sheet. The flash of the Point Sur lighthouse is the one in the Light List of the US Coast Guard. These are facts; no file, drawing or picture from them is in the game.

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
lamps (`src/ui/lamps.ts`) were drawn for this game in the shapes usual on dashboards, and so were the signs for the weather
(`src/ui/WeatherPicker.ts`) and for the pace of the clock (`src/ui/TimePicker.ts`); no icon font or picture is used. The colors of
the sky in the band under the clock (`src/ui/skyColours.ts`) were read from pictures of the game itself.

## Font

[Overpass](https://github.com/RedHatOfficial/Overpass), copyright 2021 The Overpass Project Authors,
[SIL Open Font License 1.1](https://openfontlicense.org/), through the npm package `@fontsource/overpass`.

## Software in the game

| Package | License |
|---|---|
| [three.js](https://threejs.org/) 0.188 | MIT |
| [Rapier](https://rapier.rs/) 0.21 (`@dimforge/rapier3d-compat`) | Apache 2.0 |

Small parts of the game's own code are adapted from others:

| Part | From | License |
|---|---|---|
| Shadow slices, `src/world/atmosphere/SunShadows.ts` | three.js | MIT |
| Film curve, `src/render/film.ts` | AgX by Troy Sobotka, in the minimal version by Benjamin Wrensch | MIT |
| How random numbers are stirred, `src/core/dice.ts` | MurmurHash3 by Austin Appleby | Public domain |
| Random numbers in a row, `random` in `src/core/math.ts` | Mulberry32 by Tommy Ettinger | Public domain |

The rest was written for this game, much of it after methods and formulas that others have published:

| In the game | After |
|---|---|
| Colors of the sky | S. Hillaire (2020) |
| Clouds | A. Schneider (2015), M. Wrenninge (2013), and the noise of K. Perlin (2002) |
| Where sun and moon stand, and how bright the moon is | The solar calculator of the US weather service NOAA, after J. Spencer (1971); T. Saemundsson (1986); K. Krisciunas and B. Schaefer (1991) |
| When stars come out; the glow over towns at night | B. Schaefer (1990); M. Walker (1977) |
| The shine of distant water; waves that turn toward the shore | E. Bruneton and others (2010); J. Sethian (1996), J. Fenton and W. McKee (1990) |
| What a wet road mirrors | B. Karis (2013) |
| Dark hollows in rock that take on its color | J. Jimenez and others (2016) |
| Light that rough ground throws back to a lamp | M. Oren and S. Nayar (1994), in the short form by Y. Fujii |
| Glare around lamps | The International Commission on Illumination (CIE 146:2002), painted with the chain of smaller pictures by J. Jimenez (2014) |
| Lamps in fog | B. Sun and others (2005), C. Kulla and M. Fajardo (2012), with droplets after J. Jendersie and E. d'Eon (2023) |
| The smooth top of the fog bank | C. Sigg and M. Hadwiger (2005) |
| How many raindrops there are, how large and how fast; the wind that drives them up a windshield | J. Marshall and W. Palmer (1948), D. Atlas and others (1973); a [study of 2024](https://doi.org/10.3390/app14093763) |
| Smooth edges on Low | FXAA by Timothy Lottes (NVIDIA) |
| Fine grain that hides bands in the sky and steps in clouds, and lets plants fade away | J. Jimenez (2014) |
| Asphalt without a seam, `tools/textures/quilt.py` | A. Efros and W. Freeman (2001) |
| Random grain in the pictures on the car, the truck, the trailer, the buildings and the things beside the road (`tools/models`) | A one-line sine formula that has long gone round among programmers; who wrote it first is not known for certain |

Waves, kelp, rain, drops, splashes and spray are computed. The lace of the foam comes from the pictures named above.

The full license texts for the software and the font ship with the game in `public/THIRD_PARTY_LICENSES.txt`, and those for the map in
`public/maps/big-sur/LICENSE.txt`.

## Tools used to build it (not shipped with the game)

| Tool | Used for | License |
|---|---|---|
| Vite, Vitest | Building and testing | MIT |
| TypeScript, Playwright | Checking the code; playing the game in a hidden browser, and photographing the scans of plants | Apache 2.0 |
| glTF Transform, meshoptimizer | Writing models, thinning out the scanned rocks | MIT |
| Python with NumPy, SciPy, Rasterio | Map data and pictures | BSD |
| laspy with lazrs | Reading laser points | BSD, MIT |
| pyproj, Pillow | Map coordinates, pictures | MIT, MIT-CMU |
