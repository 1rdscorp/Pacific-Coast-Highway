# Three.js 0.188 notes

Measured while building Stages 1 to 6, kept for whoever goes on from here. Everything here was tested in headless Chromium
without a real graphics card. What a player has measured on one stands in `docs/GRAPHICS.md`.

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
- From the driver's seat of most cars only the mirror inside is in sight while one looks ahead. In the open 4x4 the one on the door is, too, and High painted both in every frame: 134 draw calls, where the SUV has 73. There
  they take turns (`mirrorsAtOnce` in `Vehicle.ts`), as they do in all vehicles on Medium. In every other frame a picture is one frame old then, and shows the road half a yard from where it is at 60 mph.
- `renderer.resetState()` switches reversed depth off. Call `renderer.state.buffers.depth.setReversed(true)` afterward.

## Light in a cabin

How it works is told in `src/vehicles/cabinLight.ts`, `src/render/CabinSun.ts` and `tools/models/shared/bake.mjs`. What was found on the way:

- The shadow pictures of the main view have pixels of 1.8 to 2.3 cm near the camera. On the door beside the driver the edge between sun and
  shade then jumped back and forth by up to 4 pixels of a 960 pixel wide page from frame to frame, because the car moves through the grid of the picture. In a
  picture of its own that is fixed to the car it moves by about 1 pixel per frame in a bend, always the same way, and not at all on a straight road.
- In a bend the sun moves around the car, and the grid of that picture turns with it. Details at the limit of the grid are found in one frame and missed in
  the next. A crack of 2 mm in the door was enough to make the trim behind it jump between 79 and 223 of 255: in the shade a little sunlight is a lot. So
  gaps of up to 2 pixels are closed after painting, by a shader that looks 2 pixels to either side of each one.
- That grid has to turn round a place close to what one looks at, and its pixels have to keep their size. When both went by the edges of the cabin as the sun sees it, which are
  elsewhere in every frame, vents and trim in front of the driver flickered: 1,618 pixels in eight looks round the sedan, and 502 since.
- The rest is a matter of fine pixels and soft edges. The picture covers a box around what is inside, as the sun sees it, instead of a ball. That makes its pixels
  2 to 4 mm wide in the sedan instead of 4 mm, for nothing. And an edge is the average of 5 x 5 pixels around any place between them, for the nine looks that
  it had taken before. `tests/e2e/light.mjs` turns the vehicles by 0.1 degrees per frame and counts pixels that get brighter and darker in turns by more than 6 of 255:
  of 816 x 459, in five looks round the sedan, there had been 2,300, and 320 were left; in three looks round the truck 700 and 80.
- The world's shadows are looked up a few meters towards the sun, outside the vehicle. So they still tell whether a hill hides the sun, and the coarse shadow of
  the car's own roof is not in the way of the fine one.
- With daylight cut down to what really gets in, a cabin is black in the picture. Half of the surfaces in the sedan get less than 12% of the daylight
  outside, in the truck less than 6%, and the film curve deepens that. So the light in the shade counts 4.5 times as much for whoever sits
  inside, as if the eyes had got used to it.
- Without a roof all of this is wrong. In the cabin of the open 4x4 nearly all of the daylight arrives, so it would be 4.4 times as bright as the hood from the seat, and 1.6 times from
  outside. One number, `cabinOpen`, leads every constant of the shader over to that of the outside. There is no second shader, and with a roof the picture stays the same to the
  last pixel: 18 pictures of the sedan, the supercar and the truck, by day and at night, from the seat, from beside them and from behind, were painted with the old and with the new one.
- A reflection of the dashboard on the windshield was tried and left out. Done right it adds so little light that one sees no dashboard in it, only a
  paler world, and it would cost a second look at every pixel of the window.

## What moves under a 4x4

How it works is told in `src/vehicles/Underpinnings.ts`, `BeamAxle.ts` and `Span.ts`. What was found on the way:

- Two axles, four springs, four shock absorbers and a dozen links would be 20 objects, each painted once more for every picture of the shadows. They are one mesh instead, whose corners are worked out
  on the processor, so there is no shader for it. For 4,000 corners that took 0.2 ms at first and 0.07 ms after the loop had stopped making a list for every corner (`const [x, y, z] = [...]`).
- Nobody has to tell where a spring is joined to what. The middles of what lies in the first and in the last third of its length give its ends: with less than that a coil is caught half way round, and
  the end is beside its axis.
- A rod that slides out of a tube needs no name of its own either. A piece that does not reach from one end of its part to the other goes with the end that it is nearer to.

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

## The light of a whole day

How it works is told at the top of `Atmosphere.ts`, `SkyMap.ts`, `Clouds.ts`, `ShadeMap.ts` and `layers.ts` in `src/world/atmosphere/`. What was found on the way:

- Every light is multiplied by one number, `atmosphere.eye`, before anything is painted, instead of making the finished picture brighter. A half float cannot hold less than
  6e-8, and a night sky is 9e-9 where white paper in the sun is 1. So whatever shines asks `atmosphere.units(lux)` in every frame.
- At dusk the sky fades to a tenth for every 2 degrees that the sun sinks. A table of light by the height of the sun needs its entries close together there, and to be read between their
  fourth roots. Between the numbers themselves the light came down in waves: a quarter less over one quarter of a degree, a third less over the next.
- Nothing may be worked out in one go while the clock runs. The table of the sky takes 10 ms, so the next one is made row by row while the picture slides from one finished table to
  the next, and how far the work is decides how far the picture has slid. With the clock at 60 times its pace no part of the picture changes by more than 1.3 of 255 from one frame
  to the next (`tests/e2e/hours.mjs`); a sky that jumps from table to table changes by 2.7 to 5.
- Light that goes from table to table goes by steps, and one sees them when they light the whole picture. While rain came or went, each new table of the air changed the sunlight by 4 to 13 percent
  in one frame, every two to three seconds. One sunbeam is one short sum, so it is worked out in every frame, for the haze of that moment (`sunOnRoad` in `skyModel.ts`). What takes longer slides.
  `tests/unit/weatherLight.test.ts` looks at every frame of every change of weather.
- A deck of clouds that opens before a low sun makes the sky many times brighter within a second. With the sky painted in turns, a part of it every few frames, strips of it jumped by 5 to 6 of 255,
  and the wet road that mirrors them too. While the weather changes all of it is painted in every frame (`SEAM` in `Atmosphere.ts`), and clouds slide by the same way in each (`Clouds.ts`).
- The blurred photo of the sky (`scene.environment`) can be made in 42 small steps, one side of one size per frame, with two private materials of `PMREMGenerator`. The result is the same
  to the last digit as in one go. It must go into the same picture every time: a new one makes three.js look at every material again. The photo is always equally bright, and
  `scene.environmentIntensity` follows the light. But light from the ground and from the sky do not change alike, so two photos in a row can be a tenth apart. Its smallest size lights everything that
  does not shine: put there at once it made cliffs in the shade lighter or darker by up to 8 percent in one frame. So that size is laid over the old one bit by bit, for 30 frames, with blending by a
  constant share.
- Sun and moon are one light that changes places while neither shines. Adding or removing a light compiles every shader again.
- A shader for the shadows of an object is made when that object is first painted into a shadow picture. Whoever starts at night, or in rain, would get them all at once at sunrise. So
  while there is no direct light, shadow pictures are painted after every jump of the clock and then once every two seconds.
- The sun turns the grid of a shadow picture around some point. When that was the origin, up to a kilometer away, shadow edges flickered: 415 pixels of 640 x 360 in a second. With the
  point near the camera there are 2 (`SunShadows.ts`). When the origin moves, that point has to go along like everything else, or all edges jump by a part of a pixel once.
- One texture can be shared by all materials, but three.js copies textures and arrays of textures for every material, and cannot copy those of render targets at all. An object with
  the keys 0 and `length` is neither to it, is shared, and serves as `uniform sampler2D name[1]` (`ShadeMap.ts`).
- Haze can have the color of the sky behind it in every direction without a texture: a sum of three waves around the compass, for the logarithm of the color, stays within 2 percent of it by
  day and within 6 percent at dusk, when one side of the sky is ten times brighter than the other (`haze.ts`).
- Noise for clouds needs smaller copies of itself for far away (`generateMipmaps`), or thin clouds near the horizon look like combs. A 3D render target is read without smoothing
  unless one asks for `magFilter: LinearFilter`.
- Clouds are followed through in short steps inside them and long ones between them. With equal steps one sees slices.
- A cube of noise with 64 numbers on each side shows the straight lines between them when it repeats every 4.3 km and one looks up at a cloud 1,100 m overhead: clouds look like polygons. Reading it
  at places that finer noise pushes about by up to 55 m, and eating the edges away with noise that repeats every 300 m, costs two more reads per step, and only for clouds nearer than 6 km
  (`cloudClose` in `clouds.glsl.ts`).
- Where there are few clouds only single peaks of the noise stand out: smooth white eggs in the sky. Three things help, and none of them costs anything. The cover has to come to nothing before the peaks do (`FEW` in
  `clouds.glsl.ts`): in a square of ten miles that leaves 40 clouds narrower than 500 yards instead of 100. And the finer noise that eats their edges must count for a lot: with 0.4 times its numbers
  an egg stayed an egg, with twice its numbers it is a small heap. It may be read two and a half times finer than the pixels of the picture of the clouds (`EDGE` and `FINER`).
  And the cover has to be a little larger at the foot of a cloud and smaller further up (`DOMED`), or its sides go straight up, because the cover knows nothing of heights.
- A picture that is painted part by part must be painted as a whole when the eye jumps, as after a click on the route map, and not only when the clock does. Otherwise there are clouds of both places
  in the sky, with a straight seam between them (`ELSEWHERE` in `Atmosphere.ts`, `tests/unit/skyJump.test.ts`).
- Clouds and fog take another share of the beam of the sun than of the light from all over the sky (`throughLayers` in `src/conditions/brightness.ts`). With one formula for both, by
  the height of the sun, the mist over the sea was black when it rained at sunset.
- On a sky that glows after sunset, the film curve makes everything white that is much brighter than the land. The sky is dimmed the more the brighter it is, by the same share for red, green and
  blue (`glow` in `SkyMap.ts`). That keeps its colors, and lets the land be lighter.
- On a rainy night three quarters of the picture from behind were black. A picture that is brighter as a whole shows the edge of the road, but looks like a dull evening, because the sky is ten times
  brighter than wet rock. So eyes are only a little more sensitive on such a night (`DULL` in `brightness.ts`), and what is darkest gets more light in the last step of the frame (`SHADOWS` in
  `FinalPass.ts`). What is darker still has to look darker, at every light and in every weather: `tests/unit/outdoors.test.ts`.
- By day there is a little of that too. A rock face in the morning shade of a mountain gets an eighth of the light of the gravel in front of it, which is right, and the contrast of film made two thirds of
  it black.
- The clock of the game begins the same day again at midnight. In life stars come up four minutes earlier every day, and the moon 50 minutes later, so whoever works out their places
  from the date and the hour sees both jump at midnight. The hours after midnight count as the end of the evening before (`src/conditions/sunPath.ts`).

## The sea

How it works is told at the top of the files in `src/world/ocean/`: `swellPaths.ts` (when a wave gets where), `surf.glsl.ts` (how it rises, breaks and runs out), `FoamMemory.ts`, `foam.glsl.ts`,
`spray.glsl.ts` and `water.glsl.ts`. What was found on the way:

- One map does most of the work: how much later a wave crest gets to a place than it would over deep water. With it a wave is a formula of the clock. It breaks at the same moment in the
  sea, in the foam, in the spray and in the mirrors, at every quality, also right after a jump to another place. The map takes a worker one to two seconds at the start.
- The map holds only the delay, in waves. The rest is a plane, and is added in the shader. So half floats are fine enough, and the origin of the scene can move without a jump.
- Beyond its rim a texture answers with the last value that it has. The horizon is 20 to 50 km away, and the maps of the coast end a few kilometers from the road. So a bit of shore on the rim of a
  map became a field of white surf as far as one could see. The maps fade into open sea before they end (`mapEnds.ts`), and `tests/unit/seaEnds.test.ts` asks the shader itself about 20,000 places out there.
- Waves are counted in rounds of 183 (`ROUND` in `seaSettings.ts`). The count goes into the random numbers for the size of each wave, and with ever larger numbers these would lose their digits.
- The picture that remembers foam repeats, and each of its pixels stands for the nearest place that it can stand for. So nothing has to be copied when the camera drives on. A place that
  comes into reach begins with what the clock alone tells, so nothing pops, and nobody has to wait for foam after a jump.
- Besides the amount of foam it remembers how far the water has carried it. The pattern of the lace is read at the place that it came from. So lace stretches into threads and curls, and does
  not slide over the water. Where white water passes, that distance goes back to zero, or the pattern would be drawn out without end.
- The threshold that turns a photo of foam into lace works only if its values are spread evenly between 0 and 1 (`tools/textures/foam.py`). Then an amount of 0.3 covers 30% of the water.
- Foam on its own is half as bright as white paper. At 0.8 there was no structure left in it.
- From a height, swell is much harder to see in the game than in photos. Steeper slopes in the distance (`SWELL_SHOWS`), and short waves that crowd on the crests of long ones, bring its lines back.
- One wave tile of 1 km has only a handful of swell waves that fit into it, and one sees the same few again and again. 2 km gives them four times as many to choose from.
- 13 textures in one shader: sky, shade, four tiles of waves, two maps of the coast, patterns, foam, its memory, and color and depth of the land. Many browsers allow 16.
- After a branch or an early `return` no texture may be read with automatic levels: the graphics card would not know the next pixel. So everything in the shader of the sea that comes after the
  look into the fog uses `textureLod` or `textureGrad`.
- Three reads with `textureGrad` for the foam cost a third of the whole sea on Low. One read with `textureLod`, whose three channels stand for large holes, small holes and lumps, looks nearly the same.
  With it the sea on Low takes no longer than it did without breaking waves, also where it is nothing but surf.
- Whether the distance is calm shows in numbers: with smaller copies of the wave tiles a pixel beyond a mile changes by 0.03 of 255 from frame to frame, without them by 1.07 (`tests/e2e/sea.mjs`).

## Lamps at night

How it works is told in `src/world/light/lampShader.ts` (the numbers that all shaders share, and how to use them), `lampPatch.ts` (the materials of three.js),
`LampShadows.ts`, `throwBack.ts` and `src/render/Glare.ts`. What was found on the way:

- The number of lights is part of every shader of three.js. Switching a `SpotLight` on compiles all materials again, and each one with a shadow takes a texture
  away from all of them. So the lamps are a list of numbers that all shaders share (`src/render/sharedNumbers.ts`), behind a comparison. Neither switching them nor nightfall compiles anything.
- three.js gives each material a copy of a texture in shared uniforms, but not of one in an array. `lampPattern` is an array of one.
- Headlights reach the road at an angle of one or two degrees. A matte surface would throw next to nothing of that back, and the road was twenty times too dark. Real
  ground is made of grains that stand up in the beam: `roughGround`.
- In light that comes in so low the bumps of a normal map flicker. Beyond 28 m only the smooth surface counts.
- Signs and markers go by the angle between a lamp and the eyes of the driver, also in the view from behind. With the place of the camera none would shine there.
  `MeshPhysicalMaterial.retroreflectivity` knows only the camera, and made signs a quarter darker by day.
- The land in moonlight and the road in headlights do not fit into one picture as eyes see them. A lux of lamp light counts for an eighth of what it would on a night
  with a moon (`MOST` in `Lamps.ts`), and close to a lamp for less (`lampSoft`). Without the second limit a bank in front of the car was a white blot, dust behind the brake
  lamps looked like fire, and nobody could read a sign beyond 40 m.
- Very bright edges lose their smoothing, because MSAA averages before the film curve. At 100 times white there was none left. And small bright lamps flicker while they
  creep over the pixels. So a lens is painted only as bright as looks best, and its true light goes into the glare as a soft spot that always holds the same amount.
- What is too bright for the picture has to be made weaker as a whole. Where red, green and blue were cut off one by one, amber reflectors turned lemon yellow.
- The film curve does the same with much amber light, only slowly: twice as much of it looks yellower, and the glare of a turn signal was a lemon ball. With much less green in it
  the glare was amber, but the road in that light, which is far darker, was red. What helped was a little less green, weaker light, and a wider spot in the glare (`signal` and `SOFT` in `Lamps.ts`).
- The shadows of the headlights are a fourth picture in the texture of the sun's three. three.js asks a light for the number of its pictures in every frame, so one can
  come and go without a new shader. But it skips them all when `autoUpdate` is off, as on a night without a moon.
- Whatever tells the front from the back in a shadow picture has to know that lamps are close by, and that their rays are not parallel. The steel of the
  guardrails throws the shadow of a flat strip behind it. With the question that is right for the sun that strip was in front, and the rail black.
- The edge smoothing on Low averages along an edge. At the rim of a bright dot of five pixels it reached past the end of the edge, and every distant sign
  became a small cross. `smoothed` in `src/render/smoothEdges.ts` stays close where the two averages differ. For a star, two pixels wide, that is not enough. But what is added to a
  picture adds its alpha as well, so where a star, a reflector or a lamp far away has been painted alpha is 2, and such pixels are left as they are.
- In that formula the way of an edge comes from four neighbors, and it goes round for pictures that begin at the top. Ours begin at the bottom, and one sign is another one. Taken over as it is
  it averages slanting edges across instead of along. That does not look like a mistake, only a little less smooth: a test with edges at all angles tells the two apart.
- At night a puddle is a black patch in one's own headlights: at such a flat angle water throws nearly all light on, away from the driver. When it did, one still hardly saw it, because it mirrored
  the night sky. The picture shows lamps ten times and more weaker than they are, and the sky brighter, or one would see nothing beside the road. So whoever puts the two side by side
  has to weigh them again (`lampOutshines` in `lampShader.ts`).
- On a night without a moon only the picture for the headlights is wanted (`LampShadows.ts`), and the three of the sun cover nothing, so that nothing is drawn into them. Plants did not notice: they are drawn without being
  asked where they stand. That was 40 draw calls and a million triangles in every frame, a fifth of all. Whoever answers "always" has to make an exception for `NOTHING` (`src/world/rocks/farShadows.ts`).
- Dials and screens on the dashboards do not depend on the light around them. One number dims all of them: `dashLight` in
  `src/vehicles/cockpit/glow.ts`, 1 by day and 0.16 in the dark.

## Fog and rain in the air

How it works is told in `src/world/atmosphere/FogBank.ts` (its shape, for scripts and shaders alike), `bank.glsl.ts` (the fog in every shader), `FogMap.ts`, `FogHides.ts`,
`haze.ts` and `src/render/FogGlow.ts`. What was found on the way:

- The fog has a formula, not a picture: what auto-drive believes it can see and what the shaders draw come from the same numbers. `tests/e2e/fog.mjs` compares the two.
- A line of sight is cut into 4 to 8 pieces, each 1.6 times longer than the one before. Along each one the top of the fog counts as a straight slope, and what lies below it is added up
  exactly. That is within a hundredth of thousands of small steps, and has no jumps, also when the camera goes through the top. Two things matter. The pieces begin at fixed distances from the
  eye, not at shares of the way to a surface. And the top runs on from the end of one piece to the beginning of the next: with one height for each piece, far fog looked like a stack of sheets.
- Between four pixels a graphics card draws straight lines. In thin fog one sees them as faint creases in the sky, one for every pixel of the map. A cubic curve through four times four
  pixels has none and takes four looks (`smoothLook.ts`). The map of the land that the fog is made from has to be read in the same way.
- All pictures from above are layers of one texture (`overhead.ts`), so hills, clouds, rain and fog together take one of the 15 places for textures that a material has. A shader may not read
  a texture while another of its layers is being painted, so what paints one layer never looks at the others. And like a 3D texture, one with layers is read without smoothing unless one
  asks for `magFilter: LinearFilter`. In fog that showed as faint arcs in the sky.
- A thin layer of fog throws only a fifth of the light back up. Seen from above it would be a gray veil and not a white sea. But most of the time one looks along it, and then it is thick.
- Just under its top fog is about twice as thick as at sea level, because rising air cools. That is why the way out of it at Hurricane Point takes only a few seconds.
- Every shader of three.js begins by asking how much light the fog lets through, and stops there if it is next to nothing. And what is hidden according to a fan of lines of sight is not
  drawn at all (`FogHides.ts`).
- Twice that fan hid things that one could see. A free camera climbs out of the fog in less time than it takes to look along all lines, so a line only counts near the place that it was looked
  at from. And just above the top a line may skim over so many waves of it that it ends, while the one beside it shows a mountain, so a line only counts if it ends well inside the fog.
- The glow in front of one's own headlights is soft, so a picture a quarter as wide as the page will do. But it has to end sharply at the hood and at the frame of the windshield. Each of its
  pixels remembers how far away things are there, and the last step of the frame picks those that fit (`lampsInFog` in `FinalPass.ts`).
- Lit by low beams alone, fog hardly shows for whoever sits behind them. On a screen the brightness that the formula gives looked like a clear night, so the picture has three times as much
  (`MORE` in `FogGlow.ts`).
- With high beams the same three times made the road a white wall. Eyes see how many times brighter something is, not by how much, so that light adds less and less (`DAZZLES`). And they get used to
  it as to any other light: the more of it the fog throws back at the driver, the less everything counts (`WALL` in `Lamps.ts`). The lines stay visible with high beams, but further away less so
  than with low beams.
- Twelve looks along a line of sight, further apart with every step away from the eye, were enough for the driver's seat, where they had been tested. From the hood they missed most of a beam that is
  only two degrees high, and the light in front of the car was a ladder of white bars. To a lamp, a line of sight is a straight line across the picture of its beam. Fourteen looks that crowd where it
  passes the middle of that picture, and get further apart with the distance from there, are within 5% of four hundred from everywhere, and nearly always within 2% (`throughBeam` in `fogLight.ts`).
- The light along a long lamp, such as the one across the back of the sedan, was a row of red balls, one for each piece of it. Around a line of light the same formula adds up to an arc tangent.
  With that the pieces make one band, however the lamp has been cut (`fogHalo`).
- The usual formula for lamps in fog counts light that goes astray once. With high beams that gave a white blob with a dark sky right above it. A simulation of single paths of light showed what
  was missing: from 7 degrees above the beam on, nearly all light has gone astray more than once or come by way of the road. It falls off slowly, by half when the angle doubles, and one short
  formula has it all (`strayGlow` in `fogLight.ts`).
- Fog that comes must not fade in everywhere at once. Its top climbs from the sea, and it begins as single patches far out that grow together: 25 seconds of the real thing in fast motion.

## Rain

How it works is told at the top of `src/world/weather/Rain.ts` and `rainShader.ts`, `src/render/WetGlass.ts` and `WindshieldWater.ts`, `src/vehicles/glassWater.ts` and
`Wipers.ts`, and `src/world/atmosphere/wetPatch.ts`. What was found on the way:

- Rain drawn with its true thickness and brightness cannot be seen: a drop of 3 mm covers any spot of its streak for 2 percent of the time that a shutter is open. The
  streaks here hide about eight times as much. They have the light of the sky and not white, so that they show in front of dark hills and vanish in front of clouds, as they should.
- Single drops alone look like scratches on film. Bundles of a dozen thin streaks from 6 to 30 m away, denser and thinner in sheets that drift with the wind, make it rain.
- What gives a drop on glass away is not its outline but what one sees in it: the whole world upside down, the sky at its lower edge and the road at the top. That picture is so small
  that it has to come from a small copy of the page, or it flickers.
- That copy must not hold the cabin, or every drop near the roof shows the headliner. So each of its pixels says in its alpha how much of it is further away than the glass. Smaller copies
  (mipmaps) average both, and color divided by alpha is what is outside.
- A picture of the glass that remembers its drops costs less than working all of them out for every pixel, and does more: drops run, take others along, and a wiper really removes what is
  in its way. Drops are painted into it over one another. Color and alpha need blending of their own (`blendSrcAlpha`), so that wiping can take coverage away and leave a film.
- That picture is coarser than the page. Its edges are painted soft and made sharp again by the shader that reads it, so on Low, with 3 mm per pixel, drops still have an outline.
- A windshield is bent by 12 cm. A wiper that turns as a whole dives into it. All its corners are laid on the glass anew in every frame while it moves, about 500 of them, which takes
  0.1 ms.
- A smaller copy of the page has large pixels, and with the smoothing of the graphics card a lamp seen through a film of water had a square halo. The same cubic curve as for the fog
  (`smoothLook.ts`) makes it round. That takes eight looks where one goes over from one size of the copy to the next.
- Water thrown out of a puddle does not work as a cloud of puffs: they look like cotton. As one surface for each side of a tire it was a ribbon with clean edges for whoever looked along it, and always
  had the same shape. `src/effects/Sheets.ts` makes a fan of some hundred pieces. Each has a flight of its own and always shows its broad side, first as mist, then as threads, then as drops
  (`splashTexture.ts`). There is no list of them: the graphics card remembers where the tire was in the last 0.6 s and how deep the water was there, and throws dice for the rest. So the fan starts and
  stops where the puddle does.
- What flies past a camera is drawn out into a line, and which way that line runs depends on how the camera moves. Seen from behind the car, water that flies forward at half its speed streams backward.
- A raindrop one yard in front of the camera makes a bright line across a tenth of the page. Drops are let in only from 5 to 14 ft on.
- The layer of wet glass paints nothing where the glass is dry. If it painted the page once more, edges there would lose their smoothing: the graphics card has several samples for such a pixel, and each of
  them would get the average of all.
- A drop whose number is compared with "how many are there" must be missing at 0 (`dropThere` in `dropTexture.ts`). With the soft edge on the other side of the number, a few drops
  stood on dry glass in the first frames, in which the shaders are made ready.
- On the start screen and wherever a drive begins another weather is there at once, and everything that remembers rain has to forget it in the same frame. `conditions.jumps`
  counts these moments. In the middle of a drive the weather comes bit by bit, and nothing may jump.
- `LandView` copies the page once per frame, for the sea and the road. The wet glass comes last and needs all that was painted since: it calls `begin()` before it takes its copy, or it shows an
  older picture.
- With the reversed depth buffer three.js wants a camera that has a projection to make: a plain `THREE.Camera` fails for passes over a whole picture. An orthographic one works.

## Speed, and how to measure it without a graphics card

What each picture quality asks of a computer is counted by `tests/e2e/budget.mjs`, and `tests/e2e/memory.mjs` tells whether anything is left behind. How the size of the picture follows the
speed is told in `src/render/FramePacer.ts` and `GpuClock.ts`. What was found on the way:

- three.js counts what it is asked to draw before it draws it. If every draw call is handed on with no triangles (`countOnly` in `tests/e2e/card.mjs`), all counts are right, the script does all of its
  work, and a test of many places takes minutes instead of hours.
- More than half of the script's time for a frame goes into three.js, and most of that into telling shaders their numbers. It hands every uniform to a shader again with each material that it puts on,
  also those that are the same for all. On Low that would be 190 lists of haze and lamps in every frame, 120 kilobytes. So they lie in one uniform buffer (`src/render/sharedNumbers.ts`), which is
  filled once per frame. A shader looks for its block of uniforms in place 0 unless somebody tells it otherwise. With a single block in the whole game nobody has to, and three.js knows nothing of it.
  Whatever goes into it has to be known when the renderer begins with a frame.
- three.js gives the textures of a shader their places in the order in which they are declared, and only moves what is not there already. The pictures that most shaders read are declared ahead of all
  others (`src/render/sharedPictures.ts`), so they stay where they are from one material to the next. That saves more than 100 calls for each frame. The two that are the same for the whole game are
  out of its reach altogether: every browser has 32 places, three.js never hands out more than the first 16, and a shader can be told once and for all to look in the others.
- What counts for three.js is how many materials it has to put on for a frame: each costs the script about as much as everything else that it does to draw one thing. The three levels of detail of a
  plant differ in nothing but the distances where they begin and end. Those are an attribute that stays the same for 65,535 copies, so all three wear one material. And what is drawn with one shader is
  drawn together (`src/render/drawOrder.ts`): by itself three.js goes by the age of the materials.
- A dozen small uniforms are a dozen calls. Plants and tiles of land hand theirs over as one list. `oneList` in `src/render/oneList.ts` makes it from the finished text of a shader, in which every
  number keeps its name.
- However small a picture is that a shader paints for others, each costs the script as much as three things in the scene. Clouds, sky, shade and fog get their next strips in turns (`TURNS` in
  `Atmosphere.ts`), and the sky more often while the light changes fast.
- How busy a computer is changes even the processor time of the same work, by a factor of two on ours. The number of calls to the graphics card does not depend on it (part `drive` of
  `tests/e2e/budget.mjs`). To compare the time of two versions, open both in one browser and let them take turns every ten frames.
- A laptop that holds every page to 30 frames a second looks like a slow card, and one hiccup at the wrong moment looks as if fewer pixels had helped: then the picture would stay coarse for the whole
  drive. So on a slow page `FramePacer` also asks the other question: is it any slower with more pixels?
- Time on the wall means nothing on a computer that is busy with something else. The processor time of the browser's graphics process, from `/proc/<id>/task/*/schedstat`, stays within a few percent.
- In the software renderer a look at a picture that is read with 2 looks along the slant (`anisotropy`) takes as long as 200 multiplications, with 16 looks as long as 1,500. On a real card it is a few. So
  comparisons there are fair only between shaders that read about as many pictures. Branches that are not taken cost nothing in either.
- That is why nobody knows here what a trail costs on High. The ground reads far more pictures than asphalt, sea and sky. With 16 looks a picture on Condor Ladder took 61% longer than one at the heaviest place of the
  highway (10.0 and 6.2 seconds of the graphics process at 960 x 540), with a single look 7% (4.2 and 3.9). A card lies somewhere between.
- How long a card will need for a frame can only be estimated here: processor time of the software renderer, turned into multiplications and looks at pictures by timing small shaders that do nothing
  else, and those into what the makers say of their cards, at 40% of the best that these can do. That gives the most that it can be, because software also spends time on what a card has parts for: turning
  triangles into pixels, depth, smooth edges. Counting by hand what one pixel of the ground needs gave two to four times less, and that is
  nearer to the truth: the middle between the two was 12 ms for an RTX 4060 on Medium at 1920 x 1080, and a player has measured 6.4 ms at about 2560 x 1440 (`docs/GRAPHICS.md`).
- What a frame costs does not grow evenly with its size. On High there are five triangles for every pixel at 640 x 360, and every triangle is painted in blocks of two by two pixels. So the next 700,000
  pixels up to 1280 x 720 cost only 60% as much each as the first 200,000.
- On Low a quarter of the time went into the ground, a third into the road, and nearly nothing into haze, sunlight and shade. So what changes only over many yards, such as the age of the asphalt, is
  looked up at the corners of the triangles there.
- Making shaders is what one waits for at the start: about 80 on Low and 100 on High. Drivers make many at the same time, but only if they get them all at once, and whoever paints with one that is not
  ready stands still. So the renderer asks for all of them first, also for those of the sky, the waves and the glare, which are scenes of their own (`src/render/stages.ts`), and then waits without
  painting (`patient` in `src/render/Renderer.ts`). While it waits in the middle of a drive, for another vehicle, fog covers the page and the game stands still.
- Models of plants, signs and rails arrive while the first shaders are being made, and a fifth of all shaders is for them. So until the world is complete the renderer looks out for things that wear a material
  nobody has asked about (`Newcomers` in `src/render/stages.ts`), and asks before it paints them.
- What a shader is made for has to look as it will later. three.js makes another one for a shape without corners, without normals or with colors of its own, for copies (`InstancedMesh`) and for a batch
  (`BatchedMesh`), such as the needles, which wear the same material as the dials. And for a scene that comes into being only when it is
  painted there is none at all. So the lamps in the glare begin with an empty list, and textures that are painted once have their painter from the start (`PaintedOnce`). Only the three shaders for the
  photo of the sky, which three.js keeps to itself, are made when they are needed.
- That works where the browser has `KHR_parallel_shader_compile`, as Chrome and Edge do. Firefox does not have it, and neither does Chromium with its software renderer. There three.js says that every shader
  is ready, and the first question about one of them stops the page until all that have been asked for are done. So there each is asked for only when the one before is done, 12 milliseconds' worth in every
  frame, and the first ones under the loading screen. `tests/e2e/trouble.mjs` counts for how many the page waits at a time, and finds those that nobody has asked for before the first picture.
- **On Windows browsers hand every shader on to Direct3D, whose compiler is another matter.** Linux never shows that. Up to version 1.2.0 it needed eight minutes of processor time for the shaders of Medium, up to 35 seconds
  for one, and the picture stood still meanwhile; now it is one minute in all. Two things did it. Small functions with branches, called several times in a loop: it follows every way through (`bankSum` in `FogBank.ts`, now
  without a branch). And looks into a shadow picture that ask for the next pixel: in a loop it writes out every round, and in a shader for corners it cannot do it at all, which ended the graphics process with the first
  puff of dust (`src/render/shadowLook.ts`). `windows/freezes.mjs` drives on a real Windows after every change. To time a single shader on Linux: `glslangValidator`, then `spirv-cross --hlsl`, then `D3DCompile` in the
  `d3dcompiler_47.dll` that comes with Electron, under Wine.
- `compile()` of three.js knows nothing of shadows. It makes their shaders when something throws its first shadow. Which one it takes depends on the sides of the triangles, on instancing, on the
  attributes of the shape, and on the material of the thing itself, whose `map`, `alphaMap` and `alphaTest` it hands on to the material for the shadow: at a new place on the road there could be three
  new ones. `src/render/shadowShaders.ts` asks for them with exactly the same.
- What only comes near on the way, such as a bridge, is shown when its shaders are there (`shadersFor` in `src/render/stages.ts`). `compileAsync()` of three.js would do for that, but it writes a warning
  into the console of every browser that cannot tell when a shader is ready. `tests/e2e/budget.mjs` and `memory.mjs` find every shader that is made in the middle of painting.
- The water of a creek was shown in that way, too. But the first creek comes near on the highway, in any vehicle, and for Direct3D its shader is two seconds of work, or seven and eleven while the game goes on painting
  on a computer that has no time left. Now a mesh without triangles, which nobody ever sees, wears the material from the start (`blank` in `Creeks.ts`), and the shader is made with the others behind the loading screen.
- A shader that reads shadows cannot be used while there is no picture of them yet, unless three.js knows that and puts an empty one in its place. Whoever makes that picture earlier has to allocate it too
  (`initRenderTarget`), or everything drawn before the first shadows is missing.
- Two ways of leaving things behind on the graphics card. three.js takes the numbers of a shape off it only together with that shape, and only those that it has at that moment: what many shapes share, and
  the lists of triangles that a tile of land had before, stay there for good. So the few grids of the land are made once and kept (`TileGrid.of`). And a depth texture that was thrown away comes back as
  soon as anything is painted whose shader still has it among its uniforms (`LandView.dispose`). `info.memory` of three.js shows neither.
- three.js gives a shadow picture four bytes of color for every depth. With a texture of our own it is one (`SunShadows.reserve`): 48 MB less on High.
- A wheel with ten spokes seems to stand still at 28 and 55 mph, because they turn by just one or two of their distances from one picture to the next. The rim is taken apart by its triangles into what is
  round and what is not, and the latter melts into a sheet that is as dense as the spokes are at each distance from the axle (`src/vehicles/rimShape.ts`). It works for any model.
- Thin lines, such as the joint round the trunk lid, are dotted without MSAA. No shader cures that well. Two samples per pixel close most of the gaps. A laptop that has time left on Low takes four, and
  paints the full size of the window, as long as the clock of its graphics card says so (`spare` in `src/config/graphics.ts`).

## Ground, cliffs and rocks

How it works is told in `src/world/terrain/groundShader.ts`, `src/map/openness.ts`, `src/world/rocks/crag.ts` and `src/world/rocks/scatter.ts`. What was found on the way:

- An aerial photo is no measure of brightness. Against known shares of light thrown back it shows scrub three times and bare soil twice as bright as they are. One curve cures
  that (`src/world/terrain/landTone.ts`), and whatever melts into the ground, such as far plants, has to use the same one.
- Light and shade of the land at every distance come from numbers per vertex: how much of the sky it sees, and how high the land stands around it in eight directions.
  A tile has only one row of its neighbors' heights. But one step on every coarser tile above it reaches 1, 2, 4 ... 64 m, and the result is the same on both sides of a border.
- A real wall of rock needs real triangles; no shader gives it an outline. The terrain's own vertices cannot be moved, because neighboring tiles must agree to the last bit. So
  a fine skin lies in front of the tile and dives into it where the rock ends.
- Splitting edges by length alone keeps triangles on both sides of an edge in step. A second rule, to split only where the rock bends, was tried and dropped: long thin triangles
  then get split for ever.
- What stops a car are the same triangles, cut into small pieces (`src/world/rocks/pieces.ts`, `src/physics/CragColliders.ts`). Before that a car stood up to 3 ft deep in the rock: it
  had met the smooth land behind.
- A loose rock that lies level on a steep slope shows its dark lower side to whoever looks up at it: black holes in a hillside, from afar. Rocks lean as the ground does.
- Looking at rock along the three axes smears it on slopes of 45 to 60 degrees, where two pictures are mixed all over. Looking from the nearest of eight points of the compass, and from
  above only on what is nearly flat, mixes two pictures only along narrow seams. There the higher of the two shows, which hides the seam.
- The flanks of a rib face another way than the wall that it stands out of. Looked at from the side of the wall, their picture was drawn out into bars like stacked boards. Looked at from their own side
  alone, every small bump would show another part of the picture than its neighbors. With seven parts of the one and three of the other (`OWN_SIDE` in `rockShader.ts`) neither is seen.
- A picture of blocks, laid on four times as large for the distance, looks like a paved wall. Fine cracks and long joints in turns do not.
- However rough a material of three.js is, at a flat angle against the sun it mirrors light like water. On dark scrub that is two or three times what the leaves throw back: a hill between the road and the
  afternoon sun was white, and every bush on it a scale with a white and a black side. Soil, grass and leaves are full of gaps that swallow light. They keep a fifth of that sheen (`shine` in
  `groundLook.ts`), as plants and asphalt do, and all of it when they are wet.
- By day the shaded side of a road cut gets about as much light from the sunny road, shoulder and slope across from it as from the sky. Without that it is nearly black, because the picture has the
  contrast of film. It goes by the sun on level ground (`THROWN_BACK` in `openShader.ts`), so evenings and nights stay as dark as they are.
- The map knows rock by whole square meters, and where a rock face dives into the sand its edge was a saw with teeth as wide as those. Every corner evened out with its neighbors makes a line of it. Only
  the corners between two tiles are evened out along their border alone, or the two would not meet.
- Low has no shadow pictures. While only the ground knew of its ridges, the rock of a road cut lay in deep shade, and the road, the car and the bushes in front of it in full sun. All materials read the
  pictures of the land from above anyway (`overhead.ts`), so Low has one more of them (`src/world/atmosphere/LandShade.ts`). For every two yards it tells the height above which things are in the
  sun. That costs one more look for each pixel, and a truck can have its roof in the sun and its wheels in the shade. Against single rays of light it is right for more than nine places out
  of ten. The eight directions that every vertex knows are too coarse close by: with the sun between two of them, a bank threw its shade onto a wall that the sun shines on.
- The numbers that all shaders share (`src/render/sharedNumbers.ts`) go to the graphics card before anything is painted. A picture that is painted in the same frame, and the number that says how to
  read it, belong together. So that number has to be known before, or for one frame the old one goes with the new picture (`follow` in `LandShade.ts`).
- That picture goes round after 512 m and is painted in strips, one in each frame, so what it shows is only right if every strip is painted again before the eye has come 41 m further. Where a test drives on
  for a minute without painting and then paints five frames, two thirds of it were still the shade of hills a mile away: a black band lay across the meadow, and the highway behind it was dark. So how many
  strips are due goes by the way of the eye since the last frame that was painted, and not by frames alone.
- Where each triangle looks at the picture of rock along the axis that it faces most, the borders are ruled lines. On Low patches some yards wide go with one axis or the other, and only at the seams
  between them two pictures are read, of which the higher one shows (`rockGrain` in `groundShaderLow.ts`).
- Scans of rock bring some shade along: their deepest cracks have a twelfth of the average brightness. Where the depth of a hollow and its shadow took light away once more, it was a black hole with hard
  edges in a sunny wall. So the scan has a lower limit (`darkest` in `groundLook.ts`), and what it already shows as dark is not darkened again.
- What has a twentieth of the light of the things around it is black on the screen. Loose rocks had that on their shady sides, on gravel in the sun. In life the gravel lights them, and freshly broken
  stone is paler than an old cliff.
- three.js draws everything into each of the three pictures of the sun's shadows. What is small can stay out of the coarsest one (`src/world/rocks/farShadows.ts`): that saved 9
  and 15 draw calls at two road cuts, where the rock takes about 50. Which one is the coarsest is said by whoever makes them. At first it was told by its width, and in a window three times as wide as high, or
  with a wide view from the seat, the one before it was as wide: then no rock threw a shadow more than 18 yards away.
- The pieces of a trail stay out of it as well. That picture shows what lies around the camera on all sides, and where a trail winds, 43 of its pieces were in it while 7 were in sight: a tenth of all draw calls. The
  same moment painted with them and without them differs in at most 120 pixels of half a million from behind the vehicle, and in 1,300 from 40 ft above the trail. The strip that carries a trail on never threw a shadow.
- What comes out of the ground must do so far ahead of the car, and slowly. Stones of 5 to 10 inches that were drawn up to 130 times half their width shot up 45 ft ahead of a car at 60 mph, within eleven
  frames. Far away a stone is 64 triangles, so drawing the smallest ones up to 77 yards (`rocks.least` in `src/config/graphics.ts`) costs at most 0.07 million triangles on Medium. The squares of
  land have to be laid out before that, or everything on them comes up at once.
- To save draw calls the simplest level of detail had two shapes for all rocks. So a standing slab became a lying one when it came closer. Every shape needs a simplest model of its own. Even then all corners
  jump by an inch or two when one model takes over from another. So before that each corner moves to the nearest place on the simpler model (`cornersOn` in `src/world/rocks/rockShape.ts`), which works
  with any model and costs nothing for a pixel. What is left is a quarter of an inch. The simplest model throws no shadow, so the shadow of the one before shrinks to nothing in time.

## Trails and creeks

How it works is told in `src/map/trail/TrailGrid.ts`, `src/map/trail/obstacles.ts`, `src/world/trails/Trails.ts` and `creekShader.ts`. What was found on the way:

- A rut that one sees, one that a wheel falls into and one that the ground tells of must be the same rut. So the formula for it is not the truth, but a net of triangles whose corners are taken from the formula once. The
  picture, the physics and `Ground.ts` all use those triangles. Solid ground and net are nowhere more than 5 mm apart, on all three trails.
- The ground has a shader that Windows takes 7 to 9 seconds to build. A second one for trails, or a variant of it, would cost that once more. So a piece of trail has the same numbers at its corners as a tile of land, only
  finer, and wears the same material. What a trail needs besides goes into numbers that have no meaning on bare soil: how far wheels have polished it in place of how green it is, loose stones in place of sand. A number that is
  below zero nowhere else says that it is a trail. With zero in its place all the new lines do nothing, to the last bit (`tests/unit/trailLook.test.ts`).
- Two pieces on two tiles of land are added up from two corners, in 32 bits. Their common corners are the same to the last bit only if they lie on steps of 1/1,024 m from the start (`snap` in `TrailGrid.ts`).
- The net turns flat with distance and ends as its own smooth path, which a strip of few triangles then carries on. Nothing pops up, and the strip is never more than 2 cm away from it. A level in between, with every fourth row
  of the net, was tried and dropped: ledges grew out of the ground 40 yards ahead, and triangles are not what costs here.
- Rocks are models and not relief. On a net of 20 cm they were smeared lumps. They stand out of the ground as far as the list says, whatever the shape of the model: its own corners tell how deep it has to lie.
- On a side slope every rock that lay level had its lower side in the air. Rocks lean as the trail does.
- Patches that begin and end along a line give a trail away as computer made: a rectangle of stones, a rectangle of rock. They begin and end in tongues (`insideOf` in `obstacles.ts`). Real trails also have a better and a
  worse line: a ledge is lower on one side, and in a field of rocks two lanes for the wheels have smaller ones.
- The water of a creek is level from bank to bank, and the ground cuts it off. That is right for a river and wrong for a rill that falls by one in two: there it stood in the hillside like a white wall. Where a creek is
  steep its water is a film over the ground, and runs down the rock in strands. Strands of one pattern that is stretched look like painted stripes. A second pattern that stands still, the ledges in the rock, has to
  turn them aside, break them up, and leave dry places between them (`THREADS` and `STILL` in `creekShader.ts`).
- A pool on a trail can be wider than the creek says. The strip of water looks for its bank, and where there is none it runs down to the ground over the last yard. Otherwise its edge hung in the air like a sheet of
  glass.
- Shallow water is hardly seen by itself. From the driver's seat a ford of dark water over dark stones looked like a patch of tar, or a hole in the road. What one reads as water is the sky in it, the stones that one
  sees through it, and wet earth around it that dries within a few yards, nowhere along a line (`besideCreek.ts`). Wet earth has half the brightness of dry earth, not a third, and only what is soaked shines.
- Water mirrors what stands above the far bank, and that is not always sky. In a canyon in the evening a creek that mirrored the sky everywhere was a strip of white paper, and one that never did was black by day. The
  land knows the height of its skyline in eight directions (`openness.ts`). Five numbers at each corner of the water are enough to tell the shader what hides the sky where (`wavesOf` in `creekStrip.ts`). They come from
  the land that knows a place every four meters, because in the finest one the trench under the trail counts as a canyon.
- The bed of a rill is narrower than what the map knows of the ground. So its wet stones, or wet rock where it falls, are written into the corners of the land when a tile is made (`creekBeds.ts`). Physics still reads
  the map.
- A hole that only changes the height of the ground cannot be seen from the seat: from thirty feet away one looks almost flat over it, and the sun lights its far side like everything else. It needs a dark, damp bottom,
  a bare pale rim, and the stones that wheels have thrown out of it.
- Scans of cliffs are made to be seen from 60 feet away. On a slab under the wheels their cracks were the shadows of bare twigs. Rock on a trail is the smoothest of the three scans, dust lies in its cracks, and earth
  covers it here and there (`bared` in `netPatches.ts`). A tire still feels rock there.
- The water of a creek is drawn after the soft shadow under a vehicle. The other way round the shadow lay on the water, but not on the wheels below it, and these showed as pale disks.
- All noise here comes from pictures that repeat. One blotch of grass every 31 m was easy to see from above. Two layers that repeat after 31 and 53 m do so together only after 1.6 km.
- Where a trail meets the highway both are as high. The net goes down steeply under the asphalt, or brown earth shows through that from a distance. On the gravel beside it the earth lies in patches: as a whole strip it ended
  along a straight line.
- The land is sunk under a trail, so that no grass comes up through a rut, and under its end as well, on a grid of a meter. A net that stopped with the trail left a slot there, two feet deep, across the whole width of the
  place to turn around. So where a trail ends on no road, its net runs on for eight feet and goes over into the land on the way (`runOn` in `TrailGrid.ts`). Whoever goes along a net counts its rows: a trail may have any
  length, and a last piece without a single row stops the physics engine.
- A small stone that wears the same piece of rock as a large one is either all white or all crack. Small ones wear a finer pattern (`finer` in `src/world/rocks/rockShader.ts`), which comes out as the color of rock.
- The stones that a spinning tire throws were tested with numbers, and all was well, but in the game nobody saw one: they lay five kilometers away, because the test had the same wrong idea of a coordinate as the code. What is
  drawn has to be looked at, with it and without it.
- The clock of the ripples begins anew every 100 seconds. Both layers of them come round a whole number of times in that, or the water would jump.

## The road, dry and wet

How it works is told in `src/world/road/roadShader.ts`, `asphaltShader.ts`, `besideShader.ts`, `waterShader.ts` and `WetMirror.ts`, and in `tools/textures/quilt.py` and `cracks.py`.
What was found on the way:

- What makes asphalt look real from the driver's seat are pale stones in dark binder, as large as they are in life. The first scan had fine gray grain without contrast, and no work on light or
  color helped. The scan that has such stones also has cracks, which would come again with every repeat. `quilt.py` puts it together anew from its good parts.
- Where two layouts of the same scan meet, a hard cut cannot be seen: the pattern has no lines. That takes half as many looks as mixing them.
- Cracks come from a picture of eight lanes, drawn by a script and picked by the age of a stretch. The picture is a little blurred. From close by the shader draws a sharp edge where it is half as
  bright as it gets, and frays that by the height of the stones; from afar it shows what a pixel holds on average. So cracks neither blur nor flicker.
- One strip of gravel along both sides gives a road away as computer made. On most of this coast plants grow up to the asphalt (`src/map/roadEdge.ts`). The strip beside it is painted with the scans of the
  land, laid out as the land lays them, and with its color from the aerial photo, so one goes over into the other.
- Rain is three things that come one after the other: soaked pores, which make asphalt dark, a film, which makes it shine, and water that stands. The noise that says where water stands is averaged with
  distance until there is none, so its finer copies are used there.
- How much a wet surface mirrors at a flat angle depends on how rough it is. Small differences in roughness, meant to look alive, came out as a camouflage of light and dark blotches.
- The wet road mirrors in a second pass over the same triangles, which adds light. It must leave out exactly what the road's own shader leaves out: the edges of the mesh lie draped over the banks, and
  there it was a pale fog.
- Following a line of sight over the page in 24 steps, one has to tell what it runs into from what it passes far behind, by how much further away it is. But a long step can go deep into a hillside at
  once. So the place is narrowed down first, and only then one asks how far behind it the line is. Asked too early, slopes came out as a woven pattern of hits and misses, or bushes darkened the road
  like walls. And the ground beside the road is as high as the road: nothing lower than 4 inches is mirrored.
- Grain that hides the steps has to go again. Graphics cards shade blocks of 2 x 2 pixels and know the differences between them, so a shader can average its block and have four times as many looks. But
  most cards take those differences along one row and one column of the block only, and a plain average left a dot in every fourth pixel. `ofBlock` in `mirrorShader.ts` finds out which.
- What hides the mirrored thing from the eye is not mirrored: the frame of the windshield, the mirror. The shader looks beside it. Where there is nothing on the page, it takes the sky.
- Near a cliff the wet road is dark, and much of what darkens it is not on the page. So a line of sight goes on for a quarter of the page beside it, as if the world went on as it is at the rim.
  Without that the dark ended in an upright line close to the left edge of the page. And it has to be followed as far as one sees it: when it ended after 50 ft, that end was a jagged edge across the
  lane.
- A lamp is the hardest thing to mirror: small, and a hundred times as bright as all around it. A few single looks hit it here and miss it there, and the road shows a blotch of dots. With looks that
  are averages of all that lies between them (`SqueezedPage.ts`, a copy of the page an eighth as high) it is one soft streak. The pattern by which the looks differ from pixel to pixel must stay the
  same from frame to frame, or it flickers.
- Whether a mirror is right can be measured: put the camera on the road, let it look along the mirrored line of sight, and compare. By day in the rain ours is mostly within a quarter of that, right beside a cliff within a factor of two, where the sky alone would be nine times too bright.
- A coarse road seen sharp in every frame seems to crawl or to run backwards at 60 mph. A camera's shutter draws it out into streaks. Telling the graphics card that a pixel is longer along
  the road than it is does the same (`rush` in `RoadMaterial.ts`): it then averages along the way of travel and across nothing else. It costs no looks of our own, and wants anisotropy.
- Lamps are painted far less bright than they are, so that they do not burn out the page. Their reflections were not, and one brake lamp made a crack full of tar glow like lava. What a road
  throws back of a lamp has its own upper limit (`LOOK.rain.lamps`).

## Plants

How it works is told in `src/world/plants/PlantMaterial.ts`, `PlantModel.ts`, `leafMips.ts`, `habitats.ts` and `wind.ts`, and how the pictures of leaves are made in `tools/plants/build.py`. What was
found on the way:

- Photographs of scanned twigs do more for a bush than any number of triangles. They need the light of the sky baked in: what each leaf sees of it was measured with 24 small suns, on the
  whole plant. Shadow pictures of the game are too coarse for that.
- That shade makes leaves darker than they are, and the game's own shadows do it once more. So the average leaf on the pictures has to be brighter than a real one with its shade. Without that, bushes
  against the light were black.
- In ordinary mipmaps thin blades fade to a veil, which the alpha test cuts away: grass was bald from 30 ft on. In `leafMips.ts` as much of every size is leaves as of the first.
- Such copies keep as much of the leaves as there is, but nothing thin beside something massive: the trunk under a crown was gone from 700 ft on, and crowns hung in the air above the ridges. So the
  far model of a tree has a trunk of real triangles, 10 ft deep in the ground, because far away the land is drawn more coarsely and may lie lower. The plumes of pampas grass hung in the air as well.
  They begin right above the leaves, and a test looks at every size of the picture for what has lost its hold.
- three.js does not set `UNPACK_FLIP_Y_WEBGL` before it uploads a picture that is an `ImageBitmap`, because that ignores it. Mipmaps of one's own that are `ImageData` do not, and stood on their heads
  whenever a canvas had been uploaded before. With `texture.image = mipmaps[0]` it is no longer an `ImageBitmap`.
- The game buries the foot of a plant, so that it does not hang in the air on a slope. Most of what one sees of a tuft of grass is its lowest 4 inches. The pictures of grass have room
  for that at the bottom.
- Where one model of a plant takes over from the next, the new one appears bit by bit before the old one goes. If both do it at the same time, the plant is half gone in between. On Low that is a pattern of
  holes of whole pixels. Whoever stops there would look at a net for as long as they stand, so when the camera stands, every such change ends within a second (`PlantView.rest`). With several samples per
  pixel the plant covers some of them instead (alpha to coverage). Then its alpha is what arrives in the picture, so `FinalPass` must not take a little less than 1 for a dial.
- Solid lumps for the inside of a bush looked like balloons from 70 ft on, however good the twigs around them were. Three photographs of the whole bush that cross in its middle, with a few real
  twigs around them, have its true outline, and cost half as many triangles.
- With distance plants thin out: each shrinks into the ground when its turn comes. Nobody sees that on a hillside, but everybody on the shoulder 10 to 20 yards ahead, where whole tufts of grass shot up within
  five frames on Low. So grass and flowers near the road have their turn last (`beside` in `species.ts`), and take half a second at 60 mph instead of a seventh (`fade`). That is a third to a half more
  tufts, of 4 to 8 triangles each.
- three.js asks a mesh whether it is in view, with `intersectsFrustum`, only if `frustumCulled` is on. A mesh that is left out of one shadow picture, as `farShadows.ts` does it, needs that too.
- Leaves that are left out at random, another one on every copy, and a few bends in the outline make a thousand bushes out of one model, for nothing.
- A car that had left the road stood in the middle of bushes, and leaves hung over its steering wheel. So a plant that the vehicle touches lies flat under it (`src/world/plants/giveWay.ts`). It is not
  enough to press down the corners of its triangles that are inside the bodywork: a leaf that begins high up beside a door still reaches through it. So beside the vehicle plants are pressed down as well,
  along a slope. The leaves of trees go up instead of down. On Low, where bushes and trees are little more than two pictures of
  the whole plant that cross in its middle, one of these still filled the windshield: all of its corners were outside, and nothing pressed down what was between them. So such a picture gives way as a whole.
- Flowers are in a material of their own, but wear the same picture as the leaves, so they can be joined into the same draw call. A mark on every corner tells the shader which is which.
- A bush that is lit by the shape of the whole plant looks soft, but dead against the sun. What brings it to life is light that comes through the leaves at its edges. And the side in the shade gets more
  than the light of the sky: a quarter of the sunlight on the ground around it wanders there from leaf to leaf (`wanders` in `species.ts`). Without that, trees between you and the sun were black.

## The vehicles of traffic

How it works is told at the top of the files in `src/traffic/draw/`: `trafficShape.ts` (a model becomes one shape), `ShapeStore.ts` (all shapes in one list), `trafficPage.ts` (what every vehicle does,
as numbers), `TrafficBatch.ts` (which of them are drawn in which picture), `trafficMaterial.ts`, `TrafficView.ts` (levels of detail) and `TrafficLamps.ts`. What was found on the way:

- Forty vehicles made of twenty pieces each are a thousand draws. So color, finish and meaning of every material go into the corners of the triangles, and all vehicles wear one material. Then it does
  not matter how many there are: two draws in the main view, one for the shade below, one for each slice of the shadows, one in a mirror.
- The `BatchedMesh` of three.js sends the graphics card a list of what is in view, for every picture anew. From the driver's seat that was 51 of the 132 calls for the traffic. If a vehicle has the same row in all of
  them, and those out of view are drawn with no triangles, nothing has to be sent but the one page with their places.
- `TrafficBatch` is not a `BatchedMesh`. It is a mesh that says `isBatchedMesh` and has the few lists that the renderer reads then. Look at `isBatchedMesh` in `WebGLRenderer.js`, `WebGLPrograms.js` and
  `WebGLIndexedBufferRenderer.js` when three.js is updated.
- Firefox has no `WEBGL_multi_draw`. three.js makes a draw for each vehicle there, and one with no triangles would cost as much as any other. So there the lists are packed, and the shader looks up the row
  in a list of its own.
- A model may be on its way while people already drive. A plain box in its place looks like a fault. So nobody comes along whose model is not there (`ready` in `TrafficModels.ts`, `only` in `Traffic.ts`), except as
  something that looks much like him: an SUV drawn as large as a pickup will do, but not one as high as a camper. When his own model has come he takes it only far away, because somebody near by who turns into
  another vehicle is noticed. If no model at all is there at the beginning, the road stays empty, and fills where the player cannot see it. A plain box is only for a file that is missing or broken for good.
- Models are allowed to come as soon as the land near by is there (`built`). Waiting until nothing at all is being built (`finished`) would mean never on a computer that is slow: while one drives something is
  always being built far ahead.
- `node tests/e2e/budget.mjs low drive` counts what the traffic makes for every frame and throws away: 40 to 65 KB with 44 vehicles, although no line of it makes an object. To the browser a number with decimals
  that one function hands to another is often an object too. How many of them it can spare depends on how long the page has been running, and on the browser: what helped in Node made it worse in Chromium. So
  measure in the browser, several times, and prefer functions that get points and lists to those that get six numbers.
- The page lies in place 30 of the textures (`sharedPictures.ts`). It is new in every frame, and three.js only sends a new version of a texture when it puts it in place itself: here that has to be asked for.
- Dark colors need finer steps than a byte has. Their square roots are stored.
- Shadows need a material of their own that reads the page (`shadowMaterial`), or they stand where no vehicle is.
- When a level of detail gives way to the next, both are drawn for 0.3 seconds, and every pixel belongs to one of them. That goes by the clock: by the distance, somebody who follows at 40 yards would look
  at a net of dots for miles. Mirrors and shadows change at once.
- White paint in low beams was a white blot, and red paint orange. Most of the light on clean lacquer is mirrored away from the driver, so a quarter of it counts (`LACQUER` in `lampPatch.ts`).
- The headlights of somebody who comes toward the driver were one ball of light on his own hood, larger than the lamps themselves: a surface that is not perfectly smooth spreads the image of a point, and a lamp
  is so bright at night that the far edge of that image is still white. So lacquer mirrors only a small share of every lamp, and the two of a vehicle one by one (`LACQUER_MIRRORS`, `lampEach`).
- Oncoming low beams with their true light were a white ball as wide as the lane from 50 yards on. A screen knows nothing of pupils that close. So the nearer a lamp comes, the less of its light counts for
  the glare (`DAZZLES` in `TrafficLamps.ts`).
- By day the glass of a lamp has to do it nearly alone, and only what faces the driver behind counts: a lamp that goes round the corner of the body can have a large lens and be invisible from there. So the test of the
  models measures the glass that one sees from straight behind and from straight ahead, with rays (`glassSeen` in `trafficModels.test.ts`), and in the plainer level the lamps keep their size (`LAMPS` in
  `tools/models/traffic/levels.mjs`): lamps of trucks had shrunk to half, and the motorcycle had lost its brake lamp.
- In fog by day lamps are what one sees first of a car, and the numbers for the night hid them: headlights were held back because of the glare, and their points of light ended at 60 m. By day they count in full and
  a little more, up to 250 m (`BY_DAY` in `TrafficLamps.ts`).
- The flat back of a motorhome mirrors one's own two headlights: two white dots on it, one of them right on the tail lamp, like a vehicle that backs up. That is true to life, but on a screen the dots were as bright as
  lamps. Next to nothing of them is left on traffic (`lampMirror` in `lampPatch.ts`, `MIRRORED` in `trafficMaterial.ts`).
- What throws light back does so for eyes beside the lamp. The formula takes the square of the sine of the angle between them, and that is 0 again for eyes on the opposite side: the plate of the player's own car
  was a white blot in the lamps of a follower, and lines on the road shone in the beam of whoever came toward the player (`sine2` in `throwBack.ts`).
- The mirrors have no draw for windows, so one looked through the windshield of a follower as through a hole. Behind the solid triangles of the middle level lie its windows once more, dark and closed (`shut` in
  `trafficShape.ts`). A mirror draws both in one go, the main view only the first part.
- Two motorhomes of a kind one behind the other are noticed at once. The page tells which of 84 looks a vehicle has, by its number: the bands get other colors, whoever sits in it is lighter or darker, and only
  every third truck has its words (`VARIED_GLSL` in `trafficMaterial.ts`). That costs no triangle and no draw. Sending other vehicles instead would have changed how the whole traffic drives, for the same seed.
- A `Float32Array` keeps 0.8 as 0.80000001. Lamps that run by day are lit to 0.8, and passed for headlights in a comparison with the number itself.
- In the mirrors every lamp has a point of light as large as its lens, brighter than the lens itself. That is right for a lamp far away. A follower's headlights were a ball that filled the glass, so the
  point goes where the lens shows by itself (`LENS_SHOWS` in `LampSpots.ts`).
- Every pair of headlights that lights the road costs time in every pixel. Only the nearest do, and when others become the nearest their light changes over softly.
- A pixel that is left out with `discard` cannot tell its neighbors how anything changes from one to the next. So it goes at the end of the shader and not at the beginning.
- All of it is drawn from the front only. A gap of a few millimeters between two sheets is a bright dash there, because one looks through it at the inside of the other wall, which is not drawn, and out
  again. It showed from the side at a slant, and not from straight beside: `trafficModels.test.ts` sends its rays through the wheel arches at a slant for that.
- On light paint that the sun only grazes, below an awning or a tailgate, the edge of a shadow has teeth on Medium and High. They are the pixels of the shadow picture, which cover several centimeters at 10 yards
  through a long lens. The near level as what throws the shadow makes no difference, and light that fades where it grazes hardly any. Only a larger shadow picture would help, which costs time in every frame.

## Lettering in the scene

- `FinalPass` turns light into colors with a film curve, and pure white in a texture does not come out white. `src/render/film.ts` has the curve
  and its reverse, `unfilm()`: a shader that paints `unfilm(color)` shows exactly that color (off by 1 of 255 at most).
- On Low, `FinalPass` softens jagged edges, which makes small lettering illegible. It leaves pixels alone whose alpha is 0, and points of light, whose alpha is 2 (see "Lamps at night"). Of what is solid only
  leaves have another alpha than 1, on the edges of what they cover, and that is never near 0.
- Letters made of triangles fall apart below 10 pixels, letters in a texture with mipmaps stay readable down to 7.

## Values that are no numbers

Seen from high above, the sea sometimes flashed white in Firefox: one pixel in 60 million was no number (NaN), and the glare made a spot of it that filled half the page. What we learned from that:

- GLSL gives no answer for `pow()` below 0, `sqrt()` and `log()` of negative numbers, `normalize()` and `atan()` of nothing, and 0 / 0. Chromium's software renderer gives an ordinary number there, so no test
  noticed. Mesa and Direct3D cards give NaN.
- The product of two vectors one unit long can be a hair above 1. So write `pow(max(1.0 - facing, 0.0), 5.0)`.
- `min(NaN, 4096.0)` is 4096 on many cards, the brightest light of the whole picture. A guard has to look at the bits first: `finite()` in `src/core/finite.ts`. Whoever reads the finished page uses it.
- The glint of a low sun in chrome is brighter than 65,504, where half floats end, and becomes infinite. That looks right until something hides a part of it: infinity times 0 is NaN. So `finite()` also ends
  what every material paints at 60,000.
- With several samples per pixel a varying is guessed for places beside the triangle. What is 0 at its rim is a little below 0 there. On the road, which one looks along, it can be thousands of times too large: far
  away a white ball flashed on the wet road, and in the mirrors, which always have several samples (`within` in `roadShader.ts`, `tests/e2e/numbers.mjs`).
- Seen almost from their edge, triangles are so thin that the guess is far off. The leaves of the ice plant have a color at every corner, from about half to 1, and on distant cliffs that became less
  than nothing. A formula that squares it made light 15,000 times as bright as a white wall of that, and the glare a green glow over half the cliff. Such a color has to be kept between 0 and 1
  before anything reckons with it (`GROUND_COLOUR` in `PlantMaterial.ts`). `tests/e2e/cliffs.mjs` looks for pixels like that at a cove.
- Inside a branch nobody knows how a value changes toward the next pixel, because that may not have taken the branch. Ask for `dFdx()` before it. The same goes for a texture that chooses among its smaller
  copies by itself: hand it the differences (`textureGrad`). The same goes for whatever comes after a `return` or a `discard` in a branch.
- `smoothstep()` promises nothing if its first edge is the higher one. Write `1.0 - smoothstep(low, high, x)`.
- `tests/unit/shaderText.test.ts` finds both by reading the text of all shaders, with their settings filled in. For that every piece of it in `src` has the mark `/* glsl */` in front.
- `tests/e2e/numbers.mjs` finds such places without a card that has them. It writes a check around every one of these functions, in every shader, lets the card round badly, and asks it where a check has failed.

## Traps

- When the graphics card was lost and is back, three.js begins anew, but every shape, material and picture still remembers the card that it was on. Whoever disposes of one then gets an error for each piece, and
  after some hundred the browser says nothing any more. So everything is given up while the card is gone (`src/render/letGo.ts`), and comes back when it is painted again.
- `fract(sin(n) * 43758.5)`, the formula for random numbers that one finds everywhere, gives other numbers on other graphics cards. Better ones that go round have authors and
  licenses, some of which a game that is sold cannot keep to. `src/core/dice.ts` has one of our own, for shaders and for scripts, and `tests/unit/credits.test.ts` looks for the others.
- Vite reloads the page when a source file is saved. A browser test that is running then breaks off with "Execution context was destroyed".
- Headless tests cannot reveal flicker from a 24-bit depth buffer: the software renderer stores it as floating point. Keep the
  32-bit float depth texture.
- `SunShadows.ts`, `sharedPictures.ts`, `drawOrder.ts` and `TrafficBatch.ts` rely on private three.js fields, so three is pinned to exactly 0.188.0. Check those files first when updating.
- A see-through patch on the ground that bends in a few places only drowns in every bump between them, and `polygonOffset` does not
  save it. `src/vehicles/SoftShadow.ts` counts as a little nearer to the eye than it is.
- `flat` is a word of GLSL itself. A variable of that name in a piece that is added to all materials of three.js leaves nothing on the page but sky and sea.
- Compile shaders with the scene's render target bound. With the canvas bound they are all compiled a second time.
- Two surfaces that meet along a line need exactly the same corners there. In the cabin of the sedan they were 0.05 to 0.9 mm apart in places, and the sky showed
  through as a row of bright pixels.
- A triangle that is seen edge on can show through a surface a few millimeters in front of it, because its depth changes by meters from one pixel to the next. Light
  parts right behind a black edge, such as the lining behind the frame of the windshield, need about a centimeter.
- One texture coordinate for a whole triangle does not arrive as one number at every pixel. With a coarse normal map that makes smooth parts sparkle. Exactly 0 is
  safe (`unfolded()` in `tools/models/shared/surfaces.mjs`).
