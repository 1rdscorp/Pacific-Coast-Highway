# Using your own Blender models

Every 3D object in the game is a GLB file in `public/models`. The ones there now are simple placeholders made by scripts.
Replace any file with your own export of the same name, reload the page, and yours is in the game. If a car, a sign post, a postmile,
a marker post or the ROAD CLOSED AHEAD sign gets another size, the physics has to know: see [Cars](#cars) and [SIGNS.md](SIGNS.md).

## Exporting from Blender

1. Work in meters, at real size, with Z up as usual.
2. Point the **front of the model toward -Y** (the view you get with Numpad 1). In the game that becomes +Z, and the
   model's left is +X.
3. Put the origin where the table below says. For cars, see [Cars](#cars).
4. Apply rotation and scale (Ctrl+A).
5. Name the objects the table lists, exactly. Blender adds `.001` to duplicates; rename those.
6. File, Export, glTF 2.0. Format **glTF Binary (.glb)**, with **+Y Up** ticked, Apply Modifiers on and **Compression off**.
7. Save over the file in `public/models`. `npm run models` notices that the file is yours and leaves it alone. To get the
   placeholder back, delete your file and run it again.

Materials come across as they are: use Principled BSDF with base color, metallic, roughness, normal and emission. Textures
are packed into the GLB; keep them at 2048 pixels or less. Bridges are the exception: the game puts its own weathered concrete
on any material called `concrete` that has no texture.

If a model cannot be read, or if a car has a wheel missing, the wrong size or its wheels in the wrong place, the game says so on
screen and drives on. Missing names in other models are listed in the browser console: press F12 (on a Mac Cmd+Option+I), then
Console.

## Cars

- Build the car so that the middle of the Blender grid is **on the ground, half way between the front and rear axles**, and in the
  middle from left to right. The wheels stand on Z = 0.
- The game looks for these objects by name:

  | Object | What the game does with it |
  |---|---|
  | `body` | Everything that moves with the car: bodywork, windows, lamps, interior. It may have children |
  | `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr` | Front left, front right, rear left, rear right wheel. They go up and down with the springs, roll, and the front ones steer |
  | `caliper_fl`, `caliper_fr`, `caliper_rl`, `caliper_rr` | Brake calipers. They follow their wheel up and down and steer with it, but do not roll. Optional |
  | `steering_wheel` | Turns with the steering. Optional |

- Each wheel is its own object with its **origin in the middle of the hub** (select the wheel, then Object, Set Origin, Origin to
  Geometry). The origin of a caliper is in the middle of the hub too, not in the caliper itself. All of them may be children of
  other objects.
- The steering wheel turns about its **own Y axis**. Model it upright, facing you in the back view (Ctrl+Numpad 1), with its
  origin in the middle. Then lean the object away from the driver by rotating it about X, by about 25 degrees, and do **not** apply
  that rotation.
- Lamps glow when their material has the right name; see [Names with a meaning](#names-with-a-meaning). Give each kind of lamp its
  own material, even if two look the same.
- Give all windows one material with an Alpha below 1, and make nothing else on the car see-through. Tick Backface Culling for it,
  so that the driver looks out through clear glass.
- Wheels need room: the front ones steer by up to 40 degrees (the inner one in a bend; the outer one by less), and all four move up
  9 cm and down 10 cm from where they stand. In a very hard landing the physics pushes them up a little further; that is not drawn.
- How the car drives does not come from the model. Make these numbers under `sedan` in `src/config/physics.ts` fit your car:
  `wheelbase` (2.83 m between the axles), `track` (1.59 m between the front and 1.60 m between the rear wheels), `wheels.radius`
  (0.334 m), `size`, `bodyAhead` (how far the middle of the bodywork is ahead of the point half way between the axles; behind it is
  negative) and `groundClearance`. `npm test` compares model and numbers.
- If the hood view (C) shows your hood instead of the road, raise `views.hood` in the same place. The other cameras are there too.
- The solid shape that hits guardrails and rolls over is not the model either. It follows `size` in the same file. If your car is not
  shaped like a sedan, change its outline at the end of `src/vehicles/sedanSpec.ts`.

The sedan that is there now is drawn by the scripts in `tools/models/sedan`. Its colors are at the top of
`tools/models/parts/sedan.mjs`, its brand, model name and license plate at the top of `tools/models/sedan/badges.mjs`, and the
lines of its shape at the top of `tools/models/sedan/shape.mjs`. Change them, then run `npm run models -- sedan`, which takes about
half a minute. The name is also written in `src/vehicles/Sedan.ts` (`name`) and in the description in `tools/models/parts/sedan.mjs`;
players see neither.

## How much detail

| Model | Reasonable triangle count |
|---|---|
| Your car or truck | 60,000 to 150,000, with a simpler interior |
| A bridge | up to 60,000 |
| A tree or bush | 300 to 2,000: hundreds are on screen |
| Guardrail panel, sign, post | under 500: thousands are on screen |

## Names with a meaning

Most names are up to you. These do something:

| Name | Used on | Effect |
|---|---|---|
| Objects `lod0`, `lod1`, `lod2` | Plants | The close, middle and distant version. A model without them is used whole at every distance |
| Mesh `railing_distant` | Bridges | A plain band shown instead of the small railing windows far away: see [BRIDGES.md](BRIDGES.md) |
| Material `concrete` | Bridges | Gets the game's weathered concrete, if it has no texture of its own |
| Material `shared:rock`, `shared:concrete` | Boulders, barriers and other roadside models | Gets the game's texture of that name |
| Material `steel` | Guardrail panel | The sheet that bends round corners |
| Material `siding` | Houses | Painted a different color on each house |
| Material `lamp` | Road closure | Flashes |
| Material `brakelight` | Cars | Glows while braking: left, right and high brake lamp |
| Material `taillight`, `headlight` | Cars | Glow while the lights are on, from Stage 5 |
| Material `reverselight` | Cars | Glows in reverse gear |
| Material `indicator_left`, `indicator_right` | Cars | Turn signals, front, rear and in the mirrors, from Stage 6. Left and right as seen by the driver |
| Objects `body`, `wheel_fl`, `caliper_fl`, `steering_wheel` and so on | Cars | The parts that move: see [Cars](#cars) |

Leaves need a picture with see-through parts. In Blender 4.2 or newer, put a Math node set to **Round** between the picture's
Alpha and the material's Alpha, so the edges are cut out cleanly; a smooth connection also works, because the game cuts it out
itself. Plants stand on their origin; if you change their size, change `radius` and `height` in `src/world/plants/species.ts` too, or they may grow over the road.

## The models

<!-- models:start -->
| File | What it is | Objects the game looks for |
|---|---|---|
| `bridges/granite-canyon.glb` | Granite Canyon Bridge (1932), 88 m long. Origin on the road at the middle of the main span, +Z along the route, +X inland. Leave the road surface out: the game draws it. | `structure` |
| `bridges/garrapata-creek.glb` | Garrapata Creek Bridge (1931), 86 m long. Origin on the road at the middle of the main span, +Z along the route, +X inland. Leave the road surface out: the game draws it. | `structure` |
| `bridges/rocky-creek.glb` | Rocky Creek Bridge (1932), 152 m long. Origin on the road at the middle of the main span, +Z along the route, +X inland. Leave the road surface out: the game draws it. | `structure` |
| `bridges/bixby-creek.glb` | Bixby Creek Bridge (1932), 218 m long. Origin on the road at the middle of the main span, +Z along the route, +X inland. Leave the road surface out: the game draws it. | `structure` |
| `bridges/little-sur-river.glb` | Little Sur River Bridge (1953), 80 m long. Origin on the road at the middle of the main span, +Z along the route, +X inland. Leave the road surface out: the game draws it. | `structure` |
| `buildings/house-long.glb` | Long low house wing: board walls, shallow pitched roof. 12 m along X, 7 m deep, floor at y = 0, view side faces +Z. The material called "siding" is tinted per house. |  |
| `buildings/house-view.glb` | House wing with a wall of glass under a roof that rises toward the view (+Z), and a deck in front of it. 9 m along X, 8 m deep without the 2.6 m deck, floor at y = 0. Deck posts reach 8 m down. |  |
| `buildings/cabin.glb` | Small cabin or garage with a wide door. 6 m along X, 5.5 m deep, floor at y = 0, door faces +Z. |  |
| `buildings/barn.glb` | Board barn with a steep roof and double doors. 12 m along X, 8 m deep, floor at y = 0, doors face +X and +Z. |  |
| `buildings/water-tank.glb` | Redwood water tank with iron hoops and a low cone roof. 7.6 m across, 4.6 m tall, floor at y = 0. |  |
| `buildings/house-base.glb` | Foundation: a 1 m cube with its top at y = 0. The game stretches it to the size of a house and down into the slope. |  |
| `roadside/guardrail-panel.glb` | One guardrail panel with its two posts, near version. 3.81 m along X and centered on it, traffic side faces +Z with the front of the steel at z = 0, top of the steel 0.79 m above the ground (y = 0), posts reach 1.35 m into the ground. The game bends copies of it round corners, so keep a few cuts along the length, and call the material of the sheet "steel". |  |
| `roadside/guardrail-panel-far.glb` | The same guardrail panel with very few triangles, for the distance. Same size and origin as guardrail-panel. |  |
| `roadside/guardrail-end.glb` | Crash terminal for the end of a guardrail. The rail meets it at x = 0 and it reaches to x = 1.6, where a striped plate faces oncoming traffic (+X). Traffic side faces +Z, ground at y = 0. The game mirrors it for the other end. |  |
| `roadside/guardrail-shoe.glb` | Where a guardrail meets a bridge: the rail flattens into a plate with five bolts. The rail meets it at x = 0 and it reaches to x = 0.85. Traffic side faces +Z, ground at y = 0. The game mirrors it for the other end. |  |
| `landmarks/point-sur-lighthouse.glb` | Point Sur Lighthouse: square sandstone tower with a black iron lantern between two low wings. 24 x 17 m terrace, 15 m from terrace to the ball on the lantern, front (+Z) faces the sea, terrace at y = 0 with a retaining wall 15 m deep. The empty node "focus" marks the light. | `focus` |
| `landmarks/point-sur-station.glb` | The keepers' buildings on top of Point Sur rock, all in one model. Placed without turning: +X is east, +Z is south, y = 0 is sea level, and the origin is below the lighthouse. Foundations reach 9 m down so nothing floats when the rock is drawn coarsely. |  |
| `plants/coyote-brush.glb` | Dense rounded evergreen shrub, 1.1 m tall and 1.9 m wide. | `lod0`, `lod1`, `lod2` |
| `plants/sagebrush.glb` | Loose gray-green shrub with thread-like leaves, 0.85 m tall and 1.4 m wide. | `lod0`, `lod1`, `lod2` |
| `plants/coffeeberry.glb` | Tall leafy shrub, 1.9 m tall and 2.3 m wide. Also stands in for willow thickets. | `lod0`, `lod1`, `lod2` |
| `plants/grass.glb` | Tuft of dry grass, 0.5 m tall. | `lod0`, `lod1` |
| `plants/bunchgrass.glb` | Dense clump of tall grass, 0.95 m tall. | `lod0`, `lod1` |
| `plants/ice-plant.glb` | Low flowering mat, 2.4 m across and 0.16 m high. | `lod0`, `lod1` |
| `plants/cypress.glb` | Wind-swept Monterey cypress with a flat top, 9 m tall. It leans toward +Z, away from the wind. | `lod0`, `lod1`, `lod2` |
| `plants/pine.glb` | Monterey pine with an open rounded crown, 14 m tall. | `lod0`, `lod1`, `lod2` |
| `plants/alder.glb` | Broadleaf creek tree with a rounded crown, 9.5 m tall. | `lod0`, `lod1`, `lod2` |
| `roadside/delineator.glb` | Flexible white marker post for the outside of bends. 1.2 m tall, front faces +Z, ground at y = 0. The material called "reflector" is the part that shines in headlights. |  |
| `roadside/boulder.glb` | Boulder, near version. About 2 m across and centered on the origin; the game turns, shrinks and half-buries copies of it. The material name "shared:rock" makes the game use the cliff texture. |  |
| `roadside/boulder-far.glb` | Boulder, distant version. About 2 m across and centered on the origin; the game turns, shrinks and half-buries copies of it. The material name "shared:rock" makes the game use the cliff texture. |  |
| `roadside/barricade.glb` | Type III road closure barricade. 2.44 m wide, 1.52 m tall, front faces +Z, ground at y = 0. The material called "lamp" flashes. |  |
| `roadside/concrete-barrier.glb` | Movable concrete barrier. 3.05 m long along X, 0.81 m tall, ground at y = 0. The material name "shared:concrete" makes the game use the concrete texture. |  |
| `roadside/sign-road-closed.glb` | White ROAD CLOSED sign on two posts, 1.52 x 0.76 m plate. Front faces +Z, ground at y = 0. |  |
| `roadside/sign-road-closed-ahead.glb` | Orange ROAD CLOSED AHEAD diamond on two posts, 1.22 m along each edge. Front faces +Z, ground at y = 0. |  |
| `vehicles/sedan.glb` | The car: Dovemont Whimbrel, a mid-size sedan 4.90 m long. Front faces +Z, ground at y = 0, origin half way between the axles. See [Cars](#cars). | `body`, `steering_wheel`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `caliper_fl`, `caliper_fr`, `caliper_rl`, `caliper_rr` |
| `signs/panel.glb` | Rectangular sign blank, 1 x 1 m, centered, front faces +Z. Stretched to each sign size; "face" receives the printed legend. | `face`, `back` |
| `signs/diamond.glb` | Diamond warning sign blank, 1 m corner to corner, centered, front faces +Z. | `face`, `back` |
| `signs/post.glb` | Timber sign post, 89 mm square and 1 m tall from y = 0. Stretched to the height needed. | `post` |
| `signs/postmile.glb` | Caltrans-style postmile paddle: narrow plate on a slim steel post. The plate is 1 x 1 m and is stretched; the post is 1 m tall. | `face`, `post` |
<!-- models:end -->

The table is rewritten by `npm run models`.
