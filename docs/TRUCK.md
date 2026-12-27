# The truck, and how to tune it

A 6x4 tractor with a sleeper and a 53 ft van trailer. It weighs 35,000 lb empty and 80,000 lb full. The engine is a 15 liter diesel
rated at 450 hp, the gearbox a 10-speed. Every number of its physics is in [`src/config/physics.ts`](../src/config/physics.ts) under
`truck` and `trailer`, each with a comment. What it shares with the car, such as the ground, the rain and the things you can hit, has its
own parts in the same file. Only how the shape of the road makes puddles is told elsewhere: `src/map/puddles.ts`.

1. Change a number and save. With `npm run dev` the running game reloads.
2. Run `npm run measure -- truck`. It puts the truck through its tests in about a minute and prints the results next to those of real
   trucks, first on a dry road and then in the rain. Anything outside the real range is marked.
3. While driving, F3 or the backquote key shows for every wheel the load in pounds, how much the tire slips, how far the spring is
   pressed, how hot the brake drum is, and in the rain how much of the tire floats and what grip is left.

`npm test` describes the truck as it was delivered. Once you tune it, some of its tests fail without anything being broken; go by the
measurements instead.

## Which number does what

| You want | Change |
|---|---|
| Another weight | `trailer.loads.full.mass` or `.empty.mass`. The springs set themselves for it |
| A load that tips over sooner, or later | `trailer.loads.full.centerOfMassHeight`: freight that fills the trailer to the roof is 2.35, steel on the floor 1.75 |
| Less lean in bends | raise `trailer.suspension.rollStiffness`, and `trailer.suspension.stiffens.rollStiffness` for how hard it gets when it leans a lot |
| A trailer that swings out more, or less, at speed | `truck.tires.stiffness.across`: a lower number swings out more, and needs longer to stop |
| More grip everywhere | `truck.tires.grip` |
| More power | `truck.engine.torque`, a list of engine speeds and torques |
| Less waiting for the turbocharger | `truck.engine.boost` |
| A stronger or weaker engine brake | `truck.engine.brake`; `truck.engine.steps` for what the lower steps do |
| Later or earlier gear changes | `truck.gearbox.up` and `truck.gearbox.down`, lists of pedal positions and engine speeds |
| Quicker gear changes | `truck.gearbox.change` |
| Brakes that answer sooner | `truck.brakes.lines`: `wait` is how long the air takes to arrive, `fill` how fast the chamber fills |
| Brakes that fade sooner, or later | `truck.brakes.lines.*.heat` is how much heat a drum takes, `truck.brakes.heat.travel.perDegree` how fast a hot drum grows away from its shoes, and `truck.brakes.heat.friction` what the lining keeps at which temperature |
| Air that lasts longer | `truck.brakes.tanks` and `truck.brakes.compressor` |
| Gentler or sharper pedals with the keys | `truck.pedals`: how far a pedal is down after so many seconds |
| Steering that follows the stick of a gamepad sooner, or later | `truck.steering.stick` |
| Coupling that forgives more | `trailer.hitch.jaws` |
| An auto-drive that takes bends faster | `truck.autopilot.cornering` |
| An auto-drive that is more careful, or bolder, in the rain and at night | `truck.autopilot.wet` and `truck.autopilot.sight` |
| An auto-drive that swings out into its lane more gently, or more sharply | `truck.autopilot.joins`. How big a gap it waits for depends on `pulls` in `trailer.loads.empty` and `.full`, which says how quickly the truck gets going |
| Wet roads and puddles | `surfaces` and `water`, for the car as well: see [CAR.md](CAR.md#in-the-rain). `truck.tires.tread` and `floats` for when its tires float |
| A camera closer behind the trailer, or higher | `truck.views.chaseTrailer`; `backing` in it is what is added while you back up. `truck.views.chase` is for the tractor alone |
| Another place for the driver's eyes, or for looking back out of the window | `truck.views.driver` and `truck.views.back` |
| Brakes that smoke sooner, or later | `BRAKE_SMOKES` at the top of `src/effects/tyreRules.ts`: 600 °F for the first wisps, 900 °F for the most there is |

If you replace the models with your own, set `size`, `wheelbase`, `tandem`, `track`, `fifthWheel`, `bodywork` and `views` to match: see
[MODELS.md](MODELS.md#the-truck).

## How it works

Tractor and trailer are two bodies of their own. The kingpin holds them together at one point: the trailer turns there, tips up and
down over the crest of a hill, and leans the tractor over with it. Off-tracking, jackknifing and rolling over are not programmed
anywhere. They follow from that joint, the tires and the weight.

- **`Hitch.ts`**: the fifth wheel. The plate carries the trailer until the trailer leans so hard that one edge lifts off. Then there
  are two degrees of play, and after that the tractor goes over with it.
- **`Chassis.ts`, `Wheel.ts`, `Tyre.ts`**: the same springs and tires as the car's, with truck numbers. The two rear axles share their
  load through air springs, which fill up again after the weight has changed. A pair of tires side by side carries more on the outside
  when the axle leans.
- **`Diesel.ts`**: a turbocharger that needs time to build up pressure, and an engine brake with three steps.
- **`TruckGearbox.ts`**: no torque converter. For each change the pull stops, the gear comes out, the engine is brought to its new
  speed, and the next gear goes in. That takes about a second, half of it without any pull, and on a hill it costs speed. The automatic
  looks at the hill and the load before it changes up. On the way down with the engine brake on it takes the gear that keeps about the
  speed at which you let go of the pedals, or at which the hill began: a tenth faster at most, and up to a quarter slower where no gear
  fits better. Where the hill is stronger than the engine brake, the truck gains speed. On a level road the engine brake slows it down to
  a walking pace, so switch it off there.
- **`AirBrakes.ts`**: the pedal only opens a valve. Air travels down the hoses, to the trailer last, and fills the chambers. Every use
  takes air out of the tanks, and a compressor on the engine makes up for it. Below 60 psi a warning comes on; below 35 psi the parking
  springs lock the wheels, until there is enough air again and you press a pedal anew. Each drum has its own temperature. Hot linings
  grip less, and a hot drum grows away from its shoes until the chamber has no travel left.
- **`Trailer.ts`**: the legs on which it stands without a tractor.
- **`TruckAdvice.ts`**: what the truck tells its driver, and when: about bends before the trailer tips over, about the engine brake on a
  long hill, about hot brakes.
- **`src/cameras/TruckCamera.ts`**: the camera hangs behind the end of the trailer and looks over its roof. It turns with the trailer
  and looks into bends as the tractor does. In tight ones it moves to the inner side, where the trailer cuts the corner.

## In the rain

What [CAR.md](CAR.md#in-the-rain) says about wet roads, puddles and fog holds for the truck too. How far it goes until it stands, with warm brakes:

| From | Load | Dry road | Wet road | 1 mm (1/25 in) of water on it | 3 mm (1/8 in) |
|---|---|---|---|---|---|
| 45 mph | full | 123 ft (38 m) | 142 ft (43 m) | 157 ft (48 m) | 165 ft (50 m) |
| 60 mph | full | 211 ft (64 m) | 263 ft (80 m) | 282 ft (86 m) | 307 ft (94 m) |
| 45 mph | empty | 114 ft (35 m) | 134 ft (41 m) | 151 ft (46 m) | 161 ft (49 m) |
| 60 mph | empty | 196 ft (60 m) | 232 ft (71 m) | 271 ft (83 m) | 297 ft (90 m) |

**The full truck** has so much weight on its tires that they hardly float, and it still tips over in bends before it slides, at the same speeds as on a dry road.

**The empty truck** is the difficult one. Its drive and trailer tires carry a third of that weight, so they float before the front ones do, and lock sooner. In a
bend of 720 ft radius at 50 mph it jackknifes from 38 psi of brake pressure on if its anti-lock control is off; on a wet road from 30 psi on, and with 1 mm of
water from 24 psi on. With anti-lock control it stays in line in all of them. So leave that on, slow down before the bend, and brake gently.

**Auto-drive** goes 40 mph where it would go 55 on a dry road, and 10% slower in tight bends. California's handbook for truck drivers wants a third less. At night
it goes 49 mph with high beams, 35 with low beams, and 29 in rain or fog.

## Coupling and uncoupling

Stop, then press G. The trailer's brakes lock, its legs go down, the kingpin comes free, and you can pull ahead. To get it back, line up
in front of it and back up slowly. The display says how far away the kingpin is and to which side. It locks by itself when it is
within a foot of the middle; then the legs go up. If you miss it, pull ahead and try again. R, N, B, the map and a change of the picture
quality always bring the whole rig.

## Test sheet

Clear, dry, flat road unless it says otherwise. "Real trucks" is what the tests listed below measured, and a little more on either side.
`npm run measure -- truck` prints more rows, with the same ranges.

| Test, at 80,000 lb unless noted | This truck | Real trucks |
|---|---|---|
| 0 to 60 mph, full and empty | 71 s and 34 s | 60 to 85 s and 28 to 44 s |
| Speed it keeps up a 6% grade | 29 mph | 24 to 32 mph |
| 60 to 0 mph, pedal on the floor | 211 ft | 205 to 256 ft |
| 60 to 0 mph at 35 psi | 416 ft | 370 to 440 ft |
| Air at the trailer's brakes after | 0.45 s | 0.38 to 0.60 s |
| Speed the engine brake holds on 6% in 7th gear | 22 mph | 18 to 25 mph |
| Drums on average after 1.8 miles of 5.5% on the brakes alone | 298 °F, the hottest 343 °F | 260 to 345 °F |
| Drums on average after 6 miles of 6% on the brakes alone | 650 °F, the hottest 745 °F | 570 to 780 °F |
| 60 to 0 mph with all drums at 600 °F | takes 1.7 times as far | 1.15 to 1.8 times |
| Inner trailer wheels lift, full | 0.40 g, leaning 3.7 degrees | 0.35 to 0.45 g, 3.0 to 4.2 degrees |
| Rolls over, full | 0.48 g | 0.38 to 0.50 g |
| Trailer cuts in on a circle of 98 ft | 24.3 ft | 22 to 26 ft |
| Turning circle without the trailer | 64 ft | 54 to 68 ft |
| Braking in a bend, empty, anti-lock off | jackknifes, 112 degrees | jackknifes at 90 to 125 |
| 60 to 0 mph, wet road, full | 263 ft, 1.25 times as far | 245 to 300 ft, 1.08 to 1.4 times |
| 37 to 0 mph, wet road, full | 99 ft | 96 to 118 ft |

On this road the full truck gets around every bend at 30 mph. South of Hurricane Point it tips over or runs off the road at 40 to 50 mph,
although the sign says 55: that limit is for cars. You see it coming: first the trailer leans, then its inner wheels lift off, and the
display warns you. New trucks have a stability control that slows them down before that. This one does without, on purpose.

The empty truck does not tip over so easily; it jackknifes instead, when its drive wheels lock in a bend. Anti-lock control prevents that,
and X switches it off. To see it: the empty truck, X, about 45 mph, steer into a bend and keep the key down, press S for two full
seconds, and let go of S. The two left-hand bends a quarter and a third of a mile south of Hurricane Point are good for that. If you hold
S until it stands, the front wheels lock as well and it slides straight on.

The brakes heat up on the long hill from Hurricane Point down to the Little Sur River. Go down it with the engine brake off and nothing
but S: at the bottom the hottest drum has about 360 °F at 30 mph, 430 °F at 40, and up to 580 °F if you speed up between the bends and
brake hard. From 370 °F on the gauge is yellow and an emergency stop begins to take longer. From 560 °F on it is red, and with all brakes
that hot the stop takes half as long again. With the engine brake on, the drums hardly get warm.

This hill is 2.2 miles long, and as on a real truck that is not enough to wear down good brakes: after the fast drive a stop from 45 mph
takes a tenth longer, no more. To feel what a real mountain pass does, let the drive begin with hot brakes: set `truck.brakes.heat.start`
to 260 (500 °F; as delivered it is 66, or 150 °F). At the bottom the same stop then takes 290 to 340 ft instead of 210.

## This road is not for 53 ft trailers

Real trucks of this length may not drive here. Between Carmel and San Simeon, Highway 1 is limited to 65 ft, and Caltrans advises against
trailers whose rear axle is more than 30 ft behind the kingpin ([truck map][1], [guide][2]). This rig is 73 ft long and has 40 ft
there. In the tightest bends its rear wheels cut in by more than the lane is wide enough for, so you have to swing out first, as
drivers do. Auto-drive does that; even so the trailer reaches over the double yellow line by up to 15 inches.

That is also why you hear a hum now and then while auto-drive steers the full truck: on about a tenth of the way some of its left wheels
run over the dents under the yellow lines, mostly in right-hand bends and for up to 25 seconds at a time. It takes every bend by the same
rule, and it goes no further to the right because in the tightest places the trailer already passes the guardrail with only 8 inches to
spare. The car never gets onto them.

## Where the numbers come from

Facts and measurements, looked up in December 2026. No files from these sources are in the game.

- **Weights, inertia, springs, tires, steering:** a tractor and a 53 ft van trailer measured by the University of Michigan, reprinted in
  a [Stanford report][3]; dry-road tire tests in a [dissertation at Ohio State][4]; measured roll stiffness from [three][5] [rollover][6]
  [studies][7] of a sleeper tractor for the National Transportation Research Center.
- **Rolling over:** tilt-table and track tests of a [53 ft van][8], the same [three][5] [rollover][6] [studies][7], NHTSA's
  [tests for the stability-control rule][9], and [UMTRI's review][10].
- **Jackknifing, off-tracking:** NHTSA's [anti-lock rule][11], the [California design manual][12] and an [FHWA study][13].
- **Engine, gearbox, hills:** a tractor measured by [Oak Ridge National Laboratory][14]; the model behind the EPA's
  [truck emission rules][15]; an 80,000 lb truck measured on mountain roads by the [University of Wyoming][16].
- **Engine brake:** [maker's sheet][17] and the same Wyoming tests.
- **Air brakes:** US rule [FMVSS 121][18], measured [brake lag times][19], and stops of an 80,000 lb truck at different
  [pressures and temperatures][20].
- **Heat and fade:** the Wyoming tests, FHWA's [grade severity study][21], stops with hot brakes in the same [FHWA study][13], and
  [on-board brake sensors][22].
- **Coupling:** the [California commercial driver handbook][23] and makers' manuals.
- **Wet roads:** fully laden trucks on dry and wet roads, by the [British road research laboratory][24], from 37 mph and worked out from that for 60; how
  truck tires float, by load, tread and pressure, by the [Texas Transportation Institute][25]; speed in the rain, the [handbook][23].

Not found anywhere: damper settings, how the air springs of a real truck lose their stiffness when it is empty, and how far an empty truck goes
until it stands on a wet road. Those are engineering judgment.

[1]: https://dot.ca.gov/-/media/dot-media/programs/traffic-operations/documents/trucks/truckmap-d05-a11y.pdf
[2]: https://dot.ca.gov/programs/traffic-operations/legal-truck-access/quick-guide
[3]: http://www-cdr.stanford.edu/dynamic/reduction/MOU390_rev4.pdf
[4]: http://rave.ohiolink.edu/etdc/view?acc_num=osu1061328963
[5]: https://rosap.ntl.bts.gov/view/dot/17208/dot_17208_DS1.pdf
[6]: https://rosap.ntl.bts.gov/view/dot/17110/dot_17110_DS1.pdf
[7]: https://rosap.ntl.bts.gov/view/dot/18356/dot_18356_DS1.pdf
[8]: https://www.osti.gov/servlets/purl/1344099
[9]: https://www.govinfo.gov/content/pkg/FR-2012-05-23/pdf/2012-12212.pdf
[10]: https://comt.ca/english/programs/trucking/Stability/UMTRI%20Rollover%20of%20Heavy%20Commercial%20Vehicles%201999.pdf
[11]: https://www.govinfo.gov/content/pkg/FR-1995-03-10/pdf/95-5410.pdf
[12]: https://dot.ca.gov/-/media/dot-media/programs/design/documents/chp0400-a11y.pdf
[13]: https://rosap.ntl.bts.gov/view/dot/933/dot_933_DS1.pdf
[14]: https://info.ornl.gov/sites/publications/files/Pub68477.pdf
[15]: https://19january2021snapshot.epa.gov/sites/static/files/2020-12/documents/420b20055.pdf
[16]: https://rosap.ntl.bts.gov/view/dot/42490/dot_42490_DS1.pdf
[17]: https://www.cummins.com/sites/default/files/jvs/2021-11/Intebrake_X15_Sell_Sheet_32586_Rev_E.pdf
[18]: https://www.ecfr.gov/current/title-49/subtitle-B/chapter-V/part-571/subpart-B/section-571.121
[19]: https://redlightrobber.com/red/links_pdf/Truck-Brake-Lag-Times-2009.pdf
[20]: https://rosap.ntl.bts.gov/view/dot/32424/dot_32424_DS1.pdf
[21]: https://rosap.ntl.bts.gov/view/dot/30251/dot_30251_DS1.pdf
[22]: https://rosap.ntl.bts.gov/view/dot/142/dot_142_DS1.pdf
[23]: https://qr.dmv.ca.gov/portal/file/california-commercial-driver-handbook-pdf
[24]: https://api.parliament.uk/historic-hansard/written-answers/1991/dec/09/vehicle-braking-distances
[25]: https://static.tti.tamu.edu/tti.tamu.edu/documents/TTI-1985-ID14796.pdf
