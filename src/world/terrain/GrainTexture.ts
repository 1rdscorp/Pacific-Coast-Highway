/**
 * The one extra texture used on Low: light and dark of rock (red), grass (green) and gravel (blue), plus a
 * cloud pattern (alpha). A single look at it is enough to hide the blur of the aerial photo.
 *
 * Built from the same scans as the full version, one image per frame so nothing stutters. `uDetail` stays
 * 0 (plain photo) until it is complete, then fades to 1.
 */
import * as THREE from 'three';
import type { TextureLibrary } from '../../assets/TextureLibrary';
import type { ScanName } from './groundLook';
import { cloud, CLOUD_SIZE } from './noise';

const CHANNELS: ScanName[] = ['blocks', 'drygrass', 'gravel'];
const FADE_IN_SECONDS = 0.8;

export class GrainTexture {
  readonly uniforms: { uGrain: { value: THREE.DataTexture }; uDetail: { value: number } };
  private readonly arrived: { bitmap: ImageBitmap; channel: number }[] = [];
  private left = CHANNELS.length;
  private closed = false;

  constructor(library: TextureLibrary, private readonly size: number) {
    const data = new Uint8Array(size * size * 4);
    const clouds = cloud(1);
    const step = size / CLOUD_SIZE;
    for (let y = 0, k = 3; y < size; y++) {
      for (let x = 0; x < size; x++, k += 4) data[k] = clouds[Math.floor(y / step) * CLOUD_SIZE + Math.floor(x / step)]! * 255;
    }
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = library.anisotropy;
    t.generateMipmaps = true;
    this.uniforms = { uGrain: { value: t }, uDetail: { value: 0 } };
    CHANNELS.forEach((name, channel) => {
      library.bitmap(`${name}_c.webp`, size).then(
        (bitmap) => {
          if (this.closed) bitmap.close();
          else this.arrived.push({ bitmap, channel });
        },
        (e: unknown) => console.warn('Close-up ground texture stays off:', e),
      );
    });
  }

  update(dt: number): void {
    const next = this.arrived.pop();
    const { uGrain, uDetail } = this.uniforms;
    if (next) {
      this.fill(next.bitmap, next.channel, uGrain.value.image.data as Uint8Array);
      next.bitmap.close();
      if (--this.left === 0) uGrain.value.needsUpdate = true;
    } else if (this.left === 0) uDetail.value = Math.min(1, uDetail.value + dt / FADE_IN_SECONDS);
  }

  /** Writes brightness relative to the image's average into one channel; 128 = average. */
  private fill(bitmap: ImageBitmap, channel: number, out: Uint8Array): void {
    const g = new OffscreenCanvas(this.size, this.size).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bitmap, 0, 0);
    const px = g.getImageData(0, 0, this.size, this.size).data;
    const count = this.size * this.size;
    const light = new Float32Array(count);
    let sum = 0;
    for (let k = 0; k < count; k++) {
      const v = (px[k * 4]! * 0.3 + px[k * 4 + 1]! * 0.59 + px[k * 4 + 2]! * 0.11) / 255;
      sum += light[k] = v * v; // close enough to linear light
    }
    const scale = (128 * count) / sum;
    for (let k = 0; k < count; k++) out[k * 4 + channel] = Math.min(255, light[k]! * scale);
  }

  dispose(): void {
    this.closed = true;
    for (const a of this.arrived) a.bitmap.close();
    this.uniforms.uGrain.value.dispose();
  }
}
