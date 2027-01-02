# Stages

Each stage is tested, then stops for you to try before the next begins.

| Stage | What it adds | State |
|---|---|---|
| 1. Route | Real Big Sur road and terrain, bridges, guardrails, pullouts, signs, map sections. Also first versions of the sea, sky, plants, shadows and picture settings, so the road can be judged in place | Done |
| 2. Car | Mid-size sedan, about 3,500 lb: tires, suspension, weight transfer, brakes, automatic with manual shifting ([CAR.md](CAR.md)). Also a rev counter and warning lamps, tire marks and dust, and signs and marker posts that give way | Done |
| 3. Semi truck | Sleeper tractor and 53 ft trailer, 35,000 or 80,000 lb, 10-speed, air brakes, engine brake, brake fade, off-tracking, jackknife and rollover, mirrors, coupling ([TRUCK.md](TRUCK.md)). Also a dashboard for all that, brake smoke, and a choice of vehicle on the start screen | Done |
| 4. Cameras and controls | Views from the driver's seat, with working gauges, screens and mirrors, from the hood, from behind and from all around. Keyboard, gamepad, steering wheel with pedals ([CONTROLS.md](CONTROLS.md)). A screen to change every key and button and to set how sensitive it all is. Also cabins to sit in, reverse by hand, vibration, and menus that work with a gamepad | Done |
| 5. Graphics | Ocean with surf, foam and spray on the rocks, 501 of them from survey data. Cliffs, boulders, plants and asphalt after the real ones. Every hour of a day in June, with sun, moon, stars and clouds. Headlights and all other lamps, and signs and reflectors that shine in them. Clear weather, a fog bank that you can drive up out of, and rain: slippery roads, puddles, spray, and wipers on a wet windshield. Low, Medium and High ([GRAPHICS.md](GRAPHICS.md)) | Done |
| 6. Traffic and sound | Cars, pickups, a camper van, motorhomes, motorcycles, trucks and buses, with as many on the road as you choose. They keep their lane and their distance, brake for whatever is in their way, use turn signals, stop at pullouts and turn off into side roads ([notes/traffic.md](notes/traffic.md)). Engines that follow speed and gas pedal, tires, wind, ocean, rain, air brakes, engine brake, horns and turn signals ([SOUNDS.md](SOUNDS.md), [notes/sound.md](notes/sound.md)). Also turn signals, hazard lights and a horn for you, crashes that leave wrecks, auto-drive that keeps its distance, and a volume slider | Done |
| 7. Game modes | Free Drive with the vehicle, weather, time of day and traffic that you choose. Delivery: five loads to haul on time, scored on damage, speeding and braking. Driving School: lane control, mountain curves, downhill braking, backing a trailer, and parking ([MODES.md](MODES.md)). Also stars and best results, and traffic cones that fall over | Done |
| 8. Off-road | Two 4x4s, an SUV and a short one without a roof, with 2H, 4H and 4L, lockers, hill descent control, less air in the tires, steel underneath and a winch ([OFFROAD.md](OFFROAD.md)). Three trails that leave the road: an easy one on dirt, a medium one with ruts, loose rock and a river, and a difficult one up steps of rock. Signs with the difficulty, checkpoints, a clock and best times, back on the trail when stuck, and pitch and roll on the screen ([MODES.md](MODES.md#the-trails)) | Ready to try |

## Stage 8: off-road

**What there is.** Two 4x4s on the start screen: a mid-size SUV, and a short one without a roof and with solid axles. Three trails, reached from the highway or straight from the start screen, in the mode Off-Road or in
Free Drive:

| Trail | Miles | What it asks for |
|---|---|---|
| Fog Meadow Trail, easy | 1.5 | 4H. Smooth dirt, gentle hills, two shallow creeks |
| Steelhead Crossing Trail, medium | 1.3 | Four-wheel drive, easier in 4L and with less air in the tires. Ruts, loose rock, steep climbs, a river |
| Condor Ladder Trail, difficult | 0.8 | Needs 4L and lockers. Steps of rock, ledges, side slopes |

The trails and their names are invented. In the real world that land is private, or closed to cars: do not look for them there.

**How it was tested.** The 4x4s were put through the same tests as the other vehicles and compared with real ones of their kind. Pretended drivers drove both of them over the hard places of all three trails in the real
physics. Sedan, supercar and truck are compared with what they did before, number by number, and nothing has changed. A hidden browser plays the mode from the start screen to the result, turns in from the highway, and
looks after settings and results of an older version. The pictures of the trails and of both vehicles were looked at on Low, Medium and High.

**What has not been tested**, because nobody could do it where the game is made:

- **A real graphics card.** How many frames a second come on a trail nobody knows. On the highway a player has measured version 1.3.1: [GRAPHICS.md](GRAPHICS.md#measured-on-a-players-computer).
- **Hands.** No person has driven a 4x4 or a trail yet, neither with keys nor with a gamepad nor with a real steering wheel. The feedback of rocks and ruts was only tried with a pretended wheel. What a
  good time is, only pretended drivers have tried, who know where the middle of the trail is: about 4 minutes, 6 minutes and 15 minutes for the three trails. Careful ones needed 6, 10 and 15 to 16 minutes the first time.
- **Ears.** Nobody has listened to the new sounds: the two engines, the winch, the creeks, tires on dirt and rock.
- **Firefox and Safari.** Every test of this stage ran in Chromium.
- **The shapes.** Both 4x4s stay away from what makes the Jeep, the 4Runner, the Bronco and others recognizable: [notes/names.md](notes/names.md#the-shapes-of-the-two-4x4s) has the list. That was compared from memory. Nobody
  has held the models beside photographs, and nobody with legal training has looked at them: have both done before you sell the game.
- **The Windows version** with the 4x4s and trails has not run on a player's computer.

**What to look at yourself:**

1. Drive all three trails, each with both 4x4s. Is the easy one easy, and does the difficult one really ask for 4L and the lockers? Does **Back on the trail** (R) always get you out? A careful first run takes about 6 minutes
   on the easy trail, 10 on the medium one and 16 on the difficult one, and longer if you have to look for your way. A good time is about 4, 6 and 15 minutes.
2. With a steering wheel, first put the switches on buttons: [WINDOWS.md](WINDOWS.md#the-switches-of-the-4x4s-on-the-wheel). Do rocks kick too hard, or too little? Is it still quiet on asphalt?
3. Press F3 on a trail, on High, by day and at night in the rain, and write down the first two lines.
4. Listen: are engine, winch and water too loud or too soft beside each other?
5. Look out of the driver's seat on the rocks for some minutes. Does the picture shake too much?
6. Drive the highway as before. The sedan, the supercar, the truck, a delivery and a lesson have to be what they were.

## After the stages

Added after Stage 7: a supercar, invented after the fastest cars of the 1990s. It has twelve cylinders behind the driver, who sits in the middle, rear-wheel drive and six gears ([CAR.md](CAR.md#the-supercar)).

Then a version to install on Windows, in which a steering wheel pushes back ([WINDOWS.md](WINDOWS.md)).

Then real side roads that can be driven: the Point Sur Light Station Road up to the lighthouse and on to the top of its rock, the Old Coast Road, 7 miles of dirt road over the mountains from Bixby Bridge to the Little Sur River,
and the first 3 miles of Palo Colorado Road into its canyon. The last part of the Old Coast Road and the road to the lighthouse are private or open for tours only in the real world.

Invented names: the car is a Dovemont Whimbrel, the supercar a Lindenmoor Pratincole, the SUV a Stavelock Crossbill, the open 4x4 a Tarnwick Surfbird, the truck a Harraven Homeward. The vehicles of the traffic come from
these five makers and from a sixth, Merrowby, and are named after birds as well. They wear at most a small badge, and the game never shows their names. Every name was searched on the web and compared with the list of vehicle makes that the US
government keeps, and those that belong to a real vehicle were replaced: [notes/names.md](notes/names.md) has the table. **No trademark register was searched.** That is no legal advice either: have all names, badges and
the lettering on the vehicles checked before you sell the game.

What was learned on the way is in [notes/rapier.md](notes/rapier.md) (physics engine), [notes/three.md](notes/three.md) (graphics), [notes/traffic.md](notes/traffic.md) (how the others drive) and
[notes/sound.md](notes/sound.md) (sound).
