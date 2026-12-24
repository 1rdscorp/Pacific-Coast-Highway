/**
 * Fragment shader for the ground on Medium and High.
 *
 * colour = aerial photo x (scan / scan average), so the true colours of the coast stay and only the
 * missing fine structure is added. Rock is projected from the side on steep faces, everything else from
 * above. All patterns use whole-number lattices (see groundLook.ts), so they survive an origin shift.
 */
import { LOOK, SCAN_NAMES, SCANS } from './groundLook';
import { num, ramp, repeats, table, vec3 } from './glsl';
import { GROUND_RULES, LAYER } from './groundRules';
import { NOISE_SLOPE } from './noise';

const { photo, photoRelief, fade, lumps, tufts, rockClose, rockPatches, rockVariety, ownColour } = LOOK;
const scans = SCAN_NAMES.map((n) => SCANS[n]);
const ROCK = LAYER.rock;

export const FULL_GROUND = /* glsl */ `
${GROUND_RULES}
uniform highp sampler2DArray uScanColor;
uniform highp sampler2DArray uScanNormal;
uniform sampler2D uNoise;

${table('vec3', 'MEAN', scans.map((s) => vec3(s.mean)))}
${table('float', 'CONTRAST', scans.map((s) => num(s.contrast)))}
${table('float', 'BUMPS', scans.map((s) => num(s.bumps)))}
${table('float', 'HUES', scans.map((s) => num(s.hues)))}
${table('mat2', 'NEAR_TILE', scans.map((s) => repeats(s.tile, s.turn)))}
${table('mat2', 'FAR_TILE', scans.map((s) => repeats(s.farTile, s.turn + 50)))}

/** What the scans say about one spot: colour relative to their average, sideways push on the normal, roughness. */
struct Look { vec3 tint; vec3 bump; float rough; };

/** One look at one scan. q is a position in metres on a plane; bumps come back along the axes of that plane. */
void readScan(int k, mat2 m, vec2 q, vec2 qx, vec2 qy, out vec3 tint, out vec2 bump, out float rough) {
  vec3 at = vec3(m * q, float(k));
  vec2 gx = m * qx, gy = m * qy;
  tint = textureGrad(uScanColor, at, gx, gy).rgb / MEAN[k];
  tint = mix(vec3(dot(tint, vec3(1.0 / 3.0))), tint, HUES[k]);
  tint = max(vec3(0.1), 1.0 + (tint - 1.0) * CONTRAST[k]);
  vec3 n = textureGrad(uScanNormal, at, gx, gy).rgb;
  bump = (n.xy * 2.0 - 1.0) * m / length(m[0]) * BUMPS[k];
  rough = mix(${num(LOOK.roughness[0])}, ${num(LOOK.roughness[1])}, n.b);
}

/** Loose ground, seen from above. Close up at true size, further away as a larger copy. */
void addGround(int k, float share, float far, vec2 q, vec2 qx, vec2 qy, inout Look sum) {
  if (share < 0.02) return;
  vec3 tint; vec2 bump; float rough;
  if (far < 0.99) {
    readScan(k, NEAR_TILE[k], q, qx, qy, tint, bump, rough);
    float w = share * (1.0 - far);
    sum.tint += tint * w; sum.bump += vec3(bump.x, 0.0, bump.y) * w; sum.rough += rough * w;
  }
  if (far > 0.01) {
    readScan(k, FAR_TILE[k], q, qx, qy, tint, bump, rough);
    float w = share * far;
    sum.tint += tint * w; sum.bump += vec3(bump.x, 0.0, bump.y) * w; sum.rough += rough * w;
  }
}

/**
 * Rock on one plane. Each patch of the cliff shows its own random part of the image; close to the camera
 * a smaller copy adds finer cracks.
 */
void addRock(float share, float close, vec2 q, vec2 qx, vec2 qy, vec3 right, vec3 up, inout Look sum) {
  if (share < 0.03) return;
  float patches = textureLod(uNoise, ${repeats(rockPatches.tile, 0)} * q, 0.0).a * ${num(rockPatches.count)};
  float blend = smoothstep(0.35, 0.65, fract(patches));
  vec3 tint = vec3(0.0); vec2 bump = vec2(0.0); float rough = 0.0;
  vec3 tint2; vec2 bump2; float rough2;
  for (float side = 0.0; side < 2.0; side += 1.0) {
    float part = side > 0.5 ? blend : 1.0 - blend;
    if (part < 0.01) continue;
    vec2 shift = sin(vec2(37.0, 71.0) * (floor(patches) + side)) * ${num(SCANS.rock.tile)};
    readScan(${ROCK}, NEAR_TILE[${ROCK}], q + shift, qx, qy, tint2, bump2, rough2);
    tint += tint2 * part; bump += bump2 * part; rough += rough2 * part;
  }
  if (close > 0.01) {
    readScan(${ROCK}, ${repeats(rockClose.tile, rockClose.turn)}, q, qx, qy, tint2, bump2, rough2);
    tint *= mix(vec3(1.0), tint2, close); bump += bump2 * close;
  }
  sum.tint += tint * share; sum.bump += (right * bump.x + up * bump.y) * share; sum.rough += rough * share;
}

/** Rock seen along all three axes and blended by which way the ground faces. */
Look rockLook(vec3 up, float away, vec3 ax, vec3 ay) {
  Look sum = Look(vec3(0.0), vec3(0.0), 0.0);
  vec3 w = pow(abs(up), vec3(6.0));
  w = max(w / (w.x + w.y + w.z) - 0.03, 0.0);
  w /= w.x + w.y + w.z;
  float close = 1.0 - ${ramp(rockClose.gone)};
  const vec3 X = vec3(1.0, 0.0, 0.0), Y = vec3(0.0, 1.0, 0.0), Z = vec3(0.0, 0.0, 1.0);
  addRock(w.x, close, vGroundAt.zy, ax.zy, ay.zy, Z, Y, sum);
  addRock(w.y, close, vGroundAt.xz, ax.xz, ay.xz, X, Z, sum);
  addRock(w.z, close, vGroundAt.xy, ax.xy, ay.xy, X, Y, sum);
  return sum;
}

/** Bushes and cracks seen in the photo, turned into a push on the normal. */
vec3 reliefFromPhoto(vec2 at, vec2 dx, vec2 dy, float bright, float perMetre, float height) {
  float reach = max(1.0 / 512.0, 0.7 * max(length(dx), length(dy))); // one pixel of the photo or of the screen
  vec2 rise = vec2(
    dot(photoColor(at + vec2(reach, 0.0), dx, dy), LUMA),
    dot(photoColor(at + vec2(0.0, reach), dx, dy), LUMA)) - bright;
  vec2 lean = rise * (perMetre / reach) * height;
  lean /= 1.0 + length(lean);
  return -vec3(lean.x, 0.0, lean.y);
}

void shadeGround() {
  readInputs();
  vec3 up = normalize(vGroundUp);
  float away = distance(vGroundAt, uEye);
  vec3 ax = dFdx(vGroundAt), ay = dFdy(vGroundAt);
  vec2 q = vGroundAt.xz;
  vec2 photoAt = uPhotoArea.xy + vTile * uPhotoArea.z;
  vec2 photoX = dFdx(photoAt), photoY = dFdy(photoAt);
  mat2 lumpTile = ${repeats(lumps.tile, -35)};
  vec4 lump = texture2D(uNoise, lumpTile * q);
  vec4 patches = texture2D(uNoise, ${repeats(LOOK.patchTile, 20)} * q);

  // rock first: its light and dark decide where soil ends
  float rockFade = uDetail * (1.0 - ${ramp(fade.rock)});
  float rock = mappedRock(up);
  Look face = Look(vec3(1.0), vec3(0.0), 0.9);
  if (rock * rockFade > 0.01) {
    Look seen = rockLook(up, away, ax, ay);
    face.tint = mix(vec3(1.0), seen.tint, rockFade);
    face.bump = seen.bump * rockFade;
    face.rough = mix(face.rough, seen.rough, rockFade);
    rock = mix(rock, raggedRock(rock, dot(seen.tint, LUMA), lump.a), rockFade);
  }
  face.tint *= ${num(rockVariety.brightness)} * (1.0 + (patches.g - 0.5) * ${num(rockVariety.light)}) * mix(vec3(1.0), ${vec3(rockVariety.rust)}, smoothstep(0.5, 0.75, patches.a));
  float strip = gravelStrip(slopeOf(up), away, lump.a);
  Cover cover = coverHere(rock, strip, up, lump.a, lump.r, patches.ra);

  // then loose ground
  float groundFade = uDetail * (1.0 - ${ramp(fade.ground)});
  float looseShare = max(1.0 - cover.rock, 1e-3);
  Look loose = Look(vec3(1.0), vec3(0.0), 0.95);
  if (groundFade > 0.01 && looseShare > 0.02) {
    Look sum = Look(vec3(0.0), vec3(0.0), 0.0);
    float far = ${ramp(LOOK.toFarTile)};
    addGround(${LAYER.sand}, cover.sand / looseShare, far, q, ax.xz, ay.xz, sum);
    addGround(${LAYER.earth}, cover.earth / looseShare, far, q, ax.xz, ay.xz, sum);
    addGround(${LAYER.gravel}, cover.gravel / looseShare, far, q, ax.xz, ay.xz, sum);
    addGround(${LAYER.drygrass}, cover.dry / looseShare, far, q, ax.xz, ay.xz, sum);
    addGround(${LAYER.greengrass}, cover.green / looseShare, far, q, ax.xz, ay.xz, sum);
    loose.tint = mix(vec3(1.0), sum.tint, groundFade);
    loose.bump = sum.bump * groundFade;
    loose.rough = mix(loose.rough, sum.rough, groundFade);
  }
  // hummocks: tops catch the light, hollows are darker
  float lumpHeight = (1.0 - ${ramp(lumps.gone)}) * (cover.sand * ${num(SCANS.sand.lumps)} + cover.earth * ${num(SCANS.earth.lumps)}
    + cover.gravel * ${num(SCANS.gravel.lumps)} + cover.dry * ${num(SCANS.drygrass.lumps)} + cover.green * ${num(SCANS.greengrass.lumps)});
  vec2 lumpSlope = (lump.gb - 0.5) * ${num(NOISE_SLOPE)} * lumpTile * lumpHeight;
  loose.bump -= vec3(lumpSlope.x, 0.0, lumpSlope.y);
  loose.tint *= 1.0 + (lump.r - 0.5) * ${num(lumps.shade)} * lumpHeight;
  float tufted = (cover.dry + cover.green) * (1.0 - ${ramp(tufts.gone)}) * smoothstep(0.1, 0.75, lump.a); // thick here, thin there
  if (tufted > 0.01) {
    mat2 tuftTile = ${repeats(tufts.tile, 63)};
    vec4 tuft = textureGrad(uNoise, tuftTile * q, tuftTile * ax.xz, tuftTile * ay.xz);
    vec2 tuftSlope = (tuft.gb - 0.5) * ${num(NOISE_SLOPE)} * tuftTile * ${num(tufts.height)} * tufted;
    loose.bump -= vec3(tuftSlope.x, 0.0, tuftSlope.y);
    loose.tint *= 1.0 + (tuft.r - 0.5) * ${num(tufts.shade)} * tufted;
  }

  vec3 tint = mix(loose.tint, face.tint, cover.rock);
  vec3 bump = mix(loose.bump, face.bump, cover.rock);
  groundRough = mix(loose.rough, face.rough, cover.rock);

  // the photo, with its pixels pushed about by the bumps
  float perMetre = uPhotoArea.z / uSize;
  float push = mix(${num(photo.shuffleFlat)}, ${num(photo.shuffleSteep)}, 1.0 - smoothstep(0.45, 0.85, up.y));
  photoAt += bump.xz / (1.0 + 1.5 * length(bump.xz)) * push * perMetre;
  vec3 land = photoColor(photoAt, photoX, photoY);
  float bright = dot(land, LUMA);
  float relief = ${ramp(photoRelief.from)} * (1.0 - ${ramp(photoRelief.gone)});
  if (relief > 0.0) {
    float height = mix(${num(-photoRelief.bushes)}, ${num(photoRelief.cracks)}, max(cover.rock, cover.earth + cover.gravel));
    bump += reliefFromPhoto(photoAt, photoX, photoY, bright, perMetre, height * relief);
  }

  // close up the photo is only a blur, so lean towards the colour such ground has
  vec3 paint = paintOf(cover);
  float own = uDetail * ${num(ownColour.amount)} * (1.0 - ${ramp(ownColour.gone)});
  land = mix(land, paint * (bright / dot(paint, LUMA)), own);
  float splash = (lump.a - 0.5) * 1.6;
  land = mix(land, paint, unlikePhoto(strip, splash));
  groundColor = land * tint;
  wetBand(cover.rock, splash, groundColor, groundRough);
  groundNormal = normalize(up + bump - up * dot(up, bump));
  // where bumps are smaller than a pixel they would sparkle in the sun; a duller surface looks the same without that
  vec3 jitter = max(abs(dFdx(groundNormal)), abs(dFdy(groundNormal)));
  groundRough = min(1.0, groundRough + max(jitter.x, max(jitter.y, jitter.z)));
}`;
