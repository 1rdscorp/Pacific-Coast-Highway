# Putting in your own sounds

The game has two kinds of sounds. Engines, the hiss of tires and wind, horns, crickets, the buzzer for low air and the gears of a 4x4 in the low range are worked out while you play. Everything else is a recording: an MP3 file in
`public/sounds`. You can replace any of those by saving your own file over it. Reload the page, press a key, and it is in the game.

If a file is missing or broken, that sound is silent, the browser console says so (press F12, then Console), and the game goes on. If only your connection was gone for a while, the sound comes later by itself.

## Replacing a recording

1. Find the sound in the [table](#the-recordings) and keep its name, for example `gravel.mp3`. The table says everything that a file is used for: some are heard in more than one place.
2. Save yours as **MP3**, mono, with 128 kbit/s or better.
3. For a sound that goes on for ever (the table says "loop"): any piece of 5 seconds or more will do. Take one that is even from beginning to end, without a single loud event in it, because you would hear that come
   back. The game joins the end to the beginning by itself.
4. For a short sound: cut away the silence in front of it, or it comes too late.
5. If it is too loud or too quiet in the game, open `public/sounds/sounds.json`, find its line and change `louder`: 6 makes it twice as strong, -6 half as strong. All sounds that are there now are equally
   loud (-23 LUFS), so if your audio program can set the loudness, that number is the one to take.

Only use sounds that you may use commercially, and add them to [CREDITS.md](../CREDITS.md).

You can also replace a noise that the game makes itself, by adding a file and a line to the list. For example, save `wind-inside.mp3`, and add
`"wind-inside": {"about": "Wind at the windows", "rate": 44100, "louder": 0, "loop": 20}` to `sounds.json`. The names of these noises are in `src/config/voices.ts` under `NOISES`.

Your files are safe. `sounds.json` holds a fingerprint (`made`) of every file that came with the game, so `npm test` and `tools/sounds/build.py`, the script that made those files, see which ones are yours and leave
them alone. You do not have to change that number. To get a sound of the game back, delete your file and take the old one from the project's history.

## Making things louder, or rarer

- `src/config/sound.ts` says how loud things are in real life, in dBA. For everything that goes on, such as tires, wind, surf and rain, raise its number there by 3, and that sound is clearly louder.
- Short sounds are in the same file under `SHOTS`: the horns, the clicks of the turn signals, the air of the truck, the buzzer for low air. Each has three numbers. `least` and `most` say how far it stands above
  everything else at the least and at the most, so that you hear it at any speed, and `level` alone changes little. So change all three by the same amount. For a louder horn in the car, turn
  `carHorn: { level: 82, least: 6, most: 9, ... }` into `carHorn: { level: 85, least: 9, most: 12, ... }`.
- Crashes: `at1000` in `played`, under `CRASHES` in `src/config/voices.ts`. 3 more makes light bumps and hard blows louder. The hardest crash and a horn at full speed are as loud as the game gets already
  (`LOUDEST` in the same file). Raise that number with care, because it protects ears and loudspeakers.
- Scraping along a guardrail: `least` and `most` in `scrape`, in the same place. They say how far it stands above everything else, `most` first for a light touch and then for the hardest one.
- What you hear in the cab of the truck besides its engine: `truck` in `lifted`, under `SEA` in `src/config/voices.ts`, for the ocean, and `truck` in `inside`, under `TRAFFIC` in `src/config/sound.ts`, for
  vehicles that pass. The hum of the dents under the yellow lines is `rumble`, under `TIRES` in `src/config/voices.ts`.
- For the engine, which one hears all the time, there is a table that says which number does what: [Is the engine too loud, or too soft?](notes/sound.md#is-the-engine-too-loud-or-too-soft)
- **On the trails**: `src/config/trailSounds.ts`. Stones under the tires, loose rock and rubber on rock, water, creeks, the winch, the compressor, gears, creaks, and steel on rock each have a line there. Most of
  them have three numbers: for the driver of the closed 4x4, for the driver of the open one, and for somebody outside. Raise all three by 3, and that sound is clearly louder.
- The wind in the open 4x4 is `wind` under `open4x4` in `INSIDE`, in `src/config/sound.ts`, and how much the game turns itself down for whoever sits there is `open` in `EAR`.
- `src/config/voices.ts` says when things are heard and what they are made of: when tires begin to squeal, how strong gusts of wind are, how often a gull calls, the notes of the horns.

## The recordings

<!-- made by tools/sounds/table.py -->

| Name | What it is | Kind |
|---|---|---|
| `tire-squeal` | Tires that squeal in a bend | loop |
| `tire-skid` | Tires that slide, locked or sideways. Also bits of it for tread that grabs on rock | loop |
| `road-inside` | Tires and body from the driver's seat | loop |
| `gravel` | Tires on gravel, heard close by. Duller also on dirt, grass, sand, rock and in water | loop |
| `bump-1` | An axle that goes over a joint of a bridge or over rough ground. Also the thud in every crash, and when a skid plate hits rock | short |
| `bump-2` | Another one, for joints and rough ground. Also a marker post that is run over | short |
| `wind-howl` | Wind that howls around the vehicle | loop |
| `signal-on` | Turn signal: the lamps come on | short |
| `signal-off` | Turn signal: the lamps go out | short |
| `signal-lever` | The lever of the turn signals, the other switches, and the button of the truck's parking brake | short |
| `surf-swell` | Long swell of the Pacific, a breaker every 8 to 19 seconds | loop |
| `surf-rocks` | Waves that run into rocks, heard from near by | loop |
| `surf-hit-1` | One wave that hits a rock | short |
| `surf-hit-2` | The same, another one | short |
| `rain-car` | Rain on the roof and the windshield of a car, from the inside | loop |
| `rain-truck` | Rain on a large roof of metal, from the inside | loop |
| `wiper-1` | A wiper that turns around at the end of its way | short |
| `wiper-2` | The same at the other end | short |
| `air-burst-1` | Truck: air that the foot brake lets go after a firm stop, and that of the parking brake | short |
| `air-burst-2` | The same, another one. Also the air dryer | short |
| `air-hiss` | Truck: air that the foot brake lets go after a light touch. Also the hoses of a trailer that is uncoupled | short |
| `coupling-latch` | The jaws of the fifth wheel, when they lock and when they open. Also a road sign that breaks, and the transfer case and the lockers of a 4x4 | short |
| `coupling-air` | Truck: air that runs into the trailer when it is coupled, and into the brakes when the parking brake is released | short |
| `lever-car-1` | Gear lever of the car, away from Park. Also its parking brake, the legs of the trailer as they move, and the relay of the winch | short |
| `lever-car-2` | Gear lever of the car, into Park | short |
| `lever-truck` | Gear lever of the truck, and every gear that goes in or out. Also a marker post that is run over, and gears of a 4x4 that lock together | short |
| `crash-light-1` | A light blow on sheet metal | short |
| `crash-light-2` | The same, another one. Also a road sign that breaks | short |
| `crash-middle-1` | A harder blow | short |
| `crash-middle-2` | The same, another one | short |
| `crash-heavy-1` | A crash | short |
| `crash-heavy-2` | The same, another one, longer | short |
| `scrape` | Sheet metal that slides along something | loop |
| `gull-1` | Western gull, calling | short |
| `gull-2` | The same, another one | short |
| `sparrow` | White-crowned sparrow in the brush | short |
| `sea-lions` | Sea lions on a rock, far away | short |
| `gravel-crunch` | Single stones that crack under a tire at walking pace | loop |
| `stones-roll` | Loose rock that rolls away under wheels that spin or slide on a trail | loop |
| `stone-1` | A stone that a tire throws against the floor of the vehicle | short |
| `stone-2` | The same, another one | short |
| `stone-3` | The same, one more | short |
| `rock-hit-1` | Steel that comes down on rock: a skid plate, an axle, or a rim through the tire | short |
| `rock-hit-2` | The same, another one | short |
| `scrape-rock` | Skid plates that slide over rock | loop |
| `creak-1` | Springs and body of a 4x4 that creak when its wheels move far up and down | short |
| `creak-2` | The same, another one | short |
| `winch-motor` | Motor and gears of the winch | loop |
| `winch-hook` | The hook of the winch, put on or taken off | short |
| `air-compressor` | The compressor in a 4x4 that pumps up its tires | loop |
| `tires-wading` | Wheels that wade through a creek | loop |
| `splash-1` | Wheels that drive into water | short |
| `splash-2` | The same, faster or deeper | short |
| `creek-calm` | A creek that runs quietly between stones, heard from near by | loop |
| `creek-fast` | A creek where it is steep | loop |
