/**
 * Smaller copies of a leaf picture, for plants further away. In ordinary ones thin blades and twigs become a faint veil that is cut away, and grass turns bald some ten metres
 * from the camera. Here as much of every copy is leaves as in the picture itself.
 */
import * as THREE from 'three';

/** Pixels more solid than this are drawn, 0 to 255: the alpha test of the material. */
const CUT = 128;
const done = new WeakSet<THREE.Texture>();

/** `small` leaves out the picture in its full size. */
export function keepLeaves(texture: THREE.Texture | null, small: boolean): void {
  const image = texture?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!texture || !image || done.has(texture)) return;
  done.add(texture);
  const { width, height } = image;
  const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  pen.drawImage(image, 0, 0);
  const levels = leafMips(pen.getImageData(0, 0, width, height)).slice(small ? 1 : 0);
  // three.js leaves the settings for turning pictures upside down as they are when the picture is an ImageBitmap, which ignores them. These copies do not
  texture.image = levels[0];
  texture.mipmaps = levels as unknown as THREE.Texture['mipmaps'];
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
}

interface Pixels { width: number; height: number; data: Uint8ClampedArray }

/** All sizes of a picture down to a single pixel, the full one first. */
export function leafMips<T extends Pixels>(full: T): (T | ImageData)[] {
  const solid = share(full.data, 1, true);
  const out: (T | ImageData)[] = [full];
  let last: Pixels = full;
  while (last.width > 1 || last.height > 1) {
    const next = halved(last);
    last = { ...next, data: next.data.slice() }; // the next one is made from this one as it was before its leaves were filled out
    fillOut(next.data, solid);
    out.push(new ImageData(next.data as ImageData['data'], next.width, next.height));
  }
  return out;
}

/** Share of a picture that is leaves. `whole` counts pixels by how solid they are; without it only those count that are drawn when alpha is multiplied by `gain`. */
function share(data: Uint8ClampedArray, gain: number, whole = false): number {
  let sum = 0;
  for (let k = 3; k < data.length; k += 4) sum += whole ? data[k]! / 255 : Number(data[k]! * gain >= CUT);
  return sum / (data.length / 4);
}

function fillOut(data: Uint8ClampedArray, solid: number): void {
  let [low, high] = [0.6, 6];
  for (let k = 0; k < 9; k++) {
    const gain = (low + high) / 2;
    if (share(data, gain) < solid) low = gain;
    else high = gain;
  }
  const gain = share(data, high) - solid < solid - share(data, low) ? high : low;
  for (let k = 3; k < data.length; k += 4) data[k] = data[k]! * gain;
}

function halved({ width: w, height: h, data }: Pixels): Pixels {
  const [width, height] = [Math.max(1, w >> 1), Math.max(1, h >> 1)];
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const rows = [Math.min(h - 1, y * 2) * w, Math.min(h - 1, y * 2 + 1) * w];
    for (let x = 0; x < width; x++) {
      let [r, g, b, a] = [0, 0, 0, 0];
      for (const row of rows) for (const column of [Math.min(w - 1, x * 2), Math.min(w - 1, x * 2 + 1)]) {
        const k = (row + column) * 4;
        const solid = data[k + 3]! + 0.5; // clear pixels keep the colour of the leaves next to them
        r += data[k]! * solid;
        g += data[k + 1]! * solid;
        b += data[k + 2]! * solid;
        a += solid;
      }
      const o = (y * width + x) * 4;
      out[o] = r / a;
      out[o + 1] = g / a;
      out[o + 2] = b / a;
      out[o + 3] = a / 4 - 0.5;
    }
  }
  return { width, height, data: out };
}
