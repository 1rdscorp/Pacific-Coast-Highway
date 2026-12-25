# Three.js 0.188 notes

Measured while building Stage 1, kept for the stages that still need them. Everything here was tested in headless Chromium
without a real graphics card.

## Second views, such as the truck's mirrors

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
- A mesh that shows a picture must not be drawn while that picture is painted. `src/render/layers.ts` has a layer for what belongs only
  in the main view and one for what belongs only in the mirrors. Lights stay in layer 0, or every material is compiled again.
- Give the render target no depth texture. Then the sea does not look for the land in it, and guesses its own depth.
- three.js leaves out a mesh when a ball around it is out of view. For flat land and for copies along the whole road that ball is nearly
  always in view. `src/world/inView.ts` does better, which saves about a tenth of the draw calls in the main view and a quarter of them
  in a mirror.
- Two thirds of the land tiles in a mirror lie hidden behind nearer hills. Looking for them with a horizon over the height map was tried
  and dropped: it finds only one or two of about fifteen, because the far tiles are large and tall.
- `renderer.resetState()` switches reversed depth off. Call `renderer.state.buffers.depth.setReversed(true)` afterward.

## Night driving (Stage 5)

- `MeshPhysicalMaterial.retroreflectivity` works. With roughness 0.3 and metalness 0.3 a sign in the headlights was about ten
  times brighter than a plain one at 20, 60 and 120 m. By day it was a quarter darker.
- Moving the sun a little every frame should make shadow edges crawl, because the grid of shadow texels turns with it. Move
  it in small steps. (Reasoned from the source, not measured.)
- Very bright edges lose their smoothing, because MSAA averages before the film curve. At 100 times white there was none left.
- Dust and tire smoke (`src/effects/dustShader.ts`) know only the sun and the sky. In headlights they need the lamps added in
  the same place in the vertex shader. The sun's shadow maps can be read there too, which costs next to nothing.

## Left for the graphics stage (Stage 5)

- The rims seem to stand still at 28 and 55 mph, because their ten spokes then turn by exactly one or two per picture at 60 frames
  a second. A blurred copy of the rim, faded in above 20 mph, would cure that.
- On Low, thin lines on the car (the seam of the trunk lid, the frame of the license plate) break into dashes from the chase view.
  Two samples per pixel close most of them; what that costs on a laptop has to be measured on one.
- On Low the ground is drawn with every other height only. Off the road, a tire can stand up to 14 cm deep in what is drawn.

## Traps

- Headless tests cannot reveal flicker from a 24-bit depth buffer: the software renderer stores it as floating point. Keep the
  32-bit float depth texture.
- `SunShadows.ts` relies on private three.js fields, so three is pinned to exactly 0.188.0. Check that file first when updating.
- A see-through patch on the ground that bends in a few places only drowns in every bump between them, and `polygonOffset` does not
  save it. `src/vehicles/SoftShadow.ts` counts as a little nearer to the eye than it is.
- Compile shaders with the scene's render target bound. With the canvas bound they are all compiled a second time.
