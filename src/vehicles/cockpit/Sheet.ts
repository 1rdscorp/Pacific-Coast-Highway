/** A picture that the game draws for a dashboard, as a texture. It is drawn anew only when something in it looks different, and only while it is seen. */
import * as THREE from 'three';
import type { Pen } from './pen';

export interface Picture {
  /** Everything that can be seen in it, in short. When this is the same as before there is nothing to draw. */
  looks(): string;
  /** Lengths are in millimetres, from the upper left corner. */
  draw(pen: Pen, width: number, height: number): void;
}

/** What the picture quality decides: pixels for every millimetre, and how carefully the graphics card looks at a picture from the side. */
export interface Fineness { pixels: number; anisotropy: number }

export class Sheet {
  readonly texture = new THREE.Texture();
  private canvas: HTMLCanvasElement | null = null;
  private fineness: Fineness = { pixels: 3, anisotropy: 4 };
  private shown = '';
  /** Seconds until it may be drawn again. */
  private rest = 0;

  /** Width and height in metres. It is drawn no more often than `every` so many seconds. */
  constructor(private readonly picture: Picture, private readonly width: number, private readonly height: number, private readonly every: number) {
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }

  /** Also right after the graphics card has lost everything. */
  setFineness(fineness: Fineness): void {
    this.fineness = fineness;
    this.texture.anisotropy = fineness.anisotropy;
    this.texture.dispose(); // its size on the graphics card cannot change
    this.canvas = null;
  }

  /** Once per frame. */
  tick(dt: number): void {
    this.rest -= dt;
  }

  /** Somebody looks at it again after a while: it does not have to rest before it is drawn. */
  wake(): void {
    this.rest = 0;
  }

  /** The main view is about to show it. */
  refresh(): void {
    if (this.canvas && this.rest > 0) return;
    const looks = this.picture.looks();
    if (this.canvas && looks === this.shown) return;
    const { pixels } = this.fineness;
    const canvas = (this.canvas ??= this.lay(pixels));
    const pen = canvas.getContext('2d')!;
    pen.setTransform(pixels, 0, 0, pixels, 0, 0);
    this.picture.draw(pen, canvas.width / pixels, canvas.height / pixels);
    this.texture.image = canvas;
    this.texture.needsUpdate = true;
    this.shown = looks;
    this.rest = this.every;
  }

  private lay(pixels: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(this.width * 1000 * pixels);
    canvas.height = Math.round(this.height * 1000 * pixels);
    // the first picture may come before the lettering has been loaded
    void Promise.all([600, 800].map((weight) => document.fonts.load(`${weight} 20px Overpass`))).then(() => { this.shown = ''; });
    return canvas;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
