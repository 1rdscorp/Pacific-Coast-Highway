# Using your own Blender models

Every 3D object in the game is a GLB file in `public/models`. The ones there now are simple placeholders made by scripts.
Replace any file with your own export of the same name, reload the page, and yours is in the game. If a car, the truck, its trailer, a
sign post, a postmile, a marker post or the ROAD CLOSED AHEAD sign gets another size, the physics has to know: see [Cars](#cars),
[The truck](#the-truck), [The trailer](#the-trailer) and [SIGNS.md](SIGNS.md).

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

If a model cannot be read, or if a car, the truck or its trailer has a wheel missing, the wrong size or its wheels in the wrong place,
the game says so on screen and drives on. Missing names in other models are listed in the browser console: press F12 (on a Mac
Cmd+Option+I), then Console.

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

## The truck

The tractor of the semi truck is `vehicles/tractor.glb`. What [Cars](#cars) says about wheels, lamps, windows and exporting goes for it
too. What is different:

- Build it so that the middle of the Blender grid is **on the ground, exactly under the kingpin** of the trailer, which is the hole in
  the fifth wheel. The front axle is then 5.61 m ahead of it (toward -Y), the first drive axle 0.38 m ahead and the second one 0.94 m
  behind. The wheels stand on Z = 0.
- The game looks for these objects by name:

  | Object | What the game does with it |
  |---|---|
  | `body` | Everything that moves with cab and frame. It may have children |
  | `wheel_fl`, `wheel_fr` | The front wheels. They steer, roll, and go up and down with the springs |
  | `wheel_ml`, `wheel_mr` | The pairs of tires at the left and right end of the first drive axle (m for middle). Each pair is one object with its origin in the middle of the hub, half way between its two tires |
  | `wheel_rl`, `wheel_rr` | The same for the second drive axle |
  | `steering_wheel` | Turns with the steering, as in [Cars](#cars). Lean it by about 39 degrees. Optional |
  | `fifth_wheel` | The plate that carries the trailer. Model it level, with its origin at the pivot: in the middle, 8.5 cm below its top. It tips about its own X axis with the trailer that lies on it. Without one its ramps hang down behind by 11 degrees. The brackets under it belong to `body`. Optional |
  | `lines_cab`, `lines_hook` | Two empties (Add, Empty) for the lines to the trailer, which the game draws because they have to stretch: where the electric cable comes out behind the cab, and the socket on the back wall that it is plugged into while there is no trailer. The air hoses are 12.5 cm to the left and right of it in both places. Optional |

- A wheel on the right may be the left one turned by 180 degrees. That is how the ones that are there now are stored.
- The glasses of the mirrors show live pictures. Each is a flat piece with a material of its own: on the doors `mirror_left` and
  `mirror_right` for the big flat ones, `mirror_left_wide` and `mirror_right_wide` for the wide-angle ones below them, and
  `mirror_left_hood` and `mirror_right_hood` for the small ones on the hood, which show the wide picture too. They need no UV map: the
  game puts the picture on them the right way, as it is seen from the middle of the glass on the door. Which way each of them
  looks and how much it shows is set by `mirrors` under `views` in `src/config/physics.ts`.
- Two more materials have a meaning, besides those of [Cars](#cars): `markerlight` for the five amber lamps on the roof, which will glow
  with the headlights from Stage 5, and `reflector` for the license plate and the red and white tape at the back, which will shine in
  headlights.
- Wheels need room: the front ones steer by up to 48 degrees (the inner one in a bend; the outer one by less) and go up 9 cm and down 13
  cm from where they stand, those behind go up 9 cm and down 10 cm. The trailer needs room too: behind the sleeper nothing higher than
  the plate may be closer than 1.55 m to the kingpin, because the corners of the trailer swing around there. `npm test` looks after both.
- When the truck is loaded, the game checks both models as it does with [Cars](#cars): if a wheel is missing or somewhere else, or if
  the model is too big, turned the wrong way or in the wrong place, it says so on the screen and in plain words.
- Its size does not come from the model. Make these numbers under `truck` in `src/config/physics.ts` fit your truck: `wheelbase` (5.89 m
  from the front axle to the middle between the drive axles), `tandem` (1.32 m between those), `track` (2.04 m between the middles of
  the front tires, 1.86 m between the middles of the pairs), `wheels` (`radius` 0.508 m, `width` of one tire 0.28 m, `dual` 0.34 m
  between the middles of the two tires of a pair), `fifthWheel` (0.28 m ahead of the middle between the drive axles, its top 1.19 m
  above the ground), `size` (2.44 m wide without mirrors, 3.98 m high, 8.65 m long) and `bodywork` (how far bumper, windshield, back of
  the sleeper and end of the frame are from the front axle, and how wide the truck is over the `panels` under its doors: 2.58 m).
  `views` says where the cameras for the hood and the driver's seat are; the steering wheel belongs in front of the latter.
- If the view over the hood (C) shows the inside of the cab or no road, change `views.hood`, and `views.hoodDown` for how far it looks
  down.
- The solid shape that hits things is made of three boxes that follow `size` and `bodywork`: `tractorShells` in
  `src/vehicles/truckSpec.ts`. Signs, posts, shade and dust go by a finer outline of boxes in `src/vehicles/truckShape.ts`. The few
  numbers that the settings do not have, such as the width of the hood, are at the top of that file.

The truck that is there now is drawn by the scripts in `tools/models/tractor`. Its colors are at the top of
`tools/models/parts/tractor.mjs`, its brand, model name and license plate at the top of `fittings.mjs`, and the places of axles, frame and
sleeper in `plan.mjs`. The lines of its shape are at the top of `cabShape.mjs`, `hoodShape.mjs`, `bumperShape.mjs` and `fairingShape.mjs`;
windows, doors and lamps are drawn on it in the files with `Panels` in their name. Change them, then run
`npm run models -- tractor`, which takes about half a minute. The name is also written in `src/vehicles/Truck.ts` (`name`) and in the
description at the end of `tools/models/parts/tractor.mjs`; players see neither.

## The trailer

The 53 ft van behind the truck is `vehicles/trailer.glb`. What [Cars](#cars) says about wheels, lamps and exporting goes for it too.
What is different:

- Build it so that the middle of the Blender grid is **on the ground, exactly under the kingpin**: the front wall is 0.914 m ahead of
  it (toward -Y), the wheels stand on Z = 0.
- The game looks for these objects by name:

  | Object | What the game does with it |
  |---|---|
  | `body` | Everything that moves with the van. It may have children |
  | `wheel_fl`, `wheel_fr` | The pairs of tires at the left and right end of the first axle. Each pair is one object with its origin in the middle of the hub, half way between its two tires. The pairs roll and go up and down with the springs. Those on the right may be the left ones turned by 180 degrees |
  | `wheel_rl`, `wheel_rr` | The same for the second axle |
  | `landing_gear` | Both legs with their feet, in one object, the way they look when they are up. Before the truck lets go of the trailer the game moves them straight down until the feet stand on the ground: about 0.4 m on a level road, 0.8 m at most. Optional |
  | `lines_trailer` | An empty (Add, Empty) in the socket for the electric cable on the front wall. The red air hose ends 12.5 cm to its left, the blue one 12.5 cm to its right. Optional; without it they end 0.6 m left of the middle and 1.61 m above the road |

- The legs slide out of sleeves. The sleeves, the plates that hold them and the crank belong to `body`. Make the legs long enough to
  be still in the sleeves when they are 0.8 m lower; their upper ends may reach up into the van, where nobody sees them.
- Behind the front wall, over the first 2.7 m, nothing but the kingpin may hang lower than the plate that lies on the tractor
  (1.19 m above the road). The frame of the tractor turns under it.
- Its size does not come from the model. Make these numbers in `src/config/physics.ts` fit your trailer. Under `trailer`: `size`
  (2.60 m wide, 4.11 m high and 16.15 m long, with the rubber bumpers), `kingpin` (0.914 m behind the front wall), `floor` (1.19 m, the
  same as `fifthWheel.height` of the truck), `wheelbase` (11.57 m from the kingpin to the middle between the axles), `tandem` (1.245 m
  between the axles), `track` (1.96 m between the middles of the pairs on both sides) and `legs` (2.6 m behind the kingpin, 1.0 m to
  either side, the soles 0.8 m below the floor when they are up). Under `truck.wheels`: `radius`, `width` and `dual`, the 0.34 m
  between the two tires of a pair. `npm test` compares model and numbers.
- The solid shape that hits things is made of three boxes that follow the same numbers: `trailerShells` in
  `src/vehicles/truckSpec.ts`.

The air hoses and the cable are drawn by the game (`src/vehicles/AirLines.ts`), because they have to stretch when the trailer turns. On
the truck, two more empties say where they are fixed: `lines_cab`, where the cable comes out behind the cab, and `lines_hook`, the
socket on the back wall where it is plugged in while there is no trailer. The hoses are 12.5 cm to the left and right of it in both
places. Without them the lines come out of a small plate on the back wall of the sleeper.

The trailer that is there now is drawn by the scripts in `tools/models/trailer`. Where everything is stands in `plan.mjs`, its colors and
the three bands on its sides in `livery.mjs`, the characters on its license plate at the top of `rear.mjs`. Change them, then run
`npm run models -- trailer`, which takes a few seconds. Rivets, streaks and the tread of the tires are small pictures that
`pictures.mjs` draws.

## How much detail

| Model | Reasonable triangle count |
|---|---|
| Your car or truck | 60,000 to 150,000, with a simpler interior |
| Your trailer | 30,000 to 60,000: it is long, but plain |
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
| Material `steel` | Guardrail panel | The sheet that bends around corners |
| Material `siding` | Houses | Painted a different color on each house |
| Material `lamp` | Road closure | Flashes |
| Material `brakelight` | Cars, truck, trailer | Glows while braking: left, right and high brake lamp |
| Material `taillight`, `headlight` | Cars, truck, trailer | Glow while the lights are on, from Stage 5 |
| Material `markerlight` | Truck, trailer | The small amber lamps on the roof, in front and on the sides. They glow while the lights are on, from Stage 5 |
| Material `reflector` | Marker posts, truck, trailer | Reflecting sheet and tape: shines in headlights, from Stage 5 |
| Material `reverselight` | Cars, truck | Glows in reverse gear |
| Material `plate` | Trailer | License plate and its holder. Whatever has this material is left out of the mirrors, like the lamps on the back |
| Material `indicator_left`, `indicator_right` | Cars, truck, trailer | Turn signals, front, rear and in the mirrors, from Stage 6. Left and right as seen by the driver |
| Material `mirror_left`, `mirror_right`, `mirror_left_wide`, `mirror_right_wide`, `mirror_left_hood`, `mirror_right_hood` | Truck | The game draws what is behind the truck on them: see [The truck](#the-truck) |
| Objects `body`, `wheel_fl`, `caliper_fl`, `steering_wheel` and so on | Cars, truck, trailer | The parts that move: see [Cars](#cars) |
| Objects `fifth_wheel`, `landing_gear`, `lines_trailer`, `lines_cab`, `lines_hook` | Truck, trailer | The plate, the legs, air hoses and cable: see [The truck](#the-truck) and [The trailer](#the-trailer) |

Leaves need a picture with see-through parts. In Blender 4.2 or newer, put a Math node set to **Round** between the picture's Alpha and
the material's Alpha, so the edges are cut out cleanly; a smooth connection also works, because the game cuts it out itself. Plants
stand on their origin; if you change their size, change `radius` and `height` in `src/world/plants/species.ts` too, or they may grow
over the road.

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
| `vehicles/tractor.glb` | The truck: Harraven Homeward, a sleeper-cab tractor 8.65 m long. Front faces +Z, ground at y = 0, origin under the kingpin of the trailer, 5.61 m behind the front axle. See [The truck](#the-truck). | `body`, `steering_wheel`, `fifth_wheel`, `lines_cab`, `lines_hook`, `wheel_fl`, `wheel_fr`, `wheel_ml`, `wheel_mr`, `wheel_rl`, `wheel_rr` |
| `vehicles/trailer.glb` | The trailer of the semi truck: a 53 ft dry van, 16.15 m long, with a sliding tandem axle. Front faces +Z, ground at y = 0, origin under the kingpin, which is 0.914 m behind the front wall. See [The trailer](#the-trailer). | `body`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `landing_gear`, `lines_trailer` |
<!-- models:end -->

The table is rewritten by `npm run models`.
