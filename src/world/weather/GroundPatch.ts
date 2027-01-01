/**
 * How high the ground lies around the camera, as a small picture that a vertex shader can read: one number for every place on a grid. The grid is fixed on the
 * map and goes round and round, so when the camera drives on only the places that have come within reach are measured. A second number says how well a drop
 * splashes there: on asphalt and rock, but not in sand and grass.
 */
import * as THREE from 'three';
import type { Ground, GroundSample } from '../../map/Ground';
import type { Surface } from '../../map/types';

/** Places along each side, and metres between them. */
export const PLACES = 40;
export const APART = 0.8;
/** Most places that are measured in one frame. After a jump there are many of them. */
const PER_FRAME = 160;
const HARD: Partial<Record<Surface, number>> = { asphalt: 1, concrete: 1, rock: 0.8, water: 0.7, gravel: 0.4, packed: 0.6, dirt: 0.25 };

export class GroundPatch {
  readonly texture: THREE.DataTexture;
  private readonly data = new Float32Array(PLACES * PLACES * 4);
  /** Which place on the map each number belongs to, as grid coordinates. */
  private readonly known = new Int32Array(PLACES * PLACES * 2).fill(0x7fffffff);

  constructor(private readonly ground: Ground) {
    this.texture = new THREE.DataTexture(this.data, PLACES, PLACES, THREE.RGBAFormat, THREE.FloatType);
    this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping;
  }

  /** Measures what is missing around a map position. `y` is the height of whoever looks: under a bridge it is the ground there, and not the deck. */
  follow(x: number, z: number, y: number): void {
    const { data, known, ground } = this;
    const [i0, j0] = [Math.round(x / APART) - PLACES / 2, Math.round(z / APART) - PLACES / 2];
    let left = PER_FRAME;
    for (let j = j0; j < j0 + PLACES && left; j++) {
      for (let i = i0; i < i0 + PLACES && left; i++) {
        const k = mod(j) * PLACES + mod(i);
        if (known[2 * k] === i && known[2 * k + 1] === j) continue;
        const at = ground.sample(i * APART, j * APART, y);
        known[2 * k] = i;
        known[2 * k + 1] = at ? j : 0x7fffffff; // the land there has not arrived yet
        // where a creek runs, drops burst on its water
        const on = at && at.water > 0 ? 'water' : at?.surface;
        data.set([at ? at.height + at.water : 0, at && !this.sheltered(at) ? (HARD[on!] ?? 0) * (on === 'water' ? 1 : at.ny) : 0, 0, 0], 4 * k);
        left--;
      }
    }
    if (left < PER_FRAME) this.texture.needsUpdate = true;
  }

  /** On the ground under a bridge it stays dry. */
  private sheltered({ bridge, s, d }: GroundSample): boolean {
    const { road } = this.ground.section;
    return !bridge && s !== null && d !== null && road.isBridge(s) && Math.abs(d) < road.edge(s, d);
  }

  dispose(): void {
    this.texture.dispose();
  }
}

const mod = (v: number): number => ((v % PLACES) + PLACES) % PLACES;
