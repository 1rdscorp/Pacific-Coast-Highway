// The lines drawn on the body: windows, doors, lamps, grilles. Each is flat, drawn as seen from one side:
//   side   [z, y]  from the left
//   top    [x, z]  from above; x is never negative, the other half is a copy
//   tail   [w, y]  from behind, and nose from the front. w runs from the middle of the car outwards and on round the corner
//                  along the side, as if the sheet had been rolled out flat.
import { curve, evenly, outline, root, rounded } from '../shared/curves.mjs';
import { CORNER, TOP } from './net.mjs';
import { belt, cabin, lower } from './shape.mjs';
import { slope, vec } from '../shared/skin.mjs';

/** Settings of rounded(): for lines that do not close, and for long shallow bends. */
const OPEN = { closed: false };
const FLOWING = { closed: false, step: 0.08 };
/** Adds the other half to a line that starts and ends in the middle of the car. */
const both = (points) => [...points, ...[...points].reverse().filter(([x]) => x > 1e-6).map(([x, ...q]) => [-x, ...q])];

// ---------------------------------------------------------------- ways of looking
const unrolled = ([cx, cz], radius, sign) => (p) => {
  const along = (p[2] - cz) * sign;
  if (p[0] <= cx) return along > 0 ? p[0] : null;
  return along > 0 ? cx + radius * Math.atan2(p[0] - cx, along) : cx + (radius * Math.PI) / 2 - along;
};
const [tailWidth, noseWidth] = [unrolled(CORNER.rear, 0.38, -1), unrolled(CORNER.front, 0.43, 1)];
const withHeight = (w, y) => (w === null ? null : [w, y]);
/** Each turns a point and its normal into a place on the drawing, or null if it cannot be seen from there. */
export const VIEW = {
  side: (p, n) => (n[0] > 0.2 ? [p[2], p[1]] : null),
  top: (p, n) => (n[1] > 0.3 && p[1] > (p[2] > 0 ? 0.6 : 0.9) ? [p[0], p[2]] : null),
  tail: (p, n) => (p[2] < -1.5 && (n[1] < 0.93 || p[1] < 0.8) ? withHeight(tailWidth(p), p[1]) : null),
  nose: (p, n) => (p[2] > 1.3 && n[1] < 0.93 ? withHeight(noseWidth(p), p[1]) : null),
};

// ---------------------------------------------------------------- places that follow from the shape
/** The edge of the roof, where the side of the cabin turns into its top, and the pillars at both ends of it. */
const rail = (() => {
  const xs = [];
  const ys = [];
  for (let z = -1.95; z <= 0.96; z += 0.075) {
    const at = (y) => root((x) => cabin(x, y, z), 0, 1.2);
    let y = belt(z);
    while (y < 1.5 && vec.unit(slope(cabin, [at(y), y, z]))[1] < TOP) y += 0.002;
    xs.push([z, at(y)]);
    ys.push([z, y]);
  }
  return { x: curve(xs), y: curve(ys) };
})();
const LOW = 0.9; // lower than any place where glass meets metal
const height = (f, x, z) => (f(x, LOW, z) > 0 ? LOW : root((y) => f(x, y, z), LOW, 1.6));
/** Where the big windows meet the body, seen from above: z at a distance from the middle. */
const foot = (from, to) => curve(evenly(0, 0.48, 6).map((x) => (
  [x, root((z) => height(cabin, x, z) - height(lower, x, z), from, to)])));
export const [frontFoot, rearFoot] = [foot(0.85, 1.3), foot(-1.7, -2.1)];

// ---------------------------------------------------------------- windows
/** Upper and lower edge of the side windows: heights at z. They meet in the front corner. */
const [windowTop, windowSill] = [(z) => rail.y(z) - 0.043, (z) => belt(z) + 0.012];
/** The upper edge as points [z, height]. The first ones lie ahead of the corner, for whoever wants a line that flows on there. */
export const topEdge = evenly(0.72, -1.42, 26).map((z) => [z, windowTop(z)]);
const CORNER_AHEAD = root((z) => windowTop(z) - windowSill(z), 0.4, 0.7);
const behindCorner = ([z]) => z < CORNER_AHEAD - 0.01;
export const sideWindows = outline([
  [CORNER_AHEAD, windowSill(CORNER_AHEAD)], ...topEdge.filter(behindCorner), ...evenly(-1.5, 0.8, 24).map((z) => [z, windowSill(z)]).filter(behindCorner),
]);
/** Dividing bars in the side windows: [z at the belt, half its width]. They lean back like the doors. */
export const BARS = { middle: [-0.165, 0.042], rear: [-1.09, 0.014] };
export const windscreen = outline(both([
  ...evenly(0, 0.62, 8).map((x) => [x, frontFoot(x) - 0.028]),
  ...evenly(0.78, 0.3, 8).map((z) => [rail.x(z) - 0.026, z]),
  [0.52, 0.215, 0.03], [0.3, 0.245], [0, 0.255],
]));
export const rearWindow = outline(both(rounded([
  [0, -1.075], [0.3, -1.07], [rail.x(-1.09) - 0.045, -1.085, 0.05],
  ...evenly(-1.2, -1.7, 6).map((z) => [rail.x(z) - 0.04, z]), [rail.x(-1.8) - 0.043, rearFoot(0.55) + 0.026, 0.045],
  ...evenly(0.45, 0, 6).map((x) => [x, rearFoot(x) + 0.022]),
], OPEN)));
export const sunroof = outline(both(rounded([[0, 0.02], [0.4, 0.0, 0.05], [0.4, -0.55, 0.05], [0, -0.56]], OPEN)));
/** The strip with the wipers between bonnet and windscreen. */
export const cowl = outline(both([
  ...evenly(0, 0.7, 8).map((x) => [x, frontFoot(x) + 0.055]), ...evenly(0.72, 0, 8).map((x) => [x, frontFoot(x) - 0.026]),
]));

// ---------------------------------------------------------------- panels
/** The joint in the tail lamps between the boot lid and the wings: w. */
export const LID = 0.606;
const bonnetEdge = curve([[0.88, 0.742], [1.2, 0.757], [1.5, 0.758], [1.8, 0.735], [2.12, 0.67]]);
/** Front edge of the front door, the joint between the doors, and the rear edge of the rear door: [y, z]. */
const [doorFront, doorMiddle, doorRear] = [
  curve([[0.2, 0.812], [0.33, 0.834], [0.6, 0.846], [0.86, 0.834], [0.965, 0.79]]),
  curve([[0.2, -0.160], [0.6, -0.164], [0.84, -0.170], [0.985, -0.186]]),
  curve([[0.2, -0.945], [0.36, -0.982], [0.5, -1.017], [0.69, -1.067], [0.88, -1.112], [1.02, -1.135]]),
];
const [SILL, BEND] = [0.235, 0.29]; // lower edge of the doors, and where their corners begin
/** The strip under the side windows goes on past their front corner, as high as it is there, along the top of the door up to the joint at its front edge. */
const DOOR_TOP = 0.970;
export const beltEnd = outline([0.012, 0.003].flatMap((up, k) => {
  const end = root((z) => doorFront(belt(z) + up) - 0.003 - z, 0.7, 0.9);
  const line = [CORNER_AHEAD - 0.03, 0.66, end].map((z) => [z, belt(z) + up]);
  return k ? line.reverse() : line;
}));
const upright = (line, from, to) => evenly(from, to, 14).map((y) => [line(y), y]);
/** The lower edge of a door with its two corners. */
const under = (front, frontRadius, rear, rearRadius) => rounded([
  [front(BEND), BEND], [front(SILL), SILL, frontRadius], [rear(SILL), SILL, rearRadius], [rear(BEND), BEND],
], OPEN);
/** The side of the boot lid from above, and where it comes over the rear edge as seen from behind, so that both lines meet. */
const EDGE = -2.348;
const lidSide = curve([[EDGE, 0.641], [-1.862, 0.632]]);
const overEdge = evenly(-2.33, EDGE, 5).map((z) => {
  const [x, y] = [lidSide(z), height(lower, lidSide(z), z)];
  return [tailWidth([x, y, z]), y];
});
export const SEAMS = {
  side: [
    [[doorFront(DOOR_TOP), DOOR_TOP], ...upright(doorFront, 0.965, BEND), ...under(doorFront, 0.045, doorMiddle, 0.025), ...upright(doorMiddle, 0.3, 0.985)],
    [...under(doorMiddle, 0.025, doorRear, 0.045), ...upright(doorRear, 0.3, 1.02)],
    rounded([[-1.66, 0.6], [-1.98, 0.618, 0.25], [-2.13, 0.70, 0.12], [-2.165, 0.82]], FLOWING),
    rounded([[1.66, 0.6], [1.88, 0.618, 0.12], [1.955, 0.75]], FLOWING),
  ],
  top: [
    [ // out of the corner of the cowl and along the bonnet to the headlamp
      ...rounded([[0.682, 0.829], [0.741, 0.862, 0.04], [bonnetEdge(0.95), 0.95]], OPEN),
      ...evenly(1.0, 2.17, 15).map((z) => [bonnetEdge(z), z]),
    ],
    [ // below the rear window and back along the side of the lid
      ...evenly(-0.1, 0.42, 9).map((x) => [x, rearFoot(Math.abs(x)) - 0.05]),
      ...rounded([[0.45, rearFoot(0.45) - 0.05], [lidSide(-1.862), -1.862, 0.09], [lidSide(EDGE), EDGE]], FLOWING),
    ],
  ],
  tail: [ // the boot lid, which carries the inner part of the lamps
    rounded([...overEdge, [overEdge.at(-1)[0], 1.0, 0.06], [LID, 0.925]], FLOWING),
    rounded([[LID, 0.812], [0.578, 0.703, 0.045], [-0.2, 0.7]], OPEN),
  ],
};
/** The fuel flap, on the left only. */
export const FLAP = rounded([
  [-1.535, 0.735, 0.03], [-1.535, 0.865, 0.03], [-1.69, 0.868, 0.03], [-1.69, 0.738, 0.03],
], { step: 0.3 });
/** The dark lower edge that runs right round the car: height above the road. */
export const cladding = curve([[-2.3, 0.285], [-1.9, 0.236], [-1.4, 0.211], [0, 0.205], [2.0, 0.21], [2.4, 0.235]]);

// ---------------------------------------------------------------- behind
/** The tail lamps are one band across the car that widens at both ends and tapers off along the sides. */
const bandTop = curve([[-0.3, 0.931], [0, 0.931], [0.5, 0.933], [0.95, 0.934], [1.12, 0.926], [1.31, 0.910]]);
export const tailLamp = outline([
  ...evenly(-0.3, 1.31, 24).map((w) => [w, bandTop(w)]),
  ...rounded([
    [1.31, 0.910], [1.24, 0.872], [1.1, 0.826, 0.04], [0.62, 0.808, 0.04], [0.47, 0.881, 0.06], [0.4, 0.883], [-0.3, 0.883],
  ], OPEN),
]);
/** What is lit inside it: a line along the top from end to end, and three blocks under that at each end. */
export const tailLine = (w, y) => bandTop(w) - 0.023 - y; // negative inside
export const tailBlocks = { reverselight: [0.508, 0.600], brakelight: [0.612, 0.925], indicator: [0.937, 1.165] };
export const blockTop = (w, y) => y - bandTop(w) + 0.032;
export const plateRecess = outline(both(rounded([[0, 0.8735], [0.2, 0.8735, 0.03], [0.185, 0.7135, 0.03], [0, 0.7135]], OPEN)));
/** Upper edge of the dark part below the bumper. */
export const diffuser = curve([
  [-0.3, 0.392], [0, 0.392], [0.48, 0.392], [0.62, 0.372], [0.76, 0.318], [0.9, 0.283], [1.1, 0.256], [1.3, 0.243],
]);
/** Red reflectors low down in the corners of the bumper. */
export const catEyes = outline([[0.72, 0.484], [0.90, 0.484], [0.915, 0.502], [0.72, 0.502]]);
/** Third brake lamp, at the top of the rear window, seen from above. */
export const highLamp = outline([[-0.17, -1.081], [-0.17, -1.098], [0.17, -1.098], [0.17, -1.081]]);

// ---------------------------------------------------------------- in front
const browTop = curve([[0.44, 0.703], [0.7, 0.742], [0.95, 0.768], [1.18, 0.783]]);
export const headlamp = outline([
  ...evenly(0.455, 1.18, 14).map((w) => [w, browTop(w)]),
  ...rounded([[1.18, 0.783], [1.05, 0.736], [0.9, 0.700], [0.62, 0.668, 0.05], [0.44, 0.664]], OPEN),
]);
/** Daytime light along its upper edge, two main lights, and the indicator at the outer end. */
export const browLine = (w, y) => browTop(w) - 0.019 - y; // negative inside
export const mainLights = [0.575, 0.70].map((w) => {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [w + a * 0.036, b * 0.02]);
  return outline(rounded(corners.map(([u, v]) => [u, browTop(u) - 0.044 + v * (0.54 + 0.8 * u), 0.008]), { step: 0.5 }));
});
export const headBlocks = { indicator: [0.835, 1.06] };
export const underBrow = (w, y) => y - browTop(w) + 0.026;
export const upperGrille = outline([[-0.3, 0.703], [0.3, 0.701], [0.449, 0.703], [0.44, 0.664], [0.3, 0.662], [-0.3, 0.662]]);
export const lowerGrille = outline(both(rounded([[0, 0.585], [0.44, 0.585, 0.05], [0.585, 0.315, 0.05], [0, 0.3]], OPEN)));
/** Heights at which the bars of the lower grille begin and end. */
export const grilleBars = [0.345, 0.36, 0.385, 0.40, 0.425, 0.44, 0.465, 0.48, 0.505, 0.52, 0.545, 0.56];
export const intake = outline(rounded([[0.72, 0.53, 0.02], [0.80, 0.54, 0.02], [0.84, 0.335, 0.02], [0.70, 0.32, 0.02]]));
