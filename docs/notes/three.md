# Three.js 0.188 notes

Measured while building Stages 1 to 4, kept for the stages that still need them. Everything here was tested in headless Chromium
without a real graphics card.

## Second views, such as the mirrors

How the mirrors work is told in `src/render/Mirrors.ts`. What to know before adding another view of the world, for example a screen in the
driver's seat:

- The game uses a reversed depth buffer. The stock `Reflector` and `Water` addons silently lose all reflected objects with it. An
  ordinary second camera that paints into a render target works.
- Swap left and right where the picture is shown. A camera with a flipped projection shows every surface from the inside.
- Shadows cost nothing extra: `SunShadows.lend(camera)` lets another camera use the shadow pictures of the main view, as far as those
  reach. Without it a second view shows false dark bands, for two reasons. The three pictures lie side by side in one texture, so
  a place outside one of them reads its neighbor. And a place further from the sun than the end of a picture is dark on graphics cards
  that keep depth as floating point.
- Paint it after the main view, with `shadowMap.autoUpdate` and `scene.matrixWorldAutoUpdate` off. Otherwise all shadows are painted
  again, and three.js goes through the whole scene once more to see what has moved.
- But then the main view shows a picture that is one frame old, and in the first frame after a change of view, vehicle or place a blank one or one from
  miles back. So decide before anything is painted which screens the camera will see, and paint those that are out of date first, with the shadows of the
  frame before. If the origin has just moved, those are a thousand meters away, and `lend` leaves them out. After a jump or a change of vehicle they know
  nothing of the vehicle: a mirror of the truck was a third brighter without its shade on the road. So those pictures are painted again in the next frame.
- A mesh that shows a picture must not be drawn while that picture is painted. `src/render/layers.ts` has a layer for what belongs only
  in the main view and one for what belongs only in the mirrors. Lights stay in layer 0, or every material is compiled again.
- Give the render target no depth texture. Then the sea does not look for the land in it, and guesses its own depth.
- three.js leaves out a mesh when a ball around it is out of view. For flat land and for copies along the whole road that ball is nearly
  always in view. `src/world/inView.ts` does better, which saves about a tenth of the draw calls in the main view and a quarter of them
  in a mirror.
- Two thirds of the land tiles in a mirror lie hidden behind nearer hills. Looking for them with a horizon over the height map was tried
  and dropped: it finds only one or two of about fifteen, because the far tiles are large and tall.
- `renderer.resetState()` switches reversed depth off. Call `renderer.state.buffers.depth.setReversed(true)` afterward.

## Light in a cabin

How it works is told in `src/vehicles/cabinLight.ts`, `src/render/CabinSun.ts` and `tools/models/shared/bake.mjs`. What was found on the way:

- The shadow pictures of the main view have pixels of 1.8 to 2.3 cm near the camera. On the door beside the driver the edge between sun and
  shade then jumped back and forth by up to 4 pixels of a 960 pixel wide page from frame to frame, because the car moves through the grid of the picture. In a
  picture of its own that is fixed to the car it moves by about 1 pixel per frame in a bend, always the same way, and not at all on a straight road.
- In a bend the sun moves around the car, and the grid of that picture turns with it. Details at the limit of the grid are found in one frame and missed in
  the next. A crack of 2 mm in the door was enough to make the trim behind it jump between 79 and 223 of 255: in the shade a little sunlight is a lot. So
  gaps of up to 2 pixels are closed after painting, by a shader that looks 2 pixels to either side of each one.
- The rest is a matter of fine pixels and soft edges. The picture covers a box around what is inside, as the sun sees it, instead of a ball. That makes its pixels
  2 to 4 mm wide in the sedan instead of 4 mm, for nothing. And an edge is the average of 5 x 5 pixels around any place between them, for the nine looks that
  it had taken before. `tests/e2e/light.mjs` turns the vehicles by 0.1 degrees per frame and counts pixels that get brighter and darker in turns by more than 6 of 255:
  of 816 x 459, in five looks round the sedan, there had been 2,300, and 320 were left; in three looks round the truck 700 and 80.
- The world's shadows are looked up a few meters towards the sun, outside the vehicle. So they still tell whether a hill hides the sun, and the coarse shadow of
  the car's own roof is not in the way of the fine one.
- With daylight cut down to what really gets in, a cabin is black in the picture. Half of the surfaces in the sedan get less than 12% of the daylight
  outside, in the truck less than 6%, and the film curve deepens that. So the light in the shade counts 4.5 times as much for whoever sits
  inside, as if the eyes had got used to it.
- A reflection of the dashboard on the windshield was tried and left out. Done right it adds so little light that one sees no dashboard in it, only a
  paler world, and it would cost a second look at every pixel of the window.

## The view from all around

How it works is told in `src/cameras/OrbitCamera.ts` and `src/cameras/Skyline.ts`. What was found on the way:

- A camera beside a mountain road has to know what comes. One that gave way to a hill only when that was in the way rushed up to six times per mile and lost
  the truck from sight for up to 5% of the time. This one looks three to four seconds along the road. With auto-drive over the whole road in both
  directions, seen from 14 places around the car and 11 around the truck, it never went up or down by more than 17 degrees per second.
- Places along the road that stay where they are while the vehicle drives past give a smooth curve. Places at fixed distances from the vehicle give stairs.
- When a hill is in the way it only goes higher, never closer. Every sudden zoom came from doing both.
- Where the line of sight crosses a box, a house or the trailer, is worked out. When it was only looked for at a few places along the line, the view climbed in
  jerks while the truck backed up to its trailer: with each of these places that the edge of the trailer reached. Worked out, the trailer can also be looked at
  from where the vehicle will be in the next seconds, ten times for every second, and that gives no stairs.
- To this camera the land is a surface with one height at each place, and houses are boxes. A map section with tunnels or overhangs needs more.
- Plants right in front of it fade away (`clear` in `src/world/plants/species.ts`). In the pass for the shadows they do not, or shadows on the road would come
  and go with the camera.

## Lacquer on Low

- Low has a `HemisphereLight` instead of a picture of the sky in `scene.environment`. three.js lets shiny materials mirror its two colors, with a sharp horizon in
  between. The upper one is the average of the whole sky, a deep blue. But what a driver sees in his hood is the sky just above the horizon, which is pale. So
  red paint looked violet from the seat, and the side of the car slate blue in its mirror.
- On Low the vehicles wear that picture as `envMap` (`src/render/VehicleSky.ts`). Then their paint looks as on Medium, apart from the shadows. Taking it costs 42 draw
  calls and three shaders, once. A patch in `Atmosphere.ts` sees to it that such a material does not get the two colors as well.

## Night driving (Stage 5)

- `MeshPhysicalMaterial.retroreflectivity` works. With roughness 0.3 and metalness 0.3 a sign in the headlights was about ten
  times brighter than a plain one at 20, 60 and 120 m. By day it was a quarter darker.
- Dials and screens on the dashboards do not depend on the light around them. One number dims all of them: `dashLight` in
  `src/vehicles/cockpit/glow.ts`, 1 by day. With 0.1 a white figure drops from 240 to about 110 of 255. If `Renderer.exposure` goes up at night,
  they get brighter with everything else.
- Moving the sun a little every frame should make shadow edges crawl, because the grid of shadow texels turns with it. Move
  it in small steps. (Reasoned from the source, not measured.)
- Very bright edges lose their smoothing, because MSAA averages before the film curve. At 100 times white there was none left.
- Dust and tire smoke (`src/effects/dustShader.ts`) know only the sun and the sky. In headlights they need the lamps added in
  the same place in the vertex shader. The sun's shadow maps can be read there too, which costs next to nothing.
- In the mirrors the lamps of a trailer are left out while it is on the truck, because dark ones are smaller than a pixel there (`NOT_BEHIND_US` in
  `src/render/Mirrors.ts`). When the marker and tail lamps glow, take them off that list: at night they show where the trailer ends.

## Left for the graphics stage (Stage 5)

- The rims seem to stand still at 28 and 55 mph, because their ten spokes then turn by exactly one or two per picture at 60 frames
  a second. A blurred copy of the rim, faded in above 20 mph, would cure that.
- On Low, thin lines on the car (the seam of the trunk lid, the frame of the license plate) break into dashes from the chase view.
  Two samples per pixel close most of them; what that costs on a laptop has to be measured on one.
- On Low the ground is drawn with every other height only. Off the road, a tire can stand up to 14 cm deep in what is drawn.

## Lettering in the scene

- `FinalPass` turns light into colors with a film curve, and pure white in a texture does not come out white. `src/render/film.ts` has the curve
  and its reverse, `unfilm()`: a shader that paints `unfilm(color)` shows exactly that color (off by 1 of 255 at most).
- On Low, `FinalPass` softens jagged edges, which makes small lettering illegible. It leaves pixels alone whose alpha is 0. Nothing else uses the alpha of what is solid.
- Letters made of triangles fall apart below 10 pixels, letters in a texture with mipmaps stay readable down to 7.

## Traps

- Headless tests cannot reveal flicker from a 24-bit depth buffer: the software renderer stores it as floating point. Keep the
  32-bit float depth texture.
- `SunShadows.ts` relies on private three.js fields, so three is pinned to exactly 0.188.0. Check that file first when updating.
- A see-through patch on the ground that bends in a few places only drowns in every bump between them, and `polygonOffset` does not
  save it. `src/vehicles/SoftShadow.ts` counts as a little nearer to the eye than it is.
- Compile shaders with the scene's render target bound. With the canvas bound they are all compiled a second time.
- Two surfaces that meet along a line need exactly the same corners there. In the cabin of the sedan they were 0.05 to 0.9 mm apart in places, and the sky showed
  through as a row of bright pixels.
- A triangle that is seen edge on can show through a surface a few millimeters in front of it, because its depth changes by meters from one pixel to the next. Light
  parts right behind a black edge, such as the lining behind the frame of the windshield, need about a centimeter.
- One texture coordinate for a whole triangle does not arrive as one number at every pixel. With a coarse normal map that makes smooth parts sparkle. Exactly 0 is
  safe (`unfolded()` in `tools/models/shared/surfaces.mjs`).
