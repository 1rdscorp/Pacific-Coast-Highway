# Pacific Coast Highway

A driving simulator of California's Highway 1 that runs in the browser. The first map is the real Big Sur coast, 14.7 miles
(23.6 km) from Garrapata State Park to Point Sur Lighthouse, built from OpenStreetMap, 1 m lidar and aerial photos.

**Status: Stage 4 of 7, cameras and controls.** The whole route is in, with a 3,500 lb sedan and an 80,000 lb tractor-trailer. You can sit
in both: the gauges, screens and mirrors in the cabins work. Drive with the keyboard, a gamepad, or a steering wheel with pedals, and change
every key and how sensitive it all is. [docs/STAGES.md](docs/STAGES.md) lists what comes next.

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

Choose Low, Medium or High on the start screen. Low is meant for ordinary laptops, High for gaming PCs. F3 (or the backquote
key) shows the frame rate and the load on every tire. If your computer cannot hold about 55 frames a second, the game draws a
slightly smaller picture until it can. Everything each setting does is in `src/config/graphics.ts`.

## Controls

Choose the car or the truck, empty or full, on the start screen. These are the keys you need first; **Change controls** there shows them all and lets you
change them. [docs/CONTROLS.md](docs/CONTROLS.md) has the full list, and explains gamepads and steering wheels.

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
| `src/config/controls.ts`, `wheels.ts` | Default keys and buttons, sliders, dead zones; steering wheels that the game knows |
| `src/config/gauges.ts` | The scales of the gauges on both dashboards |
| `src/map/` | Loading and streaming map sections, and the road's geometry |
| `src/world/` | What you see: terrain, road, bridges, signs, sea, sky, plants |
| `src/vehicles/` | The car, the truck with its trailer, and auto-drive. Tires, springs, engines, gearboxes and brakes are in `parts/`, gauges and dashboard screens in `cockpit/` |
| `src/physics/`, `src/cameras/`, `src/input/` | Solid ground, rails and signs; views; keyboard, gamepads and steering wheels |
| `src/render/` | Drawing the picture, the mirrors, and the light inside the cabins |
| `src/effects/` | Tire marks, dust and brake smoke |
| `src/game/` | Puts it all together: what happens in every frame |
| `src/assets/`, `src/core/` | Loading models, and putting right what Blender leaves behind; small helpers that everything else uses |
| `src/ui/` | Menus, gauges on the screen and the route map. The controls screen is in `controls/` |
| `public/maps/` | Finished map data, one folder per section |
| `public/models/` | GLB models. Replace any with your own from Blender: [docs/MODELS.md](docs/MODELS.md) |
| `public/signs/` | Road sign faces as SVG |
| `tools/` | Scripts that made the map, models and textures. Not needed to play |

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Play while editing; saving a file reloads the running game |
| `npm run build` | Makes a finished copy in `dist/` for any web host. `npm run preview` shows it |
| `npm run build:share` | The same in `dist-share/`, for web hosts that refuse binary files |
| `npm run measure` | Tests the car (0 to 60, braking, skidpad...) and compares it with real ones: [docs/CAR.md](docs/CAR.md) |
| `npm run measure -- truck` | The same for the truck (hills, air brakes, hot drums, tipping over...): [docs/TRUCK.md](docs/TRUCK.md) |
| `npm test` | Checks the map, the models, the car and the truck, crashes into every guardrail and drives the whole route in both directions with both. That takes 3 to 10 minutes, depending on the computer |
| `npm run test:browser` | Plays the real game in a hidden browser, for an hour or so. With `-- views truck` it runs only the tests with these names. It needs [Playwright](https://playwright.dev/), once: `npm install --no-save playwright`, then `npx playwright install chromium` |
| `node tests/e2e/budget.mjs high` | Counts what the graphics card has to draw, on `low`, `medium` or `high`. It needs Playwright too |
| `npm run models` | Regenerates the placeholder models (keeps ones you replaced) |
| `npm run cabin -- sedan` | Works out light and shade inside your own car model, or your own truck with `tractor`: [docs/MODELS.md](docs/MODELS.md#inside-a-cabin) |

If you show the game in a frame on another web page and give that frame a `sandbox`, it needs at least `allow-scripts` and
`allow-same-origin`. With `allow="fullscreen; screen-wake-lock"` the screen also stays on while somebody drives with a gamepad or a wheel.

## More

- [Keyboard, gamepad and steering wheel](docs/CONTROLS.md)
- [The car, and how to tune it](docs/CAR.md)
- [The truck, and how to tune it](docs/TRUCK.md)
- [Adding Monterey, San Simeon, Malibu and Santa Monica](docs/ADDING_MAP_SECTIONS.md)
- [Map file format](docs/MAP_FORMAT.md)
- [Road signs, and what happens when you hit one](docs/SIGNS.md)
- [About the bridges](docs/BRIDGES.md)
- [Credits and licenses](CREDITS.md). The OpenStreetMap credit must stay visible in the game.
