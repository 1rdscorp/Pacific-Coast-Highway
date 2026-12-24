/**
 * Fragment shader for the ground on Low: two texture lookups in all, the photo and one shared grain
 * texture (see GrainTexture.ts). Same rules for what is where as the full version, no bumps.
 */
import { LOOK } from './groundLook';
import { num, ramp, repeats } from './glsl';
import { GROUND_RULES } from './groundRules';

const { low, ownColour } = LOOK;

export const LOW_GROUND = /* glsl */ `
${GROUND_RULES}
uniform sampler2D uGrain;

void shadeGround() {
  readInputs();
  vec3 up = normalize(vGroundUp);
  float away = distance(vGroundAt, uEye);
  vec3 ax = dFdx(vGroundAt), ay = dFdy(vGroundAt);

  // look at the grain from above, or from the side on steep rock
  vec2 q = vGroundAt.xz, qx = ax.xz, qy = ay.xz;
  mat2 m = ${repeats(low.groundTile, 25)};
  float rock = mappedRock(up);
  if (rock > 0.5) {
    m = ${repeats(low.rockTile, 0)};
    // go by the triangle itself, not the smoothed normal: on this coarse mesh they differ enough to smear the image
    vec3 facing = abs(cross(ax, ay));
    if (max(facing.x, facing.z) > facing.y) {
      bool alongZ = facing.x > facing.z;
      q = alongZ ? vGroundAt.zy : vGroundAt.xy;
      qx = alongZ ? ax.zy : ax.xy;
      qy = alongZ ? ay.zy : ay.xy;
    }
  }
  vec4 grain = textureGrad(uGrain, m * q, m * qx, m * qy);
  float strip = gravelStrip(slopeOf(up), away, grain.a);
  Cover cover = coverHere(raggedRock(rock, grain.r * 2.0, grain.a), strip, up, grain.a, grain.a, vec2(0.5));

  float fade = uDetail * (1.0 - mix(${ramp(low.groundGone)}, ${ramp(low.rockGone)}, cover.rock));
  float light = 2.0 * mix(mix(grain.b, grain.g, cover.dry + cover.green), grain.r, cover.rock);
  float tint = mix(1.0, light, fade * ${num(low.contrast)}) * mix(1.0, ${num(LOOK.rockVariety.brightness)}, cover.rock);

  vec2 photoAt = uPhotoArea.xy + vTile * uPhotoArea.z;
  vec2 push = (grain.rg - 0.5) * fade * ${num(low.shuffle)} * uPhotoArea.z / uSize;
  vec3 land = photoColor(photoAt + push, dFdx(photoAt), dFdy(photoAt));
  vec3 paint = paintOf(cover);
  float own = fade * ${num(ownColour.amount)} * (1.0 - ${ramp(ownColour.gone)});
  land = mix(land, paint * (dot(land, LUMA) / dot(paint, LUMA)), own);
  float splash = (grain.a - 0.5) * 1.6;
  land = mix(land, paint, unlikePhoto(strip, splash));
  groundColor = land * tint;
  groundRough = 0.95;
  wetBand(cover.rock, splash, groundColor, groundRough);
  groundNormal = up;
}`;
