# Low, Medium and High

You choose the picture quality on the start screen, or in the menu while driving. The game suggests one the first time, by the name of
your graphics card. It remembers what you choose. Every number behind the three settings is in `src/config/graphics.ts`, each with an
explanation, so you can change them.

## What you see

All three settings have the same route, the same cars, the same hours of the day, the same weather, working headlights and mirrors, and the
car drives the same on all of them. On the trails, too: every rock, rut and ledge that a wheel can feel is there on all three. They differ in how much is drawn, and how finely.

| | Low | Medium | High |
|---|---|---|---|
| Made for | Ordinary laptops with graphics inside the processor | Gaming laptops, older graphics cards | GeForce RTX 4070 SUPER at 1920 x 1080 |
| Size of the picture | 80% of the window; all of it if the card has time left | 85%, or all of it; sharper on screens with small pixels | 100%, sharper on screens with small pixels |
| Edges | Smoothed afterward; 4 samples per pixel if the card has time left | 2 samples per pixel, or 4 | 4 samples per pixel |
| Shadows of the sun and the moon | Of hills, banks, cliffs and clouds, and a soft one under the vehicle | Of everything, up to 175 yards | Of everything, finer, up to 260 yards |
| Shadows in your own headlights | No | No | Yes |
| Road surface | Plain asphalt; amber reflectors only in your headlights | Cracks, repairs, rumble strips and amber reflectors | The same |
| Rock faces beside the road | The aerial photo with grain | Ledges and cracks up to 110 yards | Ledges and cracks up to 200 yards |
| Loose rocks | A few large ones | Most | All |
| Ruts, ledges and holes of a trail | Up to 65 yards | Up to 110 yards | Up to 150 yards |
| Small stones on a trail | A few | Most | All |
| Ground close by | One pattern for all | Nine kinds of ground | The same, twice as fine |
| Plants | A third, up to 130 yards | Two thirds, up to 240 yards | All, up to 415 yards |
| Plants in the wind | Stand still | Move | Move |
| Sea | Swell, surf, foam | Finer waves, foam that drifts and lasts, water one can look into | The same, finer |
| Wet road | Mirrors the sky and lamps | Mirrors everything beside it too | The same, finer |
| Cars and trucks in traffic | Fine details up to 25 yards | Up to 45 yards, with shadows | Up to 55 yards, with shadows |
| Headlights of others that light the road | The 2 nearest | The 4 nearest | The 6 nearest |
| Glow around bright lights | At night | Day and night | Day and night |
| Drops of rain in the air | 2,600 | 5,500 | 9,000 |

## What it needs

The first four rows were counted by `node tests/e2e/budget.mjs`. The last one is an estimate.

| | Low | Medium | High |
|---|---|---|---|
| Download until you can drive | 24 MB | 29 MB | 29 MB |
| Memory on the graphics card at 1920 x 1080 | 0.2 GB; 0.3 GB with smooth edges | 0.4 GB; 0.5 GB with smoother edges | 0.7 GB |
| Things drawn in one frame, at most, without the mirrors | 180 | 370 | 440 |
| Triangles in one frame, at most, without the mirrors | 0.7 million | 3.4 million | 5.9 million |
| Computer it is made for | A laptop with Intel Iris Xe graphics, at 1366 x 768 | A gaming laptop, for example with an RTX 3060 or 4060, at 1920 x 1080 | GeForce RTX 4070 SUPER, at 1920 x 1080 |
| Our estimate of the time that its graphics card needs for a frame | 6 ms | 12 ms | 9 ms |

Cars and trucks of the traffic are not in the first row: they are downloaded one after the other when the first picture is there, 3 MB in all. On a slow connection the first of them may come a moment after you
have set off: only vehicles whose models have arrived are on the road. The page that `npm run build:share` makes packs all models to less than half their size. The other rows are for a full road. How many
vehicles there are hardly matters: all of them together are drawn in one go.

For 60 frames a second a frame may take 16.7 ms. Older cards for games, such as a GTX 1660 Ti, and small ones, such as an RTX 3050, need about
20 ms on Medium: there the game draws a smaller picture. Graphics inside older processors, such as Intel UHD 620, are four to five times slower than
Iris Xe. There the game draws an even smaller one on Low, down to 60% of the width and height, and may still not reach 60 frames a second.

**We could not try the game on a real graphics card.** The computers on which it was built have none, so nobody has seen its true frame rate
yet. The estimates come from the time that every part of the picture takes on a processor, and from what the makers say about their
cards. They are for a clear day, and may be off by a factor of two either way. In fog, in rain and at night a frame takes 10 to 40% longer.
The first real numbers will be yours.

## What the game does by itself

- If it cannot hold about 55 frames a second, it draws fewer pixels, as few as needed, and more again when there is room. Everything else
  stays as it is.
- Chrome and Edge tell on most computers how long the graphics card works on a frame. Then the game knows whether it is the card that is slow, and
  leaves the picture alone if it is something else. Without that, as in Firefox and Safari, it has to try: the picture is coarser for a second or two. If
  that does not help it waits twice as long before each next try, up to five to eight minutes.
- If fewer than 28 frames a second come for ten seconds in spite of that, a message says what to do: choose a lower quality, or on Low close other
  programs or make the window smaller. It comes once per visit for each quality.
- If the card has two thirds of its time left, Low and Medium draw the full size of the window, and with smoother edges.
- The size starts at 100% again whenever you choose a quality.

## If it does not run smoothly

1. Press F3 while driving. The first line shows frames per second, milliseconds that the processor (CPU) and the graphics card (GPU) need for a
   frame, and the size of the picture. The second line shows on which part of the picture the card spends its time. A question mark means that your browser does not tell.
2. If GPU is above 15 ms, choose a lower quality or a smaller window.
3. If CPU is above 15 ms, close other programs and browser tabs. A laptop should be plugged in: on battery many hold every page to 30 frames a second.
4. If the card seems far too slow for what it is, the browser may be using the wrong one, or none. In Chrome open `chrome://gpu` and look for the name of
   your card. "SwiftShader" means none: turn on hardware acceleration in the browser's settings. On a laptop with two graphics cards, tell Windows in Settings,
   System, Display, Graphics that the browser shall use the fast one.
5. Fog, rain and night take more than a clear day, and the driver's seat takes more than the view from behind, because of the mirrors.

If you want to tell us how it runs, the two lines of F3, the quality, the size of the window and the name of your card are all we need.

## Changing a setting

`src/config/graphics.ts` has one line for everything in the table above, for each of the three. These make the most difference:

| Line | What it changes |
|---|---|
| `renderScale`, `maxPixelRatio` | How many pixels are drawn. The surest way to make everything faster |
| `msaa` | Samples per pixel for smooth edges |
| `spare` | Both of these for a graphics card that has time left |
| `plantDensity`, `plantDistance` | On High more than a third of all triangles are plants |
| `shadows`, `lamps.shadows` | Shadows draw everything around you once more, at night in your headlights too |
| `terrain.detail`, `crags`, `rocks` | How far the land shows its finest shape |
| `wetRoad`, `fog` | What rain and fog cost |
| `mirrors` | Size of the pictures in the mirrors, and how many are painted in one frame |
| `traffic` | How far cars and trucks show their finest shape, and how many of them light the road at night. How many there are hardly matters |

Afterward run `node tests/e2e/budget.mjs high` (or `medium`, or `low`). It tells whether the setting still fits what we allow it, and `docs/notes/three.md` tells how it was measured.
