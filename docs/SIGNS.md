# Road signs

**Faces** are SVG files in `public/signs`. Edit or replace any of them; `index.json` gives each one its real size in
millimetres and its outline (`rect`, `diamond` or `shield`). Mileposts, street names, park names and distance signs carry text
that changes along the road, so the game draws those itself (`src/world/signs/faces.ts`).

**Posts and panels** are GLB models in `public/models/signs`.

**Where they stand** is in `tools/map/sections/big-sur.json` under `signs`, by milepost and direction. Of the 63 entries, 43 are
signs seen on the real road in street-level photos from 2016 to 2020. The ones marked `"added": true` are not from the survey:
they fill gaps such as park names and direction markers. Where a photo showed a speed plate but not its number, the game works
it out from the sharpness and banking of the bend.

The map builder adds the rest by rule: bridge name plates and striped markers at bridge ends, mileposts, speed limits,
turnout signs, and warnings for slow bends the survey has no sign for.

The 45 mph limit between mileposts 58.2 and 63.3 dates from April 2026. Caltrans announced it as 5.1 miles from south of
Coast Road to north of Garrapata Creek Bridge without giving mileposts, so its exact ends are an estimate.
