/**
 * What the map says about the coast, as two textures.
 *
 * coastMap, for the whole section: metres from the mainland, positive at sea, for the depth of the water; and how much later than over deep water a crest of
 * the swell gets there (swellPaths.ts).
 *
 * surfMap, for the water along the road: the water line round every rock, where waves break, where the water is milky, and how open the place is to the swell.
 * src/map/surf.ts describes it. shoreAt() in surf.glsl.ts reads both.
 */
import * as THREE from 'three';
import type { FloatingOrigin } from '../../core/origin';
import type { MapSection } from '../../map/MapSection';
import type { MapFrame } from '../../map/types';
import { type Ends, endsOf, endsOfShore } from './mapEnds';
import { studyCoast, type CoastJob, type CoastReply } from './studyCoast';
import { PERIOD } from './seaSettings';
import { OPEN } from './surf.glsl';
import { halfFloat } from './swellPaths';
import { TOWARDS } from './swellClock';

/** Stand in for the two until they are there: no shore, no surf. */
const OPEN_SEA = new THREE.DataTexture(new Uint8Array([254, 0, 0, 255]), 1, 1);
OPEN_SEA.needsUpdate = true;
const FAR_OUT = new THREE.DataTexture(new Uint16Array([halfFloat(OPEN), 0]), 1, 1, THREE.RGFormat, THREE.HalfFloatType);
FAR_OUT.needsUpdate = true;

type Frame = Omit<MapFrame, 'file'>;

export class CoastMap {
  readonly uniforms = {
    coastMap: { value: FAR_OUT as THREE.Texture },
    /** Local position to texture position: offset x, offset z, scale x, scale z. */
    coastFrame: { value: new THREE.Vector4() },
    /** Local positions of its ends (mapEnds.ts). */
    coastEnds: { value: new THREE.Vector4() },
    surfMap: { value: OPEN_SEA as THREE.Texture },
    surfFrame: { value: new THREE.Vector4() },
    surfEnds: { value: new THREE.Vector4() },
  };
  /** False until both have arrived. */
  ready = false;
  /** Where water is thrown up (sprayPlaces.ts). */
  sprayPlaces = new Float32Array();
  private surf: Frame = { x0: 0, z0: 0, step: 1, w: 1, h: 1 };
  private readonly coast: Frame;
  /** Ends of the two on the map. Until surfMap has arrived it has no room between them, and nothing is known of any surf. */
  private readonly ends: { coast: Ends; surf: Ends };
  private worker: Worker | null = null;
  private closed = false;

  /** `coarse` takes a quarter of the memory. */
  constructor(private readonly section: MapSection, coarse: boolean, private readonly origin: FloatingOrigin) {
    const every = coarse ? 2 : 1;
    const { shore } = section.manifest;
    this.coast = { ...shore, step: shore.step * every, w: shore.w / every, h: shore.h / every };
    this.ends = { coast: endsOfShore(section.shore, shore), surf: [0, 0, 0, 0] };
    this.load(every).catch((e: unknown) => console.error('The map of the coast cannot be read:', e)).finally(() => (this.ready = true));
  }

  private async load(every: 1 | 2): Promise<void> {
    const { section } = this;
    const surf = await section.surf(every);
    if (this.closed) return;
    const job: CoastJob = { shore: section.shore, shoreFrame: section.manifest.shore, surf, towards: TOWARDS, period: PERIOD, every };
    const { picture, places } = await this.work(job).catch((e: unknown) => {
      console.warn('No worker for the coast:', e);
      return studyCoast(job);
    });
    if (this.closed) return;
    this.sprayPlaces = places as Float32Array<ArrayBuffer>;
    const { w, h } = this.coast;
    this.uniforms.coastMap.value = smooth('CoastMap', new THREE.DataTexture(picture as Uint16Array<ArrayBuffer>, w, h, THREE.RGFormat, THREE.HalfFloatType));
    this.uniforms.surfMap.value = smooth('SurfMap', new THREE.DataTexture(surf.bytes as Uint8Array<ArrayBuffer>, surf.w, surf.h, THREE.RGBAFormat));
    this.surf = { x0: surf.x0, z0: surf.z0, step: surf.step, w: surf.w, h: surf.h };
    this.ends.surf = endsOf(surf);
    this.anchor(this.origin);
  }

  private work(job: CoastJob): Promise<CoastReply> {
    return new Promise<CoastReply>((resolve, reject) => {
      const worker = (this.worker = new Worker(new URL('./coast.worker.ts', import.meta.url), { type: 'module' }));
      worker.onmessage = (e: MessageEvent<CoastReply>) => resolve(e.data);
      worker.onerror = (e) => reject(new Error(e.message || 'The worker for the coast failed'));
      worker.postMessage(job);
    }).finally(() => this.worker?.terminate());
  }

  anchor(origin: FloatingOrigin): void {
    const { coastFrame, coastEnds, surfFrame, surfEnds } = this.uniforms;
    const place = (frame: THREE.Vector4, s: Frame) =>
      frame.set(origin.x - s.x0 + s.step / 2, origin.z - s.z0 + s.step / 2, 1 / (s.w * s.step), 1 / (s.h * s.step));
    const end = (ends: THREE.Vector4, [west, north, east, south]: Ends) => ends.set(west - origin.x, north - origin.z, east - origin.x, south - origin.z);
    place(coastFrame.value, this.coast);
    end(coastEnds.value, this.ends.coast);
    place(surfFrame.value, this.surf);
    end(surfEnds.value, this.ends.surf);
  }

  dispose(): void {
    this.closed = true;
    this.worker?.terminate();
    for (const { value } of [this.uniforms.coastMap, this.uniforms.surfMap]) if (value !== FAR_OUT && value !== OPEN_SEA) value.dispose();
  }
}

function smooth(name: string, map: THREE.DataTexture): THREE.DataTexture {
  map.name = name;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  map.onUpdate = () => { // the graphics card has its own copy
    (map.image as { data: unknown }).data = null;
    map.onUpdate = null;
  };
  return map;
}
