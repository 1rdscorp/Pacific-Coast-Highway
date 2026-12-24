# Pacific Coast Highway

A driving simulator of California's Highway 1 that runs in the browser. The first map is the real Big Sur coast, 23.6 km
from Garrapata State Park to Point Sur Lighthouse, built from OpenStreetMap, 1 m lidar and aerial photos.

**Status: Stage 2 of 7, the car.** The whole route is in, and a 3,500 lb sedan with real tires, springs, weight transfer, anti-lock
brakes and an 8-speed automatic that you can also shift by hand. Signs and marker posts give way when you hit them.
[docs/STAGES.md](docs/STAGES.md) lists what comes next.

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

| Key | Action |
|---|---|
| W, S or up, down | Accelerate, brake. To reverse, stop, then hold the brake |
| A, D or left, right | Steer |
| Space | Parking brake |
| E, Q | Shift up, down by hand. The automatic takes over again after 8 seconds on the throttle, or when the car stops |
| T | Automatic or manual shifting |
| X | Stability control on, off |
| C | Chase or hood camera |
| F | Free camera: WASD to move, E and Q up and down, Shift for speed, drag to look |
| P | Auto-drive |
| R | Back onto the road |
| N, B | Next, previous landmark, the way you are heading |
| M | Route map, click to jump |
| H | Help |
| Escape | Menu |

Hold a key longer to press harder: a tap on the brake is gentle, holding it down is an emergency stop. After stopping, the car
stays put until you accelerate. Remappable keys, gamepad and steering wheel arrive in Stage 4.

## Where things are

| Folder | What is in it |
|---|---|
| `src/config/physics.ts` | **Every physics number you may want to tune**, with units, in one file |
| `src/config/graphics.ts` | Low, Medium and High picture settings |
| `src/map/` | Loading and streaming map sections, and the road's geometry |
| `src/world/` | What you see: terrain, road, bridges, signs, sea, sky, plants |
| `src/vehicles/` | The car and auto-drive. Tires, springs, engine, gearbox and brakes are in `parts/` |
| `src/physics/`, `src/cameras/`, `src/input/` | Solid ground, rails and signs; views; keys |
| `src/effects/` | Tire marks and dust |
| `src/ui/` | Menus, gauges and the route map |
| `public/maps/` | Finished map data, one folder per section |
| `public/models/` | GLB models. Replace any with your own from Blender: [docs/MODELS.md](docs/MODELS.md) |
| `public/signs/` | Road sign faces as SVG |
| `tools/` | Scripts that made the map, models and textures. Not needed to play |

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Play while editing; saving a file reloads the running game |
| `npm run build` | Makes a finished copy in `dist/` for any web host |
| `npm run measure` | Tests the car (0 to 60, braking, skidpad...) and compares it with real ones: [docs/CAR.md](docs/CAR.md) |
| `npm test` | Checks the map and the car, crashes into every guardrail and drives the whole route in both directions, about two minutes |
| `npm run test:browser` | Plays the real game in a hidden browser for several minutes. It needs [Playwright](https://playwright.dev/), once: `npm install --no-save playwright`, then `npx playwright install chromium` |
| `npm run models` | Regenerates the placeholder models (keeps ones you replaced) |

## More

- [The car, and how to tune it](docs/CAR.md)
- [Adding Monterey, San Simeon, Malibu and Santa Monica](docs/ADDING_MAP_SECTIONS.md)
- [Map file format](docs/MAP_FORMAT.md)
- [Road signs, and what happens when you hit one](docs/SIGNS.md)
- [About the bridges](docs/BRIDGES.md)
- [Credits and licenses](CREDITS.md). The OpenStreetMap credit must stay visible in the game.
