/** Loads shared surface textures from public/textures once and hands them out. */
import * as THREE from 'three';
import { loadFile, MANY, persist, SOME } from '../core/files';

export class TextureLibrary {
  private readonly cache = new Map<string, Promise<THREE.Texture>>();
  private readonly loader = new THREE.TextureLoader();

  constructor(private readonly base: string, readonly anisotropy: number) {}

  /** `colour` marks photos and paint (sRGB); leave it off for normal and roughness maps. */
  load(file: string, colour = false): Promise<THREE.Texture> {
    let t = this.cache.get(file);
    if (!t) {
      t = persist(() => this.loader.loadAsync(this.base + file).catch(() => {
        throw new Error(`Could not load the texture ${file}`); // three.js only says that something went wrong
      }), SOME).then((tex) => {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = this.anisotropy;
        return tex;
      });
      this.cache.set(file, t);
      t.catch(() => this.cache.delete(file)); // the next one to ask may have better luck
    }
    return t;
  }

  /** Gives the graphics memory back. Call when nothing that uses these textures is drawn any more. */
  dispose(): void {
    for (const t of this.cache.values()) t.then((tex) => tex.dispose(), () => {});
    this.cache.clear();
  }

  /**
   * Decodes an image away from the main thread, scaled to size x size pixels, for code that builds its
   * own textures. Rows run bottom to top, the way WebGL counts them. The caller closes the bitmap.
   */
  async bitmap(file: string, size: number): Promise<ImageBitmap> {
    return createImageBitmap(new Blob([await loadFile(this.base + file, MANY)]), {
      resizeWidth: size, resizeHeight: size, resizeQuality: 'high',
      imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
    });
  }
}
