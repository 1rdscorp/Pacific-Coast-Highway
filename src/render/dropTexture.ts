/**
 * A sheet of small drops as they lie on glass or paint, in one picture that can be laid side by side. Each drop has a number of its own, by which a shader
 * decides whether it is there now: so one picture serves for the first few drops and for a wet window, and drops can come and go.
 */
import * as THREE from 'three';
import { random } from '../core/math';

/** Pixels along one side, and how many metres of glass that is. */
const SIZE = 512;
export const SHEET = 0.24;
/** Drops on the sheet, large ones first, so that small ones find the gaps; and their radius in pixels. */
const DROPS = 1500;
const RADIUS = { most: 7.5, least: 1.7, small: 2.6 };
/** The sheet is divided into so many squares each way: whatever could touch a drop is in the squares around it. */
const SQUARES = 32;
/** Pixels over which the edge of a drop fades: the shader makes it sharp again. */
const EDGE = 1.6;

/** GLSL: how much of the drop with this number is there, if `many` of all drops are, both from 0 to 1. Without any there is not even the first of them. */
export const DROP_GLSL = /* glsl */ `
float dropThere(float number, float many) { return smoothstep(number, number + 0.04, many); }
`;

let made: THREE.DataTexture | null = null;

/** Red and green: the slope of the water to the left and up, 0.5 for level. Blue: the number of the drop, 0 to 1. Alpha: how much of the pixel is drop. */
export function dropTexture(): THREE.DataTexture {
  if (made) return made;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let k = 0; k < data.length; k += 4) data[k] = data[k + 1] = 128;
  const dice = random(77);
  const squares: [x: number, y: number, radius: number][][] = Array.from({ length: SQUARES * SQUARES }, () => []);
  const square = (v: number, step = 0): number => (Math.floor((v / SIZE) * SQUARES) + step + SQUARES) % SQUARES;
  const isFree = (x: number, y: number, radius: number): boolean => {
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        for (const [a, b, r] of squares[square(y, j) * SQUARES + square(x, i)]!) if (Math.hypot(near(x - a), near(y - b)) < r + radius + 1) return false;
      }
    }
    return true;
  };
  for (let n = 0; n < DROPS; n++) {
    const radius = RADIUS.least + (RADIUS.most - RADIUS.least) * (1 - n / DROPS) ** (RADIUS.small * 2);
    let [x, y] = [0, 0];
    for (let look = 0; look < 12; look++) {
      [x, y] = [dice() * SIZE, dice() * SIZE];
      if (isFree(x, y, radius)) break;
    }
    squares[square(y) * SQUARES + square(x)]!.push([x, y, radius]);
    paint(data, x, y, radius, dice);
  }
  made = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.magFilter = THREE.LinearFilter;
  made.minFilter = THREE.LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
}

/** The shorter way round. */
const near = (d: number): number => d - SIZE * Math.round(d / SIZE);

/** No drop is quite round: two waves run round its edge. */
function paint(data: Uint8Array, x: number, y: number, radius: number, dice: () => number): void {
  const number = Math.round(dice() * 255);
  const [a, b, tall] = [dice() * 6.3, dice() * 6.3, 0.85 + 0.35 * dice()];
  const reach = Math.ceil(radius * 1.4 + EDGE);
  for (let j = -reach; j <= reach; j++) {
    for (let i = -reach; i <= reach; i++) {
      const [px, py] = [Math.floor(x) + i, Math.floor(y) + j];
      const [u, v] = [(px + 0.5 - x) / radius, (py + 0.5 - y) / (radius * tall)];
      const angle = Math.atan2(v, u);
      const r = Math.hypot(u, v) * (1 + 0.09 * Math.sin(2 * angle + a) + 0.07 * Math.sin(3 * angle + b));
      const share = Math.min(1, Math.max(0, ((1 - r) * radius) / EDGE + 0.5));
      if (share <= 0) continue;
      const o = (((py % SIZE) + SIZE) % SIZE) * SIZE * 4 + (((px % SIZE) + SIZE) % SIZE) * 4;
      if (share * 255 < data[o + 3]!) continue;
      const steep = 0.35 + 0.65 * Math.min(1, r) ** 2;
      data[o] = 127.5 + 127.5 * Math.max(-1, Math.min(1, u * steep));
      data[o + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, v * steep));
      data[o + 2] = number;
      data[o + 3] = share * 255;
    }
  }
}
