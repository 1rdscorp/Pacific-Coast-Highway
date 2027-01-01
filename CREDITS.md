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
the scripts in `tools/models`. No real vehicle brands, logos or names are used, as far as we know: the shapes of the sedan, the supercar, the two 4x4s, the tractor, the trailer and the 17
vehicles of the traffic, their makers, names, badges and license plates are invented. What was looked up to make sure of that, and what was not, is told in
[docs/notes/names.md](docs/notes/names.md): **no trademark register was searched, and that is still to be done before the game is sold.** The lettering on
all of them, and on the ROAD CLOSED signs, is drawn from the Overpass font (see below). The positions and footprints of the Point Sur light station buildings, and of all houses, come from
OpenStreetMap (ODbL, see above).

## The car

Its weight, springs, tires, engine and gears are facts and measurements looked up in the reports, papers and road tests listed in
[docs/CAR.md](docs/CAR.md#where-the-numbers-come-from), most of them published by US government agencies. No files, texts or
pictures from them are in the game. Its brand and model name are invented, see [Models](#models).

## The tractor

Its measurements are facts: widths, heights and places of parts from the body builder manuals of several truck makers, from data
sheets of fifth wheels, tires and wheels, and from a laser scan that the US Environmental Protection Agency published
([tractor-trailer geometries](https://www.epa.gov/verified-diesel-tech/tractor-trailer-geometries-computational-fluid-dynamics)).
Lamps and reflecting tape are where US law (49 CFR 571.108) wants them. No file, drawing or picture from these sources is in the
game; the shape, with its grille and its lamps, was drawn for this project. Its brand and model name are invented, see [Models](#models).

## The trailer

Its measurements are facts taken from makers' data sheets and drawings of 53 ft vans and measured in a laser scan that the US
Environmental Protection Agency published
([tractor-trailer geometries](https://www.epa.gov/verified-diesel-tech/tractor-trailer-geometries-computational-fluid-dynamics)).
Lamps and reflecting tape are where US law (49 CFR 571.108, 571.223 and 571.224) wants them. No file, drawing or picture from these
sources is in the game. The paint is invented and carries no name; so is the license plate.

## The traffic

How long, wide, high and heavy each kind of vehicle is follows the published measurements of several real ones of that kind, and the shares of the colors are statistics of Axalta and iSeeCars about cars on
American roads. How many vehicles there are was counted by Caltrans, and how people drive follows studies that are listed in [docs/notes/traffic.md](docs/notes/traffic.md). These are facts; no file, drawing or
picture from these sources is in the game. The shapes, the people in the vehicles, the badges of the invented makers and the lettering (COAST TOURS, FRESH FISH, KEEP BACK 200 FEET) were made for this project by the
scripts in `tools/models/traffic`. The tractor of the semi trucks is thinned out from the one that you drive.

## The cabins

Where the eyes, seats, steering wheels, gauges and mirrors are follows measurements from crash test reports of the US National Highway Traffic
Safety Administration, from studies by the University of Michigan Transportation Research Institute and the Federal Highway
Administration, and from US law (49 CFR 571.101, 571.111 and 571.121 on gauges, warning lamps, mirrors and air brakes). What a gauge reads in normal
driving was looked up in makers' manuals. These are facts; no file, drawing or picture from them is in the game. Dashboards, seats, symbols, grain and
stitching were drawn for this project by the scripts in `tools/models`, and the lettering is the Overpass font. The warning lamps have the shapes that
drivers know from any dashboard and were drawn for this project.

## The Windows version

The window around the game is [Electron](https://www.electronjs.org/), MIT license, with Chromium and the libraries that belong to it: their licenses are installed beside the game, in `LICENSE.electron.txt` and
`LICENSES.chromium.html`. The installer is made with [NSIS](https://nsis.sourceforge.io/) (zlib/libpng license; its LZMA part under the Common Public License with an exception for installers). The program for the
motor of the steering wheel was written for this project; it talks to the DirectInput that is part of Windows, and parts of the runtime library of [mingw-w64](https://www.mingw-w64.org/) (free licenses, public domain for the
most part) and of GCC (GPL with the runtime library exception) are built into it.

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

## Sounds

The files in `public/sounds` are cut out of the recordings below by `tools/sounds/build.py`. All of them are CC0 1.0 (no rights reserved, commercial use allowed, credit not required) or in the public domain, and
that was read on the page of every single one. Some titles name real makes, because that is what the authors called their files: those names are on this page only, and nowhere in the game.

The recordings of the USC School of Cinematic Arts are film sound effects of the last century, which the university was given and which Craig Smith digitized and released as CC0. Who recorded them first is not
known, and [one writer in the forum of freesound.org](https://freesound.org/forum/legal-help-and-attribution-questions/44638/) has called this license "not 100% clear". The risk seems small, but that is for you to
decide before you sell the game. Whoever wants to be quite safe replaces the eight files that are made from them: `lever-truck`, `crash-light-1`, `crash-light-2`, `crash-middle-1`, `crash-middle-2`,
`crash-heavy-1`, `crash-heavy-2` and `scrape`. [docs/SOUNDS.md](docs/SOUNDS.md) tells how. Those of the US National Park Service are works of the United States government.

Copies from freesound.org are the previews that the site offers to everybody. The originals there are lossless and need a free account.

| Recording | By | License | Our copy | Used for |
|---|---|---|---|---|
| [Chrysler LHS tire squeal 04 (04-25-2009).wav](https://freesound.org/people/audible-edge/sounds/71739/) | audible-edge | CC0 1.0 | `tire-squeal-long.ogg` | `tire-squeal` |
| [screeching tyres / tires](https://freesound.org/people/johnnydekk/sounds/614627/) | johnnydekk | CC0 1.0 | `tire-screeches-made.ogg` | `tire-skid` |
| [Car rolling on asphalt .wav](https://freesound.org/people/orlandorizo/sounds/591079/) | orlandorizo | CC0 1.0 | `road-inside-small-car.ogg` | `road-inside`, `bump-1`, `bump-2` |
| [Car driving on gravel dirt road, close recording from outside with slight motor and muffled wind](https://freesound.org/people/felix.blume/sounds/685230/) | felix.blume | CC0 1.0 | `gravel-outside-wheel.ogg` | `gravel` |
| [desert gale-force wind on window.wav](https://freesound.org/people/bruno.auzet/sounds/527431/) | bruno.auzet | CC0 1.0 | `wind-howl-window.ogg` | `wind-howl` |
| [Car Turn Signal Blinker Left and Right.wav](https://freesound.org/people/ProductionNow/sounds/195994/) | ProductionNow | CC0 1.0 | `turn-signal.ogg` | `signal-on`, `signal-off`, `signal-lever` |
| [oceanwaves-10.wav](https://freesound.org/people/Rmutt/sounds/156598/) | Rmutt | CC0 1.0 | `surf-swell-point-reyes.ogg` | `surf-swell` |
| [Ocean waves crushing on the chilean shore.](https://freesound.org/people/felix.blume/sounds/155641/) | felix.blume | CC0 1.0 | `surf-rocks-atacama.ogg` | `surf-rocks` |
| [Waves Crashing Against Wall/Breakwater.wav](https://freesound.org/people/Ali_6868/sounds/384359/) | Ali_6868 | CC0 1.0 | `surf-breakwater-close.ogg` | `surf-hit-1`, `surf-hit-2` |
| [Rain from inside car](https://freesound.org/people/jankooiker/sounds/237941/) | jankooiker | CC0 1.0 | `rain-inside-car.ogg` | `rain-car` |
| [rain heavy on truck semi trailer metal roof recorded from inside resonant loud.flac](https://freesound.org/people/kyles/sounds/454124/) | kyles | CC0 1.0 | `rain-truck-roof.ogg` | `rain-truck` |
| [Car Windshield Wipers](https://freesound.org/people/kev_durr/sounds/349188/) | kev_durr | CC0 1.0 | `wipers.wav` | `wiper-1`, `wiper-2` |
| [trucksequence.wav](https://freesound.org/people/beroland1/sounds/167428/) | beroland1 | CC0 1.0 | `truck-sequence.ogg` | `air-burst-1`, `air-burst-2`, `air-hiss` |
| [tractor connecting to trailer with air brk.WAV](https://freesound.org/people/goose278/sounds/165167/) | goose278 | CC0 1.0 | `tractor-couples-trailer.wav` | `coupling-latch`, `coupling-air` |
| [Column Gear Select Down (mono).wav](https://freesound.org/people/E-Audio/sounds/118242/) | E-Audio | CC0 1.0 | `shift-lever-column-down.wav` | `lever-car-1` |
| [Column Gear Select Up (mono).wav](https://freesound.org/people/E-Audio/sounds/118243/) | E-Audio | CC0 1.0 | `shift-lever-column-up.wav` | `lever-car-2` |
| [VEHMisc Car gear shift lever CS USC](https://archive.org/details/SSE_Library_VEHICLES) | USC School of Cinematic Arts | CC0 1.0 | `shift-lever-floor.flac` | `lever-truck` |
| [DESTRCrsh Various side swipes and metallic crashes; CS USC](https://archive.org/details/SSE_Library_DESTRUCTION) | USC School of Cinematic Arts | CC0 1.0 | `crash-side-swipes.flac` | `crash-light-1`, `crash-light-2`, `crash-middle-1`, `scrape` |
| [METLImpt Car Crashes; four versions CS USC](https://archive.org/details/SSE_Library_METAL) | USC School of Cinematic Arts | CC0 1.0 | `crash-four.flac` | `crash-middle-2`, `crash-heavy-2` |
| [DESTRCrsh Big heavy car crash CS USC](https://archive.org/details/SSE_Library_DESTRUCTION) | USC School of Cinematic Arts | CC0 1.0 | `crash-heavy.flac` | `crash-heavy-1` |
| [Sound Gallery: western-gull](https://www.nps.gov/subjects/sound/sounds-western-gull.htm) | National Park Service | Public domain | `gull-western.mp3` | `gull-1`, `gull-2` |
| [Sound Gallery: white-crowned-sparrow](https://www.nps.gov/subjects/sound/sounds-white-crowned-sparrow.htm) | National Park Service | Public domain | `sparrow-white-crowned.mp3` | `sparrow` |
| [Sea lions screaming on a rock in the Pacific Ocean (Chile)](https://freesound.org/people/felix.blume/sounds/146750/) | felix.blume | CC0 1.0 | `sea-lions-on-rock.ogg` | `sea-lions` |
| [WATRFlow_small stream babbling CU_Funky Audio_FASS.wav](https://freesound.org/people/Funky_Audio/sounds/703167/) | Funky_Audio | CC0 1.0 | `creek-small-close.ogg` | `creek-calm` |
| [MediumRapidsWithSoftWaterGurgling.wav](https://freesound.org/people/lohmann333/sounds/432797/) | lohmann333 | CC0 1.0 | `creek-rapids-gurgling.ogg` | `creek-fast` |
| [Wading in a shallow river](https://freesound.org/people/macdaddyno1/sounds/321594/) | macdaddyno1 | CC0 1.0 | `wading-shallow-river.ogg` | `tires-wading` |
| [Water Splashes](https://freesound.org/people/Phil25/sounds/207371/) | Phil25 | CC0 1.0 | `splashes-single.ogg` | `splash-1` |
| [Water Puddle Splash](https://freesound.org/people/cookies%2Bpolicy/sounds/563021/) | cookies+policy | CC0 1.0 | `splash-puddle-wheel.ogg` | `splash-2` |
| [Gravel Footsteps 1](https://freesound.org/people/simonjeffery13/sounds/750797/) | simonjeffery13 | CC0 1.0 | `gravel-footsteps.ogg` | `gravel-crunch` |
| [Stones Falling](https://freesound.org/people/iwanPlays/sounds/567251/) | iwanPlays | CC0 1.0 | `stones-falling.ogg` | `stones-roll` |
| [Falling and rolling stones.wav](https://freesound.org/people/Tumbleweed3288/sounds/381547/) | Tumbleweed3288 | CC0 1.0 | `stones-rolling.ogg` | `stone-1`, `stone-2`, `stone-3` |
| [kettlebell on concrete rock stone metal drag impact.wav](https://freesound.org/people/rsellick/sounds/545544/) | rsellick | CC0 1.0 | `iron-on-concrete-1.ogg` | `rock-hit-1`, `scrape-rock` |
| [kettlebell concrete drag metal rock stone earth.wav](https://freesound.org/people/rsellick/sounds/545562/) | rsellick | CC0 1.0 | `iron-on-concrete-2.ogg` | `rock-hit-2` |
| [Car_Suspension_Creak.aif](https://freesound.org/people/nmscher/sounds/86234/) | nmscher | CC0 1.0 | `suspension-creaks.ogg` | `creak-1`, `creak-2` |
| [SFX Electric ACtuator Under Load 1.mp3](https://freesound.org/people/mpuffenbarger/sounds/683806/) | mpuffenbarger | CC0 1.0 | `trailer-jack-under-load.ogg` | `winch-motor` |
| [Carabiner Attach to Harness](https://freesound.org/people/Kinoton/sounds/399926/) | Kinoton | CC0 1.0 | `carabiner.ogg` | `winch-hook` |
| [Air compressor powering ON and OFF](https://freesound.org/people/Flares.fr/sounds/524263/) | Flares.fr | CC0 1.0 | `air-compressor-garage.ogg` | `air-compressor` |

All other sounds are made for this project: engines, the noise of tires, wind, rain on the road and the distant roar of the sea, horns, crickets, the buzzer, the rumble strip, the knock of a tire on a joint,
the ring of a guardrail, rubber that grabs on rock, the whine of the low range, the air that leaves a tire and the valves of hill descent control are worked out by the code in `src/sound`. How loud things are, how tires and wind grow with the speed, what a cabin keeps out and how a vehicle that passes sounds follows published
measurements, above all the Traffic Noise Model 3.0 of the Federal Highway Administration, measurements of 23 cars by the National Bureau of Standards, and reports of the Federal Motor Carrier Safety
Administration on truck cabs. The overtones of the horns, the chirp of the cricket and the notes of a V6 engine were measured on free recordings that are not in the game. These are facts; no file from them is in the game.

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
| How drivers keep their distance; how fast they take a bend | M. Treiber, A. Kesting and D. Helbing (2010 and 2014); J. Bonneson and others (2007) |
| How loud a sound is to the ear | ITU-R BS.1770, a standard of the International Telecommunication Union |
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
| resedit | The name and the picture of the Windows program | MIT |
| mingw-w64, NSIS | Making the Windows program and its installer | see [The Windows version](#the-windows-version) |
| Python with NumPy, SciPy, Rasterio | Map data, pictures and sounds | BSD |
| FFmpeg with LAME | Reading recordings, writing MP3 files | LGPL |
| laspy with lazrs | Reading laser points | BSD, MIT |
| pyproj, Pillow | Map coordinates, pictures | MIT, MIT-CMU |
