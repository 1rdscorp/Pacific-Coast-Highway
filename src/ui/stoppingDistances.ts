/** Feet and metres that it takes to stop from 60 mph, on a dry road and on a wet one, for the help. `npm run measure` says what they really are, and a test compares the two. */
type Distance = readonly [feet: number, metres: number];

export const STOPS: readonly (readonly [vehicle: string, dry: Distance, wet: Distance])[] = [
  ['Car', [125, 38], [150, 45]], ['Truck, full', [210, 64], [265, 80]], ['Truck, empty', [195, 60], [230, 71]],
];
