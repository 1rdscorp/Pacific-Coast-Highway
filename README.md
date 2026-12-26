# Pacific Coast Highway

A driving simulator of California's Highway 1 that runs in the browser. The first map is the real Big Sur coast, 14.7 miles
(23.6 km) from Garrapata State Park to Point Sur Lighthouse, built from OpenStreetMap, 1 m lidar and aerial photos.

**Status: Stage 5 of 7, graphics.** The whole route is in, with a 3,500 lb sedan and an 80,000 lb tractor-trailer that you can sit in and drive
with the keyboard, a gamepad, or a steering wheel with pedals. Drive at any hour from sunrise to night, with working headlights, in clear weather,
in coastal fog, or in rain that makes the road slippery. Surf breaks on the rocks, and cliffs, plants and asphalt look like those on this
coast. [docs/STAGES.md](docs/STAGES.md) lists what comes next.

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

**Which browsers we have tried.** Every test runs in Chromium 159, on which Chrome and Edge are built. In Firefox 155 we have tried the start on Low, and pictures of the sea,
the road and the weather on Low and Medium. Both ran on a computer without a graphics card, where a program paints in its place. Nobody has tried Safari yet, nor any
browser on a real card. In Firefox the loading screen takes longer: it prepares the graphics there, which Chrome and Edge do while you are already in the menu.

If the graphics card gives up before the start screen is there, open <http://localhost:5173/?quality=low>: that always starts on Low.

On the start screen you also choose the time of day and the weather: clear, fog, or rain that makes the road slippery. You can
change both in the middle of a drive: press Escape. The new weather then moves in little by little while you drive on. The clock can
stand still, run in real time, or let an hour go by in two minutes.

## Controls

Choose the car or the truck, empty or full, on the start screen. These are the keys you need first; **Change controls** there shows them all and lets you
change them. Headlights, high beams and windshield wipers look after themselves; 5, 6 and 7 switch them by hand.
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
| G | Direction pad, left | Truck: let the trailer go. To pick it up again, back up to it slowly |
| Z | Direction pad, down | Truck: mirrors on the screen |
| P | Direction pad, up | Auto-drive |
| R | Y | Back onto the road |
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
| `src/map/` | Loading and streaming map sections, the road's geometry, and where puddles stand on it |
| `src/conditions/` | The clock, where sun and moon stand, the weather of the moment, and how wet the road is |
| `src/world/` | What you see: terrain, rocks, road, bridges, signs, sea, plants. Sky, clouds, haze, fog and the light from them are in `atmosphere/`, headlights and all other lamps in `light/`, falling rain and its splashes in `weather/` |
| `src/vehicles/` | The car, the truck with its trailer, and auto-drive. Tires, springs, engines, gearboxes and brakes are in `parts/`, gauges and dashboard screens in `cockpit/` |
| `src/physics/`, `src/cameras/`, `src/input/` | Solid ground, rails and signs; views; keyboard, gamepads and steering wheels |
| `src/render/` | Drawing the picture, the glare of bright lamps and their glow in fog, the mirrors, the light inside the cabins, and the water on their windows |
| `src/effects/` | Tire marks, dust, brake smoke, and on wet roads spray and tracks in the water |
| `src/game/` | Puts it all together: what happens in every frame |
| `src/assets/`, `src/core/` | Loading models, and putting right what Blender leaves behind; small helpers that everything else uses |
| `src/ui/` | Menus, gauges on the screen and the route map. The controls screen is in `controls/` |
| `public/maps/` | Finished map data, one folder per section |
| `public/models/` | GLB models. Replace any with your own from Blender: [docs/MODELS.md](docs/MODELS.md) |
| `public/signs/` | Road sign faces as SVG |
| `public/sky/` | The list of stars and the face of the moon |
| `tools/` | Scripts that made the map, models, plants, textures, and the files for the sky. Not needed to play |
| `tests/` | What `npm test` and `npm run test:browser` check. Not needed to play |

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Play while editing; saving a file reloads the running game |
| `npm run build` | Makes a finished copy in `dist/` for any web host. `npm run preview` shows it |
| `npm run build:share` | The same in `dist-share/`, for web hosts that refuse binary files |
| `npm run measure` | Tests the car (0 to 60, braking, skidpad...) on dry and wet roads and compares it with real ones: [docs/CAR.md](docs/CAR.md) |
| `npm run measure -- truck` | The same for the truck (hills, air brakes, hot drums, tipping over...): [docs/TRUCK.md](docs/TRUCK.md) |
| `npm test` | Checks the map, the models, the car and the truck, crashes into every guardrail and drives the whole route in both directions with both, in the rain and at night too. That takes 4 to 12 minutes, depending on the computer |
| `npm run test:weather` | Drives the whole route with every vehicle in every weather, by day and by night: 30 rides in about an hour |
| `npm run test:browser` | Plays the real game in a hidden browser, for an hour or so. With `-- views truck` it runs only the tests with these names. It needs [Playwright](https://playwright.dev/), once: `npm install --no-save playwright`, then `npx playwright install chromium`. After `npx playwright install firefox` one of the tests runs in Firefox, too |
| `node tests/e2e/budget.mjs high` | Counts what the picture quality `low`, `medium` or `high` asks of a computer: what is drawn, downloaded and kept in memory, at every hour and in every weather. `node tests/e2e/memory.mjs` tells whether anything is left behind in memory. Both need Playwright too |
| `npm run models` | Regenerates the placeholder models (keeps ones you replaced). With `-- sedan` only the car |
| `npm run cabin -- sedan` | Works out light and shade inside your own car model, or your own truck with `tractor`: [docs/MODELS.md](docs/MODELS.md#inside-a-cabin) |

If you show the game in a frame on another web page and give that frame a `sandbox`, it needs at least `allow-scripts` and
`allow-same-origin`. With `allow="fullscreen; screen-wake-lock"` the screen also stays on while somebody drives with a gamepad or a wheel.

## More

- [Low, Medium and High: what they show and what they need](docs/GRAPHICS.md)
- [Keyboard, gamepad and steering wheel](docs/CONTROLS.md)
- [The car, and how to tune it](docs/CAR.md)
- [The truck, and how to tune it](docs/TRUCK.md)
- [Adding Monterey, San Simeon, Malibu and Santa Monica](docs/ADDING_MAP_SECTIONS.md)
- [Map file format](docs/MAP_FORMAT.md)
- [Road signs, and what happens when you hit one](docs/SIGNS.md)
- [About the bridges](docs/BRIDGES.md)
- [Credits and licenses](CREDITS.md). The OpenStreetMap credit must stay visible in the game. Every build has a copy of this page in it.
