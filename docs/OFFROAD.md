# The 4x4s off the road

The SUV and the open 4x4 on the three trails: how they drive, and which number does what. Where the trails are, and how the clock works, stands in [MODES.md](MODES.md#the-trails); all keys, and the buttons of gamepads and
steering wheels, in [CONTROLS.md](CONTROLS.md#in-the-4x4s). All numbers are in [`src/config/physics.ts`](../src/config/physics.ts): `suv` and `open4x4` for
what is their own, `winch`, `wading` and `offroad` for what both share. How cars work in general stands in [CAR.md](CAR.md), how trails are made in [MAP_FORMAT.md](MAP_FORMAT.md).

## Driving off the road

The keys are those that the game begins with. On a gamepad hold the left bumper: the direction pad is for the first four then, A for the winch, B and X for its cable.

| Switch | Key | What it does | When it works |
|---|---|---|---|
| Drive: 2H, 4H, 4L | V | 2H turns the rear wheels. 4H ties both axles together, for dirt, gravel and wet grass. 4L does the same through low gears: slow, strong, and it creeps by itself | To 4H below 50 mph (SUV) or 45 (open 4x4), and back at any speed. In and out of 4L below 3 mph; it takes a second, in which the brakes hold |
| Lockers | G | Both wheels of an axle turn as one, so that a wheel in the air cannot take all the power. SUV: rear. Open 4x4: rear, then front as well | Only in 4L, below 5 mph (SUV) or 10 mph (open 4x4). Above 15 or 30 mph they let go and come back by themselves |
| Hill descent control | Z | Holds the speed at which you let go of both pedals, between 1 and 8 mph. Gas makes it faster, the brake slower | Only in 4L. Above 15 mph (SUV) or 20 mph (open 4x4) it waits |
| Tire pressure: road, trail, sand | ' | 32 (SUV) or 37 psi (open 4x4) for the road, 22 for dirt and rocks, 15 for sand | Below 5 mph. Air goes out at 1.5 psi a second and comes back at 1 |
| Winch | \\ hooks it on and lets go, ] pulls in, [ lets out | Pulls the vehicle toward a tree, a rock or a winch post | See [The winch](#the-winch) |

Every run in Off-Road and every start on a trail begins in 4H with full tires, so the first press of V, standing still, gives 4L. Everywhere else a 4x4 begins in 2H.

Some things happen by themselves. In 4L stability control rests, and the front sway bar of the open 4x4 lets go below 14 mph, so that its axle can follow the rocks (it closes again above 18 mph). In 4H and 4L a wheel that spins at a crawl is braked, and the other side gets a little push: enough on the level, but no locker. What counts is the ground under each wheel, so the outer wheels may turn faster in a tight bend. As long as no axle is locked the computer also holds the engine back until all wheels grip again. So speed does not replace lockers: whoever charges at deep holes in 4H ends up there with hardly any power. Once a locker is in, the engine is left to the driver. The stability key does not change any of this. While the rear axle of the SUV is locked its anti-lock brakes rest, as in real ones. Auto-drive chooses the drive itself: 2H on the highway, 4H on the easy trail. To get out of 4L it stops for a moment.

Whoever lets the brake go in 4L creeps off, at 1.8 mph in the SUV and 0.9 in the open 4x4. The throttle then asks for a pace, not for power: half way down for 4 mph, and the engine gives what it takes to keep that,
on the level as up a ledge. So with the keys it is enough to hold the throttle key down: for the first four seconds the vehicle only crawls, and then it gets faster. Where it would roll back the brakes hold it until
the engine pulls hard enough.

To back up, stop, then press the brake again and hold it, as everywhere else. That the vehicle creeps off between the two does not matter, as long as it does not take more than two seconds: the brake stops it again, and
then it goes backward. A brake that has not been let go since the stop only holds the vehicle, however hard you press it. With a steering wheel, stop and pull the left paddle, then give gas (unless **Reverse with the
brake** is switched on, see [CONTROLS.md](CONTROLS.md)).

A vehicle that hangs on the rocks for two seconds has stopped as well, even if a wheel goes on turning in the air: let the gas go, then press the brake once and hold it, or pull the left paddle. Whoever presses the brake
with the other foot while the gas is still down, to catch a wheel that spins, is only held there.

Down a hill steeper than 10%, and anywhere with hill descent control on, the brake only stops and holds a vehicle that has rolled, however little. So you can come down bit by bit: brake, let it roll, brake again. To back up there,
stop and press Q with the brake still down (X on a gamepad, the left paddle of a steering wheel), which selects reverse. Then give gas, and the brakes let go when the engine pulls.

What helps where:

- **Ledges and single rocks:** 4L, both axles locked, slowly and straight. A wheel climbs better when it is pressed against the rock by the others, so give gas gently until it comes up.
- **Ruts and rocks between the tracks:** the belly is 11 in above the ground, the differential of the SUV 9.6 in and those of the open 4x4 10.8. Put a wheel on what is higher.
- **Sand:** less air, not more gas. At 32 psi the sand holds the SUV back with a third of its weight, at 15 psi with a sixth.
- **Down a steep hill:** 4L and hill descent control. In 2H the brakes have to do it all.
- **On asphalt:** 2H and full tires. In 4H both axles are tied together, and in a tight turn they pull against each other.

## Which number does what

| You want | Change |
|---|---|
| More grip on rock, dirt or sand for one vehicle | `tires.suits`: how its tires do there compared with those of a car. For all vehicles: `surfaces` near the top of the file |
| Another pressure for trails or sand | `offroad.pressure.psi`. How much softer a tire gets by that: `softens` |
| Sand that holds back more, or less | `tires.air.sinks.sand`: pressure, and the share of the weight |
| A vehicle that crawls slower | a larger `transfer.low` |
| Lockers that go in faster, or also at higher speeds | `offroad.lockers.seconds` for both, `lockers.below` and `letGo` for each |
| Traction control that does more without lockers | `offroad.againstSpin` of each vehicle: 700 N m (SUV) and 300 (open 4x4) as delivered, much less than in real ones, so that lockers are worth their name. At 4,500 nobody needs them |
| An engine that is not held back while a wheel spins | `offroad.traction.cut` 0. Then one can storm Condor Ladder in 4H |
| Hill descent control for other speeds | `offroad.descent.slowest` and `fastest` |
| A throttle that asks for more or less in 4L | `offroad.pedal` of each vehicle: how many meters per second beyond creeping. How quickly a key goes down there: `pedals.crawl` |
| Axles that twist further | `suspension` `up` and `down`, and `beams.stops`: smaller lets one wheel go further than both together. The model needs room for it: [MODELS.md](MODELS.md) |
| Softer or harder blows from below | `offroad.steel.spring` |
| Plates that slide more easily | `offroad.skidPlates` of each vehicle |
| Less kick in a steering wheel that pushes back | `rim.rocks.most`, and `hands` under `rim` of each vehicle |
| A steering wheel that comes back more slowly in 4L | `rim.crawls.home`: between these speeds what brings it back fades in |

After changing something, `npm run measure -- suv` and `npm run measure -- open4x4` put it through its tests on the road and off it, and compare it with real ones. That takes a minute or two.

## How it works

What a car does has its files in `src/vehicles/parts/`, what only a 4x4 has in `src/vehicles/offroad/`. `FourByFour.ts` puts the second kind together.

- **Tires on rocks: `parts/Envelope.ts`.** A car's tire asks one ray what is straight below it. On a rock that is not enough: the tire wraps itself round it, and at the foot of a ledge it touches two things at once.
  So rays go out from the hub like spokes, eleven in each of three fans beside each other. Where the surfaces that they find cross, there is an edge, and together they make the outline of the ground. The part of the
  ground that lies inside the round of the tire pushes the hub away. Such a push depends only on where the hub is, so nothing can gain speed from a rock. Behind the tire comes the rim, which is hard, and beside it
  the side wall. On asphalt one ray does, as in a car.
- **The transfer case: `parts/Driveline.ts`, `DriveModes.ts`, `Lockers.ts`.** Nothing in there is a spring. In each of the 480 small steps of a second it is worked out how the torque has to be shared out so that
  everything that is tied together turns alike afterwards. So it cannot wind up or shake, and a brake on one wheel holds all those that are tied to it.
- **Crawling: `parts/Engine.ts` (`governor`), `parts/Feet.ts`.** In 4L the engine is told how fast to turn, and opens its throttle as far as that takes. Hill descent control uses the same: its brakes work only
  against the hill, and not against the engine.
- **Beam axles.** The springs and the bump stops of a beam sit between its wheels, so they hold a leaning body less, and one wheel can go further up than both together. Both wheels lean with the beam.
- **Steel underneath: `SkidPlates.ts`.** For the physics engine every body is perfectly hard, and a vehicle that settles on a rock would stop with a blow of ten times its weight. So for skid plates, the rails under
  the sills and the differentials the engine only says where they are in the ground and how deep, and a stiff spring pushes them out. What a differential meets lifts the axle, not the body. Into dirt the steel digs
  itself, 7 cm under its full weight, so that the crest between two ruts stops nobody. Scraping along is heard, but it is no crash and no damage.
- **Air in the tires: `TirePressure.ts`, `parts/Tyre.ts`.** With half the air a tire is half as stiff and its footprint a third longer. It wraps itself further round stones, rolls harder on asphalt, answers the
  steering later, and holds 5% better on rock at 22 psi. In sand the grip stays the same. What changes is how deep it sinks, and that holds it back like a hill.
- **Put back on a trail: `standUp.ts`.** All four wheels are let down from above until they touch something, and the body is turned to fit.
- **Lying on its side: `parts/Chassis.ts` (`LYING`), `Car.ts` (`LIES`).** The side walls of the tires carry it there. They swallow more than upright, and after two seconds without real movement it lies still, where a
  hard body on a few corners would rock for minutes.
- **Advice: `Advice.ts`.** When something has gone on for a while that a switch would help with, the game says so, once in some minutes, and again when you are stuck anew after the winch or R. On a trail a line stays as
  long as you are stuck (`src/game/Trailside.ts`). It names what helps next: 4H, 4L, the lockers, and when all of that is switched on, backing up, the winch and R.
- **The steering wheel: `parts/SteeringFeel.ts`.** A rock seldom pushes straight through the middle of a tire, so it kicks the wheel round, and a rut that a tire wants to climb out of pulls at it. That never gets
  harder than 5 N m. On asphalt there is nothing of it, and on level dirt next to nothing. At the pace of 4L the wheel still comes back by itself.
- **The gamepad: `Landings.ts`.** A wheel that comes down off a rock or a ledge is heard, and by the same rule it is felt in a gamepad, at most twice a second.

Sedan, supercar and truck share some of these files and drive exactly as they did without them: `tests/unit/sameAsBefore.test.ts` compares every number of every tick.

## Test sheet

What both do off the road, and what is known of real ones of their kind. "Ours": nobody has published it, and the range is what this game asks for. On the road: [CAR.md](CAR.md#the-two-4x4s-on-the-road).

| Test | SUV | Real ones | Open 4x4 | Real ones |
|---|---|---|---|---|
| Creeps in first gear of 4L, level | 1.8 mph | 1.4 to 2.2 | 0.9 mph | 0.7 to 1.1 |
| The same up a 10% hill | 0.8 mph | ours | 0.8 mph | ours |
| Down a 30% hill, feet off the pedals | 9.6 mph | ours: below 11 | 1.1 mph | ours: below 2 |
| The same with hill descent control | 1.0 mph | ours | 1.0 mph | ours |
| Steepest hill of dry rock in 4L | 83% | 65 to 95% | 81% | 65 to 95% |
| Steepest hill of dirt in 2H | 43% | 30 to 45% | 39% | 30 to 45% |
| Dry sand holds it back, road pressure | 32% of its weight | 26 to 34% | 27% | 21 to 29% |
| The same at 15 psi | 18% | 13 to 20% | 16% | 10 to 17% |
| Side slope at which a wheel lifts | 43 degrees | 40 to 46 | 41 degrees | 39 to 45 |
| Ramp travel index, sway bar let go | no such bar | | 940 | 850 to 950 |
| The same, connected | 540 | 470 to 560 | 720 | ours |
| Highest square ledge, axles locked | 15.5 in (0.40 m) | ours | 14.5 in (0.37 m) | ours |
| Crossed axles (one front and the opposite rear wheel in the air), tires at 22 psi | up 6%, not 10%. With the rear locker up 30% | no test found | on the level, not up 3%. With the rear locker up 30%, with both up 50% | no test found |

The ramp travel index says how far an axle can twist: how far one front wheel gets up a ramp of 20 degrees before another wheel lifts, in thousandths of the wheelbase.

## The winch

Both 4x4s have one in the front bumper: electric, for 10,000 lb, with 90 ft of synthetic rope. It pulls a vehicle up a ledge that its wheels do not manage, out of a hole, and back onto its wheels when it lies
on its side.

**Using it.** \\ hooks it on to the best thing ahead, and the game says what that is and how far away. Hold ] and give a little gas: the wheels do most of the work, the cable the rest. [ lets cable
out again. \\ once more lets go. Press it again at the same place and it takes another tree, for whoever wants to be pulled to the other side. When all of the cable is in, press \\ twice: it lets go and hooks on again.

- It holds on to **trees** with a real trunk, **boulders** more than 3 ft across, and the **winch posts** with a yellow band that stand beside the trails where neither is near.
- Whoever has tipped over can also use the **stake** that both carry: a steel bar with a blade, which digs itself into the ground the harder it is pulled. Real ones are called land anchors. It goes into earth,
  grass and gravel, not into rock or asphalt.
- It looks for them from 8 to 89 ft ahead, and up to 51 degrees to either side of straight ahead. Somebody who stands in front of the vehicle must be able to see it: not behind a hill, another tree or a house.
- The best one is that which pulls the vehicle 26 ft along the trail. One that stands beside the front wheels, so that all of the cable would be in before that, or so far to the side that the cable would drag the
  vehicle off the trail, is taken only if there is none better.
- Nobody has to think of neutral. While it pulls, the holding brakes and the lock of P let go, and when it stops they hold again. Only the parking brake stays on if the player has it on.
- **On its side or roof** the cable is led over the edge of the frame, and it needs something on the side to which the wheels shall come down. A tree or post there counts from 11 ft on, or 20 if it lies on its roof:
  closer, all of the cable would be in before the vehicle is up. Where none stands the stake is driven in, 11 to 36 ft away, where the ground is most level. On its side it takes 10 to 26 seconds, on its roof 30 to 60.
- It works in every drive mode. It lets go by itself when the vehicle is put back on the trail, when it stands on its wheels again, and when somebody drives off with it and tears at it.
- Whoever drives past the tree with his hook still on it is held by the cable, and the game tells him so.

**How strong and how fast.** As in the data sheet of a real one for 10,000 lb. It is slow, and slower the harder it pulls:

| Pull on the first layer | 0 | 2,000 lb | 4,000 lb | 6,000 lb | 8,000 lb | 10,000 lb |
|---|---|---|---|---|---|---|
| Cable comes in | 27 ft/min | 14 | 10 | 8 | 6.5 | 5 |

Cable on the drum makes it thicker, and then it is weaker and faster in the same measure. So it is at its strongest with a lot of cable out:

| Cable out | over 72 ft | 49 to 72 ft | 22 to 49 ft | less |
|---|---|---|---|---|
| Most pull | 10,000 lb | 8,000 | 6,700 | 5,700 |

Beyond that the motor stands still ("Too heavy for the winch"). The drum holds 1.3 times as much; then it slips.

Measured in the game without any help from the wheels: up a 30% dirt slope the SUV needs 1,600 lb and comes up at 17 ft a minute. Over a ledge of 18 in with a face that leans back either vehicle takes about 40
seconds for 16 ft, and up to 8,000 lb. In 4L with the rear axle locked and a little gas the SUV does it in 30 seconds, and the open 4x4 climbs it in 8 by its wheels alone.

**How it works** (`src/vehicles/offroad/`):

- `Winch.ts`: motor, drum and cable. The cable is a stiff spring that can only pull. Its force is worked out in the same small steps as the tires, 480 times a second, so it neither shakes nor gives back more than
  was put into it.
- `CableLine.ts`: where the cable runs. It looks at the ground below the straight line and lies over every crest and rock that is higher. That is why it pulls the nose up at a ledge.
- `WinchRope.ts`: what one sees: cable, hook and the strap around the tree, in one draw call, and only while it is hooked on.
- `src/world/trails/Anchors.ts`: trees, boulders and posts near the vehicle. Another thing that shall hold a winch goes in there.

| You want | Change |
|---|---|
| A stronger winch | `winch.speed`: the last pair is the most it can do |
| A quicker one than any real one | the speeds in the same list |
| A longer rope | `winch.rope`, and `reach` for how far somebody walks with the hook |
| The cable at another place of the bumper | `offroad.fairlead` under `suv` or `open4x4`: height above the ground, and how far ahead of the middle between the axles |
| A winch post more | `posts` in `public/maps/big-sur/trails.json` |

## Water

| | SUV | Open 4x4 |
|---|---|---|
| Gets through | 27.5 in (0.70 m) | 30 in (0.76 m) |
| Creeks of the easy trail | 6 to 8 in | the same |
| River of the medium trail | 20 in | the same |

Half of that gets a warning. Go in slowly and keep going: at a walk the water closes behind the bumper, at 10 mph it holds the vehicle back with a quarter of its weight.

- **Drag.** The nose pushes the water ahead of it, the doors feel the current. At 5 mph in 20 in of water that is about 300 lb, and it grows with the square of the speed.
- **Lift.** The water carries a part of the weight, of the tail sooner than of the nose: the rear tires of the SUV hold 75% in 20 in of water and 64% in 24 in. The open 4x4 loses half as much, because the water gets
  into it. The numbers are those of a full-size test with a closed 4x4 (University of New South Wales, 2017).
- **Afterward.** As soon as a hub has been under water, the brakes have 60% of their strength and need ten seconds of driving to dry. Tires are wet for another 65 ft.
- **Too deep.** Beyond the first line of the table the engine breathes water and stops, and only "back on the trail" helps. No creek on the trails is that deep.

The numbers are under `wading`, and `offroad.wades` and `offroad.floats` of each vehicle. `src/vehicles/offroad/Wading.ts` works it out at six places along the floor; where there is water, and how fast it runs, says
`creeks` in the map ([MAP_FORMAT.md](MAP_FORMAT.md)).

## Where the numbers come from

Facts and measurements of real vehicles of the same kind, looked up in January 2027. No files from these sources are in the game, and the vehicles are our own.

- **Sizes, weights, gears, angles, torque at two speeds:** data sheets of a mid-size SUV on a frame ([2024][1]) and of a short open 4x4 ([2018][2], [2026][3]).
- **Acceleration, braking, cornering:** magazine tests of the SUV ([2017][4], [2022][5], [a third one][6]) and of the open 4x4 with four doors, since nobody has published one with two doors, V6 and automatic
  ([automatic][7], [manual][8]).
- **Height of the center of mass:** from the rollover ratings of the US safety administration ([SUV][9], [open 4x4][10]) and the [formula][11] behind them. Moments of inertia: [measured by the same office][12] on older
  relatives, and scaled.
- **What the switches do, and when they refuse:** owner's manuals ([SUV][13], [open 4x4][14]). Hill descent control is simpler than in either: one way to use it instead of a gear or a knob for the speed.
- **Tires at other pressures:** stiffness and footprint at 35, 26 and 15 psi from the US Army's [cold regions laboratory][15]. Sand: [US Army tests][16] with a 7,250 lb 4x4 on tires of this size. They showed that soft
  tires do not pull harder, they only sink less.
- **Ledges:** what a club in Moab expects of vehicles for [each of its grades][17].
- **Friction of steel on rock, 0.4:** the US Navy's design values for [steel against broken rock][18].
- **Our own estimates,** because no measurement was found: grip of these tires on rock (about 0.9), unsprung weights, dampers, the steepness of the torque curves between the two published points, how hard the steel
  underneath is, and how hard a rock kicks the steering wheel.

[1]: https://top4runners.com/runhist/5thgen/2024_info.pdf
[2]: https://australiancar.reviews/_pdfs/Jeep_Wrangler_2018_Specifications_20171130.pdf
[3]: https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/specs/2026_JP_Wrangler_SPl4u58u77eeicb0t51n2lc8s5fg.pdf
[4]: https://autos.yahoo.com/2017-toyota-4runner-4x4-223000553.html
[5]: https://autos.yahoo.com/tested-2022-toyota-4runner-trd-235900955.html
[6]: https://cars-news-10.blogspot.com/2017/07/2017-toyota-4runner-trd-pro-first-test.html
[7]: https://autos.yahoo.com/2018-jeep-wrangler-jl-unlimited-195000837.html
[8]: https://autos.yahoo.com/jl-jeep-wrangler-rubicon-more-205600258.html
[9]: https://api.nhtsa.gov/SafetyRatings/VehicleId/14692
[10]: https://api.nhtsa.gov/SafetyRatings/VehicleId/12794
[11]: https://www.govinfo.gov/link/fr/68/59254
[12]: https://www.lfs.net/attachment/44487
[13]: https://www.toyota.ca/content/dam/toyota/documents/manuals/en/OM35B65U/OM35B65U.pdf
[14]: https://vehicleinfo.mopar.com/assets/publications/en-us/Jeep/2021/Wrangler/5690670_21_JL_OM_EN_USC_DIGITAL_E5.pdf
[15]: https://coldregionsresearch.tpub.com/TR-01-16/TR-01-160044.htm
[16]: https://archive.org/details/DTIC_ADA303124
[17]: https://rr4w.com/ratings.cfm
[18]: https://finesoftware.eu/help/geo5/en/table-of-ultimate-friction-factors-for-dissimilar-materials-01/
