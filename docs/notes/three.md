# Three.js 0.188 notes

Measured while building Stage 1, kept for the stages that still need them. Everything here was tested in headless Chromium
without a real graphics card.

## Mirrors on the truck (Stage 3)

- The game uses a reversed depth buffer. The stock `Reflector` and `Water` addons silently lose all reflected objects with it,
  so render the rear view with an ordinary second camera into a render target instead.
- An extra view drawn with `shadowMap.autoUpdate = false` reuses the main camera's shadow slices and can show false dark bands.
  Set the sun's `shadow.intensity` to 0 for that pass; it is only a uniform and recompiles nothing.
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
- Compile shaders with the scene's render target bound. With the canvas bound they are all compiled a second time.
