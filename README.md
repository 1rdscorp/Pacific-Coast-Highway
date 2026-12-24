# Pacific Coast Highway

A driving simulator of California's Highway 1 that runs in the browser. The first map is the real Big Sur coast, 23.6 km
from Garrapata State Park to Point Sur Lighthouse, built from OpenStreetMap, 1 m lidar and aerial photos.

**Status: Stage 1 of 7, the route.** The road, bridges, guardrails, pullouts, signs, cliffs, hills and sea are in, with a
simple stand-in car so you can drive it. [docs/STAGES.md](docs/STAGES.md) lists what comes next.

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

Choose Low, Medium or High on the start screen. Low is meant for ordinary laptops, High for gaming PCs. The backquote key
(or F3) shows the frame rate. If your computer cannot hold about 55 frames a second, the game draws a slightly smaller
picture until it can. Everything each setting does is in `src/config/graphics.ts`.

## Controls

| Key | Action |
|---|---|
| W, S or up, down | Accelerate, brake. Hold brake at a standstill to reverse |
| A, D or left, right | Steer |
| Space | Handbrake |
| C | Chase or hood camera |
| F | Free camera: WASD to move, E and Q up and down, Shift for speed, drag to look |
| P | Auto-drive |
| R | Back onto the road |
| N, B | Next, previous landmark, the way you are heading |
| M | Route map, click to jump |
| H | Help |
| Escape | Menu |

Remappable keys, gamepad and steering wheel arrive in Stage 4.

## Where things are

| Folder | What is in it |
|---|---|
| `src/config/physics.ts` | **Every physics number**, with units, in one file |
| `src/config/graphics.ts` | Low, Medium and High picture settings |
| `src/map/` | Loading and streaming map sections, and the road's geometry |
| `src/world/` | What you see: terrain, road, bridges, signs, sea, sky, plants |
| `src/physics/`, `src/vehicles/`, `src/cameras/`, `src/input/` | Driving |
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
| `npm test` | Checks the map, crashes into every guardrail and drives the whole route in both directions, about a minute |
| `npm run test:browser` | Plays the real game in a hidden browser. Needs [Playwright](https://playwright.dev/) with Chromium |
| `npm run models` | Regenerates the placeholder models (keeps ones you replaced) |

## More

- [Adding Monterey, San Simeon, Malibu and Santa Monica](docs/ADDING_MAP_SECTIONS.md)
- [Map file format](docs/MAP_FORMAT.md)
- [About the bridges](docs/BRIDGES.md)
- [Credits and licences](CREDITS.md). The OpenStreetMap credit must stay visible in the game.
