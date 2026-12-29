/** Deliveries and lessons on the map of Big Sur. `s` is metres along the route, from north to south, and `d` metres to the right of the centreline as seen that way: the ocean side. */
import type { Course } from '../types';

export const BIG_SUR: Course = {
  jobs: [
    {
      id: 'pallets', title: 'Empty pallets', route: 'Garrapata Creek to Bixby Creek Bridge', vehicle: 'truck-empty', start: { s: 6762, direction: 1 },
      to: 'Bixby Creek Bridge', bay: { s: 13166, d: 9, length: 36, width: 6.4, rows: ['right'], gap: 6 },
    },
    {
      id: 'drinks', title: 'Drinks for the beach', route: 'Garrapata State Park to Garrapata Beach', vehicle: 'truck-full', start: { s: 2314, direction: 1 },
      to: 'Garrapata Beach', bay: { s: 7350, d: 7.6, length: 40, width: 5.4, rows: ['right'], gap: 6 },
    },
    {
      id: 'freight', title: 'Northbound freight', route: 'Little Sur River to Garrapata Creek', vehicle: 'truck-full', start: { s: 18500, direction: -1 },
      to: 'Gravel lot', bay: { s: 8990, d: -7.6, length: 40, width: 5.4, rows: ['left'], gap: 6 },
    },
    {
      id: 'lighthouse', title: 'Paint for the lighthouse', route: 'Rocky Creek Bridge to Point Sur', vehicle: 'truck-full', start: { s: 11750, direction: 1 },
      to: 'Point Sur', bay: { s: 21944, d: 7.3, length: 40, width: 4.8, rows: ['right'], gap: 6 },
    },
    {
      id: 'coast', title: 'The whole coast', route: 'Garrapata State Park to the south end', vehicle: 'truck-full', start: { s: 2314, direction: 1 },
      to: 'South end', bay: { s: 23411, d: 8.8, length: 38, width: 6, rows: ['right'], gap: 6 },
    },
  ],
  lessons: [
    {
      id: 'lanes', title: 'Lane control', blurb: 'Between the lines at 50 mph', vehicle: 'car', start: { s: 2960, direction: 1 },
      steps: [{ do: 'drive', to: 5180, pace: [40, 55], says: 'Stay between the lines, at 40 to 55 mph.' }],
      brief: ['Drive a mile and a half to the two cones, as steadily as you can.', 'Look far ahead, not at the hood. Small corrections are enough.'],
      counts: ['Seconds over the yellow or the white line', 'Speed between 40 and 55 mph', 'Hard braking'],
      tip: 'Look at the place where you want to be in three seconds. The car follows your eyes.',
    },
    {
      id: 'curves', title: 'Mountain curves', blurb: 'Down from Hurricane Point, bend by bend', vehicle: 'car', start: { s: 15880, direction: 1 },
      steps: [{ do: 'drive', to: 17960, bends: true, says: 'Slow down before every bend, not in it.' }],
      brief: ['Every bend has a speed. It shows on the screen in time to brake for it.', 'Brake while the road is still straight, roll through the bend, and speed up when you see the way out.'],
      counts: ['Bends taken at their speed and between the lines', 'Hard braking', 'Time: do not crawl'],
      tip: 'Do all of your braking before the bend. A tire that brakes has less grip left for turning.',
    },
    {
      id: 'downhill', title: 'Downhill braking', blurb: '80,000 lb on a 6% grade', vehicle: 'truck-full', start: { s: 16330, direction: 1 },
      steps: [
        { do: 'drive', to: 18270, pace: [15, 30], cool: true, says: 'Hold 15 to 30 mph with {engineBrake}, the engine brake. Touch the pedal only now and then.' },
        { do: 'park', bay: { s: 18420, d: 1.95, length: 44, width: 4, rows: ['left', 'right'], gap: 11 }, says: 'Stop between the cones in your lane, 400 ft ahead.' },
      ],
      brief: ['The grade is more than a mile long. Go down it slowly, in a low gear, on the engine brake: {engineBrake} switches through its three steps.', 'If that is not enough, brake firmly for a few seconds, then let the drums cool. Then stop between the cones, still on the grade.'],
      counts: ['Speed between 15 and 30 mph', 'Brakes that never get too hot', 'Lines, hard braking, and the cones'],
      tip: 'Get slow before the grade begins. It is easier to stay slow than to become slow.',
    },
    {
      id: 'backing', title: 'Backing a trailer', blurb: 'Fifty-three feet of trailer into a bay', vehicle: 'truck-empty', start: { s: 10212, direction: 1, d: 6.6 },
      steps: [{ do: 'park', bay: { s: 10134, d: 9.4, length: 27, width: 4.6, rows: ['left', 'right', 'back'], gap: 5 }, says: 'Back up into the bay behind you. To send the trailer to the right, steer left.', shunts: 3, par: 240 }],
      brief: ['The bay is behind you, a little to the right. Put all of the truck into it, backward.', 'The trailer goes the other way than you steer. Turn the wheel early and only a little. {lookLeft} and {lookRight} show the door mirrors. {viewOrbit} is the view from all around: drag it to look at the bay.'],
      counts: ['Cones', 'Pulling ahead to straighten up: once is free', 'Time: four minutes of moving'],
      tip: 'When the trailer begins to turn, steer after it at once. If it folds, pull ahead: that costs less than a cone.',
    },
    {
      id: 'parking', title: 'Parking', blurb: 'Nose in, then between two others', vehicle: 'car', start: { s: 19396, direction: -1, d: -6 },
      steps: [
        { do: 'park', bay: { s: 19353, d: -14.6, length: 5.9, width: 3, turn: Math.PI / 2, rows: ['left', 'right'], gap: 3 }, says: 'Turn right into the bay between the cones, nose first.', shunts: 2, par: 60 },
        { do: 'park', bay: { s: 19321, d: -6.1, length: 8.6, width: 2.6, rows: ['front', 'back'], gap: 1.3 }, says: 'Back out, drive on, and park along the road between the two rows of cones. Go past them first, then back in.', shunts: 4, par: 90 },
      ],
      brief: ['First a bay at right angles to the road, nose first. Then a gap along the road, as between two parked cars.', 'For the gap, stop beside the cones in front of it, then back in slowly: first toward the edge, then the other way.'],
      counts: ['Cones', 'Changing between forward and reverse more often than you need', 'Time: two and a half minutes of moving'],
      tip: 'Go very slowly and steer a lot. The view from all around, {viewOrbit}, shows every cone.',
    },
  ],
};
