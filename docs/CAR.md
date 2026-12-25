# The car, and how to tune it

A front-wheel-drive mid-size sedan of 3,500 lb with a 2.5 liter four-cylinder, an 8-speed automatic and all-season tires.
Every number you may want to tune is in [`src/config/physics.ts`](../src/config/physics.ts) under `sedan`, each with a comment. The
few that are left in the code only keep the calculation stable.

1. Change a number and save. With `npm run dev` the running game reloads.
2. Run `npm run measure`. It puts the car through the tests that magazines and engineers use, in a few seconds, and prints the
   results next to those of real cars. Anything outside the real range is marked.
3. While driving, F3 or the backquote key shows the load on every tire in pounds, how much it slips, how far its spring is
   pressed, and the pull in g.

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
| More slippery gravel or grass | `surfaces`, near the top of the file |

If you replace the model with your own car, set `size`, `wheelbase`, `track`, `wheels.radius`, `bodyAhead`, `groundClearance` and
`views` to match: see [MODELS.md](MODELS.md#cars).

## How it works

The physics engine (Rapier) moves the body and handles collisions. Everything between the body and the road is written for this
game, in `src/vehicles/parts/`, and worked out 480 times a second:

- **`Chassis.ts`**: springs, dampers, anti-roll bars, suspension links and the weight of the wheels themselves. Weight transfer is
  not a formula: the tires push at road level, below the center of mass, so the body leans and the outer springs carry more.
- **`Tyre.ts`**: the "Magic Formula" curve that tire makers use. Force grows with slip, peaks at about 7 degrees or 12 percent, then
  falls. A tire that carries more grips more, but not in proportion, and braking and turning share one budget of grip.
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

## Test sheet

Clear, dry, flat road. "Real cars" are mid-size sedans of 2012 to 2023 with about 180 to 200 hp: what the tests listed below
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

Steering, weight transfer, braking, engine and gears were also compared with formulas and a separate model from textbooks (Gillespie,
Milliken, Pacejka). They agree within about 3 percent.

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

Not found anywhere: damper and stability-control settings of a current car. Those are engineering judgment, tuned until the car
behaved like the measured ones.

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
