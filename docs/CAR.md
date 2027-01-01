# The cars, and how to tune them

This page is about the sedan first. [The supercar](#the-supercar) has a part of its own below, and all the same numbers. The SUV and the open 4x4 are cars of the same kind too (`suv` and `open4x4`), on the road: what
they have beyond that, from low gears to softer tires, stands in [OFFROAD.md](OFFROAD.md).

A front-wheel-drive mid-size sedan of 3,500 lb with a 2.5 liter four-cylinder, an 8-speed automatic and all-season tires.
Every number you may want to tune is in [`src/config/physics.ts`](../src/config/physics.ts) under `sedan`, each with a comment. What the
car shares with the truck, such as the ground, the rain and the things you can hit, has its own parts in the same file. The few numbers
that are left in the code only keep the calculation stable, or tell how the shape of the road makes puddles (`src/map/puddles.ts`).

1. Change a number and save. With `npm run dev` the running game reloads.
2. Run `npm run measure`. It puts the car through the tests that magazines and engineers use, in a few seconds, and prints the
   results next to those of real cars, first on a dry road and then in the rain. Anything outside the real range is marked.
3. While driving, F3 or the backquote key shows the load on every tire in pounds, how much it slips, how far its spring is
   pressed, the pull in g, and in the rain how deep the water under it is, how much of it floats and what grip is left.

`npm test` describes the sedan as it was delivered. Once you tune it, some of its tests fail without anything being broken; go by
`npm run measure` instead. If you want a sports car, change the ranges in `tools/car/report.ts` too.

## Which number does what

| You want | Change |
|---|---|
| More grip everywhere | `tires.grip`: 1.2 is a sports tire |
| Less lean in bends | raise `antiRollBar`, or `rideFrequency` (also stiffer over bumps) |
| A softer ride | lower `rideFrequency` and `bump` |
| Less nose dive under braking | raise `suspension.front.antiDive` |
| Steering with the keys that turns in quicker, or calmer | `steering.turnTime` and `returnTime`; `steering.corneringLimit` for how hard it corners |
| The same with the stick of a gamepad | `steering.stick`; `FEEL.stick` in `src/config/controls.ts` for how finely it steers near the middle |
| Gentler or sharper brakes with a trigger or a real pedal | `FEEL.brake` in `src/config/controls.ts` |
| A car that runs less wide | less `steering.compliance` and `rollSteer`, less `antiRollBar` in front, more behind. You feel this with a steering wheel; with the keys it changes little |
| Rear-wheel or all-wheel drive | `drive` |
| A livelier tail | less `weightOnFront`, more `antiRollBar` behind; switch stability control off with X |
| Longer or shorter stops | `tires.grip.along`; `brakes.strength` only matters below the grip of the tires |
| More power | `engine.torque`, a list of engine speeds and torques |
| Later or earlier gear changes | `gearbox.shiftUp`, a list of pedal positions and engine speeds |
| An automatic that shifts down sooner, or holds low gears longer | `gearbox.keep.beforeDown`, `gearbox.memory` |
| E and Q that keep the automatic out for longer | `gearbox.handBack` |
| Quicker gear changes | `gearbox.shiftTime` |
| More slowing when you lift off | `engine.drag` |
| Gentler or sharper pedals with the keys | `pedals`: how far a pedal is down after so many seconds |
| More slippery gravel, dirt or grass | `surfaces`, near the top of the file |
| A wet road that is more slippery, or less | `surfaces.asphalt.wet`: `grip` for the whole road, `slide` for what is left of that once a tire slides. The drivers of the traffic go by `grip` as well. `water.perSpeed` for how much worse it gets with speed |
| More puddles, or none | `water.puddles`: `many` is 1 as delivered and 0 without any, `deepest` is in millimeters, `onGravel` how many times deeper they are beside the asphalt, and `onBridge` the film on bridges |
| A road that is drier in fog, or damper | `damp` under `fog` in `src/config/conditions.ts`: 0 is dry, 1 is wet all over |
| Tires that float sooner, as worn ones do | `sedan.tires.tread`: 6.5 mm as delivered, 1.6 is worn out |
| An auto-drive that is more careful, or bolder, in the rain and at night | `autopilot.wet` and `autopilot.sight` |
| An auto-drive that swings out into its lane more gently, or more sharply | `autopilot.joins`. How big a gap it waits for depends on `sedan.pulls`, which says how quickly the car gets going: change it when the car gets much faster or slower |
| Rocks beside the road that do not stop the car | raise `scenery.smallestRock`: it drives over smaller ones |

Everything in this table is there four times: under `sedan`, `supercar`, `suv` and `open4x4`. The supercar has larger tires behind, so it can have a `rear` under `wheels` and `tires` with whatever differs there.

If you replace the model with your own car, set `size`, `wheelbase`, `track`, `wheels.radius`, `bodyAhead`, `groundClearance` and
`views` to match: see [MODELS.md](MODELS.md#cars).

## How it works

The physics engine (Rapier) moves the body and handles collisions. Everything between the body and the road is written for this
game, in `src/vehicles/parts/`, and worked out 480 times a second:

- **`Chassis.ts`**: springs, dampers, anti-roll bars, suspension links and the weight of the wheels themselves. Weight transfer is
  not a formula: the tires push at road level, below the center of mass, so the body leans and the outer springs carry more.
- **`Tyre.ts`**: the "Magic Formula" curve that tire makers use. Force grows with slip, peaks at about 7 degrees or 12 percent, then
  falls. A tire that carries more grips more, but not in proportion, and braking and turning share one budget of grip.
  On a wet road the peak is lower and the fall behind it deeper. Water that stands on the road lifts the tire besides, with the square of
  the speed, until it floats.
- **`Engine.ts`, `Gearbox.ts`**: a torque curve, engine braking, a torque converter with lock-up clutch, eight gears. The automatic
  ignores a tap on the pedal, drops several gears when you floor it, holds a gear when the next one could not carry the car up the
  hill, and helps with engine braking after you have braked on a descent.
- **`Brakes.ts`**: anti-lock control. The rear wheels always brake equally hard, so the tail stays in line when one side is on gravel.
  The parking brake locks the rear wheels.
- **`StabilityControl.ts`**: compares how the car turns with what the steering asks for and brakes a single wheel to correct it.
  Traction control brakes spinning wheels and holds the engine back.
- **`Steering.ts`**: with keys, a held key means "as sharply as the car can corner at this speed", so you cannot simply yank the wheel
  past the limit. The stick of a gamepad means the same, for as much of its way as it is pushed. A real steering wheel is followed one to
  one, whatever that does to the tires. The throttle key goes half way down first, enough to make up for lost speed, and to the floor if
  you hold it.

## In the rain

A wet road holds a fifth less than a dry one: an eighth less at walking pace, a quarter less at 75 mph. A tire that slides loses more than one
that rolls, so anti-lock brakes are worth more than on a dry road: from 60 mph, locked wheels need 219 ft (67 m) instead of 149 ft (45 m). This is how
far the car goes until it stands:

| From | Dry road | Wet road | 1 mm (1/25 in) of water on it | 3 mm (1/8 in) |
|---|---|---|---|---|
| 30 mph | 32 ft (10 m) | 38 ft (12 m) | 43 ft (13 m) | 45 ft (14 m) |
| 45 mph | 70 ft (21 m) | 85 ft (26 m) | 101 ft (31 m) | 113 ft (35 m) |
| 60 mph | 124 ft (38 m) | 149 ft (45 m) | 194 ft (59 m) | 251 ft (76 m) |
| 75 mph | 190 ft (58 m) | 238 ft (72 m) | 335 ft (102 m) | 596 ft (182 m) |

**Puddles.** Water stands where the road is nearly level across, as on the way into a banked bend, at its low points, in the two tracks that wheels
have worn into each lane, and along the lower edge. In the game's rain that is a little less than 5% of the wheel tracks, 3 mm deep on average and 6 at most.
Half of the puddles are longer than 18 ft, a tenth longer than 70. They are always in the same places, seldom in fast bends, and never on bridges. The two
largest are 85 ft long and take up both tracks of a lane: one going south, 2.6 miles before the south end of the map, the other going north, 1.2 miles from that end.

At 45 mph, 3 mm of water lift 40% of the front tires off the road, at 55 mph 6 mm lift 85%. Then the car hardly answers the steering, the brakes do little,
and in a bend it runs wide and the stability lamp blinks. With the wheels of one side in the water it pulls to that side. What helps: let go of the throttle, hold the
steering wheel straight, do not brake hard, and wait. The first time, the game says so.

**Keys and gamepads.** The hands that the game plays for you know that the road is wet and steer more gently: a key held down asks for 0.64 g at 50 mph instead of
0.79. They do not see puddles. You do: slow down before one, or steer around it.

**Auto-drive** goes 8 to 12% slower on a wet road. It never goes faster than it can see and stop. At night the high beams, which come on by themselves on a dark
road, are enough for 55 mph, and low beams for 41. In rain and fog there are only low beams: 34 mph. In fog so thick that one sees 160 ft it goes 31 mph, by
day too. When the weather changes it slows down gently, and also when it takes the wheel from somebody who drives faster than that. Behind others it keeps 1.8 seconds and 10 feet, and 2.5 seconds on a wet road:
`autopilot.follows`. The truck has its own numbers there.

**Beside the road** the tires feel what you see: gravel where people stop, and elsewhere a strip of dirt along the asphalt and then grass. Gravel holds only 8% less
in the rain, bare earth and grass a third less, and damp sand even a little more than dry.

**Fog** leaves the road a little damp. In fog the car stops from 60 mph in 130 ft (40 m), about 5% more than on a dry road, and auto-drive goes 53 mph where it would
go 55.

## Test sheet

Clear, dry, flat road unless it says otherwise. "Real cars" are mid-size sedans of 2012 to 2023 with about 180 to 200 hp: what the tests listed below
measured, and a little more on either side, because no two tests agree. `npm run measure` prints more rows, with the same ranges.

| Test | This car | Real cars |
|---|---|---|
| 0 to 60 mph | 7.8 s | 7.0 to 8.2 s |
| 0 to 100 mph | 19.6 s | 18.0 to 22.5 s |
| Quarter mile | 15.9 s at 91 mph | 15.4 to 16.3 s at 87 to 93 mph |
| 50 to 70 mph in Drive | 5.5 s | 4.8 to 6.3 s |
| 60 to 0 mph | 124 ft | 116 to 130 ft |
| 70 to 0 mph | 165 ft | 160 to 185 ft |
| Most sideways pull on a circle | 0.83 g | 0.80 to 0.89 g |
| Lean | 4.7 degrees per g | 3.5 to 6.6 |
| Extra steering needed in fast bends | 3.1 degrees per g | 2.6 to 4.5 |
| Swerve test of US rule FMVSS 126 | passes; with stability control off it slides and fails | must pass |
| Engine at 70 mph | 1,730 rpm | 1,600 to 2,000 rpm |
| 60 to 0 mph, wet road | 149 ft, 1.21 times as far | 145 to 175 ft, 1.15 to 1.4 times |
| 60 to 0 mph, 1 mm of water on the road | 194 ft | 185 to 235 ft |
| 60 to 0 mph, wet, wheels locked instead of anti-lock | 1.47 times as far | 1.3 to 1.6 times |
| Circle on concrete with 0.8 mm of water | 0.46 g | 0.45 to 0.58 g |
| Front tires float in 1/4 in of water at | 62 mph | 50 to 65 mph |

Steering, weight transfer, braking, engine and gears were also compared with formulas and a separate model from textbooks (Gillespie,
Milliken, Pacejka). They agree within about 3 percent.

## The supercar

A car of no real maker, after the fastest road cars of the 1990s: 2,820 lb, a 6.1 liter V12 behind the seats with about 590 hp, rear-wheel drive, six gears, wide tires, and the driver in the
middle with a seat on either side. It stands on tires as good as those of today, on firmer springs, and the air presses it onto the road, so it holds, brakes and gets going better than the real ones did. Its numbers
are under `supercar` in the same file. `npm run measure -- supercar` compares it with real ones and with what we aimed at:

| Test | This supercar | Real ones of that time |
|---|---|---|
| 0 to 60 mph | 3.1 s | 3.2 to 3.9 s |
| 0 to 100 mph | 6.4 s | 6.3 to 7.9 s |
| Quarter mile | 10.9 s at 135 mph | 11.1 to 12.1 s at 123 to 138 mph |
| Top speed | 205 mph | 200 to 240 mph |
| 60 to 0 mph | 100 ft | no test found, so we aimed at 92 to 110 ft |
| Most sideways pull on a circle | 1.20 g | no test found, so we aimed at 1.10 to 1.28 g |

The real figures are published tests and data of the McLaren F1 ([autozine][s1], [a quarter mile run][s2]), the Jaguar XJ220 ([evo][s3]) and the Ferrari F40 ([HotCars][s4]). Only these facts were used.

What is easier than in a real one: it changes gears by itself until you press T, it has anti-lock brakes, and it comes with stability and traction control. The real ones had none of these.
X switches stability and traction control off. On a dry road it then stays in line in most bends, also when you floor it or lift off. In the rain it spins when you floor it in a bend in a low gear, most of all with a real
steering wheel; with the keys the game helps you a little.

`downforce` says how hard the air presses it down, in front and behind. More behind than in front makes it calmer the faster it goes.

[s1]: https://w.autozine.org/Archive/McLaren/classic/F1.html
[s2]: https://www.dragtimes.com/McLaren-F1-Timeslip-3985.html
[s3]: https://www.evo.co.uk/lamborghini/murcielago/14159/lamborghini-murcielago-lp640-v-jaguar-xj220
[s4]: https://www.hotcars.com/this-was-worlds-fastest-car-over-quarter-mile-in-90s/

## The two 4x4s on the road

A mid-size SUV on a frame (4,927 lb with its driver, a 4.0 liter V6 with 270 hp, five gears) and a short open 4x4 on two beam axles (4,332 lb, 3.6 liters, 285 hp, eight gears). Both lean and dive a lot, steer slowly and
stop late, as real ones do: their springs are soft, they are high, and their tires are made for dirt. `npm run measure -- suv` and `npm run measure -- open4x4` put them through the tests, in 2H:

| Test | SUV | Real ones | Open 4x4 | Real ones |
|---|---|---|---|---|
| 0 to 60 mph | 7.9 s | 7.3 to 8.2 s | 7.2 s | 6.7 to 7.6 s |
| Quarter mile | 16.2 s at 87 mph | 15.7 to 16.4 s at 84 to 90 mph | 15.5 s at 89 mph | 15.1 to 16.0 s at 86 to 91 mph |
| 50 to 70 mph in Drive | 5.4 s | 4.8 to 6.2 s | 4.8 s | 4.5 to 5.8 s |
| Top speed | 113 mph | 108 to 116 mph | 98 mph | 96 to 101 mph |
| 60 to 0 mph | 132 ft | 124 to 138 ft | 148 ft | 140 to 160 ft |
| 70 to 0 mph | 177 ft | 170 to 190 ft | 197 ft | 190 to 215 ft |
| Most sideways pull on a circle of 300 ft | 0.76 g | 0.70 to 0.77 g | 0.68 g | 0.66 to 0.72 g |
| Turning circle | 37.5 ft | 36 to 39 ft | 34.4 ft | 32 to 36 ft |
| Engine at 70 mph | 2,060 rpm | 1,950 to 2,150 rpm | 2,040 rpm | 1,950 to 2,150 rpm |
| Swerve test of US rule FMVSS 126 | passes | must pass | passes | must pass |

Where these numbers come from stands in [OFFROAD.md](OFFROAD.md#where-the-numbers-come-from), with those for off the road.

## Where the numbers come from

Facts and measurements, looked up in December 2026. No files from these sources are in the game.

- **Engine, gearbox, shift points, pedal, engine braking, creep, air and rolling drag:** test-bench logs of a 2018 sedan with the same
  layout by the US Environmental Protection Agency ([engine][1], [gearbox][2], [whole car][3], [paper][4]).
- **Tires:** a P205/65R15 all-season tire measured for the US Federal Highway Administration ([report, appendix E][5]) and the
  Magic Formula example of H. B. Pacejka, *Tire and Vehicle Dynamics*, stiffened for a wider 215/55R17.
- **Springs, dampers, unsprung weight, steering give:** the same [FHWA report][5]; spring and bar rates from a [weight study for
  NHTSA][6].
- **Mass and inertia:** measured at [George Mason University][7].
- **Acceleration, braking, grip:** instrumented tests by Car and Driver ([1][8], [2][9], [3][10], [4][11]) and [Motor Trend][12].
- **Swerve test:** [49 CFR 571.126][13].
- **Understeer and lean:** [GM do Brasil][14] and the [Jet Propulsion Laboratory][15].
- **Wet roads:** six sets of tires on a 2017 sedan of the same tire size, on asphalt and concrete with a measured film of water, by [AAA][16]; Tire Rack's
  test of November 2025 with the same size (known only from what [others][17] quote of it); locked and rolling wheels by [NASA][18] and the
  British [Transport Research Laboratory][19]; grass in a [study from New Zealand][20].
- **Hydroplaning:** [NASA][21], the [Texas Transportation Institute][22] and the German automobile club [ADAC][23]. The drag of the water: [NASA][24].
- **Where water stands:** the drainage formula of the [Texas Transportation Institute][25], worked out for every 2 m of this road.
- **Sight, headlights, speed in the rain:** the [California Driver's Handbook][26].

Not found anywhere: damper and stability-control settings of a current car. Those are engineering judgment, tuned until the car
behaved like the measured ones. The same goes for wet gravel, sand and sea rock, and for how many puddles there are and how deep.

[1]: https://19january2021snapshot.epa.gov/sites/static/files/2020-08/2018-toyota-2.5l-a25a-fks-engine-tier2-fuel-test-data-package-dated-07-28-20.zip
[2]: https://19january2021snapshot.epa.gov/sites/static/files/2020-08/2018-toyota-ub80e-transmission-test-data-package-dated-07-28-20.zip
[3]: https://19january2021snapshot.epa.gov/sites/static/files/2020-08/2018-toyota-camry-le-vehicle-tier2-fuel-test-data-package-dated-07-30-20.zip
[4]: https://www.epa.gov/sites/default/files/2020-05/documents/sae-2020-01-1286-benchmark-2018-toyota-camry-ub80e-eight-speed-auto-trans.pdf
[5]: https://rosap.ntl.bts.gov/view/dot/88343/dot_88343_DS1.pdf
[6]: https://static.nhtsa.gov/nhtsa/downloads/CAFE/2017-25_Final/811666.pdf
[7]: https://www.ccsa.gmu.edu/wp-content/uploads/2016/06/2012-toyota-camry-tech-summary-v5.pdf
[8]: https://www.caranddriver.com/reviews/a15080998/2018-toyota-camry-se-25l-test-review/
[9]: https://www.caranddriver.com/honda/accord-2023
[10]: https://www.caranddriver.com/kia/k5-2021
[11]: https://autos.yahoo.com/2018-hyundai-sonata-2-4l-220000028.html
[12]: https://www.motortrend.com/reviews/2018-toyota-camry-first-test-review
[13]: https://www.law.cornell.edu/cfr/text/49/571.126
[14]: https://sites.usp.br/ldsv/wp-content/uploads/sites/1453/2024/06/Vec_Dyn_Hand_JBSMSE_11.pdf
[15]: https://rosap.ntl.bts.gov/view/dot/2606/dot_2606_DS1.pdf
[16]: https://newsroom.aaa.com/wp-content/uploads/2019/06/Tire-Study-Report.pdf
[17]: https://www.tire-reviews.com/Tire-Tests/tire-rack-touring-all-season-tire-test-november-2025.htm/Charts
[18]: https://ntrs.nasa.gov/api/citations/19690011115/downloads/19690011115.pdf
[19]: https://www.trl.co.uk/uploads/trl/documents/PPR073.pdf
[20]: https://saferroadsconference.com/wp-content/uploads/2016/05/Peter-Cenek-Frictional-Characteristics-Roadside-Grass-Types.pdf
[21]: https://ntrs.nasa.gov/api/citations/19640000612/downloads/19640000612.pdf
[22]: https://library.ctr.utexas.edu/hostedPDFs/tti/147-1.pdf
[23]: https://www.adac.de/infotestrat/reifen/rund_um_den_reifen/aquaplaning/default.aspx
[24]: https://ntrs.nasa.gov/api/citations/20010057773/downloads/20010057773.pdf
[25]: https://library.ctr.utexas.edu/hostedPDFs/tti/138-5.pdf
[26]: https://qr.dmv.ca.gov/portal/file/california-driver-handbook-pdf/
