# Sound: how it fits together, and how to look at it

Nobody can hear a spectrogram, but one can see a lot in it. Everything here was judged that way, and by numbers.

## The parts

| File | What it does |
|---|---|
| `src/game/Listener.ts` | writes down once per frame what there is to hear: where the ears are, the vehicle, the traffic, the blows (`Heard` in `src/sound/types.ts`) |
| `src/sound/Sound.ts` | the list of voices, and when they are heard: not in menus, not when the page is hidden, not when the player has switched the sound off |
| `src/sound/Wake.ts` | starts at the first key or click, because browsers allow no sound before that; stops the clock while nothing is to be heard, on the start screen too, so that it costs nothing |
| `src/sound/Recordings.ts` | fetches the recordings one after the other, not before the first picture, and not at all while the sound is switched off. What a lost connection has swallowed is asked for again (`src/core/WaitingLine.ts`) |
| `src/sound/Mix.ts` | asks every voice how loud it is, lets the ear decide, and has every voice set itself to that |
| `src/sound/hearing.ts` | the ear, and everything that has to do with decibels. No Web Audio, so tests can use it |
| `src/sound/Desk.ts` | the mixing desk: buses, the walls of the cabin, volume, limiter, and `Loop`, a sound that goes on for ever |
| `src/sound/noise.ts` | endless noise with a given spectrum, made in the browser |
| `src/sound/workshop.ts` | has a worker make those noises and a few other sounds, because each would hold up the picture for up to a fifth of a second. Without a worker they are made on the page's own thread |
| `src/sound/engine/` | the engines: worked out sample by sample in the audio thread, or played from loops where a browser has no such thread |
| `src/sound/voices/` | the voices |
| `src/config/sound.ts` | how loud everything is |
| `src/config/voices.ts`, `src/config/trailSounds.ts` | what the sounds around the driver are made of and when they are heard; the same for the trails and the gear of the 4x4s |

## Loudness

Every voice says how loud it is at the ear **in real life**, in dBA (`listen`). The sum of all that lasts decides how loud the loudspeakers are, at half the range of real life (`EAR` in `src/config/sound.ts`), and
all voices keep their distances from each other. So a voice never has to know about the others, and a number in `config/sound.ts` is a number that one can look up in a report about real cars.

- All loops are stored with the same loudness, -23 LUFS (`STORED`). `ear.loop(60)` is the gain for a loop that is 60 dBA loud in real life. Noise from `noise.ts` has that loudness by itself.
- Leave short sounds (a click, the horn) out of what `listen` gives, or they turn themselves down. `briefly()` in `voices/own.ts` keeps those of the own vehicle between a floor and a ceiling relative to everything
  else, for whoever sits in it or follows it. The free camera hears them as far away as they are.
- Between the noise of a drive and the loudest that ears can take (`LOUDEST`) lie 13 dB. So blows have a scale of their own (`CRASHES.played`): 5 LU for ten times the energy, from a bump at 2.5 mph to a crash at 40. A
  heavy one also makes everything else softer for a second (`Ear.dull`), and seems louder than loudspeakers can be.
- Bodywork that slides along a rail is as loud as heavy traffic in real life, however lightly it touches, and the ear needs a moment to get used to that. So scraping (`CRASHES.scrape`) stays 2 to 7 dB above
  everything else, more of it the faster and the harder one slides, and it takes 0.4 seconds to come in. Without that, every light touch of a rail would be as loud as the worst crash.
- Whoever follows the vehicle on the move hears it 5 dB (the truck 8 dB) softer than it is (`back` in `OWN`). Otherwise tires and engine drown the ocean, the wind and all others at 45 mph, and the truck is louder from
  behind than in its cab.
- Only wheels and bodies that are joined count (`rolling` and `joined` in `Vehicle.ts`): a trailer that has been left on gravel is not heard under the tractor, and the legs on which it stands are no blows.
- Every value that changes goes through `glide`, never through `.value =`: that clicks.
- **Where the ears are** is two numbers in `Heard`. `aboard` says how much of the vehicle itself is heard as its driver hears it: 1 in the seat, 0 outside. `enclosed` says how much of a cabin there is around the
  ears: that is for the walls, which keep out the sea, the traffic and high notes. In a closed car they are the same. In the open 4x4 the driver has `aboard` 1 and `enclosed` 0.15 (`OPEN_TOP`): engine, tires and
  wind are as loud as `INSIDE` says, but they sound as they do in the open. Use `own()` or `ownOf()` of `voices/own.ts` for how loud something at the vehicle is, and `passes()` for how dull the cabin makes it.
- What is outside of the cabin goes into the buses `nature` or `traffic`. Those go through the walls of the cabin by themselves.

## Is the engine too loud, or too soft?

These numbers decide it. All but the last are decibels: 3 more is clearly louder, 10 more is about twice as loud. Change one number at a time, save the file, reload the page, and drive. Where the engine is the
loudest thing anyway, as with the pedal on the floor, the game holds back half of what you add, or it would hurt the ears.

| What you want to change | Number | File |
|---|---|---|
| The engine while you cruise, or roll with your foot off the pedal | `rolls` in `OVER_ROAD`: how far tires and wind may drown it. `-5` lets it be 5 dB weaker than they are, `-2` makes it louder, `-10` softer. `seat` is for the driver's seat and `behind` for the views from outside, `car` and `truck` each have their own | `src/config/sound.ts` |
| The same with the pedal on the floor, or with the engine brake on | `works` in `OVER_ROAD` | `src/config/sound.ts` |
| The engine from the driver's seat, at any speed and when you pull away | `idle` in `INSIDE`, under `engine`. It raises or lowers all of it | `src/config/sound.ts` |
| How much louder it gets there when you press the pedal | `pull` in `INSIDE`, under `engine` | `src/config/sound.ts` |
| The engine from behind and from all around | `louder` in `OWN` | `src/config/sound.ts` |
| The three steps of the engine brake in the cab | `ENGINE_BRAKE`: one number for each step | `src/config/sound.ts` |
| How much the engine of a 4x4 is heard at walking pace on a trail | `idle` and `pull` in `INSIDE`, as above, under `suv` and `open4x4`. Its gears in the low range are `LOW_RANGE` | `src/config/sound.ts` and `src/config/trailSounds.ts` |
| How much one hears of everything else in the cab of the truck | tires and wind: `at55` in `INSIDE`, under `truck`. The sea on the move: `truck` in `lifted`, under `SEA`. Vehicles that pass: `truck` in `inside`, under `TRAFFIC` | `src/config/sound.ts`, and `src/config/voices.ts` for the sea |
| How much the engine growls under the pedal and the engine brake, without being louder as a whole | `roar` in `inside`: the last number of each group of three. Run `npm run engines` afterwards | `src/config/engineSounds.ts` |

Why it is made louder than in real life: a modern sedan turns its engine at 1,100 rpm at 45 mph. Its strongest notes are then at 37 and 74 Hz, which the loudspeakers of a laptop do not play at all, and everything
else is drowned by the tires. So the engines have more notes between 200 and 1,000 Hz than real ones (`tones` and `roar` in `engineSounds.ts`), and less of the lowest, which would only hum in headphones.
`tests/unit/engineHeard.test.ts` counts whether one notices the engine: cruising, with the pedal down, and at every step of the engine brake, from inside and from behind.

The two V6 engines of the 4x4s fire evenly, three times in every turn, like a straight six. What makes them sound like a V6 is that their two banks blow through pipes of different length (`detour` and `strength`): that
adds a note an octave below the main one, more than 20 dB weaker at idle and 3 to 15 dB weaker from 3,000 rpm up with the pedal on the floor. In recordings of such an engine from its cabin that note was lost in the noise at idle, the octave above the main
note was 11 to 17 dB weaker than it, and under the open hood everything from 400 to 3,000 Hz was about equally loud. The long-stroke one of the SUV has most of its notes at 150 to 400 Hz, and a fan that the engine
turns; the one in the open 4x4 rasps between 350 and 1,000 Hz.

It also counts whether one hears anything else. In a real cab that is hardly so: 40 tons that climb a hill at 28 mph make an engine 20 dB louder than the tires, and nobody hears the ocean or a car that comes the
other way. People play this for the road and the coast. So in the cab the engine is up to 5 dB softer than in real life when it works hard, tires and wind are 2 to 3 dB louder at 30 mph, the sea gets
louder on the move, and the walls take less off whoever passes. Turn one of these up, and the others go down with it, because the ear follows the sum: listen to a climb, to the engine brake and to 45 mph on the
flat before you keep it.

## Another voice

Write a class with `listen`, `sound` and `dispose` (`Voice` in `src/sound/types.ts`) and add one line to `VOICES` in `src/sound/Sound.ts`. If it fails, it falls silent and says so in the console; the others go on.
The same holds for a sound that cannot be made because a number in `src/config/voices.ts` makes no sense. If the mixing desk itself fails, the game goes on in silence.

## Listening without ears

```
node tests/e2e/listen.mjs out-dir launch
node tests/e2e/listen.mjs out-dir mix vehicle=truck-full view=chase weather=rain traffic=busy
```

This drives the real game in a hidden browser, faster than real time, and writes `out-dir/<name>.wav` and `out-dir/<name>.png`: the spectrogram of the whole, the loudness of the whole and of every voice over the
time, and the speeds of the vehicle and of its engine. In the window it prints for every five seconds:

- the loudness of every voice, LUFS;
- how far every voice stands out of all the others together, in the third of an octave between 200 Hz and 8 kHz where it does so most. What lies below, the loudspeakers of a laptop do not play. Above about 0 dB one notices it when one listens for it, from 6 dB on everybody does;
- how loud all of that would really be at the ear (dBA), and the speeds;
- moments with much more above 9 kHz than around them. In a voice made of long sounds that is a click. Surf and crackling rain have them by nature.

For the 4x4s there are `trail`, `ford`, `rocks` and `switches`, each on a trail of its own (`vehicle=suv` or `vehicle=open4x4`). A browser can record 15 voices at once and there are more, so a few that nobody takes for
each other share a line: `bumps` has the creaks in it, and `creeks` the animals.

The drives are in `tools/sounds/drives.ts`; with `from=` (meters along the road), `on=` (a smaller road or a trail), `way=-1`, `seconds=`, `time=`, `fps=` and `view=` one changes them. `PORT` and `VITE_CACHE` as for all browser tests. Do not change files while it
runs: the page would load anew.

`tools/sounds/levels.ts` measures loudness (LUFS and dBA), thirds of an octave, single tones and seams of loops, in tests as well as in tools. `node tests/e2e/sound.mjs` is the browser test: when the sound runs and when it
is silent, volume, browsers without an audio thread or without any sound, the pitch of the engine, loudness and cost.

## Engines

`npm run engines` measures how loud the engines are and writes `src/config/engineLoudness.ts`. Run it after changing anything in `src/config/engineSounds.ts`; `engineLoudness.test.ts` fails until that is done.

- At the rev limiter the physics gives fuel for a hundredth of a second at a time, which is too short for a game that looks 60 times a second. So it only says that the limiter is at work (`cut` in `EngineNote`), and
  the audio thread makes an even beat of that (`limiter` in the settings of the engine).
- An engine is a row of pulses: each firing pushes on the mounts and knocks on the block, and a little later bursts out of the exhaust, through pipe and muffler. Load, engine brake, idling and uneven cylinders follow from that;
  nothing is a recording. `EngineSpec.ts` explains every number.
- It gives pascals (1 is 94 dB). `OwnEngine.ts` takes its loudness from the table and turns it to what `INSIDE` and `OVER_ROAD` in `config/sound.ts` say, so changing the character of an engine does not change how
  loud it is.
- Two engines that have the same `seed` run in step and sound like one. Traffic gets another one for each.
- The audio thread must not leave garbage: every stage in `parts.ts` works on a whole piece of sound. A function that returns one sample at a time cost 26 KB for every 128 samples.
- `import address from './engine.worklet.ts?worker&url'` works in the dev server and in the build. `new URL('./engine.worklet.ts', import.meta.url)` fails in the build.
- Browsers have an audio thread for scripts (AudioWorklet) only on https and on the computer itself. Elsewhere `EngineLoops.ts` plays loops that the same code has made; they cost about five times as much.

## Traffic

The six loudest at the ear get a voice (`TRAFFIC.voices`), and those that are 15 dB below everything else get none. One that has a voice keeps it until another one is 4 dB louder, or until it is 4 dB below
that limit. Tires after the Traffic Noise Model of the Federal Highway Administration, engines from the same code as that of the player.

Recordings of single cars on empty roads show what makes a passing car sound like one, besides distance and Doppler effect: while it comes, most of it lies at 1 kHz, with 15 to 20 dB less below 125 Hz; once it has passed the
strongest is between 250 and 500 Hz; and at the same distance it is 6 to 8 dB louder in front than behind. Noise that only gets louder and quieter sounds like wind.

## What is around the driver

| Voice | File in `src/sound/voices/` | What it goes by |
|---|---|---|
| tires | `Tyres.ts` | speed; the ground, water and slide of every single wheel; the place on the road |
| bumps | `Bumps.ts` | joints of the bridges, one axle after the other; dents under the yellow lines, where one sees them (`rumble` in `src/world/road/roadLook.ts`), softer in the truck; rough ground beside the road. With each goes a knock at 200 to 1,000 Hz, because the recordings are nearly only bass |
| wind | `Wind.ts` | speed of the air at the vehicle, with the wind of the weather in it; gusts; the cab; the brush |
| sea | `Sea.ts`, `shoreline.ts` | the shore in 24 directions around the ears, how it faces the swell, height of the waves |
| rain, wipers | `Rain.ts`, `WiperBlades.ts` | millimeters per hour, speed, roof of the car or the truck, bridges overhead; the blades that one sees |
| signals | `Signals.ts` | the lamps of the turn signals; switches, when the driver presses them; low air |
| horns | `Horns.ts`, `horn.ts` | who holds one, the player or up to three of the traffic; echo from the hills |
| air, levers | `AirBrakeSounds.ts`, `Levers.ts` | `vehicle.noises`, which the physics fills: `AirBrakes.ts` for the air, `HandNoises.ts` for levers and gears, `Truck.ts` for the trailer |
| crashes | `CrashSounds.ts` | the energy of every blow, and how fast bodywork slides along something and how hard it is pressed against it (`src/physics/Crashes.ts`); blows of others among themselves, from where they are (`src/physics/OtherBlows.ts`) |
| animals | `Animals.ts` | daylight, rain, distance to the shore |
| stones, water under the wheels | `TrailTyres.ts` | the ground, the slide and the depth of the water of every single wheel. Below 10 mph single stones crack; wheels that spin throw rock about, and chirp where it is bare and dry; an axle that drives into water splashes once |
| creeks | `CreekSounds.ts`, `creekside.ts` | every meter of every creek within 130 m: how wide it is, how fast its water runs, and how far away |
| machines of a 4x4 | `Machines.ts` | `dash.offroad`: the winch and its load, the pressure of the tires, the low range and the speed, hill descent control while it holds the vehicle back |
| creaks | `Creaks.ts` | how far and how fast the body twists (`pitch`, `roll`), and the load of the winch |

Steel on rock is in `CrashSounds.ts`. A 4x4 that stands on its wheels has skid plates under it, so a blow from the ground is no crash up to 60 kJ, and what slides over rock grinds instead of screeching. Transfer
case, lockers and the hook of the winch are in `Levers.ts`. The physics tells of them with `meshes`, `hook`, `rimHit` and `bellyHit` in `vehicle.noises`, once for each, and how strong they were.

Their numbers are in `src/config/voices.ts`. What sounds outside goes through `Window.ts`: one window is open a crack, or nobody would hear the ocean from the driver's seat.

**Where the sounds come from.** A voice asks `recordings.get(name)`. That is a file in `public/sounds`, a noise (`NOISES` in `src/config/voices.ts`), or one of the few sounds that `src/sound/made.ts` works out. If the list
`sounds.json` has the name, the file counts. `tools/sounds/build.py` cuts the files out of longer recordings, after `tools/sounds/recipes.json`. All are stored with -23 LUFS: loops as a whole, short sounds in their loudest
eighth of a second. A recording of single screeches or blows becomes one that goes on with `steady` (the share of its ups and downs that is taken out) and `under` (another piece of it, laid under the first).
The long recordings are not part of the project, because they are 85 MB; [CREDITS.md](../../CREDITS.md) says where each is from.

**Loops as MP3.** The format adds silence at both ends, which some browsers cut off and others do not. So each loop has 0.1 s of itself at both ends, and `Recordings.ts` cuts that off again: what is left is exactly the
loop, however much silence there was. A file whose length does not fit the list is somebody's own, and gets its end laid over its beginning.

**A loop costs something as long as it is there**, even in silence. `Layer.ts` starts one when it is to be heard and ends it after two seconds of silence. So there is no harm in a voice with seven of them.

**`vehicle.noises`** holds what has happened since the last frame. Whoever wants something else to be heard adds a name to `Noise` in `Vehicle.ts`, pushes it where it happens, and gives it a sound in `Levers.ts` or
`AirBrakeSounds.ts`. A test in `tests/unit/noises.test.ts` listens to the physics.

What was looked for under a free license and not found: an engine brake, an air dryer, a guardrail that is hit, tires on dry asphalt from outside at a steady speed, the inside of a truck's cab.

## Where the numbers come from

| What | Source |
|---|---|
| Sedan, inside, 12 to 62 mph: 55.6 to 66.4 dBA, engine alone 37.5 to 46.4 | Archives of Acoustics 44(2), 2019, interior noise of a mid-size saloon |
| Sleeper cabs on the highway 74 to 80 dBA, idling 61 to 69. In the game the engine alone is a little softer | Federal Motor Carrier Safety Administration, RRR-10-010 |
| Wind and tires: 58 and 34 dB for ten times the speed | Int. Journal of Automotive Technology 2011 |
| Passing vehicles | FHWA Traffic Noise Model 3.0, table 10 |
| What a closed cabin keeps out: 15 dB at 80 Hz and 3.5 dB more for each octave | National Bureau of Standards, 23 cars |
| Engine brake: outside as loud as full throttle | Jacobs Vehicle Systems. For the inside of a cab there is no source; the steps are chosen so that one can tell them apart |
| Open 4x4: wind at the driver's ears 78 dBA at 55 mph and 83 at 75. Five convertibles with their tops down had 90 dB on average at 75 mph, and four of them more than 85 at times at 55. The game is 6 dB softer than that, or nobody would hear the engine and the coast at 45 mph | A study of Saint Louis University in The Journal of Laryngology and Otology, as [the publisher reported it](https://www.sciencedaily.com/releases/2011/01/110106092034.htm) |
| Winch: 27.1 feet a minute without load, 5.2 with 10,000 lb on the first layer | data sheet of Warn for a 10,000 lb winch |
| Creeks: 46 dBA five meters beside a quiet one, 9 dB more where the water runs four times as fast | chosen; no measurement was found that says how wide and how fast the creek was |
| Loudness of games: -24 LUFS for consoles, -18 for handhelds. This game: -20, give or take 2, over some minutes of driving | Sony's recommendation, ITU-R BS.2434 |

Everything else in `config/sound.ts` was chosen, and the comments there say so.

## Browsers

- A context that is made before the player has done anything makes Chromium write a warning. `Wake.ts` waits for the first deed. Escape is none.
- `page.evaluate` in Playwright counts as a deed.
- With the first deed the sound runs for a moment, even if nobody wants to hear anything, and then its clock stops. Otherwise a browser that asks for a deed each time could not start it later, when the drive begins
  or a gamepad switches it on.
- Safari can say that the sound runs while its clock stands still, and iPhones silence a page with the ringer's switch unless it says that it plays music (`audioSession`). Both are taken care of after bug reports; there was no
  Safari to try it.
- Firefox 155 plays all of it: the engines run in its audio thread, every file has the same length and loudness as in Chromium after decoding, and at the same moments of a drive every voice of the car is as
  loud, to a few tenths of a decibel. It has no `OfflineAudioContext.suspend`, so `listen.mjs` and the drives in `sound.mjs` need Chromium.
- On a computer without anything to play sound with, a context in Firefox stays `suspended` for ever, whatever one presses. Chromium pretends to play. To try sound in Firefox there, give it a PulseAudio server with a
  `module-null-sink`, and keep another silent stream open on that, or every start takes up to two seconds longer.
- When one leaves the page, Firefox writes "Script terminated by timeout" about the engines. That is how it ends the audio thread, and no fault.
- A page that is hidden fades out, and is silent until the game asks for sound again: usually it has opened its menu meanwhile.
- `DynamicsCompressorNode` makes everything louder by itself: `0.6 * (threshold / ratio - threshold)` dB. `limiter` in `Desk.ts` takes that off again.
- A PannerNode that moves costs five times as much as gain and StereoPanner together, and HRTF leaves dirt when it moves. So side and distance are worked out here.
- A mono sound that goes into a stereo bus as it is comes out 3 dB louder than through a panner in the middle. `Loop` puts that right.
