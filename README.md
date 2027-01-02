# Pacific Coast Highway

A driving simulator of California's Highway 1 that runs in the browser. The first map is the real Big Sur coast, 14.7 miles
(23.6 km) from Garrapata State Park to Point Sur Lighthouse, built from OpenStreetMap, 1 m lidar and aerial photos. Real side roads lead up to the lighthouse, over the mountains on the Old Coast Road, and into Palo Colorado Canyon.
Three trails that we have invented leave the road for the hills.

**Status: Stage 8, off-road.** Take a 4x4 up a trail with ruts, rocks, ledges and creeks, drive freely, haul loads on time, or go to the driving school, which teaches lane control, mountain curves, downhill braking,
backing a trailer and parking: [docs/MODES.md](docs/MODES.md). The whole route is in, with a 3,500 lb sedan, a V12 supercar, an SUV and an open 4x4 with low gears, lockers and a winch
([docs/OFFROAD.md](docs/OFFROAD.md)), and an 80,000 lb tractor-trailer. You can sit in all of them and drive
with the keyboard, a gamepad, or a steering wheel with pedals. Cars, pickups, motorhomes, motorcycles, trucks and buses share the road with you, as many as
you choose: they keep their lane and their distance, brake for you, and signal before they turn. You hear your engine and theirs, tires, wind, the ocean, air brakes,
the engine brake, horns and turn signals. Drive at any hour from sunrise to night, with working headlights, in clear weather,
in coastal fog, or in rain that makes the road slippery. Surf breaks on the rocks, and cliffs, plants and asphalt look like those on this
coast. [docs/STAGES.md](docs/STAGES.md) lists what each stage has added.

## Run it

You need [Node.js](https://nodejs.org/) 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:5173> in an up-to-date Chrome, Edge, Firefox or Safari (17.4 or newer). If your computer has two
graphics cards, make sure the browser uses the fast one.

Choose Low, Medium or High on the start screen. Low is meant for ordinary laptops, Medium for gaming laptops, High for gaming
PCs. F3 (or the backquote key) shows the frame rate and the load on every tire. If your computer cannot hold about 55 frames a
second, the game draws a slightly smaller picture until it can. [docs/GRAPHICS.md](docs/GRAPHICS.md) tells what each setting does, what it
needs, and what to do if it does not run smoothly.

**Which browsers we have tried.** Every test runs in Chromium 159, on which Chrome and Edge are built. The 4x4s and the trails have been tried in no other browser. What was there before them has been tried in Firefox 155
as well, most of it on Low and a few places on Medium: the start screen, the help, the menu and the map, driving with the keys, and auto-drive in light, normal and full traffic, by day, at night, in fog and in rain, with
the car and the truck. It looked the same as in Chromium. Nobody has tried High in Firefox, nor a gamepad or a steering wheel there, and nobody has tried Safari at all. In Firefox the loading screen takes longer: it
prepares the graphics there, which Chrome and Edge do while you are already in the menu.

**How smoothly it runs.** The computers on which the game is built have no graphics card, but a player has measured the highway on an RTX 4060 at about 2560 x 1440: 104 frames a second on Medium and 71 on High on a clear
day, and 48 on High at night in the rain with full traffic. Nobody has measured the trails yet. [docs/GRAPHICS.md](docs/GRAPHICS.md#measured-on-a-players-computer) has the details.

**The sound was made without ears.** Where the game is built there are no loudspeakers either, so every sound was judged by measurements and by pictures of it, beside those of real recordings. Nobody has listened yet to
what came with the trails: the engines of the two 4x4s, the winch, the creeks, tires on dirt and rock. Trust your ears more than our numbers. [docs/SOUNDS.md](docs/SOUNDS.md) tells how to make something louder or quieter, and how to put in a sound of your own.

If the graphics card gives up before the start screen is there, open <http://localhost:5173/?quality=low>: that always starts on Low.

At the top of the start screen you choose between Free Drive, Off-Road, Delivery and Driving School. A delivery and a lesson are scored with points and up to three stars, a trail is driven against the clock, and the
browser keeps your best results.

On the start screen you also choose the time of day and the weather: clear, fog, or rain that makes the road slippery. You can
change both in the middle of a drive: press Escape. The new weather then moves in little by little while you drive on. The clock can
stand still, run in real time, or let an hour go by in two minutes. Below the weather you choose how much traffic there is, from an empty road to a holiday weekend.
That works in the middle of a drive, too.

Browsers allow no sound before your first click or key. The slider next to **Sound**, on the start screen and in the menu, sets how loud the game is, and 0 turns the sound off and on.

## Windows

There is a version to install, which works without internet and lets steering wheels push back: [docs/WINDOWS.md](docs/WINDOWS.md).

## Controls

Choose the car, the supercar, the SUV, the open 4x4, or the truck, empty or full, on the start screen. Deliveries and lessons bring their own. These are the keys you need first; **Change controls** there shows them all and lets you
change them. Headlights, high beams and windshield wipers look after themselves; 5, 6 and 7 switch them by hand, and 8 the hazard lights.
[docs/CONTROLS.md](docs/CONTROLS.md) has the full list, and explains gamepads and steering wheels.

| Key | Gamepad | Action |
|---|---|---|
| W, S or up, down | Triggers | Accelerate, brake. To reverse, stop, then brake once more |
| A, D or left, right | Left stick | Steer |
| Space | A | Parking brake |
| E, Q | B, X | Shift up, down by hand |
| C | Right bumper | Next view: behind, driver's seat, hood, all around |
| Drag, or J, L, I, K | Right stick | Look around |
| O | Right stick pressed | Look back |
| V | Left bumper | Truck: engine brake, three steps and off |
| V, G, Z | Left bumper held, with the direction pad | 4x4: 2H, 4H or 4L, lockers, hill descent control |
| ', \\, ], [ | Left bumper held, with direction pad left, A, B, X | 4x4: tire pressure, winch on or off, pull in, let out |
| Comma, period (< and >) | Direction pad, left, right | Turn signals. They go off by themselves after a turn |
| Y | Left stick pressed | Horn |
| G | None at first | Truck: let the trailer go. To pick it up again, back up to it slowly |
| Z | Direction pad, down | Truck: mirrors on the screen |
| P | Direction pad, up | Auto-drive |
| R | Y | Back onto the road, or back on the trail |
| M, Escape | Small buttons | Route map, menu |
| H | None at first | Help. It is in the menu too |

Hold a key longer to press harder: a tap on the brake is gentle, holding it down is an emergency stop. After stopping, the vehicle
stays put until you accelerate. With the full truck, go down hills with the engine brake on, and take bends well below the speed limit:
[docs/TRUCK.md](docs/TRUCK.md) says why.

## Where things are

| Folder | What is in it |
|---|---|
| `src/config/physics.ts` | **Every physics number you may want to tune**, with units, in one file |
| `src/config/graphics.ts` | Low, Medium and High picture settings |
| `src/config/conditions.ts` | Time of day and weather: the date, what clear weather, fog and rain are like, and how fast they change |
| `src/config/controls.ts`, `wheels.ts` | Default keys and buttons, sliders, dead zones; steering wheels that the game knows |
| `src/config/gauges.ts`, `wipers.ts` | The scales of the gauges on both dashboards; how fast the windshield wipers go, and at how much water |
| `src/config/traffic.ts` | How many others there are at each setting, which kinds of vehicles, and how people drive them: how fast, how close, how patient |
| `src/config/trafficModels.ts` | The vehicles of the traffic: sizes, wheels, lamps and colors. How heavy and strong they are stands in `physics.ts` |
| `src/config/sound.ts`, `voices.ts`, `trailSounds.ts`, `engineSounds.ts` | How loud everything is, what the sounds are made of and when one hears them, and the engines. `engineLoudness.ts` is made by `npm run engines` |
| `src/config/modes.ts` | What costs points in deliveries and lessons, how much time there is, when stars are earned, and the clock on the trails |
| `src/config/signals.ts` | The turn signals: how fast they blink, and when they go off by themselves |
| `src/map/` | Loading and streaming map sections, the road's geometry, and where puddles stand on it |
| `src/conditions/` | The clock, where sun and moon stand, the weather of the moment, and how wet the road is |
| `src/world/` | What you see: terrain, rocks, road, bridges, signs, sea, plants. Sky, clouds, haze, fog and the light from them are in `atmosphere/`, headlights and all other lamps in `light/`, falling rain and its splashes in `weather/` |
| `src/vehicles/` | The cars, the 4x4s, the truck with its trailer, and auto-drive. Tires, springs, engines, gearboxes and brakes are in `parts/`, what only a 4x4 has in `offroad/`, gauges and dashboard screens in `cockpit/` |
| `src/traffic/` | The other drivers: who comes and goes, how they follow, pull over, turn off and drive around things. The picture of their vehicles is in `draw/`: [docs/notes/traffic.md](docs/notes/traffic.md) |
| `src/modes/` | Free Drive, Off-Road, Delivery and Driving School: who watches the drive, takes off points, keeps the time and knows the bays. Where the deliveries go, what the lessons are and where the checkpoints of the trails stand is in `public/maps/big-sur/course.json` |
| `src/physics/`, `src/cameras/`, `src/input/` | Solid ground, rails, signs and traffic, and what a crash does; views; keyboard, gamepads and steering wheels |
| `src/render/` | Drawing the picture, the glare of bright lamps and their glow in fog, the mirrors, the light inside the cabins, and the water on their windows |
| `src/effects/` | Tire marks, dust, brake smoke, and on wet roads spray and tracks in the water |
| `src/sound/` | Everything one hears: the engines are worked out in `engine/`, each kind of sound has a file in `voices/`, and the mixing desk decides how loud it all comes out: [docs/notes/sound.md](docs/notes/sound.md) |
| `src/game/` | Puts it all together: what happens in every frame (`Game.ts`), where the vehicle is, what the keys do, what the signs on the screen say, and how one gets back on the road or the trail |
| `src/assets/`, `src/core/` | Loading models, and putting right what Blender leaves behind; small helpers that everything else uses |
| `src/ui/` | Menus, gauges on the screen and the route map. The controls screen is in `controls/` |
| `public/maps/` | Finished map data, one folder per section |
| `public/models/` | GLB models, those of the traffic in `traffic/`. Replace any with your own from Blender: [docs/MODELS.md](docs/MODELS.md) |
| `public/sounds/` | Recordings, as MP3. Replace any with your own: [docs/SOUNDS.md](docs/SOUNDS.md) |
| `public/signs/` | Road sign faces as SVG |
| `public/textures/` | Pictures of asphalt, ground, rock and foam |
| `public/sky/` | The list of stars and the face of the moon |
| `tools/` | Scripts that made the map, models, plants, textures, recordings, and the files for the sky. Not needed to play |
| `tests/` | What `npm test` and `npm run test:browser` check. Not needed to play |

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Play while editing; saving a file reloads the running game |
| `npm run build` | Makes a finished copy in `dist/` for any web host. `npm run preview` shows it |
| `npm run build:share` | The same in `dist-share/`, for web hosts that refuse binary files or send everything as it is: map data and models become text, and the models are packed first |
| `npm run measure` | Tests the car (0 to 60, braking, skidpad...) on dry and wet roads and compares it with real ones: [docs/CAR.md](docs/CAR.md) |
| `npm run measure -- supercar` | The same for the supercar, on a dry road and one wet stop, next to real ones of the 1990s and to what we aimed at |
| `npm run measure -- suv`, `-- open4x4` | The same for the two 4x4s, on the road and off it: [docs/OFFROAD.md](docs/OFFROAD.md#test-sheet) |
| `npm run measure -- truck` | The same for the truck (hills, air brakes, hot drums, tipping over...): [docs/TRUCK.md](docs/TRUCK.md) |
| `npm test` | Checks the map, the models, the car, the truck, the traffic and the sounds, crashes into every guardrail, and drives the whole route in both directions with the car, the supercar and the truck, in the rain and at night too, and long stretches of it among others. A robot makes every delivery and takes every lesson. Other pretended drivers take both 4x4s over the hard places of the three trails, through the creeks and out of trouble with the winch. That takes about an hour on four cores |
| `npm run test:weather` | Drives the whole route with every vehicle in every weather, by day and by night: 30 rides in about an hour |
| `npm run test:browser` | Plays the real game in a hidden browser, one test after the other, for some hours. With `-- views truck` it runs only the tests with these names. It needs [Playwright](https://playwright.dev/), once: `npm install --no-save playwright`, then `npx playwright install chromium`. After `npx playwright install firefox` one of the tests runs in Firefox, too |
| `node tests/e2e/budget.mjs high` | Counts what the picture quality `low`, `medium` or `high` asks of a computer: what is drawn, downloaded and kept in memory, at every hour and in every weather, on the highway and on the trails. That takes about half an hour, or one to seven minutes for one part, such as `high start`. `node tests/e2e/memory.mjs` tells whether anything is left behind in memory. Both need Playwright too |
| `npm run traffic -- suv` | Makes the two plainer versions, for the distance, of a vehicle of the traffic that you have made yourself: [docs/MODELS.md](docs/MODELS.md#traffic) |
| `npm run windows` | Makes the installer of the Windows version: [docs/WINDOWS.md](docs/WINDOWS.md) |
| `npm run engines` | Measures how loud the engines are. Run it after changing `src/config/engineSounds.ts` |
| `npm run models` | Regenerates the placeholder models (keeps ones you replaced). With `-- sedan` only the car, with `-- supercar` only the supercar |
| `npm run cabin -- sedan` | Works out light and shade inside your own car model, or with `supercar` or `tractor` inside those: [docs/MODELS.md](docs/MODELS.md#inside-a-cabin) |

If you show the game in a frame on another web page and give that frame a `sandbox`, it needs at least `allow-scripts` and
`allow-same-origin`. With `allow="fullscreen; screen-wake-lock"` the screen also stays on while somebody drives with a gamepad or a wheel.

## More

- [Low, Medium and High: what they show and what they need](docs/GRAPHICS.md)
- [Free Drive, Off-Road, Delivery and Driving School: trails, points, loads and lessons](docs/MODES.md)
- [Keyboard, gamepad and steering wheel](docs/CONTROLS.md)
- [The car, and how to tune it](docs/CAR.md)
- [The truck, and how to tune it](docs/TRUCK.md)
- [The 4x4s off the road: what helps where, the winch, water, and how to tune them](docs/OFFROAD.md)
- [Adding Monterey, San Simeon, Malibu and Santa Monica](docs/ADDING_MAP_SECTIONS.md)
- [Map file format](docs/MAP_FORMAT.md)
- [Putting in your own sounds](docs/SOUNDS.md)
- [Road signs, and what happens when you hit one](docs/SIGNS.md)
- [About the bridges](docs/BRIDGES.md)
- [How the others drive, and where the numbers come from](docs/notes/traffic.md)
- [How the sound fits together, and how to look at it](docs/notes/sound.md)
- [The invented names of the vehicles, and what was looked up](docs/notes/names.md)
- What was learned about [graphics](docs/notes/three.md) and [physics](docs/notes/rapier.md) on the way, for programmers
- [Credits and licenses](CREDITS.md). The OpenStreetMap credit must stay visible in the game. Every build has a copy of this page in it.
