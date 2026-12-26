# Using your own Blender models

Every 3D object in the game is a GLB file in `public/models`. The ones there now are simple placeholders made by scripts. Save an export
of your own over one of them, reload the page, and yours is in the game. The [table at the end](#the-models) lists them all.

A model needs the right size, the right place and a few names. The game puts small mistakes right by itself. If something else is wrong with your
car, truck or trailer, it says so on the screen, tells you what to change in Blender, and drives on. It names one thing at a time. If it cannot use the
model at all, a plain shape takes its place. For other models look into the browser console: press F12 (on a Mac Cmd+Option+I), then Console.

If a car, the truck, its trailer, a sign post, a postmile, a marker post or the ROAD CLOSED AHEAD sign gets another size, the physics has to
know: see [Cars](#cars), [The truck](#the-truck), [The trailer](#the-trailer) and [SIGNS.md](SIGNS.md).

Contents: [Exporting](#exporting-from-blender), [Cars](#cars), [The dashboard](#the-dashboard), [Inside a cabin](#inside-a-cabin),
[The truck](#the-truck), [The trailer](#the-trailer), [How much detail](#how-much-detail), [Names with a meaning](#names-with-a-meaning),
[Changing the placeholders](#changing-the-placeholders), [The models](#the-models)

## Exporting from Blender

1. Work in meters, at real size.
2. Point the **front of the model toward -Y**, the side that you see with Numpad 1. In the game that becomes +Z, and the model's left is +X.
3. Place it over the middle of the grid as the table at the end says. For cars, see [Cars](#cars).
4. Name the objects as the table lists them. The names of objects count, as the Outliner shows them, not those of meshes or collections. Capital
   letters do not matter, nor does the `.001` that Blender adds to copies.
5. File, Export, glTF 2.0, with the format **glTF Binary (.glb)**. Under Data, Mesh, tick **Apply Modifiers**. Hidden objects come along too: to
   leave them out, such as the cutters of Boolean modifiers, tick **Visible Objects** under Include. Leave the rest as it is, with **+Y Up** on and
   compression off.
6. Save over the file in `public/models`. `npm run models` notices that the file is yours and leaves it alone. To get the placeholder back,
   delete your file and run it. `npm run models -- sedan` makes only the car, which is quicker.

You need not apply rotation and scale, with one exception: what hangs at an angle on an object that is stretched in one direction gets bent.
Apply the scale of that object first (Ctrl+A, Scale). The game moves no bones: what is bound to an armature comes in its rest position, unless you
apply the Armature modifier.

Materials come across as they are: use Principled BSDF with base color, metallic, roughness, normal and emission, each a plain value or an image
texture. Patterns made by other nodes, such as Noise, do not come across: bake them into an image first. Glass has an Alpha below 1 or some
Transmission. Textures are packed into the GLB; keep them at 2048 pixels or less. Bridges are the exception: the game puts its own weathered
concrete on any material called `concrete` that has no texture.

## Cars

The car is `vehicles/sedan.glb`. It needs four wheels that are objects of their own. Everything else is up to you: it may have any name, belongs to
the bodywork and moves with it. So start with a body and four wheels, drive them, and add the rest later. To see how the car that is there now is
put together, open it in Blender (File, Import, glTF 2.0).

**Place.** The middle of the grid is **on the ground, half way between the front and rear axles**, and in the middle from left to right. The
wheels stand on Z = 0.

**Objects.** All but the wheels are optional.

| Object | What the game does with it |
|---|---|
| `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr` | Front left, front right, rear left, rear right, as the driver sees them. They roll, go up and down with the springs, and the front ones steer |
| `caliper_fl`, `caliper_fr`, `caliper_rl`, `caliper_rr` | Brake calipers. They follow their wheel, but do not roll |
| `cabin` | Everything inside, as the driver sees it. Add an empty of this name and hang the parts on it (select them, the empty last, Ctrl+P, Object). It is drawn only while the camera is near: from the driver's seat, up to about 5 m from the car, and over the hood once the player looks round to a window. So it may have a lot of detail |
| `cabin_far` | The same with little detail, for the view from further away. The game shows one or the other, never both. Without it `cabin` is always drawn |
| `steering_wheel` | Turns with the steering. Place and lean it as it should be in the car, by about 21 degrees |
| `wiper_left`, `wiper_right` | The windshield wipers: see [Wipers](#wipers) |
| `needle_speed` and others | See [The dashboard](#the-dashboard) |

At speed the spokes of a rim melt into a blur by themselves, and so do its holes and nuts. For that, give the tire and the rim different materials. Spokes
that are only painted on a flat disc stay sharp and seem to turn slowly or backward.

What belongs together, such as the rim, spokes and pad of the steering wheel, is one object (Ctrl+J), or hangs on one (Ctrl+P, Object). Linked and
mirrored copies are fine, and origins do not matter, except those of the needles and of the wipers.

**Lamps** glow if their material has the right name, such as `brakelight`: see [Names with a meaning](#names-with-a-meaning). They glow in the
color that they have in your model. Those for braking and reversing may be lit there or not: the game switches them on and off.

**Windows.** Give them a material with an Alpha below 1 or some Transmission, and only them: the sun shines into the cabin through whatever has one.
They may face either way and have a thickness. The driver looks out through clear glass. Stickers and paint whose picture has an Alpha are no windows:
they count as solid.

<a id="wipers"></a>
**Wipers.** Model each one with its arm and blade as one object, the way it lies at rest at the foot of the windshield. Then set its origin to the axle
that it turns about: put the 3D cursor there, then Object, Set Origin, Origin to 3D Cursor. The game finds out by itself which way each one wipes and how
far there is glass for it, and it bends the blade to the shape of the windshield at every angle. They may wipe side by side or in opposite directions,
and there may be one or three of them, as long as their names begin with `wiper_`, such as `wiper_middle`. Keep the lower edge of the rubber within 2 millimeters of the
glass: the game takes the lowest part of each wiper for what clears the water away. How fast they go is in `src/config/wipers.ts`. A car without
wipers has a windshield that stays wet.

**Mirrors.** Give the glass of all three a material called `mirror`. The game sees by its place which one it is, and shows on it what the driver
would see there. Each glass is one flat piece and needs no UV map. Place them where nothing hides them from the driver's eyes, as the front
pillars easily do. In the car that is there now those on the doors stand 1.06 m behind the front axle, and the right one another 4.5 cm further
back.

**Inside.** The driver's eyes are at X 0.37, Y 0.02, Z 1.18. Put a camera there and look around with it: that is what the player sees.

- The middle of the steering wheel is about 40 cm ahead of the eyes and 26 cm below them, the dials are 65 cm ahead and 25 cm below. They should
  be seen between the rim and the pad.
- Leave room round the eyes, because the head moves: 20 cm above, 25 cm to the sides and ahead, 28 cm behind. Looking back (O), the driver leans
  over to a place between the front seats, X 0.07, Y -0.04, Z 1.2: keep the headrests clear of it.
- Things that people have in front of them for hours need real thickness and rounded edges.
- Close every gap between roof, pillars, doors, dashboard and floor, or one sees the road through it.
- Keep everything behind the bodywork and the glass, `cabin_far` too, or it shows from outside. Look most closely at the curved foot of the windshield, at
  the mirror on it, and at the housings of the rear wheels, which reach into the cabin.

**Room for the wheels.** The front ones steer by up to 40 degrees (the inner one in a bend; the outer one by less), and all four move up 9 cm and
down 10 cm from where they stand.

**Numbers.** How the car drives does not come from the model. Make these numbers under `sedan` in `src/config/physics.ts` fit your car. This command
measures most of them in your model and lists those that differ, in meters:

```bash
npm test -- sedanModel
```

| Number | What it is |
|---|---|
| `wheelbase`, `track` | 2.83 m between the axles; 1.59 m between the middles of the front tires and 1.60 m between those of the rear ones |
| `wheels.radius` | 0.334 m |
| `size`, `groundClearance` | Width without mirrors, height and length; the space between road and bodywork |
| `bodyAhead` | How far the middle of the bodywork is ahead of the point half way between the axles. Behind it is negative |
| `views` | The cameras: `driver` is where the eyes are, `mirrors` says which way each mirror looks. Raise `hood` if view 2 shows your hood instead of the road |

The solid shape that hits guardrails and rolls over follows `size`. If your car is not shaped like a sedan, change its outline at the end of
`src/vehicles/sedanSpec.ts`.

## The dashboard

The gauges in front of the driver work, in the car as well as in the truck. All of them are optional: what cannot be read there is shown on the
screen.

| Name | What it is | What the game does with it |
|---|---|---|
| Objects `needle_speed` and others, see below | The needles | Turns them |
| Material `gauge`, or `gauge_` and a word of yours, such as `gauge_red` | Faces with their marks and numbers, and the needles | Gives them a light of their own. They show the colors that they have in your model, in the shade and in the sun |
| Material `display` | A flat piece between the dials | Draws the driver's display on it: gear, speed, warning lamps, miles; in the truck also the engine brake, the heat of the brakes and the trailer |
| Material `screen` | A flat piece in the middle of the dashboard | Draws a map on it that turns with the road, with the next landmark |

**Needles.** Each is a flat object of its own that lies on its dial.

1. Its origin is the axle, in the middle of the dial: select the dial, Shift+S, Cursor to Selected, then the needle, Object, Set Origin, Origin to
   3D Cursor.
2. Turn it until it points at the beginning of its scale. In the game it starts from there and turns clockwise. This is easiest while the dial still
   stands upright, in the back view (Ctrl+Numpad 1). Lean the two together afterwards.

How far it turns is in `src/config/gauges.ts`. The dials that are there now have half of each turn on either side of straight up: the needle of their
speedometer begins 126 degrees to the left. If your dials look different, change the numbers in that file.

| Needle | It shows | Car | Truck |
|---|---|---|---|
| `needle_speed` | Miles per hour | 0 to 140, turns by 252 degrees | 0 to 85, 250 degrees |
| `needle_revs` | Turns of the engine per minute | 0 to 8000, 252 degrees | 0 to 2500, 250 degrees |
| `needle_fuel` | Fuel, empty to full | 90 degrees | 240 degrees |
| `needle_coolant` | Temperature of the water, Fahrenheit | 120 to 270, 90 degrees | 100 to 250, 240 degrees |
| `needle_oil` | Oil pressure, psi | | 0 to 100, 240 degrees |
| `needle_boost` | Pressure from the turbocharger, psi | | 0 to 40, 240 degrees |
| `needle_air_front`, `needle_air_rear` | Air for the front and the rear brakes, psi. They may share a dial | | 0 to 150, 240 degrees |
| `needle_braking` | Air that the pedal sends to the brakes, psi | | 0 to 150, 240 degrees |

**Faces.** Give them a picture (an image texture) with the marks and numbers. Numbers modeled as letters fall apart on Low, because a millimeter of
the dashboard is only about one pixel wide. For the same reason make numbers 9 mm high or more, in bold type, and leave out small print. Nine
numbers fit round a dial of 10 cm. Needles look best in one strong color.

**Display and screen.** Each is one flat rectangle or a thin box. It may lean back and be turned to the side as you like, its corners may be round, and
it needs no UV map: the game fits its picture to the shape. A display about 8 to 12 cm wide, two thirds to three quarters as high, and a screen
about 18 to 25 cm wide can be read well. The right end of the screen may lie outside the picture while the driver looks ahead: the distance to the
next landmark stands at its left end. What is on them is drawn by `CarDisplay.ts`, `TruckDisplay.ts` and `MapScreen.ts` in
`src/vehicles/cockpit/`. A truck without needles for the air shows it on the display.

**Signs on the screen.** From the driver's seat the game puts its own instruments away once the dashboard shows the same. For that it needs a `display`,
and in the truck `needle_speed` too. These, and the dials for the engine, the air and the brakes if there are any, must be in the picture while the
driver looks ahead, and about as large as on the dashboards that are there now. The signs that stay find places by themselves where they cover none of
the dials, `display`, `screen` or mirrors. While the instruments are on the screen they stand in the lower left corner, where they may cover a dial.

The view from the seat tips down until the lowest dial ahead of the driver is in the picture. Leave a millimeter between things that lie on one
another: panel, face, needle, and what is behind the display. How full the tank is at the start, how thirsty the engine is and how warm it runs is
under `vitals` in `src/config/physics.ts`.

## Inside a cabin

The game lights everything as if it stood in the open. In a cabin that would look wrong: sun on the seats right through the roof, and no shade under
the dashboard. So the game has to know what is inside, and how much daylight gets where.

- Everything solid that hangs on `cabin` or `cabin_far` is inside. If something inside hangs elsewhere, call its material `interior`, or `interior_` and
  a word of yours, such as `interior_cloth`. Nothing outside may have such a name.
- The sun shines in only through windows. Everything else stops it, so a gap of more than a few millimeters between roof and door shows up
  as a bright stripe on the seats.
- Daylight gets darker away from the windows, under the seats and in the footwells. This command works that out and stores it in your GLB:

  ```bash
  npm run cabin -- sedan
  ```

  or `tractor` for the truck. It takes a minute or a few. Run it **after every export**, because Blender does not keep this light. Without it the
  whole cabin has the same dim light, and `cabin_far` is too bright.
- Do not make things too dark. In the shade of a cabin little is left of a dark color: black plastic looks right at about #404040, dark cloth at
  #5A5650, a light roof lining at #B4AEA4.
- Give `cabin_far` the same materials as `cabin`, so that nobody sees the two change places. The quickest way to make one: copy the large things that
  can be seen through the windows (Alt+D), and hang the copies on an empty of that name.

## The truck

The tractor of the semi truck is `vehicles/tractor.glb`. What [Cars](#cars) says about wheels, lamps, windows and the cabin goes for it too, and so do
[The dashboard](#the-dashboard) and [Inside a cabin](#inside-a-cabin). What is different:

**Place.** The middle of the grid is **on the ground, exactly under the kingpin** of the trailer, which is the hole in the fifth wheel. The front axle
is then 5.61 m ahead of it (toward -Y), the first drive axle 0.38 m ahead and the second one 0.94 m behind. The wheels stand on Z = 0.

**Objects.** All but the wheels are optional.

| Object | What the game does with it |
|---|---|
| `wheel_fl`, `wheel_fr` | The front wheels |
| `wheel_ml`, `wheel_mr` | The pairs of tires at the left and right end of the first drive axle (m for middle). Each pair is one object |
| `wheel_rl`, `wheel_rr` | The same for the second drive axle |
| `cabin`, `cabin_far`, `steering_wheel`, needles | As in the car. The steering wheel leans by about 39 degrees |
| `wiper_left`, `wiper_right` | The windshield wipers, as in the car: see [Wipers](#wipers) |
| `fifth_wheel` | The plate that carries the trailer. Model it level. It tips with the trailer that lies on it; without one its ramps hang down behind by 11 degrees. The brackets under it belong to the frame |
| `lines_cab`, `lines_hook` | Two empties for the lines to the trailer, which the game draws because they have to stretch: where the electric cable comes out behind the cab, and the socket on the back wall that it is plugged into while there is no trailer. The air hoses are 12.5 cm to the left and right of it in both places. Without the two, the lines come out of a small plate on the back wall of the sleeper |

**Mirrors.** The glass of the big flat ones on the doors has the material `mirror`, that of the wide-angle ones below them `mirror_wide`, and that of the
small ones on the hood, which show the wide picture too, `mirror_hood`. The names are the same on both sides.

**Inside.** The driver's eyes are at X 0.6, Y -4.35, Z 2.45. Leave 25 cm of free space round them, and 28 cm behind. The middle of the steering wheel is
40 cm ahead of the eyes and 42 cm below them.

- When the truck brakes hard the cab dips, and the dashboard sinks by 3 cm in the picture. So the lowest dials should be ones that nobody needs then,
  such as water and fuel, and not speed, air or brake.
- The right door mirror of the truck that is there now stands 17 cm further back than the left one. Otherwise the pillar would hide it.
- Looking back (O), the driver leans out of his window. Its opening has to be there, with nothing but glass in it: from 4.10 to 4.75 m ahead of the kingpin
  and from 2.15 to 2.62 m above the road.

**Room.** The front wheels steer by up to 48 degrees (the inner one in a bend; the outer one by less) and go up 9 cm and down 13 cm from where they
stand, those behind go up 9 cm and down 10 cm. Behind the sleeper nothing higher than the plate may be closer than 1.55 m to the kingpin, because the
corners of the trailer swing around there.

**Numbers.** Make these under `truck` in `src/config/physics.ts` fit your truck. `npm test -- tractorModel` measures most of them and lists those that
differ.

| Number | What it is |
|---|---|
| `wheelbase`, `tandem` | 5.89 m from the front axle to the middle between the drive axles; 1.32 m between those |
| `track` | 2.04 m between the middles of the front tires, 1.86 m between the middles of the pairs |
| `wheels` | `radius` 0.508 m, `width` of one tire 0.28 m, `dual` 0.34 m between the middles of the two tires of a pair |
| `fifthWheel` | 0.28 m ahead of the middle between the drive axles, its top 1.19 m above the ground |
| `size` | 2.44 m wide without mirrors, 3.98 m high, 8.65 m long |
| `bodywork` | How far bumper, windshield, back of the sleeper and end of the frame are from the front axle, and how wide the truck is over the `panels` under its doors: 2.58 m |
| `views` | The cameras, as in the car. If view 2 shows the inside of the cab or no road, change `hood`, and `hoodDown` for how far it looks down |

The solid shape that hits things is made of three boxes that follow `size` and `bodywork`: `tractorShells` in `src/vehicles/truckSpec.ts`. Signs, posts,
shade and dust go by a finer outline in `src/vehicles/truckShape.ts`. The few numbers that the settings do not have, such as the width of the hood,
are at the top of that file.

## The trailer

The 53 ft van behind the truck is `vehicles/trailer.glb`. What [Cars](#cars) says about wheels and lamps goes for it too. What is different:

**Place.** The middle of the grid is **on the ground, exactly under the kingpin**: the front wall is 0.914 m ahead of it (toward -Y), the wheels stand on
Z = 0.

**Objects.** All but the wheels are optional.

| Object | What the game does with it |
|---|---|
| `wheel_fl`, `wheel_fr` | The pairs of tires at the left and right end of the first axle. Each pair is one object |
| `wheel_rl`, `wheel_rr` | The same for the second axle |
| `landing_gear` | Both legs with their feet, in one object, the way they look when they are up. Before the truck lets go of the trailer the game moves them straight down until the feet stand on the ground: about 0.4 m on a level road, 0.8 m at most |
| `lines_trailer` | An empty in the socket for the electric cable on the front wall. The red air hose ends 12.5 cm to its left, the blue one 12.5 cm to its right. Without it they end 0.6 m left of the middle and 1.61 m above the road |

- The legs slide out of sleeves. The sleeves, the plates that hold them and the crank belong to the van. Make the legs long enough to be still in the
  sleeves when they are 0.8 m lower; their upper ends may reach up into the van, where nobody sees them.
- Behind the front wall, over the first 2.7 m, nothing but the kingpin may hang lower than the plate that lies on the tractor (1.19 m above the road).
  The frame of the tractor turns under it.

**Numbers.** Make these under `trailer` in `src/config/physics.ts` fit your trailer. `npm test -- trailerModel` measures most of them and lists those
that differ.

| Number | What it is |
|---|---|
| `size` | 2.60 m wide, 4.11 m high and 16.15 m long, with the rubber bumpers |
| `kingpin`, `floor` | 0.914 m behind the front wall; 1.19 m above the road, the same as `fifthWheel.height` of the truck |
| `wheelbase`, `tandem` | 11.57 m from the kingpin to the middle between the axles; 1.245 m between those |
| `track` | 1.96 m between the middles of the pairs on both sides |
| `legs` | 2.6 m behind the kingpin, 1.0 m to either side, the soles 0.8 m below the floor when they are up |

The tires are those of the truck: `radius`, `width` and `dual` under `truck.wheels`. The solid shape that hits things is made of three boxes that follow
the same numbers: `trailerShells` in `src/vehicles/truckSpec.ts`.

## How much detail

| Model | Reasonable triangle count |
|---|---|
| Your car or truck, from outside | 60,000 to 100,000, with `cabin_far` |
| Its `cabin`, seen by the driver only | 40,000 to 70,000 |
| Your trailer | 30,000 to 60,000: it is long, but plain |
| A bridge | up to 60,000 |
| A tree or bush | 300 to 2,000: hundreds are on screen |
| A rock | 900 in `lod0`, 240 in `lod1`, 60 in `lod2`: hundreds are on screen |
| Guardrail panel, sign, post | under 500: thousands are on screen |

Every object takes time to draw, and one with three materials takes as much as three. The car that is there now has 35 such pieces, the truck 47. So when you
are done, join what has the same material and does not move (Ctrl+J).

## Names with a meaning

Most names are up to you. These do something, besides those of the objects of a vehicle, which are in the tables above:

| Name | Used on | Effect |
|---|---|---|
| Objects `lod0`, `lod1`, `lod2` | Plants, rocks | The close, middle and distant version. A model without them is used whole at every distance |
| Object `railing_distant` | Bridges | A plain band shown instead of the small railing windows far away: see [BRIDGES.md](BRIDGES.md) |
| Material `concrete` | Bridges | Gets the game's weathered concrete, if it has no texture of its own |
| Material `shared:concrete` | Barriers and other roadside models | Gets the game's texture of that name |
| Any material | Rocks | Is not used: the game paints rocks like the cliff behind them. A rock may be made of several objects and materials. What you hit is as large as all of `lod2` together, without its hollows |
| Material `petals`, `petals_...` | Plants | Flowers. They keep their colors, and some plants show more of them than others. See [Plants](#plants) |
| Material `steel` | Guardrail panel | The sheet that bends around corners |
| Material `siding` | Houses | Painted a different color on each house |
| Material `lamp` | Road closure | Flashes, and at night lights what is near |
| Material `headlight` | Cars, truck | Headlights: see [Lamps](#lamps) |
| Material `taillight` | Cars, truck, trailer | Tail lamps. They glow while the lights are on |
| Material `markerlight` | Truck, trailer | The small amber lamps on the roof, in front and on the sides. They glow while the lights are on |
| Material `brakelight` | Cars, truck, trailer | Glows while braking: left, right and high brake lamp |
| Material `reverselight` | Cars, truck, trailer | Glows in reverse gear, and lights the ground behind |
| Material `reflector` | Marker posts, guardrails, road closure, truck, trailer | Reflecting sheet and tape. By day it looks like paint, in headlights it shines in its own colors |
| Material `indicator_left`, `indicator_right` | Cars, truck, trailer | Turn signals, front, rear and in the mirrors, from Stage 6. Left and right as seen by the driver |
| Material `plate` | Cars, truck, trailer | License plate and its holder. It shines in headlights, and while the lights are on, a small lamp above the one at the back lights it. In the truck's mirrors it is left out, like the lamps on the back |
| Material `mirror`, `mirror_wide`, `mirror_hood` | Cars, truck | The game draws what is behind on them: see [Cars](#cars) and [The truck](#the-truck). They may also be called by their side, such as `mirror_left` or `mirror_right_wide`, and the one under the windshield `mirror_inside` |
| Material `interior`, `interior_...` | Cars, truck | Lit like the inside of a cabin: see [Inside a cabin](#inside-a-cabin) |
| Material `gauge`, `gauge_...`, `display`, `screen` | Cars, truck | Dials and screens that work: see [The dashboard](#the-dashboard) |

### Lamps

The game finds the lamps of a vehicle by these materials. It takes from the model where they are, how large they are and which way they face, so the
faces of a lens must look the way that the lamp shines. The rest it knows: how bright each kind is, and when it is lit. How strongly the material glows
in Blender does not matter.

- The light on the road comes from the largest `headlight` on the left and the largest one on the right. Smaller ones, such as fog lamps in the
  bumper, only glow. A model without any lights the road all the same, from the usual places.
- The same goes for the red light of `taillight` and `brakelight` on the road behind, and for `reverselight`: the largest on each side counts. A lamp that goes
  all the way across the back is fine.
- Pieces of a lens less than 12 cm apart are one lamp.
- Whatever is less than 60 cm in front of the headlights gets none of their light, so the bumper around them stays dark. The bodywork throws no shadow in it.
- The body of a car or truck needs nothing else. A trailer has its own lamps, which go out when it stands alone.

### Plants

There is one file for each kind of plant, and the game draws thousands of copies of it. It turns them, makes them larger and smaller, bends them in the wind, and
mixes the color of the leaves with that of the ground on the aerial photo, more so with distance.

- Leaves need a picture with see-through parts. In Blender 4.2 or newer, put a Math node set to **Round** between the picture's Alpha and
  the material's Alpha, so the edges are cut out cleanly; a smooth connection also works, because the game cuts it out itself.
- Plants stand on their origin. If you change their size, change `radius` and `height` in `src/world/plants/species.ts` too, or they may grow
  over the road.
- On High, `lod0` of a bush is drawn up to about 70 ft away, `lod1` up to 200 ft, `lod2` beyond; for trees it is 260 and 720 ft. 300 triangles are plenty for a bush close up, 130 at middle
  distance, 12 far away. Best is one picture for all of a plant: each more is one more thing to draw for every kind and distance.
- A photograph of a whole tree in `lod2` loses its thin trunk when it is seen from far away, and the crown hangs in the air. So give `lod2` a trunk of a few triangles as well. Let it begin 10 ft
  below the ground: far away the land is drawn more simply, and may lie a little lower.
- Whatever wears a material called `petals` keeps its colors. Everything else counts as leaves.
- On bushes, single flat pieces of up to four triangles are twigs, unless they are nearly as large as the whole plant. Each copy leaves out some of them, so that no two bushes look the same.
- The pictures of grass, bunchgrass, pampas grass, mustard and small flowers show several plants of their kind below one another, all of the same size. The model wears the
  topmost, and each copy in the game another one. If your picture has more or fewer of them, change `rows` in `src/world/plants/species.ts`. It may also show a single plant:
  if the model wears more of the picture than the topmost row, the game uses it as it is, and all copies look the same.

The leaves on the plants that are there now are photographs of scanned plants, put together by the scripts in `tools/plants`. Where each plant grows is told in
`src/world/plants/habitats.ts`.

## Changing the placeholders

The car, the truck and the trailer that are there now are drawn by the scripts in `tools/models`. Change them where this table says, then run
`npm run models -- sedan`, `tractor` or `trailer`. The first two take a few minutes, most of them for the light inside.

| What | Car, folder `sedan` | Truck, folder `tractor` | Trailer, folder `trailer` |
|---|---|---|---|
| Colors | Top of `parts/sedan.mjs` | Top of `parts/tractor.mjs` | `livery.mjs`, with the three bands on its sides |
| Brand, model name, license plate | Top of `badges.mjs` | Top of `fittings.mjs` | Top of `rear.mjs` |
| Shape and places | Top of `shape.mjs` | Tops of `cabShape.mjs`, `hoodShape.mjs`, `bumperShape.mjs` and `fairingShape.mjs`; axles, frame and sleeper in `plan.mjs`; windows, doors and lamps in the files with `Panels` in their name | `plan.mjs` |
| Inside | Folder `cabin`, a file for each part; places and colors at the top of `plan.mjs` | Folder `cabin`: colors in `looks.mjs`, eyes, steering wheel and gauge panel in `plan.mjs`, dials in `cluster.mjs` | |

The files called `far.mjs` make `cabin_far` out of `cabin`. Leather, soft plastic, wood and stitches are drawn by `shared/surfaces.mjs`, rivets,
streaks and the tread of the trailer's tires by `trailer/pictures.mjs`. The names are also written in `src/vehicles/Sedan.ts` and `Truck.ts` (`name`)
and in the descriptions in `parts`; players see neither.

Everything else, from bridges to plants, is drawn by the other files in `parts`. If you change a plant there, you also need
[Python 3](https://www.python.org/) with Pillow (`python -m pip install pillow`), which packs its picture.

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
| `roadside/rail-reflector.glb` | Small reflector in the hollow of a guardrail, about 11 cm tall. Its two faces look along the rail, to +X and -X. Same origin as guardrail-panel. The material called "reflector" shines in headlights. |  |
| `roadside/guardrail-end.glb` | Crash terminal for the end of a guardrail. The rail meets it at x = 0 and it reaches to x = 1.6, where a striped plate faces oncoming traffic (+X). Traffic side faces +Z, ground at y = 0. The game mirrors it for the other end. The material called "reflector" shines in headlights. |  |
| `roadside/guardrail-shoe.glb` | Where a guardrail meets a bridge: the rail flattens into a plate with five bolts. The rail meets it at x = 0 and it reaches to x = 0.85. Traffic side faces +Z, ground at y = 0. The game mirrors it for the other end. |  |
| `landmarks/point-sur-lighthouse.glb` | Point Sur Lighthouse: square sandstone tower with a black iron lantern between two low wings. 24 x 17 m terrace, 15 m from terrace to the ball on the lantern, front (+Z) faces the sea, terrace at y = 0 with a retaining wall 15 m deep. The empty node "focus" marks the light. | `focus` |
| `landmarks/point-sur-station.glb` | The keepers' buildings on top of Point Sur rock, all in one model. Placed without turning: +X is east, +Z is south, y = 0 is sea level, and the origin is below the lighthouse. Foundations reach 9 m down so nothing floats when the rock is drawn coarsely. |  |
| `plants/coyote-brush.glb` | Dense rounded evergreen shrub, 1.1 m tall and 2 m wide. | `lod0`, `lod1`, `lod2` |
| `plants/sagebrush.glb` | Loose gray-green shrub with thread-like leaves, 0.95 m tall and 1.5 m wide. | `lod0`, `lod1`, `lod2` |
| `plants/coffeeberry.glb` | Tall leafy shrub, 2 m tall and 2.4 m wide. Also stands in for poison oak, blueblossom and willow thickets. | `lod0`, `lod1`, `lod2` |
| `plants/lizard-tail.glb` | Low dome with narrow leaves and flat golden flower heads, 0.6 m tall and 1.2 m wide. | `lod0`, `lod1`, `lod2` |
| `plants/lupine.glb` | Bush lupine: gray-green, with upright spikes of yellow flowers, 1.3 m tall and 1.7 m wide. | `lod0`, `lod1`, `lod2` |
| `plants/monkeyflower.glb` | Sticky monkeyflower: dark narrow leaves and orange flowers, 0.8 m tall and 1.1 m wide. | `lod0`, `lod1`, `lod2` |
| `plants/grass.glb` | Tuft of grass, 0.5 m tall. Its picture shows four kinds below one another: dry, half dry, short and green, and weeds. | `lod0`, `lod1` |
| `plants/bunchgrass.glb` | Dense clump of tall grass, 0.95 m tall. | `lod0` |
| `plants/wildflowers.glb` | Low flowers, 0.3 m tall. The picture shows four kinds below one another: poppies, paintbrush, seaside daisies and yellow daisies. | `lod0` |
| `plants/mustard.glb` | Wild mustard: thin branching stalks with a haze of small yellow flowers, 0.95 m tall. The picture shows two of them below one another. | `lod0` |
| `plants/pampas.glb` | Pampas grass: a fountain of narrow leaves with tattered plumes, 2.5 m tall. The picture shows two of them below one another. | `lod0` |
| `plants/ice-plant.glb` | Mat of ice plant, 1.9 m across and 0.2 m high, with fat leaves and large flowers. | `lod0`, `lod1` |
| `plants/cypress.glb` | Wind-swept Monterey cypress with a flat top, 9 m tall. It leans toward +Z, away from the wind. | `lod0`, `lod1`, `lod2` |
| `plants/pine.glb` | Monterey pine with an open rounded crown, 14 m tall. | `lod0`, `lod1`, `lod2` |
| `plants/alder.glb` | Broadleaf creek tree with a rounded crown, 9.5 m tall. | `lod0`, `lod1`, `lod2` |
| `roadside/delineator.glb` | Flexible white marker post for the outside of bends. 1.2 m tall, front faces +Z, ground at y = 0. The material called "reflector" is the part that shines in headlights. |  |
| `roadside/barricade.glb` | Type III road closure barricade. 2.44 m wide, 1.52 m tall, front faces +Z, ground at y = 0. The material called "lamp" flashes, and "reflector" shines in headlights. |  |
| `roadside/concrete-barrier.glb` | Movable concrete barrier. 3.05 m long along X, 0.81 m tall, ground at y = 0. The material name "shared:concrete" makes the game use the concrete texture. |  |
| `roadside/sign-road-closed.glb` | White ROAD CLOSED sign on two posts, 1.52 x 0.76 m plate. Front faces +Z, ground at y = 0. The material called "reflector" shines in headlights. |  |
| `roadside/sign-road-closed-ahead.glb` | Orange ROAD CLOSED AHEAD diamond on two posts, 1.22 m along each edge. Front faces +Z, ground at y = 0. The material called "reflector" shines in headlights. |  |
| `rocks/rock-1.glb` | Loose rock, about 2 m across, with its middle on the origin. The game turns it any way it likes, makes it larger or smaller, and buries a part of it, and paints it like the cliff behind it, whatever its material is. `lod2` is also its solid shape. | `lod0`, `lod1`, `lod2` |
| `rocks/rock-2.glb` | Loose rock, about 2 m across, with its middle on the origin. The game turns it any way it likes, makes it larger or smaller, and buries a part of it, and paints it like the cliff behind it, whatever its material is. `lod2` is also its solid shape. | `lod0`, `lod1`, `lod2` |
| `rocks/rock-3.glb` | Loose rock, about 2 m across, with its middle on the origin. The game turns it any way it likes, makes it larger or smaller, and buries a part of it, and paints it like the cliff behind it, whatever its material is. `lod2` is also its solid shape. | `lod0`, `lod1`, `lod2` |
| `rocks/rock-4.glb` | Loose rock, about 2 m across, with its middle on the origin. The game turns it any way it likes, makes it larger or smaller, and buries a part of it, and paints it like the cliff behind it, whatever its material is. `lod2` is also its solid shape. | `lod0`, `lod1`, `lod2` |
| `rocks/rock-5.glb` | Loose rock, about 2 m across, with its middle on the origin. The game turns it any way it likes, makes it larger or smaller, and buries a part of it, and paints it like the cliff behind it, whatever its material is. `lod2` is also its solid shape. | `lod0`, `lod1`, `lod2` |
| `rocks/rock-6.glb` | Loose rock, about 2 m across, with its middle on the origin. The game turns it any way it likes, makes it larger or smaller, and buries a part of it, and paints it like the cliff behind it, whatever its material is. `lod2` is also its solid shape. | `lod0`, `lod1`, `lod2` |
| `vehicles/sedan.glb` | The car: Dovemont Whimbrel, a mid-size sedan 4.90 m long. Front faces +Z, ground at y = 0, origin half way between the axles. See [Cars](#cars). | `cabin`, `cabin_far`, `steering_wheel`, `needle_speed`, `needle_revs`, `needle_fuel`, `needle_coolant`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `caliper_fl`, `caliper_fr`, `caliper_rl`, `caliper_rr`, `wiper_left`, `wiper_right` |
| `signs/panel.glb` | Rectangular sign blank, 1 x 1 m, centered, front faces +Z. Stretched to each sign size; "face" receives the printed legend. | `face`, `back` |
| `signs/diamond.glb` | Diamond warning sign blank, 1 m corner to corner, centered, front faces +Z. | `face`, `back` |
| `signs/post.glb` | Timber sign post, 89 mm square and 1 m tall from y = 0. Stretched to the height needed. | `post` |
| `signs/postmile.glb` | Caltrans-style postmile paddle: narrow plate on a slim steel post. The plate is 1 x 1 m and is stretched; the post is 1 m tall. | `face`, `post` |
| `vehicles/tractor.glb` | The truck: Harraven Homeward, a sleeper-cab tractor 8.65 m long. Front faces +Z, ground at y = 0, origin under the kingpin of the trailer, 5.61 m behind the front axle. See [The truck](#the-truck). | `cabin`, `cabin_far`, `steering_wheel`, `needle_speed`, `needle_revs`, `needle_fuel`, `needle_coolant`, `needle_oil`, `needle_boost`, `needle_air_front`, `needle_air_rear`, `needle_braking`, `fifth_wheel`, `lines_cab`, `lines_hook`, `wiper_left`, `wiper_right`, `wheel_fl`, `wheel_fr`, `wheel_ml`, `wheel_mr`, `wheel_rl`, `wheel_rr` |
| `vehicles/trailer.glb` | The trailer of the semi truck: a 53 ft dry van, 16.15 m long, with a sliding tandem axle. Front faces +Z, ground at y = 0, origin under the kingpin, which is 0.914 m behind the front wall. See [The trailer](#the-trailer). | `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `landing_gear`, `lines_trailer` |
<!-- models:end -->

The table is rewritten by `npm run models`.
