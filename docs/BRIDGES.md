# The bridges

All five are real and stand where they really stand. Their positions, heights, curves and banking were measured in the
USGS lidar point clouds; `tools/map/sections/big-sur.decks.json` holds the surveyed deck lines and
`tools/models/bridges/specs.json` the shapes. The models are still simple placeholders you can replace.

| Bridge | Built | Length | Main span | Height | Type |
|---|---|---|---|---|---|
| Granite Canyon | 1932 | 87.8 m | 38.7 m | 31 m | Concrete arch |
| Garrapata Creek | 1931 | 87.0 m | 45.9 m | 26 m | Concrete arch |
| Rocky Creek | 1932 | 151.5 m | 72.8 m | 43 m | Concrete arch |
| Bixby Creek | 1932 | 217.6 m | 100.6 m | 79 m | Concrete arch with pylons |
| Little Sur River | 1953 | 80.8 m | 19.8 m | 7 m | Concrete girders on a curve |

Lengths and spans are from the federal National Bridge Inventory; heights are measured from the road to the ground in the
lidar. Bixby's span is quoted anywhere from 320 to 360 ft: 330 ft is the inventory figure and matches the lidar, the others
measure to different faces of the pylons.

Bixby's pylons end only 0.3 m above the railing. Each has a small alcove on either side of the road, with a floor level with
the curb and a solid wall on three sides. The railings of all four arch bridges finish in solid curved end blocks.

In your own model, an instanced mesh is drawn up to 420 m away. If the model also has an object called `railing_distant`, a plain
band where the railing's openings are, the game shows that band instead of the instances beyond 420 m (55 m on Low, where such
thin openings would twinkle).

What is assumed rather than measured: rib width at Granite Canyon, the pier positions and girder count at Little Sur River,
the length of the end blocks, and small details such as cross struts.

Sources: [National Bridge Inventory](https://www.fhwa.dot.gov/bridge/nbi.cfm);
[LLNL report UCRL-ID-134419](https://www.osti.gov/servlets/purl/9869), which reproduces the Bixby drawings;
[Caltrans Garrapata rail replacement report](https://dot.ca.gov/caltrans-near-me/district-5/district-5-current-projects/big-sur-bridge-rail-replacements)
for the railing dimensions; USGS lidar project CA_FEMA_Z4_B1_2018 (public domain). Only dimensions were used, no photos or
drawings.
