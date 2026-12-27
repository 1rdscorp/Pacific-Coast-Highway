# Notes on traffic

How the other vehicles drive. The code is in `src/traffic/`, every number that can be tuned in `src/config/traffic.ts`; weights, engines, brakes and rolling drag are in `src/config/physics.ts` under `traffic`,
and how slippery a wet road is stands there under `surfaces`, for the player and for everybody else. How the
vehicles are drawn is told in [three.md](three.md#the-vehicles-of-traffic), and what happens when one is hit in [rapier.md](rapier.md#traffic-as-solid-things-stage-6).

## Where the numbers come from

| Number | Source |
|---|---|
| Vehicles per hour (`LEVELS`) | Caltrans traffic census, Garrapata Creek Bridge, 2023 and 2024: 5,800 vehicles on an average day, 6,700 in the busiest month, 760 in the busiest hour, both ways together. "Normal" is the average noon, "Busy" the busiest hour. More than that was never counted |
| Share of trucks, 1 percent | Caltrans truck census 2016. Motorhomes, 3 percent, are an assumption of the Big Sur Coast Highway Management Plan of 2004 |
| Hours of the day (`hours`) | No hourly count of this road was found. The curve is the average of recreational routes in Delaware (Delaware DOT, 2019) |
| South in the morning, north in the evening | The management plan of 2004: 60 percent in the busier direction |
| Speed in bends (`bendSpeed` in `src/traffic/Lane.ts`) | Bonneson and others 2007, Texas Transportation Institute 0-5439-1, equation 31: 6,677 cars in 41 bends with radii of 97 m and more. Tighter bends are stretched from that |
| Following, time gaps, accelerations | Treiber, Kesting, Helbing: arxiv.org/abs/0912.3613 and 1408.5498 |
| Sway in the lane, 0.16 m | Placebo groups of driving tests with drugs: 0.18 to 0.20 m |
| Reaction, 0.75 s | Green 2000, for drivers who expect something |
| Gaps for pulling out, 6.5 s | U.S. Highway Capacity Manual |
| Five vehicles behind: pull over | California Vehicle Code 21656 |
| High beams down 500 ft before oncoming and 300 ft behind others | California Driver's Handbook |

What is not in this list is judgment: the mix of vehicles, how drivers of each kind differ, how many stop to look at the view, how often somebody turns off.

## How it works

- **Lanes.** Each direction is a `Lane` with its own count of meters, `x`, and its own right, `y`. A driver is a front bumper at `x` and a front axle at `y`. The rear axle and the axle of a trailer follow
  like the end of a stick (`src/traffic/Rig.ts`): that is where cutting corners and swinging tails come from.
- **Thinking and moving.** Each driver thinks ten times a second (`src/traffic/think.ts`, `src/traffic/decide.ts`) and moves in every tick of the physics (`src/traffic/move.ts`). Nobody looks anything up in the future of others:
  whoever follows sees what the one in front did 0.4 to 0.75 seconds ago.
- **Who is there.** Traffic lives on 2.6 km of road each way around the player (`src/traffic/Population.ts`), and those within 1.2 km of the camera are shown (`src/traffic/Shown.ts`), at night 1.5 km. On this road two places that are
  2.6 km apart along the road are never closer than 1.6 km as the crow flies, so nobody sees the ends of that stretch. A new map with a tighter hairpin would need a longer one: `reach` in the settings.
- **Coming and going.** Who comes, who goes, and when a wreck may go, all of that asks `src/traffic/unseen.ts`: far enough away (900 m by day, 1,500 m in the dark, when lamps are seen from afar), or behind
  a hill and at least 250 m away. What is behind the camera counts as seen, because mirrors show it. Whether a hill is in the way is told by `sees` in `src/map/Ground.ts`; drivers who want to know how far they see
  the road ask there as well, and so do the automatic high beams.
- **The free camera.** When it is more than 500 m from the player's vehicle, traffic lives around the camera instead. When the camera jumps, the road is filled anew.
- **After a blow** the physics engine has the vehicle, and its driver brakes and steers along the lane. As long as the blow was light (`goesOn` in `src/config/physics.ts`) he gets it back as soon as it stands or rolls
  straight on its wheels: `src/traffic/tasks/goOn.ts`. After more than a brush he stops at the next pullout (`bumped` in the settings).
- **Tasks.** Most of the time somebody just drives. Pulling into a pullout, driving around something, turning off, backing up and so on are tasks with a file each in `src/traffic/tasks/`. `src/traffic/gaps.ts` answers what a driver
  has to know before that: whether the other lane stays free, how far away the next one behind him is.
- **The player who wants to get into his lane.** Auto-drive that begins beside its lane rehearses the way there (`src/vehicles/Rehearsal.ts`): where each piece of the vehicle will be every quarter of a second, with the
  same steering as on the road. `src/traffic/room.ts` lets everybody else drive on in the same steps, and says whether there is room: nobody may have to brake harder than 1.5 m/s² for it. `src/vehicles/Joining.ts` waits
  until then. A way that would run into the end of a guardrail, or get far off the ground beside the road, is never driven: it tries a sharper one, and if there is none it stays and says "Something is in the way". On a busy road a truck that has to cross the other lane would hardly ever find such a gap, because it needs both lanes for ten seconds. So after 15 seconds with the right turn signal on, one driver in
  each lane that it needs stops and lets it in, and whoever already stands right before it backs up (`src/traffic/Courtesy.ts`, numbers under `letsIn` in the settings). The same goes for a player who steers himself.
  Measured on the real road with the real vehicles in "Full" traffic, out of pullouts on the far side: half of the tries set off within 20 seconds, and all of them within 35.
- **The horn.** The player hears it when he comes toward somebody in his lane, when he gives somebody a fright, when he stands in the way for long, and when he rolls back toward somebody who stands there: that one backs up
  as well, if there is room. Nobody honks at a player who waits in a queue himself (`queues` in `gaps.ts`), nor at one whom he lets in, nor does
  anybody who is over the centerline himself when the player comes on his own side.
- **The player has the right of way.** Whoever crosses his lane, to turn off or on his way out of a side road, asks for a gap that is 3 seconds longer than for anybody else (`crosses` in the settings), so that not even the
  loaded truck has to brake. Auto-drive works out when such a one will be out of its lane (`crossed` in `src/traffic/onTrack.ts`) and drives on if that is at least 1.5 seconds before it gets there. Otherwise it takes
  him for something that stands there, not for somebody who comes head-on. `tests/unit/trafficCrosses.test.ts` tries that from near and far.
- **Side roads.** `features.json` has the middle of each one. `src/traffic/SideRoads.ts` makes the ways through the junction from it, and leaves out those that are too tight for a car. Only what is shorter than 7 m uses them.
  Whoever turns off comes from his own place in the lane and eases onto the way within 14 m (`strays`). The lines lie on the real roads: OpenStreetMap misses them by up to 8 m, so
  `tools/map/pch_map/sideroads.py` looks for the level strip in the lidar survey. Under trees the aerial photo does not show them, and the ground looks like the rest of the forest floor there.
- **Wheels on the ground.** A vehicle rests on the four places under the wheels of its first axle and its last one (`src/traffic/poseOnRoad.ts`). Where the ground is twisted, as at the edge of the asphalt and
  in the mouths of side roads, the body takes the mean, and each wheel goes up or down by itself (`twist`). `tests/unit/trafficWheels.test.ts` measures that on every side road: no wheel is further than 6 cm
  from the ground.
- **Things.** The player's vehicle and wrecks are `Obstacle`s that the game hands over once per frame. For traffic there is no difference between them.
- **The ends of the map.** The highway is closed there, so everybody turns off at the last side road, and those who come from there come out of it. Buses, long motorhomes and trucks with trailers do not get around
  that corner. None is put on the last mile, one who is on the way there turns around when nobody sees it, and if you follow one, he waits in a pullout if there is one, or before the barrier.
- **Nobody waits for ever.** `stuck` counts the seconds since a driver has got any further; creeping up a little does not count. Whoever has been stuck for two minutes turns around as soon as nobody sees that
  (`Population.ts`), whatever the reason. That is the last resort: the rules under "How traffic locks up" are there so that it is hardly ever needed.

## How traffic locks up

The worst that can happen on a long drive. `tests/unit/trafficLocks.test.ts` has a player stand in many places, with and without wrecks around him, and nobody on the road may wait for longer than two and a half
minutes. Each of these has happened, and what helps against it:

- *What one drives around sticks out into the other lane by a hand's breadth.* Then that very thing kept the other lane from ever being free. It does not count (`past` in `Passing`).
- *A vehicle that stands is never quite still.* On its springs it rocks by a millimeter a second, and half of the time that is backwards: then it seemed to come towards those behind it, who waited for it to pass.
- *Creeping.* The gap that people like wanders, so whoever stands moves up a little now and then, and his patience began anew each time. It goes by `stuck`.
- *Oncoming traffic without a gap.* After 30 seconds one goes when those who come still have time to brake for him, and after 75 with a shorter view: in one bend, 9.4 miles down the road, one never sees 200 feet.
- *Two things in the two lanes, one after the other,* as after a head-on crash: each queue stands where the other one has to get by. So nobody stops beside a thing in the other lane (`keepsClear`).
  Nobody stops to the inch either: whoever stood 20 cm too far on did not count as waiting there any more, and drove into the gap.
- *Patience that comes back.* Whoever had waited until he was content with a shorter view set off, was patient again after three yards, and stopped. So everybody crept up by three yards in every 40 seconds, and nobody
  ever got around. `tired` is remembered until he has gone or given it up.
- *One direction flows, the other one waits for ever.* Whoever has only just come lets somebody go who has waited there for a minute (`lets` in `gaps.ts`).
- *The second of these things stood in the way of going around the first,* though there was room enough between them. So one weaves through (`WEAVES` in `goRound.ts`), and what one goes past in one's own lane, before
  one swings out, does not count, nor what stands at the far edge of the other lane (`Passing` in `gaps.ts`).
- *Two things side by side with room between them* were taken for one that closes the road (`sides` in `Highway.ts`).
- *The free way past it leads through a pullout where somebody is parked.* Then that way is not free (`standsOnWay`); and if he parks there a moment later, one goes between them.
- *Two things in one lane* with too little room between them to get back into it: both are passed in one go (`endOf` in `goRound.ts`).
- *Nose to nose* with somebody who has not got back into his lane: whoever comes towards him leaves him room for that, or backs up, and so do those behind (`letBy`).
- *The place that one wants is taken* when one is on the way there. Whoever pulls over or turns off looks again until the last moment, and then drives on. If something comes in the way when he is already half off the
  road, he backs out, the way that he has come.
- *Somebody far down a side road is still in the list of his lane.* Only who is `onHighway` counts.
- *A pullout in the mouth of a side road:* nobody stands there.
- *Somebody in the last side road before a closed end waited until the player came near,* and as long as he was in there nobody else could turn off: they drove on to the barrier and stood there in a queue, for
  example beside a player who had stopped where the drive begins. Nobody waits in that road; whoever comes out of it sets off at once, and those who want to turn off have patience for a minute (`PATIENCE` in
  `turnOff.ts`). Whoever is parked beyond it stays there.
- *Round a corner the distance along the lane tells nothing.* Whoever is far down a side road is still beside its mouth by that count, and the next one who turned off stopped right behind that place, backed out, and
  drove on to the barrier with the whole queue. On the same way into a side road the meters that both have driven count (`sameWay` in `Highway.ts`).
- *Half in a pullout behind somebody who is parked.* The way into the pullout was free, then somebody stood there, and the one who came in was left with his tail in the lane: the whole queue waited for him. He
  steers out around the parked one as sharply as it takes, and backs up first if he is too close, with everybody behind him. If the player stands so close behind him that this does not work, the parked one drives
  on (`getOut` in `pullOver.ts`). And at the edge of the stretch where traffic lives nobody is put down in a pullout into which somebody is just steering (`park` in `Population.ts`).
- *Two who wait for each other:* the parked one wants to leave and waits for whoever comes from behind, and that one stands and waits for him to leave. Whoever stands does not come, however close he is (`until` in
  `gaps.ts`).
- *Past the player on the gravel, while he waits in a queue himself.* There was no way back into the lane, and whoever did that ended up beside or in those ahead. On either side of the player there has to be room
  behind him (`standsBeyond`).

If the road is blocked all the same, R clears it: the whole queue ahead of the player goes, and what the first one in it stands behind (`standing.ts`). `tests/unit/trafficJams.test.ts` has the player drive among
people who stop at nearly every pullout.

Several of these were found by trying 140 pairs of things at random places, one in each lane and 8 to 118 m apart. Now and then somebody still waits for two or three minutes there. The road is really closed when the
two are less than 15 m apart, which is a car's length and what it takes to weave through, or when a truck with a trailer meets a car that stands in the middle of a bridge, 24 feet wide from railing to railing. The
player is told that R helps when he waits there (`src/game/Standstill.ts`).

## Traps

- The formula for following, as printed, does not brake for a leader that stands: speed 0 and acceleration 0 make 0 / 0. `follow.ts` uses that branch only while the leader brakes.
- The same formula trusts the one in front too much. Without the rule for brake lamps and the "guardian" in `think.ts` one of three followers ran into a leader that stopped hard; with them nobody did in 3,200 tries, and
  with the same model in the research nobody in 9,600.
- Whoever stops right behind something cannot swing out around it any more, and blocks the road for good. So everybody leaves more room behind things than behind other drivers.
- The nose of a bus is 8 ft in front of its front axle, and in a bend it swings out by up to a foot (`swings` in `Driver.ts`). Whoever only looks at the axle grazes what stands beside the lane.
- The tail of a vehicle comes across later than its nose. A long one needs a wider berth around something, and those behind it must not think that the lane is free as soon as its front axle has left it.
- The end of a trailer follows where its tractor has been a moment before. Two trucks met in the tight bend 8 miles down the road and touched, because both swung out only when the bend had begun: `EARLY` in
  `keepLane.ts`. And the driver of the other truck began to move over only 2.5 seconds before they met, which is too late for a trailer: `MEET_LONG` there says how early and how far whoever drives something long does so now.
  How often such a thing happens depends on where in the bend the two meet, so a test has to try all of it: ours met 70 m before the sharpest point at first, with half a meter to spare, and proved nothing.
  Whoever drives past somebody who is parked needs more room for the same reason: `TIGHT` in `pullOver.ts` was found by trying.
- Whoever crosses the other lane from a standstill must not take somebody for parked who has only stopped for a moment (`GOES_ON` in `gaps.ts`), and has to be able to stop as long as his nose is on his own side
  (`LATE` in `turnOff.ts`).
- Somebody who follows a vehicle that drives around a wreck does not see the wreck: his leader hides it. Drivers know the next standing thing in their lane whoever is between.
- A driver who follows somebody close behind stops close behind the player, too, when that one brakes hard. Then he has no room to swing out. He backs up, and before that everybody in the queue behind him.
- Whoever has waited long in a pullout must not take that for being stuck when he pulls out: `busy` counts from the beginning of a task, `stood` from the last stop.
  The same goes for somebody who has just set off to go around something.
- Bicycles and overtaking are left out. The double line is solid nearly everywhere.

## What it costs

Script time per frame at 60 frames a second, measured in Node on a computer that was busy with other things: 0.10 ms with "Normal" traffic (32 vehicles alive, 20 of them shown), 0.11 ms with "Busy" (71 and 28), 0.13 to 0.2 ms with
"Full" (80 and 42). Making the lanes, pullouts and side roads takes 0.05 to 0.15 s once, while the game loads.

## Numbers that make no sense

Nothing that somebody writes into `src/config/traffic.ts` may stop the game, or put somebody on the road whom one does not see. So the code has limits of its own where a number could do that:

- No more than 100 vehicles are shown, trailers too, whatever `most` says (`MOST_VEHICLES` in `src/traffic/types.ts`). The table for the graphics card has a row for each of them and a few more
  (`src/traffic/draw/trafficPage.ts`). Those who are over the limit and near are taken off the road.
- `MIX` may hold any numbers, one kind only, or nothing. If none of the kinds in it fits on a side road, nobody comes out of one.
- People stay people: accelerations, gaps and speeds have a least and a most (`LIMITS` in `src/traffic/person.ts`). With brakes of 0 the formulas give no number any more, and the vehicle would be nowhere.

`tests/unit/trafficSettings.test.ts` tries the worst of them.

## Trying things out

`traffic=none|light|normal|busy|full` in the address of the page chooses how much there is; with `?manual` there is none unless you ask. In the console `pch.traffic.vehicles` are those who are shown, each with `task`, `speed`, `s` and `d`, and
`pch.traffic.place('rv-a', 10500, 1)` sends a motorhome onto the road.

The tests `tests/unit/traffic*.test.ts` let traffic drive for hours on the real road and check with the outlines of the vehicles that nobody touches anybody, leaves the road or crosses the line without need.
