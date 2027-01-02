# Road signs

**Faces** are SVG files in `public/signs`. Edit or replace any of them; `index.json` gives each one its real size in
millimeters and its outline (`rect`, `diamond` or `shield`). Mileposts, street names, park names and distance signs carry text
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

## The signs of the trails

Trails are for 4x4s only, and say so. Their signs are drawn in `src/world/trails/trailFaces.ts`, and where they stand is written by hand in the map: `trails.json` has the guide signs (`turnoffs`), the arrows at the mouth (`corners`) and the board
(`board`), and START, FINISH and the checkpoints go by `from`, `to` and `checkpoints` of the same trail in `course.json`.

| Sign | What it looks like |
|---|---|
| Guide signs on the highway and the Old Coast Road | White on brown, as for parks: the name, an arrow, the symbol for how difficult it is, and below it 4x4 ONLY |
| An arrow at each corner of the mouth, for those who come from there | White on brown: the symbol and the arrow, nothing to read |
| The board, between the place where one lets air out of the tires and START | Painted planks on two posts: name, symbol, EASY, MEDIUM or DIFFICULT, miles, the `blurb` of the trail, and what it takes |
| START and FINISH | A brown plate on either side of the trail. The clock starts and stops between them |
| Checkpoints | Two slim posts of plastic with the number, the symbol and a yellow band |
| Posts for the winch | Logs with a yellow band: see [OFFROAD.md](OFFROAD.md#the-winch) |

The symbols are those of American trailheads: a green circle, a blue square and a black diamond. Names, trails and boards are invented.

They stand 16 in beside the edge of the trail, wide plates grow away from it, and everything faces the place from which it is read. All faces and letters shine in headlights like those of the highway. Guide signs,
boards, START and FINISH break off when a vehicle hits them, the posts of the checkpoints lie down and come back up, and the winch posts stand fast.

## When a vehicle hits one

None of them stops a car dead, just as on the real highway:

- **Road signs** snap off near the ground. The plates and posts stay together, tumble, and lie where they come to rest;
  splintered stumps stay behind. The car loses about half a mile an hour, up to two with a big sign on two posts. A car that
  only rolls against one, slower than about 2 mph, is held, and the sign leans over; keep pushing and it falls.
- **Postmile paddles** do the same and are hardly felt.
- **White marker posts** are flexible. They lie down under the car and swing back up.

A truck hardly notices any of them. In a tight bend its trailer runs nearly 5 ft further in than the tractor, so it can take down a
sign that the tractor has already passed. What counts as the outline of a truck is in `src/vehicles/truckShape.ts`.

Everything stands again when the car is put somewhere else (R, N, B, the map), and once you have driven so far that you could not
see it happen. The orange ROAD CLOSED AHEAD signs near both ends of the map break off too; the barricades do not.

Weights, strength and springiness are in `src/config/physics.ts` under `scenery.breakaway`. If you replace a model in
`public/models` with one of another size, tell the physics:

| Model | Its size is in |
|---|---|
| `signs/post.glb`, `signs/postmile.glb` | `THICK` in `src/world/signs/BreakableSign.ts` (how thick the posts are) |
| `roadside/sign-road-closed-ahead.glb` | `WARNING` in `src/world/structures/RoadsideClosures.ts`. Keep its posts straight and upright: the game cuts them at `stump` |
| `roadside/delineator.glb` | `MARKERS` in `src/world/structures/RoadsideMarkers.ts` |
| `trails/post.glb` | `BOARD` in `src/world/trails/TrailSigns.ts` |
| `trails/marker.glb` | `MARKER` in `src/world/trails/MarkerPost.ts` |
| `trails/winch-post.glb` | `POST` in `src/world/trails/WinchPosts.ts` |

Sign plates may have any size; the game takes it from `public/signs/index.json`.
