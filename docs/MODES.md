# Free Drive, Delivery and Driving School

You choose at the top of the start screen what to do. The browser remembers the choice, and the best score of every delivery and every lesson.

| Mode | What you choose | What it is about |
|---|---|---|
| **Free Drive** | Vehicle, place, direction, time of day, weather, traffic | Nothing. Drive wherever you like |
| **Delivery** | One of five loads, time of day, weather, traffic | Get it there on time and in one piece, and stop between the cones |
| **Driving School** | One of five lessons | One thing at a time, on an empty road, at 10:30 on a clear day |

The game changes to the vehicle that a delivery or a lesson needs. While one goes on, the green sign shows where to go, how far that is, the time that is left and your points; the yellow box says what
to do; and a flag marks the place on the route map. In the menu the clock stands still. Auto-drive does not work, because that would be too easy. Any drive that you start from the menu or from the
map ends it.

## Points

You begin with 100 and lose some for what goes wrong. 60 are enough to pass, with one star. 75 earn two stars, 90 earn three.

| What | Costs |
|---|---|
| Speeding | More than 5 mph over the limit for longer than 3 seconds: 0.35 points a second, and from 15 mph over it on 1 point. At most 40 |
| Hard braking | 5 points every time that you slow down by more than 0.31 g in the truck, or 0.45 g in the car. At most 30 |
| Hot brakes | 0.5 points for every second in which the hottest drum is in the yellow or red. At most 30 |
| Damage | 1 point for every percent. A sign costs 3, a crash as much as its force. With 100% it is over |
| Late | 1 point for every 6 seconds. At most 40 |
| Back on the road (R) | 10 points |
| A cone | 8 points |
| Lying on the side | It is over |

## The deliveries

| Load | From, to | Truck | Miles | Time on a clear day |
|---|---|---|---|---|
| Empty pallets | Garrapata Creek, Bixby Creek Bridge | Empty | 4.0 | 8:30 |
| Drinks for the beach | Garrapata State Park, Garrapata Beach | Full | 3.1 | 5:45 |
| Northbound freight | Little Sur River, Garrapata Creek | Full | 5.9 | 14:00 |
| Paint for the lighthouse | Rocky Creek Bridge, Point Sur | Full | 6.3 | 15:15 |
| The whole coast | Garrapata State Park, the south end | Full | 13.1 | 25:30 |

The time is what auto-drive would need, and a fifth more, plus 75 seconds for setting off and parking. Rain adds 18%, fog 12%, busy traffic 8% and full traffic 12%. What counts is the weather and the
traffic when you set off.

## The lessons

| Lesson | Vehicle | What counts besides damage, cones and being put back |
|---|---|---|
| Lane control | Car | Every second over a line costs 5 points. So does driving outside 40 to 55 mph, 1 point a second. Hard braking |
| Mountain curves | Car | 14 bends, each with its own speed. One that you take more than 4 mph too fast, or over a line, costs a fourteenth of all points. Hard braking, and crawling |
| Downhill braking | Full truck | Staying between 15 and 30 mph on a 6% grade, brakes that do not get hot, the lines, then a stop between the cones |
| Backing a trailer | Empty truck | Backing 53 feet of trailer into a bay. You may change direction three times, after that it costs 5 points each. Four minutes |
| Parking | Car | Nose first into a bay, then along the road between two rows of cones |

With the truck only the tractor has to stay between the lines, and it may use the asphalt beside the white one: in bends as tight as these no driver can keep a long trailer in the lane.

## Change them, or add your own

- **How points are taken off**, how generous the time is and when stars are earned: `src/config/modes.ts`. All numbers of the tables above stand there.
- **Which deliveries and lessons there are**: `src/modes/courses/bigSur.ts`. A delivery is a start, a vehicle and a bay. A lesson is a list of steps: drive to a place, or park in a bay.

`s` is meters along the route from its north end, and `d` meters to the right of the yellow line as seen when driving south. So the ocean side has positive numbers. A lane is 1.8 m from the
middle. To find a place, drive there and press F3: one of the lines shows `s` and `d`.

A bay needs level ground. `npm test` has a robot that drives the real vehicles through every delivery and every lesson (`tests/unit/deliveries.test.ts` and `lessons.test.ts`), so it tells you when a new bay
cannot be reached. A new map section gets its own file in `src/modes/courses/`; without one the start screen offers only Free Drive.

The score is kept in the browser, under `pch.records`. Clearing the data of the page clears it.
