# Rapier 0.21 notes

Measured on this version with small Node and Chromium scripts while building Stage 1. The car of Stage 2 is built on them
(`src/vehicles/parts/Chassis.ts`); the fifth-wheel sections are for the truck of Stage 3.

## Which engine version is this, and is the license fine?

npm @dimforge/rapier3d-compat 0.21.0 is the current 'latest' tag. It wraps Rust rapier 0.36.0 and parry 0.31.1. License is Apache-2.0 (commercial use OK, credit it in CREDITS.md). rapier.mjs is 4.34 MB, 1.65 MB gzipped. The separate .wasm in @dimforge/rapier3d is 1.17 MB gzipped / 0.85 MB brotli.

Two behaviors differ from older tutorials. Bodies fall asleep after about 0.5 s, and fast bodies always run CCD against fixed colliders.

## ColliderDesc.heightfield: argument order, mapping, scale and cell diagonal

Signature: heightfield(nrows, ncols, heights, scale, flags).

- nrows and ncols are numbers of CELLS, although the d.ts says 'rows in the heights matrix'. heights.length must be (nrows+1)*(ncols+1).
- Column-major layout: value = heights[iz + ix*(nrows+1)]. Rows run along +z, columns along +x.
- x = (ix/ncols - 0.5)*scale.x and z = (iz/nrows - 0.5)*scale.z. So scale.x and scale.z are the FULL extents, centered on the collider. scale.y only multiplies the heights.
- Every cell is split along the edge joining (x0,z1) and (x1,z0). The triangles are (x0z0, x0z1, x1z0) and (x0z1, x1z1, x1z0).
- THREE.PlaneGeometry(...).rotateX(-PI/2) has exactly the same diagonal.
- No JS flag changes the diagonal. The Rust per-cell zigzag status is not exposed. A trimesh is the alternative.

Use a power-of-two cell count and an exactly representable chunk size: 128 cells over 256 m (2 m cells) or over 128 m (1 m cells).

## Can a wheel ray slip through cell borders or chunk seams?

Yes, for exactly vertical rays, if the grid is not power-of-two.

| Case | Missed rays |
|---|---|
| 128 cells, exactly on lines, vertices or diagonals | 0 |
| 128 cells, random positions | 0-2 per million |
| 100 cells, exactly on grid lines | 294 of 9,702 |
| 100 cells, at vertices | 585 of 9,801 |
| 100 cells, random positions | 1-28 per million |
| Seams between 256 m chunks | 0 of 40,000 |
| Seams between 204.8 m chunks | 10,000 of 40,000 at some origins |

Rays tilted by 1-2% did not slip through on lines, vertices or seams in these runs. Treat a null hit for one tick as normal, for example by keeping the last contact.

A ray that starts below the surface and points down returns null, so a car whose suspension mount sinks under the terrain falls forever. Add a height-based recovery.

## Trimesh and heightfield flags: do boxes catch on internal edges?

Without the flag, badly. A frictionless 1,500 kg box at 20 m/s on perfectly flat 2 m triangles ended at 0.05 m/s and popped up 658 mm, on trimesh and heightfield alike. With FIX_INTERNAL_EDGES it kept 20.000 m/s with 0.1 mm of movement. The flag is not on by default.

- Separate flagged tiles side by side are also fine, even with 1-5 mm height steps (still 20.000 m/s).
- A row of coplanar cuboid colliders is NOT fine: 20 fell to 0.16 m/s.
- The two enums share a member name but differ in value: HeightFieldFlags.FIX_INTERNAL_EDGES = 1, TriMeshFlags.FIX_INTERNAL_EDGES = 144. Passing the wrong one is silently ignored (box ended at 5.1 and 2.0 m/s of 20).
- FIX_INTERNAL_EDGES makes a trimesh one-sided. With normals pointing down, a box falls straight through while rays still hit it. Wind road triangles counter-clockwise seen from above. FIX_INTERNAL_EDGES_TWO_SIDED (656) accepts both windings.

## How should guardrail colliders be built?

Use a one-sided vertical ribbon trimesh facing the road, from road level to 1.0 m, with FIX_INTERNAL_EDGES.

Bare box bodies pressed along a rail at 10-35 m/s:

| Rail type | Result |
|---|---|
| Tall ribbon (-0.5 to 1.5 m) | 0 snags and 0 leaks in 480 trials |
| 10 cm cuboids end to end (sharp box, no soft CCD) | 111 of 120 snagged, up to 24.5 m/s lost in one step |
| Thin closed box section, 0.35-0.75 m (same setup) | 62 of 120 snagged and 62 of 120 got through |

Wheeled car and 9 t truck with gravity, 480 hits at 3-20 degrees: no snags with any ribbon height. A ribbon only 0.35-0.75 m tall let 4 of 40 trucks over on a 90 m radius curve. One spanning 0-1.0 m let none through.

setSoftCcdPrediction(0.5) made the segmented and closed-section rails snag more. For a car against a one-sided ribbon it is needed,
though: `setSoftCcdPrediction(0.2)` on the car. When the nose hits and the car turns, its tail swings into the ribbon by up to 10 cm
within one tick. For the triangles there, sliding along the ribbon can then be the shorter way out; that direction is not allowed, so
the contact is dropped and the tail goes through. Out of 1,134 crashes at 25 to 100 mph and 10 to 45 degrees, 5 to 8 went through
without it and none with it. 0.1 let some through, 0.3 snagged more. Rounded hulls (`roundConvexHull`) did not help.

A ribbon has no thickness, so a car that meets its end head-on drives along inside it. Free ends need a solid block behind the face.

Open: one rail, on the right from 3,634 to 3,812 m, holds the sedan that comes with the game (tried every 4 m at 45, 60 and 80 mph) but not every car of
another size. One of 1.98 x 1.75 x 4.95 m got up to 6 m past it at 60 mph and 25 degrees, and a small hatchback got through at 80 mph. This
matters once there is traffic (Stage 6), and to people who bring a car of their own.

## Ray-cast cost with 25 heightfields of 129x129 and 30 road meshes of 1,008 triangles

About 2-3 microseconds per ray.

| Case | castRay | castRayAndGetNormal |
|---|---|---|
| Node 22, over the road | 2.8 us | 3.3 us |
| Node 22, over terrain only | 1.8 us | 1.9 us |
| Chromium 159, over the road | 1.7 us | 2.1 us |

Groups or a trivial JS predicate add nothing measurable. A step with the car plus 20 loose boxes costs about 0.13 ms. A pure JS triangle height lookup costs 0.04 us, so use that for placing plants, signs and cameras.

Streaming costs:
- Heightfield 129x129: 0.02-0.12 ms to create, and the next step takes about 0.08 ms.
- Road trimesh with FIX_INTERNAL_EDGES: 1.0 ms (1,008 triangles), 2.5 ms (4,004), 6.6 ms (10,080). Keep pieces under about 4,000 triangles per frame.
- Removal: under 0.01 ms typical.
- The very first world.step() takes 65-78 ms (one-off WebAssembly warm-up). Run it behind the loading screen.

The SIMD build steps about 20% faster and casts rays at the same speed, so it is optional. No memory leak: WebAssembly memory stayed at 1.4-1.8 MB over 5 M rays, 90 k ticks and 1,200 chunk cycles.

## Why the wheels are our own

Rapier's ready-made `DynamicRayCastVehicleController` cannot roll a truck over: it applies side force at only 10% of the height of
the center of mass, so a tall truck that should tip at 0.46 g stayed upright at 0.86 g. It has no slip curve either, its grip
depends on the tick rate, and a braked car creeps on a slope.

Our wheels hand their loads to Rapier as forces: `resetForces`, `resetTorques`, then `addForce` and `addTorque` every tick. The
same model with impulses instead crept 3.6 m in a minute on a 6% grade and drifted 2.6 m sideways while accelerating. Rapier
integrates forces in its own 4 substeps together with gravity; an impulse lands all at once.

A tractor and 53 ft trailer on such wheels worked at 60 and 120 Hz. The trailer cut in to an 18.68 m radius against 18.65 in
theory. At full load it rolled over between 0.34 g (20 m/s) and the next speed tried (21 m/s) on a roughly 90 m curve. Empty, it
stayed upright at 0.69 g.

What Stage 2 added:

- Four small steps per tick are plenty: 2, 4 and 16 gave the same 0 to 60, stopping distance and skidpad within half a percent.
- Solve a wheel's spin for the end of the step (its resistance plus how fast the tire's force grows with spin). Otherwise tire,
  brake and lock-up clutch oscillate at walking pace.
- Let the tread deform like a spring and lose that deformation as it rolls. It then holds a parked car without creeping, and needs
  no special case at standstill.
- Suspension links feel the brake, not the direction of motion. Using the sign of the speed there made a parked car rock.
- Forgive a ray that finds nothing for two ticks: about one in a million slips through a seam.
- The body may fall asleep only when it is held and still. Call `sleep()` yourself, and skip the tick while it sleeps. Never do that to
  a body that something awake is touching: Rapier goes on moving it, `isSleeping()` stays true, and the last forces of its wheels stay on
  it like a motor. A parked trailer that the tractor leaned on threw the tractor 0.9 m into the air. `Truck.touches()` looks for that;
  parked traffic will need the same.
- Rapier's body weighs as much as the whole vehicle, wheels included, but the wheels move up and down on their own. Give back what
  it would take to carry them along (`bounce()` in `Chassis.ts`), or the car falls too slowly and drifts sideways in the air.
- Let the contact patch move aside as the body leans (`aside`). Without that the body leans about road level instead of its roll
  center, and a tall truck tips over 4 to 12% too early. With it, three trucks on paper agreed with theory within 0.7%.
- The wheel ray has to reach further than the suspension: the stop at the end of its travel gives way, and a wheel that is still
  loaded would snap on and off.
- A gear change up must not hand the flywheel's energy to the wheels. In a real gearbox slipping clutches turn it into heat.

For the truck: `Tyre`, `Wheel`, `Chassis` and `Brakes` take any number of wheels; each wheel has its own share of the braking. A
truck tire (25 kN, 900 kN/m, wheel inertia 15 kg m^2) was stable at 120 Hz with 4 small steps, and a 27 t trailer on dual tires
stood and rolled. `StabilityControl` knows only the four corners of a car.

## f32 precision with distance: is a floating origin worthwhile?

Yes, but for slow maneuvers and position accuracy, not ride jitter. The distance is the size of both the x and z coordinates.

Car at a constant 25 m/s on flat ground: vertical acceleration rms was 0.0000 m/s2 at 0, 2, 10 and 50 km. The other effects do grow:

| Coordinate | Position step | Vertical noise, accelerating on a sloped curve | Apparent speed jitter | Distance error at 25 m/s |
|---|---|---|---|---|
| 0 | ~0 | 0.001 m/s2 | 3 mm/s | -0.05% |
| 2 km | 0.12 mm | 0.002 | 17 mm/s | -0.04% |
| 10 km | 0.98 mm | 0.031 | 127 mm/s | -0.67% |
| 50 km | 3.9 mm | 0.069 | 252 mm/s | -2.5% |

The serious effect is that slow bodies stop moving or move at the wrong speed. At 10 km a body set to 0.1 m/s does not move, and 0.25 m/s becomes 0.47. At 50 km 0.5 m/s does not move. At 2 km only about 0.03 m/s and below is affected. That matters for parking and backing a trailer.

Keep the vehicle within roughly 1-2 km of the origin.

## Floating-origin shift: method, cost, and when are ray casts right again?

Move everything with setTranslation. Recreating colliders is about 50 times slower.

- Moving 55 fixed plus 21 dynamic bodies: 0.06 ms, and the next step took 0.33 ms (worst 1.6 ms). Recreating all 55 colliders: 21 ms.
- One fixed root body holding all colliders also works (0.02 ms).

Ray casts use a tree that only world.step() refreshes:
- A new collider is invisible to rays until the next step.
- After setTranslation, rays still see the old place. propagateModifiedBodyPositionsToColliders() does not fix that; rays then miss in both places.
- One normal step fixes everything.

Best order: vehicle update, then shift, then world.step(). That lost 0 wheel contacts. Shifting before the vehicle update lost all 4 wheels for one tick each time.

Shift by a power of two (1024 or 2048 m) so the subtraction is exact. Toggle setEnabled(false/true) on dynamic bodies. Otherwise resting bodies on slopes drop up to 50 mm and pop back, because Rapier reuses stale cached contacts. The toggle preserves velocity, forces and joints.

With the snippet, five 1,024 m shifts in a 30 s drive changed car height by at most 0.32 mm and road position by at most 4.4 mm. Resting boxes on slopes moved at most 6.7 mm, because each shift wakes them.

## Joints for the fifth wheel, and coupling at run time

Use JointData.generic with the three linear axes locked and per-axis angular limits. JointData.spherical also works but has no limit methods in JS (only motors).

The public GenericImpulseJoint class has no limit or motor methods either. The raw set does, and it works: joint.rawSet.jointSetLimits(joint.handle, RAPIER.JointAxis.AngX, min, max). In TypeScript cast the joint to any, because rawSet is protected.

At 120 Hz with 15 t and 30 t bodies:
- Limits held: yaw 100.3 degrees, pitch 12.0, roll 2.0 (peak 2.1).
- A velocity motor used as yaw friction matched theory (-0.0114 against -0.0113 rad/s).
- Harsh swinging test: worst joint gap 2.2 mm at 120 Hz with 4 iterations, 0.6 mm with 8, and 8.6 mm at 60 Hz with 4.
- Realistic driving truck: gap at most 0.05 mm.

createImpulseJoint and removeImpulseJoint work while running. Re-coupling with a 253 mm misalignment snapped shut in one step with almost no velocity kick (0.06 m/s), so align before coupling or the jump will be visible. createImpulseJoint(..., true) wakes both bodies. setContactsEnabled(false) stops tractor-trailer contact entirely.

## What building the truck added (Stage 3)

The coupling is in `src/vehicles/parts/Hitch.ts`: a generic joint with the three linear axes locked, limits on the angles, and two
motors that Rapier's raw joint set offers: a stiff spring against leaning whose force has a limit (beyond it one edge of the trailer
lifts off the plate), and a brake against turning (grease).

- **Each body has to know what the other one does to it.** Our springs and tires are worked out 480 times a second, Rapier moves
  the bodies 120 times. In between, the tractor's springs have to know that 25,000 lb of trailer rest on it. `Chassis.feelPull()`
  finds that out by comparing how the body really moved with what road and air alone would have done. Taken over at once, this
  feeds back through the heavy axles and the truck shakes itself to pieces while it stands. Taken over by 35% per tick it is
  stable; above 60% the shaking starts.
- **After putting the truck down somewhere, tell both bodies what to expect** (`Chassis.expect()`), or the tractor springs up and
  sinks down again.
- **Heavy trucks need extra solver rounds.** With the normal 4, one of 76 crashes at 80,000 lb went through a guardrail. With
  `setAdditionalSolverIterations(10)` on tractor and trailer, none of 144 did. That costs about 0.01 ms per tick.
- **A joint under full braking, on hills and in bends:** the kingpin stays within a millimeter of its place.
- **Legs of a parked trailer** are small colliders on the trailer that are switched on when they go down. With wheels locked and legs
  down it stands still and falls asleep.
- **A trailer left more than 230 m behind is switched off** with `setEnabled(false)`, because the ground under it is taken away there.
  It comes back to life in the same place. When the zero point of the coordinates moves, only bodies that are switched on may be
  switched off and on again: otherwise the trailer falls for one tick each time, and after 16 of them its legs are in the road.
- **Rapier measures the angles of a joint about axes half way between the two bodies.** A real plate tips about the tractor's own cross
  axis. So with the rig folded at a right angle the stiff spring against leaning takes half of the tractor's nose-up movement for
  leaning: with a rise of 10% ahead the tractor leans by 2 degrees. That only happens when turning round tightly on uneven ground. To
  be exact, the spring would have to be worked out by hand in `Hitch.tick()`.
- **Rolling over:** a trailer lying on its side slides on its box collider and stops. Nothing has to be done about it.

The truck costs 0.41 ms for one frame at 60 fps (two ticks), the car 0.27 ms, on the test track in Node.

## Rock faces that are solid where they are drawn (Stage 5)

On Medium and High a skin of fine triangles stands up to 1.6 m in front of the smooth land (`src/world/rocks/crag.ts`). The worker that shapes it for the picture
also cuts it into pieces of 3 by 3 m, and `CragColliders.ts` makes those within 16 m of the car, the tractor or the trailer solid.

- **Cost:** a trimesh of 1,000 triangles takes 1 to 2 ms, and there are two million around the camera at Hurricane Point. So one frame makes 400 of them solid, or one
  piece if that has more, the nearest first. Driving past rock at 65 mph takes 0.1 to 0.2 ms per frame on average.
- **Accuracy:** seen from the edge of the gravel, 0.3 to 4 m above it, the drawn rock stood up to 1.0 m in front of the smooth land (in 99 of 100 places). It stands
  nowhere in front of the pieces, at 30,000 places all along the route. The ground under the wheels, on the road and up to 0.9 m past the gravel, is as it was: rock begins
  2 m past the gravel.
- **Crashes:** at 35 degrees into a road cut, 29 times at each of 15, 30, 45 and 60 mph, cars used to ride up the smooth wall by up to 6.3 m. On the real shape it is 3.8 m. They
  end up on their side or roof in 42 of 116 crashes, and did in 30 before.
- **Wheels feel these pieces too.** It makes no difference to those numbers, because the body meets the rock first.

## Recommended timestep and solver settings

world.timestep = 1/120 fixed, with everything else at its default (numSolverIterations 4, maxCcdSubsteps 1, lengthUnit 1).

Vertical acceleration rms on a rough road at 25 m/s, against a 480 Hz reference:

| Rate | Soft springs (1.4 Hz) | Stiff springs (4 Hz) |
|---|---|---|
| 480 Hz | 2.40 | 6.36 |
| 240 Hz | 2.41 | 6.43 |
| 120 Hz | 2.44 | 6.85 |
| 60 Hz | 2.46 | 8.49 |
| 30 Hz | 2.54 | 14.43 |

So 60 Hz is acceptable only for soft suspensions. Changing solver iterations from 1 to 8 altered the car by under 1%. 120 Hz costs little: about 0.15 ms per tick for the full streamed scene.

Raise iterations only for hard joint loads, using setAdditionalSolverIterations on the tractor and trailer.

## Loose objects that a car runs into (signs, Stage 2)

Keep them away from the car's collider. Trials with a box-shaped car at 13.4 m/s and signs on 89 mm posts:

- setDominanceGroup(-1) on the sign does give one-way contact: the car's speed did not change at all.
- The posts still got inside the car (a tick at that speed is longer than a post is thick). Rapier then takes the shortest way
  out. For a sign on two posts that was to the left for one and to the right for the other, so the sign hung still while the car
  drove through it.

`LoosePiece.ts` therefore lets signs touch only ground and barriers, and pushes points on them out of a simple car shape
(`Bodywork.ts`) by changing the sign's velocities between ticks. Points still outside may close no faster than the gap per tick,
so they stop at the surface instead of inside it.

What else came up:

- One sign in ten never fell asleep on heightfields and road meshes: it trembled at about 0.02 m/s and 0.3 rad/s. Compare the
  pose every quarter of a second and call body.sleep().
- On banks too steep for their friction they creep on for ever, so the damping has to grow with time.
- With setCcdEnabled(true) none of 583 signs fell through the ground at 10 to 80 mph.

## Which Content-Security-Policy does the -compat package need?

'wasm-unsafe-eval' is enough. 'unsafe-eval' is not needed.

- script-src 'self' alone fails with a WebAssembly compile error.
- script-src 'self' 'wasm-unsafe-eval' works: init about 50 ms, simulation and predicate rays fine.
- It also works under default-src 'none' with no connect-src, because the WebAssembly is embedded in the script and nothing is fetched.

## Traps

- ENGINE BUG, do not use world.timestep = 0 plus one world.step() to refresh queries. If existing colliders were moved, that step can leave the ray-cast tree EMPTY, so every ray in the world misses until the next step (0 of 23 untouched chunks hit after moving 2 of 25). A second zero step or any normal step restores it. The same code path is unchanged on upstream master as of 10 Oct 2026.
- Call body.recomputeMassPropertiesFromColliders() (or one world.step()) after creating a body that uses setAdditionalMassProperties. Otherwise mass() is 0, the first force produces NaN, and Rapier silently DISABLES the body. If a car freezes in mid-air, check body.isEnabled().
- Wheel rays hit SENSOR colliders by default, so a trigger zone at a pullout would lift the car. Keep such zones out of the GROUND group, or pass QueryFilterFlags.EXCLUDE_SENSORS.
- castRayAndGetNormal's featureId was always 0 on trimeshes and heightfields in this version, so it cannot tell you which triangle was hit. For asphalt, shoulder and gravel, use separate colliders keyed by handle, or the distance from the road centerline.
- Check map data before building colliders. A wrong heights length or an out-of-range index traps with only 'unreachable', and an empty trimesh throws. A NaN height or a USGS -999999 nodata height is accepted silently and leaves a bad spot in the ground.
- shiftOrigin moves rigid bodies only. Colliders created without a parent body are not moved, so give each chunk a fixed body.
- New chunk colliders are invisible to rays until the next world.step(). Load chunks well ahead of the car, and step once before placing the car at start or after a teleport.
- TriMeshFlags and HeightFieldFlags are not interchangeable even though both have FIX_INTERNAL_EDGES. The wrong one is accepted and the edge fix is silently lost.
- Bodywork that touches a very large flat cuboid (8 km) is now and then pushed the wrong way: 2 of 40 landings at 60 mph. The real road mesh was fine in 442 landings, and so is a slab of 400 m. The test track in tools/car is only for driving on.
- joint.rawSet is not public API and may change in a later release. Pin @dimforge/rapier3d-compat to exactly 0.21.0 and keep the coupling code in one file.
- Not covered: these tests used synthetic terrain, not the real Big Sur data. Timings come from a 2.1 GHz cloud VM. The security policy was tested only in Chromium.

## Tested code

### Floating-origin shift (tested with cars, joints, resting and kinematic bodies)

```js
// Order each tick: car.update(dt, input) -> shiftOrigin() if needed -> world.step()
// Use a power-of-two shift (1024 or 2048 m) so the f32 subtraction is exact. Give every chunk a fixed parent body.
export function shiftOrigin(world, sx, sz) {
  world.forEachRigidBody((b) => {
    const t = b.translation();
    b.setTranslation({ x: t.x - sx, y: t.y, z: t.z - sz }, false);
    if (b.isDynamic() && b.isEnabled()) { b.setEnabled(false); b.setEnabled(true); } // forces stale cached contacts to be rebuilt
  });
}
// Kinematic traffic: call setNextKinematicTranslation with the already shifted coordinates in the same tick.
```
