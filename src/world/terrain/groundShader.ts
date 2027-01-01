/**
 * Fragment shader for the ground on Medium and High.
 *
 * colour = aerial photo x (scan / scan average), so the true colours of the coast stay and only the
 * missing fine structure is added. Rock is projected from the side on steep faces, everything else from
 * above. All patterns use whole-number lattices (see groundLook.ts), so they survive an origin shift.
 */
import { num, ramp, repeats, table, vec3 } from './glsl';
import { LOOK, SCAN_NAMES, SCANS } from './groundLook';
import { GROUND_RULES, LAYER } from './groundRules';
import { NOISE_SLOPE } from './noise';
import { ROCK_GLSL } from './rockShader';
import { SCRUB_SLOPE } from './scrubTexture';

const { photo, photoRelief, fade, lumps, tufts, rockVariety, ownColour, scrub, rain, trail } = LOOK;
const scans = SCAN_NAMES.map((n) => SCANS[n]);
/** Scans whose normal map carries the height of the surface instead of its roughness. */
const HAS_HEIGHT: Partial<Record<(typeof SCAN_NAMES)[number], true>> = { rock: true, blocks: true, crumble: true, cobbles: true };

/** Adds the bushes of one size to `tone`, `hue` and `lean`. Where the ground is `open` only the middles of the largest are left, with grass and soil between them. */
const bushes = ({ tile, turn, height, comes, gone }: (typeof scrub)['near' | 'far']): string => /* glsl */ `{
    float share = bushy * ${ramp(comes)} * (1.0 - ${ramp(gone)});
    if (share > 0.01) {
      mat2 m = ${repeats(tile, turn)};
      vec4 bush = textureGrad(uScrub, m * q, m * ax.xz, m * ay.xz);
      float crown = smoothstep(0.0, 0.16, bush.r - 0.02 - 0.5 * open);
      tone *= mix(1.0, mix(mix(${num(scrub.gap)}, ${num(scrub.open)}, open), ${num(scrub.crown[0])} + ${num(scrub.crown[1])} * bush.r + ${num(scrub.tones)} * (bush.a - 0.5), crown), share);
      hue += mix(0.4 * open, bush.a - 0.5, crown) * share;
      vec2 slope = (bush.gb - 0.5) * ${num(SCRUB_SLOPE)} * m * ${num(height)} * share * crown;
      lean -= vec3(slope.x, 0.0, slope.y);
    }
  }`;

export const FULL_GROUND = /* glsl */ `
${GROUND_RULES}
uniform highp sampler2DArray uScanColor;
uniform highp sampler2DArray uScanNormal;
uniform sampler2D uNoise;
uniform sampler2D uScrub;

${table('vec3', 'MEAN', scans.map((s) => vec3(s.mean)))}
${table('float', 'CONTRAST', scans.map((s) => num(s.contrast)))}
${table('float', 'BUMPS', scans.map((s) => num(s.bumps)))}
${table('float', 'HUES', scans.map((s) => num(s.hues)))}
${table('float', 'ROUGHNESS_THERE', SCAN_NAMES.map((n) => (HAS_HEIGHT[n] ? '0.0' : '1.0')))}
${table('mat2', 'NEAR_TILE', scans.map((s) => repeats(s.tile, s.turn)))}
${table('mat2', 'FAR_TILE', scans.map((s) => repeats(s.farTile, s.turn + 50)))}

/** What the scans say about one spot: colour relative to their average, sideways push on the normal, roughness, and height from 0 in a crack to 1. */
struct Look { vec3 tint; vec3 bump; float rough; float high; };

/**
 * One look at one scan, \`at\` in repeats, with its change to the next pixel to the right and up. Bumps come back along the axes of the image. \`third\` is height or roughness,
 * whichever the scan has.
 */
void readScan(int k, vec2 at, vec2 gx, vec2 gy, out vec3 tint, out vec2 bump, out float third) {
  tint = textureGrad(uScanColor, vec3(at, float(k)), gx, gy).rgb / MEAN[k];
  tint = mix(vec3(dot(tint, vec3(1.0 / 3.0))), tint, HUES[k]);
  tint = max(vec3(0.08), 1.0 + (tint - 1.0) * CONTRAST[k]);
  vec3 n = textureGrad(uScanNormal, vec3(at, float(k)), gx, gy).rgb;
  bump = (n.xy * 2.0 - 1.0) * BUMPS[k];
  third = n.b;
}

/** Loose ground, seen from above. Close up at true size, further away as a larger copy. */
void addGround(int k, float share, float far, vec2 q, vec2 qx, vec2 qy, inout Look sum) {
  if (share < 0.02) return;
  vec3 tint; vec2 bump; float third;
  for (int copy = 0; copy < 2; copy++) {
    float w = share * (copy == 0 ? 1.0 - far : far);
    if (w < 0.01 * share) continue;
    mat2 m = copy == 0 ? NEAR_TILE[k] : FAR_TILE[k];
    readScan(k, m * q, m * qx, m * qy, tint, bump, third);
    bump = bump * m / length(m[0]);
    sum.tint += tint * w; sum.bump += vec3(bump.x, 0.0, bump.y) * w;
    sum.rough += mix(1.0, mix(${num(LOOK.roughness[0])}, ${num(LOOK.roughness[1])}, third), ROUGHNESS_THERE[k]) * w;
    sum.high += mix(third, clamp(0.5 * tint.g, 0.0, 1.0), ROUGHNESS_THERE[k]) * w;
  }
}
${ROCK_GLSL}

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
  float away = distance(vGroundAt, landEye);
  vec3 ax = dFdx(vGroundAt), ay = dFdy(vGroundAt);
  vec3 rockX = dFdx(vRockAt), rockY = dFdy(vRockAt);
  vec2 q = vGroundAt.xz;
  vec2 photoAt = uPhotoArea.xy + vTile * uPhotoArea.z;
  vec2 photoX = dFdx(photoAt), photoY = dFdy(photoAt);
  mat2 lumpTile = ${repeats(lumps.tile, -35)};
  vec4 lump = texture2D(uNoise, lumpTile * q);
  vec4 patches = texture2D(uNoise, ${repeats(LOOK.patchTile, 20)} * q);

  // rock first: its height decides where soil ends
  float rockFade = uDetail * (1.0 - ${ramp(fade.rock)});
  float rock = mappedRock(up);
  Look face = Look(vec3(1.0), vec3(0.0), 0.95, 0.5);
  if (rock * rockFade > 0.01) {
    Look seen = rockLook(up, normalize(vGroundFace), away, rockX, rockY, ax, ay);
    face.tint = mix(vec3(1.0), seen.tint, rockFade);
    face.bump = seen.bump * rockFade;
    face.rough = mix(face.rough, seen.rough, rockFade);
    face.high = mix(face.high, seen.high, rockFade);
    rock = mix(rock, raggedRock(rock, seen.high, lump.a), rockFade);
  }
  face.tint *= ROCK_BRIGHT * (1.0 + (patches.g - 0.5) * ${num(rockVariety.light)}) * mix(vec3(1.0), ${vec3(rockVariety.rust)}, smoothstep(0.5, 0.75, patches.a));
  float strip = gravelStrip(slopeOf(up), away, lump.a);
  Cover cover = coverHere(rock, strip, up, lump.a, lump.r, patches.ra);

  // then loose ground
  float groundFade = uDetail * (1.0 - ${ramp(fade.ground)});
  float looseShare = max(1.0 - cover.rock, 1e-3);
  Look loose = Look(vec3(1.0), vec3(0.0), 0.95, 0.5);
  if (groundFade > 0.01 && looseShare > 0.02) {
    Look sum = Look(vec3(0.0), vec3(0.0), 0.0, 0.0);
    float far = ${ramp(LOOK.toFarTile)};
    addGround(${LAYER.sand}, cover.sand / looseShare, far, q, ax.xz, ay.xz, sum);
    addGround(${LAYER.earth}, cover.earth / looseShare, far, q, ax.xz, ay.xz, sum);
    addGround(${LAYER.gravel}, cover.gravel / looseShare, far, q, ax.xz, ay.xz, sum);
    addGround(${LAYER.cobbles}, cover.cobbles / looseShare, far, q, ax.xz, ay.xz, sum);
    addGround(${LAYER.drygrass}, cover.dry / looseShare, far, q, ax.xz, ay.xz, sum);
    addGround(${LAYER.greengrass}, cover.green / looseShare, far, q, ax.xz, ay.xz, sum);
    loose.tint = mix(vec3(1.0), sum.tint, groundFade);
    loose.bump = sum.bump * groundFade;
    loose.rough = mix(loose.rough, sum.rough, groundFade);
    loose.high = mix(loose.high, sum.high, groundFade);
  }
  // hummocks: tops catch the light, hollows are darker
  float lumpHeight = (1.0 - ${ramp(lumps.gone)}) * (cover.sand * ${num(SCANS.sand.lumps)} + cover.earth * ${num(SCANS.earth.lumps)} + cover.cobbles * ${num(SCANS.cobbles.lumps)}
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
  photoAt += (bump.xz / (1.0 + 1.5 * length(bump.xz)) * push + uphill(cover.rock)) * perMetre;
  vec3 land = photoColor(photoAt, photoX, photoY);
  float bright = dot(land, LUMA);
  float relief = ${ramp(photoRelief.from)} * (1.0 - ${ramp(photoRelief.gone)});
  #ifdef LOOSE
    relief = 0.0;
  #endif
  if (relief > 0.0) {
    float height = mix(${num(-photoRelief.bushes)}, ${num(photoRelief.cracks)}, max(cover.rock, cover.earth + cover.gravel));
    bump += reliefFromPhoto(photoAt, photoX, photoY, bright, perMetre, height * relief);
  }

  // close up the photo is only a blur, so lean towards the colour such ground has
  vec3 paint = paintOf(cover);
  float own = uDetail * ${num(ownColour.amount)} * (1.0 - ${ramp(ownColour.gone)});
  vec2 strange = unlikeRock(land, bright);
  land = mix(land, paint * (bright / dot(paint, LUMA)), max(own, cover.rock * strange.x));

  // bushes that nobody draws one by one: a mosaic of crowns and gaps, each in a tone of its own
  float bushy = scrubby(bright, cover);
  float tone = 1.0, hue = 0.0;
  vec3 lean = vec3(0.0);
  float open = clamp(${num(scrub.clearings)} * (3.2 * (0.5 - patches.r) + 0.5 - lump.r) + 1.0 - bushy, 0.0, 1.0); // wide clearings, with ragged edges
  ${bushes(scrub.near)}
  ${bushes(scrub.far)}
  tint *= tone * mix(vec3(1.0), hue > 0.0 ? vec3(1.18, 1.0, 0.78) : vec3(0.86, 1.0, 1.12), abs(hue));
  bump += lean;

  float splash = (lump.a - 0.5) * 1.6;
  land = mix(land, paint, unlikePhoto(max(strip, trodden), splash, cover.rock, strange));
  groundColor = perches(land * tint * weathering(cover.rock), 0.5 * lump.a + 0.5 * face.high);
  groundShine = shineOf(cover.rock);
  float crack = 1.0 - smoothstep(0.1, 0.5, mix(loose.high, face.high, cover.rock));
  wetGround(wavesWet(cover.rock, up, splash), mix(1.0, 0.75, cover.rock), max(crack, waterRuns * cover.rock), groundColor, groundRough);
  #ifndef LOOSE
    // rain stands in the hollows of bare level ground, and on a trail in its ruts and holes
    float hollow = mix(${ramp(rain.puddle, 'lump.r + 0.08 * loose.high')}, ${ramp(trail.puddle, '-vOpen.y - 0.25 * (loose.high - 0.5)')}, trodden);
    float puddle = wetNow.y * hollow * smoothstep(mix(0.985, 0.97, trodden), mix(0.998, 0.995, trodden), up.y) * (cover.earth + cover.gravel);
    groundColor *= 1.0 - 0.35 * puddle;
    groundRough = mix(groundRough, 0.07, puddle);
    bump *= 1.0 - puddle;
  #endif
  groundNormal = normalize(up + bump - up * dot(up, bump));
  // where bumps are smaller than a pixel they would sparkle in the sun; a duller surface looks the same without that
  vec3 jitter = max(abs(dFdx(groundNormal)), abs(dFdy(groundNormal)));
  groundRough = min(1.0, groundRough + max(jitter.x, max(jitter.y, jitter.z)));
  groundOpen = vOpen.x; // the finest cracks are dark on the scans already
  groundSun = overRidges(vOpen.z, away);
}`;
