/**
 * What a wet road mirrors (GLSL): hills, rails, cars and signs that are on the page anyway, and the sky with its clouds. For every wet pixel it follows the mirrored
 * line of sight across the picture that has been painted so far, until it meets something. A film of water on stones is no clean mirror: what stands on the road is
 * drawn out in it, straight up and down, the more so the further it is above the road.
 *
 * The places at which it looks are spread evenly over each block of 2 x 2 pixels, and every pixel gets the average of its block. Graphics cards work on such blocks, so
 * the difference between neighbours is known to all four, and that makes four times as many looks for nothing. Where these are far apart on the page, each of them is the average of
 * all that lies between it and the next one (SqueezedPage.ts).
 */
import { HELD_BACK_GLSL } from '../../render/heldBack';
import { HAZE_GLSL } from '../atmosphere/haze';
import { SKY_GLSL } from '../atmosphere/SkyMap';
import { LAMP_GLSL } from '../light/lampShader';
import { THROW_BACK_GLSL } from '../light/throwBack';
import { STONES_GLSL } from './asphaltShader';
import { ROAD_SHARED, ROAD_VERTEX, ROAD_VERTEX_HEAD } from './roadShader';
import { BRIGHTEST, SQUEEZED } from './SqueezedPage';
import { WATER_GLSL } from './waterShader';

/** A line of sight is followed for so many metres. Further away nothing stands out against the sky any more. */
const REACH = 250;
/** Beyond the page the world goes on as it is at its rim, over this share of its width and of its height. Further up there is only the sky. */
const BEYOND = { aside: 0.25, above: 0.3 };
/** The further above the page, the further to both sides the looks spread: by so many widths of the page for each of its heights. Otherwise a mirrored hillside would end in an upright edge. */
const FANS = 1.5;
/** Where it is so many pixels of the page from one look to the next, each look begins to be an average of what lies around it, and is nothing else from the second number on. */
const APART = [1, 6] as const;
/** Something that is so many times as far away as it should be, and so many metres more, is not what has been met. */
const PAST = { times: 1.25, metres: 2 };
/** From the lowest to the highest look, 0 being the way of a mirror and 1 how far the film draws things out: of its facets, those that lean towards the eye are seen more. */
const LOOKS = { from: -0.7, to: 1.7 };
/** What is lower than this, metres, lies beside the road and is not mirrored. */
const LOWEST = 0.1;
/** How strongly the stones under a film bend what is mirrored. */
const RELIEF = 0.05;
/** Share of light that the wet asphalt around a puddle throws back. */
const WET_ASPHALT = 0.045;
/** Rings of drops: metres from one ring to the next, and how steep they are. */
const RINGS = { wave: 0.034, steep: 0.16 };

/** Step by step what three.js does for the road itself. Written in any other way the depth differs in its last digits, and the road shows through in stripes. */
export const mirrorVertex = /* glsl */ `
#include <common>
${ROAD_VERTEX_HEAD}
varying vec3 vNormal;
varying vec3 vRay; // from the eye
void main() {
  vec3 transformed = vec3(position);
  ${ROAD_VERTEX}
  vNormal = normalMatrix * normal;
  vRay = inScene - cameraPosition;
  vec4 mvPosition = vec4(transformed, 1.0);
  mvPosition = modelViewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;
}`;

/** \`steps\` along each line of sight, and so many \`looks\` at what is drawn out. */
export const mirrorFragment = (steps: number, looks: number): string => /* glsl */ `
#include <common>
varying vec3 vNormal;
varying vec3 vRay;
${ROAD_SHARED}
${WATER_GLSL}
${STONES_GLSL}
${SKY_GLSL}
${HAZE_GLSL}
${LAMP_GLSL}
${THROW_BACK_GLSL}
uniform sampler2D landColour;
uniform sampler2D landDepth;
uniform sampler2D squeezed; // SqueezedPage.ts
uniform float landKnown; // 0 when there is no picture of the land to look at
uniform mat4 projectionMatrix;

#ifdef USE_REVERSED_DEPTH_BUFFER // nearer is larger then, and it is a straight ramp on the page
  float ahead(float depth) { return projectionMatrix[3][2] / max(depth + projectionMatrix[2][2], 1e-7); }
  vec3 onPage(vec4 clip) { vec3 p = clip.xyz / clip.w; return vec3(0.5 * p.xy + 0.5, p.z); }
  #define COVERS(solid, ray) ((solid) > (ray) + skin)
  #define IS_SKY(solid) ((solid) <= 0.0)
#else
  float ahead(float depth) { return projectionMatrix[3][2] / min(depth * 2.0 - 1.0 + projectionMatrix[2][2], -1e-7); }
  vec3 onPage(vec4 clip) { return 0.5 * clip.xyz / clip.w + 0.5; }
  #define COVERS(solid, ray) ((solid) < (ray) - skin)
  #define IS_SKY(solid) ((solid) >= 1.0)
#endif
${HELD_BACK_GLSL}
#define NOWHERE 400.0 // metres to something that is not there
// The nearest place that is on the page.
vec2 onIt(vec2 p) { return clamp(p, 0.003, 0.997); }
// Share of a straight way through the world, from the share of it on the page. It begins so many metres ahead of the eye, and ends so many.
float inWorld(float share, float begins, float ends) { return share * begins / mix(ends, begins, share); }

// Rings where drops have hit standing water: how much they tilt it along x and y.
vec2 rings() {
  vec2 sum = vec2(0.0);
  float seen = 1.0 - smoothstep(0.015, 0.06, pixel.y);
  if (seen <= 0.0 || wetNow.z <= 0.0) return sum;
  for (int k = 0; k < 3; k++) {
    float size = k == 0 ? 0.25 : 0.5;
    vec2 p = at / size + float(k) * vec2(0.37, 0.71);
    vec2 cell = floor(p);
    float name = mod(cell.y, 512.0) * 61.0 + cell.x + 40000.0 * float(k + 1);
    float beat = wetNow.w * 1.3 + random4(name).x;
    vec4 drop = random4(name + 97.0 * mod(floor(beat), 211.0));
    if (drop.z > 1.4 * wetNow.z) continue;
    float age = fract(beat);
    vec2 away = (fract(p) - 0.25 - 0.5 * drop.xy) * size;
    float far = length(away), front = far - 0.5 * size * age;
    sum += away / max(far, 1e-3) * sin(front * ${(2 * Math.PI / RINGS.wave).toFixed(1)}) * exp(-pow2(front / 0.022)) * (1.0 - age);
  }
  return sum * ${RINGS.steep.toFixed(2)} * seen;
}

// What is seen from a place in this direction, if that meets something 'far' metres on: its light, times how well that is known, and how well. The next look is 'fan' radians higher.
// Beside the page it goes on as it is at its rim, and beside a pillar of the windshield as it is there. Above the page the sky takes over, and where a hillside reaches up to its edge that
// goes on for a while. 'aside' is a number from -0.5 to 0.5 that is another one for each look.
vec4 seenAt(vec3 place, vec3 dir, float far, float least, float fan, float aside) {
  vec4 clip;
  vec2 there, p;
  float solid;
  for (int k = 0; k < 2; k++) {
    clip = projectionMatrix * viewMatrix * vec4(place + dir * far, 1.0);
    if (clip.w < 0.1) return vec4(0.0);
    there = onPage(clip).xy;
    p = onIt(vec2(there.x + aside * ${FANS.toFixed(1)} * clamp(there.y - 1.0, 0.0, 0.2), there.y));
    solid = textureLod(landDepth, p, 0.0).r;
    if (far == NOWHERE || ahead(solid) < ${PAST.times.toFixed(2)} * clip.w + ${PAST.metres.toFixed(1)}) break;
    far = NOWHERE; // what is seen there is much further away: this look goes over the top of what the others have met
  }
  float known = IS_SKY(solid) ? 1.0 - smoothstep(0.8, 1.0, there.y) : 1.0 - smoothstep(1.0, ${(1 + BEYOND.above).toFixed(2)}, there.y);
  if (known <= 0.0) return vec4(0.0);
  float apart = 0.5 * far * fan * projectionMatrix[1][1] * float(textureSize(landColour, 0).y) / clip.w; // pixels
  float average = smoothstep(${APART[0].toFixed(1)}, ${APART[1].toFixed(1)}, apart);
  vec4 light = vec4(0.0);
  if (average > 0.0) light = average * textureLod(squeezed, p, max(0.0, log2(apart * ${(0.5 / SQUEEZED.high).toFixed(4)})));
  if (average < 1.0) {
    float nearest = min(0.5 * clip.w, least), clear = 1.0;
    if (ahead(solid) < nearest) {
      p.x += 0.4 * (0.5 - p.x);
      clear = 0.999 * step(nearest, ahead(textureLod(landDepth, p, 0.0).r));
    }
    light += (1.0 - average) * clear * vec4(heldBack(textureLod(landColour, p, 0.0).rgb, ${BRIGHTEST.toFixed(1)}), 1.0);
  }
  return light * known;
}

// Average over the block of 2 x 2 pixels that this one belongs to. 'corner' is 0 or 1 to the right and up. Some cards take differences along one row and one column of
// the block only, for all four pixels: which ones that are is found out first, and the pixel that is in neither stays out.
vec4 ofBlock(vec4 v, vec2 corner) {
  vec2 other = 1.0 - 2.0 * corner; // which way the neighbours are
  float probe = corner.x * corner.y;
  vec2 good = 1.0 - abs(vec2(dFdx(probe), dFdy(probe)) - corner.yx);
  vec4 row = (v + 0.5 * other.x * dFdx(v)) * good.x, column = (v + 0.5 * other.y * dFdy(v)) * good.y;
  // with that of the neighbour, which is the own value and the difference
  row = 2.0 * row + other.y * dFdy(row);
  column = 2.0 * column + other.x * dFdx(column);
  vec2 count = 2.0 * good + other.yx * vec2(dFdy(good.x), dFdx(good.y));
  return 0.5 * (row / max(count.x, 1.0) + column / max(count.y, 1.0));
}

// The light that comes back from the wet road along the line of sight: its colour, and what share of it the eye gets. 'skin' is how much the depth of the road changes from
// one pixel to the next.
vec4 mirrored(float far, vec2 corner, float skin, float streak) {
  float reach = mirrorReach(far);
  if (reach <= 0.0) return vec4(0.0);
  float deck = onDeck(), inside = insideEdge();
  vec2 worn = traffic();
  vec3 stones = mix(stoneBumps(stonesTurned()), vec3(0.5, 0.5, 0.6), deck);
  Water w = waterHere(worn, stones.b, inside, deck);
  float share = waterShare(w, max(deck, clamp(0.5 + inside / max(pixel.x, 0.012), 0.0, 1.0)));
  if (share < 0.004) return vec4(0.0);

  vec3 up = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
  vec3 right = vec3(-vAlong.y, 0.0, vAlong.x);
  right = normalize(right - up * dot(up, right));
  vec2 tilt = (stones.rg * 2.0 - 1.0) * ${RELIEF.toFixed(2)} * (1.0 - w.pool);
  if (w.pool > 0.2) tilt += rings() * w.pool;
  vec3 look = vRay / far;
  float facing = max(dot(up, -look), 0.01);
  vec3 dir = reflect(look, normalize(up + right * tilt.x + cross(up, right) * tilt.y));
  dir = normalize(dir + up * max(0.0, 0.6 * facing - dot(dir, up))); // a ripple that would send it into the road is hidden behind another one

  // ---------------------------------------------------- does it meet anything that stands on the road or beside it?
  float rough = waterRough(w, worn, streak);
  float spread = 2.0 * rough * rough;
  float climbs = dot(dir, up), drop = min(${(-LOOKS.from).toFixed(1)} * spread, climbs - 0.4 * facing); // for every metre on, and how much less that is for the lowest look
  vec3 place = cameraPosition + vRay;
  float way = NOWHERE, low = NOWHERE; // metres to what is in the way of the mirror, and in that of the lowest look
  float least = 1e9; // what is nearer than this to the eye, or than half the way to that place, stands in front of it: the frame of the windshield, a bush
  // the places where it looks differ from pixel to pixel, or one would see steps. From frame to frame they stay the same, or the mirrored lamps would flicker
  float inBlock = 0.25 * (corner.x + 2.0 * corner.y);
  vec2 block = floor(0.5 * gl_FragCoord.xy);
  float grain = inBlock + 0.25 * random4(block.x + 2048.0 * mod(block.y, 1024.0)).x;
  if (landKnown > 0.5) {
    vec4 a = projectionMatrix * viewMatrix * vec4(place, 1.0);
    float length = ${REACH.toFixed(1)};
    vec4 b = projectionMatrix * viewMatrix * vec4(place + dir * length, 1.0);
    if (b.w < 0.1) { // no further than right in front of the eye
      float share = (a.w - 0.1) / (a.w - b.w);
      b = mix(a, b, share);
      length *= share;
    }
    least = 0.4 * max(a.w, b.w);
    vec3 from = onPage(a), to = onPage(b) - from;
    const vec2 beyond = vec2(${BEYOND.aside.toFixed(2)}, ${BEYOND.above.toFixed(2)});
    vec2 room = mix(-beyond - from.xy, 1.0 + beyond - from.xy, step(0.0, to.xy)) / (to.xy + mix(vec2(-1e-6), vec2(1e-6), step(0.0, to.xy)));
    float shown = clamp(min(room.x, room.y), 0.0, 1.0); // share of it that is on the page or close by
    to *= shown;
    skin *= 1.5; // the depth picture is made of steps, one per pixel, and without so much of a skin the road would mirror itself
    vec2 below = (projectionMatrix * viewMatrix * vec4(up, 0.0)).xy * (0.5 * drop); // on the page, from the lowest look up to the way of the mirror: for every metre on, one metre ahead of the eye
    float before = 0.0; // how far along the way the last step was
    for (int k = 0; k < ${steps}; k++) {
      float t = (float(k) + grain) / ${steps.toFixed(1)};
      t *= t; // finer near the foot of things
      vec3 p = from + to * t;
      float on = length * inWorld(t * shown, a.w, b.w);
      // the way of the mirror first, and as long as nothing has been in that of the lowest look, that one too
      for (int which = 0; which < (low == NOWHERE ? 2 : 1); which++) {
        vec2 down = which == 0 ? vec2(0.0) : below;
        if (on * (which == 0 ? climbs : climbs - drop) < ${LOWEST.toFixed(2)} || !COVERS(textureLod(landDepth, onIt(p.xy - down * (on / ahead(p.z))), 0.0).r, p.z)) continue;
        float near = before, high = t, solid = 0.0;
        for (int j = 0; j < 5; j++) {
          float middle = j < 4 ? 0.5 * (near + high) : high; // the last one is only another look at what has been found
          vec3 q = from + to * middle;
          solid = textureLod(landDepth, onIt(q.xy - down * (length * inWorld(middle * shown, a.w, b.w) / ahead(q.z))), 0.0).r;
          if (COVERS(solid, q.z)) high = middle; else near = middle;
        }
        float there = ahead(from.z + to.z * high);
        // or it does not meet that but passes far behind it, as behind the frame of the windshield or a bush
        if (there - ahead(solid) > 1.0 + 0.1 * there + 1.5 * (there - ahead(from.z + to.z * near))) continue;
        low = min(low, max(0.05, length * inWorld(high * shown, a.w, b.w)));
        if (which == 0) way = low;
      }
      if (way != NOWHERE) {
        least = 1e9;
        break;
      }
      before = t;
    }
  }

  // ---------------------------------------------------- the light from there, drawn out up and down
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int k = 0; k < ${looks}; k++) {
    float n = 4.0 * (float(k) + inBlock); // its number among all looks of the block
    float x = mix(${LOOKS.from.toFixed(1)}, ${LOOKS.to.toFixed(1)}, (n + 0.5) / ${(4 * looks).toFixed(1)});
    float weight = exp(-0.5 * pow2(x - 0.3)) * (1.0 - pow2((x - ${((LOOKS.from + LOOKS.to) / 2).toFixed(2)}) * ${(2 / (LOOKS.to - LOOKS.from)).toFixed(4)})); // nothing at both ends, where a streak has to fade
    all += weight;
    if (landKnown < 0.5) continue;
    vec3 to = normalize(dir + up * max(spread * x, -drop));
    sum += weight * seenAt(place, to, x < 0.0 ? low : way, least, spread * ${((LOOKS.to - LOOKS.from) / looks).toFixed(4)}, fract(0.618034 * n) - 0.5);
  }
  vec3 sky = heldBack(skyColour(normalize(dir + up * 0.5 * spread)), ${BRIGHTEST.toFixed(1)});
  vec3 there = mix(sky, sum.rgb / max(sum.a, 1e-4), min(1.0, 1.5 * sum.a / all));
  if (w.pool > 0.0 && lampCounts.x > 0.0) {
    vec3 from;
    vec3 lit = lampLight(place, from);
    lit *= ${(WET_ASPHALT / Math.PI).toFixed(4)} * roughGround(max(dot(up, from), 0.0), facing, -dot(from, look), 1.0);
    there *= mix(1.0, lampOutshines(there, lit), w.pool);
  }

  return vec4(there, mirrorShare(rough, facing) * share * reach);
}

void main() {
  // the air in front of the road is in the picture already, and so is what it takes away from the light of the road itself
  Air air = airTo(vRay);
  roadSetup();
  vec2 corner = step(0.5, fract(0.5 * floor(gl_FragCoord.xy)));
  // differences between neighbours are only known where all four pixels of a block take the same way through the program
  float skin = abs(dFdx(gl_FragCoord.z)) + abs(dFdy(gl_FragCoord.z)), streak = streaks();
  vec4 light = airHides(air) ? vec4(0.0) : mirrored(length(vRay), corner, skin, streak);
  vec4 even = ofBlock(vec4(light.rgb, 1.0) * step(1e-6, light.a), corner);
  if (light.a <= 0.0) discard;
  gl_FragColor = vec4(max(even.rgb / max(even.a, 0.2), 0.0) * air.behind * air.clear * (air.bank.a * light.a), 1.0);
}`;
