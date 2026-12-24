/** Paints every different sign face once into a single shared texture and remembers where each one is. */
import * as THREE from 'three';
import '@fontsource/overpass/latin-700.css';
import { persist, SOME } from '../../core/files';
import { INCH, type Plate } from './faces';

const PAD = 5; // pixels of background around each face, so neighbours do not bleed in at a distance

export class FaceAtlas {
  private readonly faces = new Map<string, { plate: Plate; area: THREE.Vector4 }>();
  private texture: THREE.CanvasTexture | null = null;

  /** `folder` holds the SVG faces. */
  constructor(private readonly folder: string, private readonly size: number, private readonly anisotropy: number) {}

  /** Registers a face. The returned area (u, v, width, height) is filled in by finish(). */
  add(plate: Plate): THREE.Vector4 {
    let f = this.faces.get(plate.key);
    if (!f) this.faces.set(plate.key, (f = { plate, area: new THREE.Vector4() }));
    return f.area;
  }

  async finish(): Promise<THREE.Texture> {
    await document.fonts.load('700 40px Overpass', 'ABC 123').catch(() => undefined);
    const list = [...this.faces.values()].sort((a, b) => b.plate.height - a.plate.height);
    // the largest scale (pixels per inch) at which everything still fits
    let lo = 1;
    let hi = 40;
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) / 2;
      if (this.layout(list.map((f) => f.plate), mid)) lo = mid;
      else hi = mid;
    }
    const spots = this.layout(list.map((f) => f.plate), lo)!;
    const pictures = await Promise.all(list.map((f) => (f.plate.svg ? this.picture(f.plate.svg) : null)));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = this.size;
    const g = canvas.getContext('2d')!;
    list.forEach((f, i) => {
      const { x, y, w, h } = spots[i]!;
      g.save();
      if (f.plate.shape !== 'shield') {
        g.fillStyle = f.plate.edge;
        g.fillRect(x - PAD, y - PAD, w + 2 * PAD, h + 2 * PAD);
      }
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      const picture = pictures[i];
      if (picture) g.drawImage(picture, x, y, w, h);
      else if (f.plate.draw) {
        g.translate(x, y);
        g.scale(w / (f.plate.width / INCH), h / (f.plate.height / INCH));
        f.plate.draw(g);
      }
      g.restore();
      f.area.set(x / this.size, 1 - (y + h) / this.size, w / this.size, h / this.size);
    });
    const t = (this.texture = new THREE.CanvasTexture(canvas));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.anisotropy;
    return t;
  }

  /** Loads one SVG. A missing file leaves a blank plate rather than stopping the rest. */
  private async picture(file: string): Promise<HTMLImageElement | null> {
    try {
      return await persist(async () => {
        const img = new Image();
        img.src = this.folder + file;
        await img.decode();
        return img;
      }, SOME);
    } catch {
      console.warn(`Sign face ${file} could not be loaded`);
      return null;
    }
  }

  /** Shelf packing, tallest first. Null if it does not fit. */
  private layout(plates: Plate[], scale: number): { x: number; y: number; w: number; h: number }[] | null {
    const out: { x: number; y: number; w: number; h: number }[] = [];
    let x = 0;
    let y = 0;
    let row = 0;
    for (const p of plates) {
      const w = Math.ceil((p.width / INCH) * scale);
      const h = Math.ceil((p.height / INCH) * scale);
      if (w + 2 * PAD > this.size) return null;
      if (x + w + 2 * PAD > this.size) {
        x = 0;
        y += row;
        row = 0;
      }
      if (y + h + 2 * PAD > this.size) return null;
      out.push({ x: x + PAD, y: y + PAD, w, h });
      x += w + 2 * PAD;
      row = Math.max(row, h + 2 * PAD);
    }
    return out;
  }

  dispose(): void {
    this.texture?.dispose();
  }
}
