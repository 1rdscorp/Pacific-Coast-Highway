# Rapier 0.21 notes

Measured on this version with small Node and Chromium scripts while building Stage 1. Written for whoever builds the car and the truck: the ray-wheel and fifth-wheel sections are for Stages 2 and 3.

## Which engine version is this, and is the licence fine?

npm @dimforge/rapier3d-compat 0.21.0 is the current 'latest' tag. It wraps Rust rapier 0.36.0 and parry 0.31.1. Licence is Apache-2.0 (commercial use OK, credit it in CREDITS.md). rapier.mjs is 4.34 MB, 1.65 MB gzipped. The separate .wasm in @dimforge/rapier3d is 1.17 MB gzipped / 0.85 MB brotli.

Two behaviours differ from older tutorials. Bodies fall asleep after about 0.5 s, and fast bodies always run CCD against fixed colliders.

## ColliderDesc.heightfield: argument order, mapping, scale and cell diagonal

Signature: heightfield(nrows, ncols, heights, scale, flags).

- nrows and ncols are numbers of CELLS, although the d.ts says 'rows in the heights matrix'. heights.length must be (nrows+1)*(ncols+1).
- Column-major layout: value = heights[iz + ix*(nrows+1)]. Rows run along +z, columns along +x.
- x = (ix/ncols - 0.5)*scale.x and z = (iz/nrows - 0.5)*scale.z. So scale.x and scale.z are the FULL extents, centred on the collider. scale.y only multiplies the heights.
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

Use a one-sided vertical ribbon trimesh facing the road, from road level to 1.0 m, with FIX_INTERNAL_EDGES and no soft CCD.

Bare box bodies pressed along a rail at 10-35 m/s:

| Rail type | Result |
|---|---|
| Tall ribbon (-0.5 to 1.5 m) | 0 snags and 0 leaks in 480 trials |
| 10 cm cuboids end to end (sharp box, no soft CCD) | 111 of 120 snagged, up to 24.5 m/s lost in one step |
| Thin closed box section, 0.35-0.75 m (same setup) | 62 of 120 snagged and 62 of 120 got through |

Wheeled car and 9 t truck with gravity, 480 hits at 3-20 degrees: no snags with any ribbon height. A ribbon only 0.35-0.75 m tall let 4 of 40 trucks over on a 90 m radius curve. One spanning 0-1.0 m let none through.

setSoftCcdPrediction(0.5) made the segmented and closed-section rails snag more, so leave it off.

## Ray-cast cost with 25 heightfields of 129x129 and 30 road meshes of 1,008 triangles

About 2-3 microseconds per ray.

| Case | castRay | castRayAndGetNormal |
|---|---|---|
| Node 22, over the road | 2.8 us | 3.3 us |
| Node 22, over terrain only | 1.8 us | 1.9 us |
| Chromium 159, over the road | 1.7 us | 2.1 us |

Groups or a trivial JS predicate add nothing measurable. updateVehicle with 4 wheels costs 12-17 us. A step with the car plus 20 loose boxes costs about 0.13 ms. A pure JS triangle height lookup costs 0.04 us, so use that for placing plants, signs and cameras.

Streaming costs:
- Heightfield 129x129: 0.02-0.12 ms to create, and the next step takes about 0.08 ms.
- Road trimesh with FIX_INTERNAL_EDGES: 1.0 ms (1,008 triangles), 2.5 ms (4,004), 6.6 ms (10,080). Keep pieces under about 4,000 triangles per frame.
- Removal: under 0.01 ms typical.
- The very first world.step() takes 65-78 ms (one-off WebAssembly warm-up). Run it behind the loading screen.

The SIMD build steps about 20% faster and casts rays at the same speed, so it is optional. No memory leak: WebAssembly memory stayed at 1.4-1.8 MB over 5 M rays, 90 k ticks and 1,200 chunk cycles.

## DynamicRayCastVehicleController: methods, axes, units and filters

Create with world.createVehicleController(body) and remove with world.removeVehicleController(v).

Methods:
- updateVehicle, currentVehicleSpeed, chassis, addWheel, numWheels.
- Getter wheelX(i) and setter setWheelX(i, v) for: ChassisConnectionPointCs, SuspensionRestLength, MaxSuspensionTravel, Radius, SuspensionStiffness, SuspensionCompression, SuspensionRelaxation, MaxSuspensionForce, Brake, Steering, EngineForce, DirectionCs, AxleCs, FrictionSlip, SideFrictionStiffness.
- Read-only: wheelRotation, wheelForwardImpulse, wheelSideImpulse, wheelSuspensionForce, wheelContactNormal, wheelContactPoint, wheelSuspensionLength, wheelHardPoint, wheelIsInContact, wheelGroundObject.
- Accessors: indexUpAxis (get/set, default 1), indexForwardAxis (get, default 0 = x). The forward setter is oddly named setIndexForwardAxis.

Signature: updateVehicle(dt, filterFlags?, filterGroups?, filterPredicate?). Call it before world.step() with the same dt. The chassis body is always excluded.

Axes: positive engine force pushes along contactNormal x axle, so the axle vector must point to the vehicle's RIGHT. For +Y up and +Z forward (glTF convention) use axle (-1,0,0); +X is then the car's left. Positive steering turns left.

Units:
- Engine force: newtons per wheel.
- Brake: an IMPULSE per update, so pass force*dt.
- Suspension stiffness and damping: per kilogram (1/s^2 and 1/s), multiplied by chassis mass inside.

Defaults to change: frictionSlip 10.5, maxSuspensionForce 6000 N, maxSuspensionTravel 5 m.

## Does the minimal 1,600 kg car sit level and track straight?

Yes, with the createTestCar snippet.

- Settled: height 0.555 m (design 0.550), pitch 0.000 and roll 0.000 degrees.
- 0-100 km/h with 7 kN: 6.36 s (F=ma gives 6.35), sideways drift 0.00000 m, yaw 0.00000 degrees.
- 12 kN brake from 100 km/h: 51.5 m (ideal 51.5).
- Steering 0.08 rad at 7.8 m/s: 35.1 m radius (Ackermann 34.9).
- Reverse works. Parked 60 s on a 6% grade: 0.00 mm creep (asleep), and a 1.2 mm hop when driving off.
- On 2.5 m undulations at 25 m/s: zero sideways drift, wheels never left the ground, and 2 m terrain cells gave 3.04 m/s2 rms against 3.03 in theory.

It is good enough for the Stage 1 test car.

## Is the built-in controller realistic enough for Stages 2 and 3?

No. It should be replaced by custom wheels for the real car and truck.

- It cannot roll a truck. Side force is applied at only 10% of the centre-of-mass height (fixed, not exposed). A tall truck that should tip at 0.46 g stayed upright at 0.86 g. Moving the same side forces to the tyre contact made it roll over.
- There is no slip-angle tyre curve. About 80% of sideways speed is removed every step at any timestep, so grip depends on the tick rate.
- frictionSlip is sideways grip. Braking and drive grip is double that (measured 1.97 g at frictionSlip 1.0).
- Any non-zero engine force switches that wheel's brake off.
- Kept awake on a slope with brakes on, it creeps: 48 mm in 10 s on 6%, 154 mm on 20%.

A custom ray-wheel model using castRayAndGetNormal and addForceAtPoint fixed all of this. See the next finding and the RayWheels snippet.

## Custom ray wheels: apply loads as forces or impulses?

As forces: resetForces, resetTorques, then addForceAtPoint every tick. Same model, same scene:

| | Impulses | Forces |
|---|---|---|
| Rest height (design 0.5500 m) | 0.5543 | 0.5500 |
| Vertical speed at rest | 0.031 m/s | 0.00000 |
| Parked 60 s on a 6% grade | crept 3,631 mm | 0.000 mm |
| 0-100 km/h drift | 2.58 m sideways | 0.00000 m |
| Braking from 100 km/h (ideal 39.3 m) | 39.3 m | 39.3 m |

The likely reason is that Rapier integrates forces inside its 4 substeps together with gravity, while an impulse lands all at once.

The same wheels on a tractor and 53 ft trailer worked at 60 and 120 Hz. Wheel loads summed to 1.0000 of weight. The trailer cut in to an 18.68 m radius against 18.65 in theory. At full load it rolled over between 0.34 g (20 m/s) and the next speed tried (21 m/s) on a roughly 90 m curve. Empty, it stayed upright at 0.69 g.

## f32 precision with distance: is a floating origin worthwhile?

Yes, but for slow manoeuvres and position accuracy, not ride jitter. The distance is the size of both the x and z coordinates.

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

## Which Content-Security-Policy does the -compat package need?

'wasm-unsafe-eval' is enough. 'unsafe-eval' is not needed.

- script-src 'self' alone fails with a WebAssembly compile error.
- script-src 'self' 'wasm-unsafe-eval' works: init about 50 ms, simulation and predicate rays fine.
- It also works under default-src 'none' with no connect-src, because the WebAssembly is embedded in the script and nothing is fetched.

## Traps

- ENGINE BUG, do not use world.timestep = 0 plus one world.step() to refresh queries. If existing colliders were moved, that step can leave the ray-cast tree EMPTY, so every ray in the world misses until the next step (0 of 23 untouched chunks hit after moving 2 of 25). A second zero step or any normal step restores it. The same code path is unchanged on upstream master as of 10 Oct 2026.
- Call body.recomputeMassPropertiesFromColliders() (or one world.step()) after creating a body that uses setAdditionalMassProperties. Otherwise mass() is 0, the first updateVehicle produces NaN, and Rapier silently DISABLES the body. If a car freezes in mid-air, check body.isEnabled().
- Never call updateVehicle on a sleeping chassis. The suspension keeps adding velocity (a phantom 1.0 m/s) and the car hops 58 mm when it wakes. Reverse throttle also does not wake it; only positive engine force does. Skip the update while asleep and call wakeUp() on input, or use setCanSleep(false).
- Wheel rays hit SENSOR colliders by default, so a trigger zone at a pullout would lift the car. Pass QueryFilterFlags.EXCLUDE_SENSORS.
- Inside updateVehicle's filterPredicate, do not call collider methods such as isSensor(). They throw 'recursive use of an object', the error is swallowed, the collider counts as accepted, and world.free() fails later. Compare collider.handle or use collision groups. The same predicate is fine in world.castRay.
- castRayAndGetNormal's featureId was always 0 on trimeshes and heightfields in this version, so it cannot tell you which triangle was hit. For asphalt, shoulder and gravel, use separate colliders keyed by handle, or the distance from the road centreline.
- Check map data before building colliders. A wrong heights length or an out-of-range index traps with only 'unreachable', and an empty trimesh throws. A NaN height or a USGS -999999 nodata height is accepted silently and leaves a bad spot in the ground.
- shiftOrigin moves rigid bodies only. Colliders created without a parent body are not moved, so give each chunk a fixed body.
- New chunk colliders are invisible to rays until the next world.step(). Load chunks well ahead of the car, and step once before placing the car at start or after a teleport.
- TriMeshFlags and HeightFieldFlags are not interchangeable even though both have FIX_INTERNAL_EDGES. The wrong one is accepted and the edge fix is silently lost.
- joint.rawSet is not public API and may change in a later release. Pin @dimforge/rapier3d-compat to exactly 0.21.0 and keep the coupling code in one file.
- Not covered: these tests used synthetic terrain, not the real Big Sur data. Timings come from a 2.1 GHz cloud VM. The security policy was tested only in Chromium. Truck and tyre numbers are plausible placeholders that still need tuning in Stages 2 and 3.

## Tested code

### Floating-origin shift (tested with cars, joints, resting and kinematic bodies)

```js
// Order each tick: car.update(dt, input) -> shiftOrigin() if needed -> world.step()
// Use a power-of-two shift (1024 or 2048 m) so the f32 subtraction is exact. Give every chunk a fixed parent body.
export function shiftOrigin(world, sx, sz) {
  world.forEachRigidBody((b) => {
    const t = b.translation();
    b.setTranslation({ x: t.x - sx, y: t.y, z: t.z - sz }, false);
    if (b.isDynamic()) { b.setEnabled(false); b.setEnabled(true); } // forces stale cached contacts to be rebuilt
  });
}
// Kinematic traffic: call setNextKinematicTranslation with the already shifted coordinates in the same tick.
```

### Fifth-wheel coupling with angular limits (Stage 3)

```js
const UP_FRAME = { x: 0.5, y: 0.5, z: 0.5, w: 0.5 }; // joint X = body up (yaw), Y = body +Z (roll), Z = body +X (pitch)
export function couple(world, tractor, trailer, plate, kingpin) {
  const j = world.createImpulseJoint(RAPIER.JointData.generic(plate, kingpin, { x: 0, y: 1, z: 0 }, 1 | 2 | 4), tractor, trailer, true); // lock LinX|LinY|LinZ
  j.setLocalFrame1(plate, UP_FRAME); j.setLocalFrame2(kingpin, UP_FRAME);
  const raw = j.rawSet, A = RAPIER.JointAxis;            // TypeScript: (j as any).rawSet - no public limits API on generic joints
  raw.jointSetLimits(j.handle, A.AngX, -1.75, 1.75);     // yaw
  raw.jointSetLimits(j.handle, A.AngY, -0.035, 0.035);   // roll: 2 deg, this is what lets the trailer roll the tractor
  raw.jointSetLimits(j.handle, A.AngZ, -0.21, 0.21);     // pitch
  return j;                                              // uncouple: world.removeImpulseJoint(j, true)
}
```

### Force-based ray wheels for the real car and truck (Stages 2-3; tested on a 1.6 t car and a 36 t tractor-trailer)

```js
const X=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x}), D=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z, S=(a,s)=>({x:a.x*s,y:a.y*s,z:a.z*s}), A=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z}), N=a=>S(a,1/(Math.hypot(a.x,a.y,a.z)||1));
export const rot=(q,v)=>{ const t=S(X(q,v),2); return A(A(v,S(t,q.w)),X(q,t)); };
// Wheel fields: pos, k (N/m), c (N s/m), rest, R, mu, kLat, kLon (N/m), relax (m), steer (rad), drive (N), brake (N)
export class RayWheels{
  constructor(world,body,wheels,groups){ this.w=world; this.b=body; this.groups=groups; this.ray=new RAPIER.Ray({x:0,y:0,z:0},{x:0,y:-1,z:0});
    this.wheels=wheels.map(o=>({k:0,c:0,rest:.35,R:.33,mu:1,kLat:0,kLon:0,relax:.4,steer:0,drive:0,brake:0,dx:0,dy:0,Fz:0,Fx:0,Fy:0,x:0,...o})); }
  update(dt){ const b=this.b,p=b.translation(),q=b.rotation(),up=rot(q,{x:0,y:1,z:0}),fw=rot(q,{x:0,y:0,z:1}),lf=rot(q,{x:1,y:0,z:0});
    b.resetForces(false); b.resetTorques(false);              // forces persist until reset
    for(const w of this.wheels){ const o=A(p,rot(q,w.pos)); this.ray.origin=o; this.ray.dir=S(up,-1); const len=w.rest+w.R;
      const h=this.w.castRayAndGetNormal(this.ray,len,true,undefined,this.groups,undefined,b); if(!h){ w.Fz=w.Fx=w.Fy=w.dx=w.dy=w.x=0; continue; }
      const cp=A(o,S(up,-h.timeOfImpact)), n=h.normal, v=b.velocityAtPoint(cp); w.x=len-h.timeOfImpact; const cosn=Math.max(.3,D(n,up));
      w.Fz=Math.max(0,w.k*w.x/cosn-w.c*D(v,n)/cosn);
      const d0=A(S(fw,Math.cos(w.steer)),S(lf,Math.sin(w.steer))); const f=N(A(d0,S(n,-D(d0,n)))), l=X(n,f); const vf=D(v,f), vl=D(v,l), max=w.mu*w.Fz;
      w.dy=(w.dy+vl*dt)/(1+Math.abs(vf)*dt/w.relax);          // relaxation-length tyre: holds at standstill, slip angle at speed
      let Fy=-w.kLat*w.dy-0.1*Math.sqrt(w.kLat*w.Fz/9.81)*vl, Fx=w.drive;
      if(w.brake>0){ w.dx+=vf*dt; Fx+=Math.max(-w.brake,Math.min(w.brake,-w.kLon*w.dx-0.6*Math.sqrt(w.kLon*w.Fz/9.81)*vf)); const lim=w.brake/w.kLon; w.dx=Math.max(-lim,Math.min(lim,w.dx)); } else w.dx=0;
      const m=Math.hypot(Fx,Fy); if(m>max){ const s=max/(m||1); Fx*=s; Fy*=s; const yl=max/w.kLat; w.dy=Math.max(-yl,Math.min(yl,w.dy)); } w.Fx=Fx; w.Fy=Fy;
      b.addForceAtPoint(A(A(S(n,w.Fz),S(f,Fx)),S(l,Fy)),cp,true); } } }
// Values used for the car: k = load/sag (1.4 Hz ride), kLat = 25*wheelLoad, kLon = 40*wheelLoad, relax 0.4 m, mu 1.0
```
