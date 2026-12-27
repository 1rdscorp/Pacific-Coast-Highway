/**
 * License plates of traffic: 12 by 6 inches, dark characters on cream over a strip of sea, like the one on the player's car. All of them share one small picture with the letters and digits, and the shader
 * puts seven of them on a plate, by a number that each vehicle has. The names of places and the script on real plates are left out on purpose.
 */
import * as THREE from 'three';

const CHARACTERS = '0123456789ABCDEFGHJKLMNPRSTUVWXYZ';
/** Letters of the picture stand in rows of so many, each in a field of so many pixels. */
const FIELDS = { across: 7, down: 5, width: 40, height: 56 };
/** Height of the letters as a share of their field, and what surrounds them. */
const LETTER = 0.86;
/** What the first four characters, and the last three, are as one number: 21 bits at most, which a float holds. */
export type PlateCode = readonly [first: number, last: number];

/** Digits of a number, and letters made from it. As in California cars have 1ABC234, and trucks and buses 12345A6. */
export function plateText(number: number, works: boolean): string {
  let left = Math.abs(Math.floor(number)) >>> 0;
  const next = (many: number): number => {
    // stirred each time, or neighbours in a queue would have numbers in a row
    left = (Math.imul(left ^ (left >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return (left >>> 8) % many;
  };
  const digit = () => CHARACTERS[next(10)]!;
  const letter = () => CHARACTERS[10 + next(CHARACTERS.length - 10)]!;
  if (works) return Array.from({ length: 5 }, digit).join('') + letter() + digit();
  return String(5 + next(5)) + letter() + letter() + letter() + digit() + digit() + digit();
}

/** For the page: the characters as two numbers. */
export function plateCode(text: string): PlateCode {
  const number = (part: string) => [...part].reduceRight((sum, c) => sum * CHARACTERS.length + CHARACTERS.indexOf(c), 0);
  return [number(text.slice(0, 4)), number(text.slice(4, 7))];
}

/** Letters and digits, white on black. Until the font of the game is there the plates have the letters that the browser has. */
export function plateLetters(): THREE.Texture {
  const { across, down, width, height } = FIELDS;
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (!canvas) return new THREE.DataTexture(new Uint8Array(4), 1, 1);
  Object.assign(canvas, { width: across * width, height: down * height });
  const letters = new THREE.CanvasTexture(canvas);
  letters.flipY = false;
  letters.anisotropy = 4;
  const draw = () => {
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.fillStyle = '#fff';
    pen.textAlign = 'center';
    pen.font = `700 ${Math.round((height * LETTER) / 0.73)}px Overpass, sans-serif`; // capitals are so much lower than the font is
    [...CHARACTERS].forEach((c, k) => {
      const [x, y] = [(k % across) * width, Math.floor(k / across) * height];
      pen.save();
      pen.beginPath();
      pen.rect(x, y, width, height);
      pen.clip();
      const wide = pen.measureText(c).width;
      pen.translate(x + width / 2, y + (height * (1 + LETTER)) / 2);
      pen.scale(Math.min(1, (0.86 * width) / wide), 1);
      pen.fillText(c, 0, 0);
      pen.restore();
    });
    letters.needsUpdate = true;
  };
  draw();
  void document.fonts.load('700 40px Overpass', CHARACTERS).then(draw, () => {});
  return letters;
}

/**
 * `plateLook(at, code, dx, dy)` is the colour at a place on a plate, which goes from 0 to 1 across and up. `dx` and `dy` are how much that changes from one pixel to the next, across and upward, which has to
 * be found out before anybody asks whether there is a plate. In here lengths are in heights of a plate, and it is two of them wide.
 */
export const PLATE_GLSL = /* glsl */ `
uniform sampler2D plateLetters;
vec3 plateLook(vec2 at, vec2 code, vec2 dx, vec2 dy) {
  vec2 p = at * vec2(2.0, 1.0);
  float fine = 0.7 * max(length(vec2(dx.x * 2.0, dx.y)), length(vec2(dy.x * 2.0, dy.y))) + 1e-4;
  // the sea along the lower edge, with a line of foam, under cream that turns blue towards the top
  vec3 look = mix(vec3(0.86, 0.83, 0.72), vec3(0.67, 0.76, 0.78), smoothstep(0.45, 0.95, p.y));
  float swell = 0.13 + 0.016 * sin(p.x * 14.0);
  look = mix(vec3(0.045, 0.17, 0.25), look, smoothstep(swell - fine, swell + fine, p.y));
  vec3 ink = vec3(0.012, 0.034, 0.045);
  // a thin line of small print above, which nobody can read at such distances
  look = mix(look, ink, 0.45 * step(0.5, p.x) * step(p.x, 1.5) * (1.0 - smoothstep(0.035 - fine, 0.035 + fine, abs(p.y - 0.86))));
  // seven characters side by side
  const vec2 fields = vec2(${FIELDS.across.toFixed(1)}, ${FIELDS.down.toFixed(1)}), size = vec2(${((7 * 2) / 1.76).toFixed(4)}, ${(1 / 0.53).toFixed(4)});
  float along = (at.x - 0.06) * size.x;
  int k = int(floor(along));
  vec2 inField = vec2(fract(along), (at.y - 0.23) * size.y), pixel = vec2(1.0, -1.0) * size / fields;
  if (k >= 0 && k < 7 && inField.y > 0.0 && inField.y < 1.0) {
    int left = int(k < 4 ? code.x : code.y);
    for (int n = k < 4 ? k : k - 4; n > 0; n--) left /= ${CHARACTERS.length};
    left = left % ${CHARACTERS.length};
    vec2 field = vec2(left % ${FIELDS.across}, left / ${FIELDS.across});
    look = mix(look, ink, textureGrad(plateLetters, (field + vec2(inField.x, 1.0 - inField.y)) / fields, dx * pixel, dy * pixel).r);
  }
  // and a dark line around all of it
  vec2 rim = min(p, vec2(2.0, 1.0) - p);
  return mix(ink, look, smoothstep(0.02 - fine, 0.02 + fine, min(rim.x, rim.y)));
}
`;
