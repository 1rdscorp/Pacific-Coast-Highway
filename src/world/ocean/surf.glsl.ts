/**
 * Shader code for the waves that the coast shapes: swell that slows down over the shallows and turns towards the shore, rises, breaks and runs out.
 *
 * A crest is where `beat`, the number of crests that have come by, is a whole number. swellPaths.ts knows how much later it gets to a place near the shore than
 * over deep water, and surf.bin how likely it breaks there. All else follows from the time that has gone by since the last crest.
 */
import { ON_MAP_GLSL } from './mapEnds';
import { floorDepth } from './swellPaths';
import { PERIOD, ROUND, RUN_UP, SETS, SURF, WHITE } from './seaSettings';

/** Surf along shores that surf.bin does not know: metres from the mainland up to which it is all there and where it ends, and how likely waves break there. */
const UNKNOWN = [14, 30, 0.7] as const;
/** The open sea is so far from the mainland that nothing of it shows any more, metres. */
export const OPEN = 2000;

const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);

export const SURF_GLSL = /* glsl */ `
${ON_MAP_GLSL}
uniform sampler2D coastMap;  // metres from the mainland; how much later than over deep water a crest gets here, in crests
uniform vec4 coastFrame, coastEnds;
uniform sampler2D surfMap;   // see src/map/surf.ts
uniform vec4 surfFrame, surfEnds;
uniform sampler2D patterns;  // see foamTexture.ts
uniform vec4 swell;          // crests per metre to the east and to the south, how many have come by at the origin, height of the sea compared with an ordinary day

/**
 * Where to read the patterns: turned, and repeating every 1024 / length(turn) metres. Both numbers of a turn must be whole: the origin of local positions jumps
 * by 1024 m at a time, which then moves the pattern by whole repeats only.
 */
vec2 onPattern(vec2 p, vec2 turn) { return vec2(dot(p, turn), dot(p, vec2(-turn.y, turn.x))) / 1024.0; }

/** Depth of the sea at a distance from the mainland, as in swellPaths.ts. */
float floorDepth(float away) { return away > 0.0 ? ${f(floorDepth(0))} + away * (0.055 + 0.00012 * away) : ${f(floorDepth(0))} + 0.06 * away; }

/** Distances from the mainland between which the swell of the open sea hands over to surfAt(). */
#ifdef SEA_SIMPLE
  const vec2 SURF_FROM = vec2(${SURF.near.map(f).join(', ')});
#else
  const vec2 SURF_FROM = vec2(${SURF.from.map(f).join(', ')});
#endif

/** What coastMap says about a place. Beyond it lies the open sea. */
vec2 coastAt(vec2 p, float lod) { return mix(vec2(${f(OPEN)}, 0.0), textureLod(coastMap, (p + coastFrame.xy) * coastFrame.zw, lod).rg, onMap(p, coastEnds)); }
/** What surfMap says: metres to the water line, how likely waves break, how milky the water is, and how open the place. \`known\` is 1 on the map, and 0 beyond it. */
vec4 surfMapAt(vec2 p, float lod, float known) {
  vec4 v = textureLod(surfMap, (p + surfFrame.xy) * surfFrame.zw, lod);
  return mix(vec4(31.5, 0.0, 0.0, 1.0), vec4(v.r * 63.75 - 32.0, v.gba), known);
}

struct Shore {
  float away;   // metres from the mainland
  float delay;  // of the crests
  float line;   // metres from the water line of rocks and land, 31.5 at most
  float breaks; // how likely a wave breaks here
  float milk;   // how much of the water is stirred up on an ordinary day
  float open;   // share of the swell that gets here
  float depth;
};
Shore shoreAt(vec2 p, float lod) {
  Shore s;
  vec2 coast = coastAt(p, lod);
  float known = onMap(p, surfEnds);
  vec4 surf = surfMapAt(p, lod, known);
  s.away = coast.x;
  s.delay = coast.y;
  s.line = surf.x;
  s.breaks = surf.y;
  s.milk = surf.z;
  s.open = surf.w;
  // far from the road the map of the surf knows nothing of the shore: there a narrow belt of it has to do, which is all that one sees from afar
  float unknown = max(1.0 - known, step(31.0, s.line)) * (1.0 - smoothstep(${f(UNKNOWN[0])}, ${f(UNKNOWN[1])}, s.away));
  s.line = mix(s.line, s.away, unknown);
  s.breaks = max(s.breaks, ${f(UNKNOWN[2])} * unknown);
  // the sea floor falls with the distance to the mainland; rocks stand on it with steep sides
  s.depth = max(min(floorDepth(s.away), 0.2 + 0.9 * s.line), 0.05);
  return s;
}

/**
 * How much the waves of a place are those that the coast shapes, 0 to 1: near the mainland, and round every rock out at sea. The rest is the swell of the open
 * sea.
 */
float coastal(Shore s) { return 1.0 - min(smoothstep(SURF_FROM.y, SURF_FROM.x, s.away), smoothstep(8.0, 30.0, s.line)); }

/** How big a crest is where it passes a place, 0 to 1: no two are alike, nor is one along its whole length, and every sixth or so is a large one. */
float crestSize(vec2 p, float number) {
  number = mod(number, ${f(ROUND)});
  float own = textureLod(patterns, onPattern(p, vec2(4.0, -1.0)) + vec2(0.317, 0.713) * number, 4.0).a;
  return clamp(0.5 + 1.5 * (own - 0.5) + 0.25 * sin(${f((2 * Math.PI) / SETS)} * number), 0.0, 1.0);
}

/** Water that runs up a beach and drains away again, 0 to 1. */
float runUp(float phase) {
  return phase < 0.24 ? sin(6.545 * phase) : 0.5 + 0.5 * cos(3.1415927 * min((phase - 0.24) / 0.66, 1.0));
}

struct Surf {
  float beat;    // crests that have come by
  float phase;   // the fraction of that: share of the time between two crests since the last one
  float height;  // of the water, metres
  float change;  // of the height with the beat
  float white;   // tumbling water right now, 0 to 1
  float lace;    // share of the water that the foam of the last wave still covers, going by the clock alone
  float sway;    // how far the last wave has carried the water along, metres
};

/** \`soft\`: size of the pixel, in crests. */
Surf surfAt(vec2 p, Shore s, float soft) {
  float rough = smoothstep(0.1, 0.6, s.breaks); // the front of white water is ragged, that of a wave that has not broken is smooth
  float ragged = textureLod(patterns, onPattern(p, vec2(15.0, 6.0)), mix(4.0, 1.0, rough)).a - 0.5;
  float bent = textureLod(patterns, onPattern(p, vec2(2.0, 1.0)), 4.0).g - 0.5;
  Surf w;
  w.beat = swell.z - dot(swell.xy, p) - s.delay + 0.9 * bent + mix(0.03, 0.07, rough) * ragged;
  float number = floor(w.beat);
  w.phase = w.beat - number;
  vec2 size = vec2(crestSize(p, number), crestSize(p, number + 1.0)); // of the last crest and of the next

  // waves grow over the shallows until they are nearly as high as the water is deep
  float grown = clamp(sqrt(sqrt(8.0 / s.depth)), 1.0, 1.35);
  vec2 tall = min(${f(SURF.height)} * swell.w * grown * (0.3 + 0.7 * s.open) * (0.35 + 1.15 * size), vec2(0.62 * s.depth + 0.3));
  tall *= coastal(s);
  vec2 broken = smoothstep(vec2(-0.02), vec2(0.2), s.breaks + size - 1.0 + 0.12 * (swell.w - 1.0));

  // round out at sea; near the shore steep in front and drawn out behind; with a flat top once it has broken
  vec2 strain = smoothstep(vec2(0.1), vec2(0.6), tall / s.depth);
  vec2 steep = max(strain, broken);
  float front = max(mix(mix(0.5, 0.21, strain.y), 0.075, broken.y), soft); // share of the time in which the water rises
  bool rising = w.phase > 1.0 - front;
  float perPhase = 0.5 / (rising ? front : 1.0 - front);
  float turn = rising ? 0.5 + (w.phase - 1.0 + front) * perPhase : w.phase * perPhase; // half of it down, half of it up
  float up = max(0.5 + 0.5 * cos(6.2831853 * turn), 0.0); // some cards round a cosine to a hair below -1
  float sharp = rising ? mix(1.0, 2.4, steep.y) - 1.2 * broken.y : mix(1.0, 2.4, steep.x) - 1.2 * broken.x;
  float shape = pow(up, sharp);
  float high = rising ? tall.y : tall.x;
  w.height = high * shape - 0.36 * mix(tall.x, tall.y, w.phase);
  w.change = -high * sharp * shape / max(up, 0.02) * 3.1415927 * sin(6.2831853 * turn) * perPhase;
  w.sway = min(0.5 * tall.x * sqrt(9.81 / max(s.depth, 0.8)) * ${f(PERIOD / (2 * Math.PI))}, 4.0) * sin(6.2831853 * w.phase);

  // white water covers the front and tumbles on behind it
  float behind = w.phase * ${f(PERIOD)}, ahead = (w.phase - 1.0) * ${f(PERIOD)}; // seconds
  float tumbles = ${f(WHITE.tumbles)} * (0.35 + 0.65 * broken.x) * (1.0 + 1.1 * ragged);
  float blur = soft * ${f(PERIOD)};
  float trail = broken.x * (1.0 - smoothstep(0.35 * tumbles - blur, tumbles + blur, behind));
  float lead = broken.y * smoothstep(-0.8 * front * ${f(PERIOD)} - blur, -0.35 * front * ${f(PERIOD)}, ahead);
  // and just before it breaks, its top turns white here and there
  vec2 feather = steep * (1.0 - broken) * smoothstep(vec2(0.45), vec2(0.8), steep) * smoothstep(-0.1, 0.25, ragged);
  float top = 1.0 - smoothstep(0.0, 0.5 + blur, abs(behind < 1.0 ? behind : ahead + 0.1));
  w.white = max(max(trail, lead), 0.75 * top * (behind < 1.0 ? feather.x : feather.y));
  w.lace = broken.x * exp(behind / ${f(-WHITE.lace)});

  // at the very edge the wave runs out: the water level rises and falls, and the shape of the beach does the rest
  float edge = 1.0 - smoothstep(1.0, 11.0, s.line);
  float runs = ${f(RUN_UP)} * swell.w * (0.3 + 0.7 * s.open) * (0.3 + 0.7 * size.x);
  w.height = mix(w.height, mix(-0.25, runs, runUp(w.phase)), edge);
  w.change *= 1.0 - edge;
  return w;
}

/** How the beat grows from place to place: crests per metre to the east and to the south, against the way that they run. */
vec2 beatSlope(vec2 p, Shore s) {
  vec2 cell = 1.0 / (coastFrame.zw * vec2(textureSize(coastMap, 0)));
  #ifdef SEA_SIMPLE
    vec2 more = vec2(coastAt(p + vec2(cell.x, 0.0), 0.0).y, coastAt(p + vec2(0.0, cell.y), 0.0).y) - s.delay;
  #else
    vec2 more = 0.5 * vec2(coastAt(p + vec2(cell.x, 0.0), 0.0).y - coastAt(p - vec2(cell.x, 0.0), 0.0).y, coastAt(p + vec2(0.0, cell.y), 0.0).y - coastAt(p - vec2(0.0, cell.y), 0.0).y);
  #endif
  return -swell.xy - more / cell;
}`;
