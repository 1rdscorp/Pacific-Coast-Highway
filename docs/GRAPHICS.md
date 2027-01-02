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

The first four rows were counted by `node tests/e2e/budget.mjs`.

| | Low | Medium | High |
|---|---|---|---|
| Download until you can drive | 25 MB | 30 MB | 30 MB |
| Memory on the graphics card at 1920 x 1080 | 0.2 GB; 0.3 GB with smooth edges | 0.4 GB; 0.5 GB with smoother edges | 0.7 GB |
| Things drawn in one frame, at most, without the mirrors | 180 | 370 | 440 |
| Triangles in one frame, at most, without the mirrors | 0.7 million | 3.4 million | 5.9 million |
| Computer it is made for | A laptop with Intel Iris Xe graphics, at 1366 x 768 | A gaming laptop, for example with an RTX 3060 or 4060, at 1920 x 1080 | GeForce RTX 4070 SUPER, at 1920 x 1080 |

The first row is for a car or a 4x4. With the truck it is 2 MB more. Cars and trucks of the traffic are not in it: they are downloaded one after the other when the first picture is there, 3 MB in all.
On a slow connection the first of them may come a moment after you have set off: only vehicles whose models have arrived are on the road. The page that `npm run build:share` makes packs all models to
less than half their size. The other rows are for a full road. How many vehicles there are hardly matters: all of them together are drawn in one go.

### Measured on a player's computer

A GeForce RTX 4060, a window of about 2560 x 1440, the Windows version 1.3.1, on the highway, read off F3. For 60 frames a second a frame may take 16.7 ms.

| Setting, and what it was like outside | Frames a second | Processor | Graphics card | Size of the picture |
|---|---|---|---|---|
| Medium, clear day | 104 | 5.4 ms | 6.4 ms | 100% |
| High, clear day | 71 | 4.7 ms | 11.1 ms | 100% |
| High, 10 PM, rain, full traffic | 48 | 6.4 ms | 19.5 ms | 86% |
| High, 11 PM, rain, from the driver's seat at another place, after an update of the graphics driver | 72 | 7.6 ms | 11.9 ms | 80% |

- **By day** such a card has room to spare on Medium, and holds 60 frames a second on High at 2560 x 1440. That is 1.8 times as many pixels as 1920 x 1080.
- **Night and rain** together are what costs on High: in the third row the card needed three quarters more time than by day, although the game had already made the picture smaller. At full size it would
  probably have been more than twice as long.
- **The last row** is another place and another view, so it does not tell how much of the difference is due to the new driver. Updating yours is worth a try all the same.

**What nobody has measured yet:** the trails, on any graphics card; an RTX 4070 SUPER at 1920 x 1080, for which High is made; and a laptop, for which Low is made. The computers on which the game is built have no
graphics card. For others we can only guess. Older and smaller cards, such as a GTX 1660 Ti or an RTX 3050, may need a smaller picture on Medium. Graphics inside older processors, such as Intel UHD 620, are four to
five times slower than Iris Xe: there the game draws a smaller picture on Low as well, down to 60% of the width and height, and may still not reach 60 frames a second.

### What the trails cost

On a trail the ground fills the picture where the highway has asphalt, sea and sky, and no pixel in the game takes longer than one of the ground. We have counted what is drawn, and had the same pictures painted by the
processor, which takes ten seconds for each. That tells how two places compare there, and only roughly how they do on a graphics card.

- **High, by day:** things drawn and triangles are about the same as on the highway. But a picture on a trail takes the processor a fifth to three fifths longer than one at the heaviest place of the highway. Nearly all of
  that is for keeping the ground sharp at a flat angle, which graphics cards do much faster: without it the difference is 5 to 7%. So we expect that a card which holds 71 frames a second on the highway gets 55 to 65 on a
  trail. If it gets less, the game draws fewer pixels.
- **High, at night in the rain,** and **Medium:** about the same as on the highway.
- **The highway** draws up to a quarter more things than it would without trails, in the half mile around each place where one begins. That is still less than at its heaviest places.

If you have a minute: start on Condor Ladder on High by day, press F3 at the trailhead and some way up, and tell us the two lines. If trails are too slow for you on High, try 4 in place of 16 for `anisotropy` first.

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
| `trails` | How far ruts and ledges of a trail are drawn. It makes little difference |
| `anisotropy` | How sharp the ground and the road stay at a flat angle. Counts most on trails |
| `mirrors` | Size of the pictures in the mirrors, and how many are painted in one frame |
| `traffic` | How far cars and trucks show their finest shape, and how many of them light the road at night. How many there are hardly matters |

Afterward run `node tests/e2e/budget.mjs high` (or `medium`, or `low`). It tells whether the setting still fits what we allow it, and `docs/notes/three.md` tells how it was measured.
