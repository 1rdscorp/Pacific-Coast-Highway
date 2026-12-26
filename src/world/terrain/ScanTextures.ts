/**
 * The ground scans for Medium and High, stacked into two texture arrays so the shader needs only two
 * texture slots for all of them.
 *
 * Images are decoded off the main thread and handed to the graphics card one per frame, so nothing
 * stutters. Until all have arrived `uDetail` is 0 and the plain photo shows; then it fades to 1.
 */
import * as THREE from 'three';
import type { TextureLibrary } from '../../assets/TextureLibrary';
import { SCAN_NAMES } from './groundLook';
import { makeNoise } from './noise';
import { makeScrub } from './scrubTexture';

const FADE_IN_SECONDS = 0.8;

interface Stack { texture: THREE.DataArrayTexture; layersLeft: number }

export class ScanTextures {
  readonly uniforms: Record<'uScanColor' | 'uScanNormal' | 'uNoise' | 'uScrub', { value: THREE.Texture }> & { uDetail: { value: number } };
  private readonly stacks: Stack[];
  private readonly arrived: { bitmap: ImageBitmap; stack: Stack; layer: number }[] = [];
  private closed = false;

  constructor(private readonly gl: THREE.WebGLRenderer, library: TextureLibrary, size: number) {
    const color = this.reserve(size, library.anisotropy, THREE.SRGBColorSpace);
    const normal = this.reserve(size, library.anisotropy, THREE.NoColorSpace);
    this.stacks = [color, normal];
    this.uniforms = {
      uScanColor: { value: color.texture }, uScanNormal: { value: normal.texture }, uNoise: { value: makeNoise() }, uScrub: { value: makeScrub() }, uDetail: { value: 0 },
    };
    SCAN_NAMES.forEach((name, layer) => {
      this.fetch(library, `${name}_c.webp`, size, color, layer);
      this.fetch(library, `${name}_n.webp`, size, normal, layer);
    });
  }

  /** Sets aside graphics memory; the layers are filled in later. */
  private reserve(size: number, anisotropy: number, colorSpace: string): Stack {
    const t = new THREE.DataArrayTexture(null, size, size, SCAN_NAMES.length);
    t.colorSpace = colorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = anisotropy;
    t.generateMipmaps = true;
    t.source.dataReady = false;
    t.needsUpdate = true;
    return { texture: t, layersLeft: SCAN_NAMES.length };
  }

  private fetch(library: TextureLibrary, file: string, size: number, stack: Stack, layer: number): void {
    library.bitmap(file, size).then(
      (bitmap) => {
        if (this.closed) bitmap.close();
        else this.arrived.push({ bitmap, stack, layer });
      },
      (e: unknown) => console.warn('Close-up ground textures stay off:', e),
    );
  }

  update(dt: number): void {
    const next = this.arrived.pop();
    if (next) {
      const { texture } = next.stack;
      // smaller copies for distant ground are made once, when the stack is complete
      texture.mipmapsAutoUpdate = --next.stack.layersLeft === 0;
      const image = new THREE.Texture(next.bitmap);
      this.gl.copyTextureToTexture(image, texture, null, new THREE.Vector3(0, 0, next.layer));
      image.dispose();
      next.bitmap.close();
    } else if (this.stacks.every((s) => s.layersLeft === 0)) {
      const { uDetail } = this.uniforms;
      uDetail.value = Math.min(1, uDetail.value + dt / FADE_IN_SECONDS);
    }
  }

  dispose(): void {
    this.closed = true;
    for (const a of this.arrived) a.bitmap.close();
    for (const s of this.stacks) s.texture.dispose();
    this.uniforms.uNoise.value.dispose();
    this.uniforms.uScrub.value.dispose();
  }
}
