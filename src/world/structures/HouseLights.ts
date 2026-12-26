/**
 * Light in the houses at night: some windows glow warm until their people go to bed, most of them around eleven, and there may be a lamp beside the door. There
 * are few houses on this coast, and no street lamps at all, so that is all the light that there is on land.
 */
import * as THREE from 'three';
import { random } from '../../core/math';
import type { Conditions } from '../../conditions/Conditions';
import type { BuildingInfo } from '../../map/types';
import type { ViewInfo } from '../context';
import type { Lamps } from '../light/Lamps';
import type { Wing } from './RoadsideHouses';

/** Lights come on when it is darker than this, lux. */
const DUSK = 60;
/** Hours on the clock between which people go to bed, and the share of windows that stays lit all night. */
const BED = [21.9, 23.6] as const;
const ALL_NIGHT = 0.04;
/** Share of the windows that are lit in the evening. */
const LIT = 0.42;
/** Candela per square metre of a lit window, from curtains to a bare lamp, and the colour of that light. */
const WINDOW = [3, 26] as const;
const WARM = [1.75, 0.86, 0.3] as const;
/**
 * The lamp beside a door: where it is on each kind of house (the door is where tools/models/parts/buildings.mjs puts it), candela, and how far it lights
 * anything, metres. Its shade keeps the light from the eaves and the roof: that begins softly around the height of the lamp (`clear`, metres).
 */
const AT_DOOR: Partial<Record<Wing['model'], readonly [number, number, number]>> = {
  'house-long': [0.25, 1.95, -3.66], 'house-view': [1.05, 1.95, -4.16], cabin: [0.85, 2.05, 2.91],
};
const PORCH = { candela: 45, half: 0.06, near: 80, seen: 2500, share: 0.6, shines: { reach: 11, narrow: 0.6, clear: -1 } };
/** A lamp at the door may stay on this much longer, hours. */
const LATER = 2.5;
/**
 * Where so many buildings stand within so many metres nobody is at home: on this map that is the old naval station at Point Sur, which was given up in 1984.
 * The people of Big Sur live far apart.
 */
const CROWD = { most: 14, within: 150 };

/** The attribute in which the shader finds the number of a house. */
export const HOME = 'aHome';

interface Porch { at: THREE.Vector3; bed: number }

/** One hour of the evening after the other, also past midnight: 24.5 is half past twelve. */
const evening = (clock: number): number => (clock < 12 ? clock + 24 : clock);

export class HouseLights {
  /** One for all windows: how bright, and the hour. */
  private readonly now = { value: new THREE.Vector2() };
  private readonly porches: Porch[] = [];

  constructor(
    private readonly root: THREE.Object3D, private readonly conditions: Conditions, private readonly lamps: Lamps, private readonly buildings: readonly BuildingInfo[],
  ) {}

  /** A number of its own for each house where people live, from 0 to 1, for the attribute HOME. 0 for one that stands empty. */
  home({ x, z }: BuildingInfo): number {
    if (this.buildings.filter((b) => Math.hypot(b.x - x, b.z - z) < CROWD.within).length > CROWD.most) return 0;
    return 0.02 + 0.98 * random(Math.round(x * 5 + z * 11))();
  }

  /** Lets the panes of a house model glow, each by itself. Call before it is drawn for the first time. */
  dress(panes: THREE.InstancedMesh): void {
    const { geometry } = panes;
    geometry.setAttribute('aPane', new THREE.Float32BufferAttribute(numbered(geometry), 1));
    const material = panes.material as THREE.MeshStandardMaterial;
    material.customProgramCacheKey = () => 'window';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.evening = this.now;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        attribute float aPane, ${HOME};
        varying vec2 vPane; // a number of its own for each pane of each house, 1 if nobody is at home, and its height
        `).replace('#include <begin_vertex>', `#include <begin_vertex>
        vPane = vec2(${HOME} > 0.0 ? fract(${HOME} * 97.0 + aPane * 0.6180340) : 1.0, position.y);`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        uniform vec2 evening; // light of one candela per square metre, and the hour
        varying vec2 vPane;`).replace('#include <emissivemap_fragment>', `
        float own = fract(vPane.x * 91.7);
        float bed = own < ${ALL_NIGHT.toFixed(2)} ? 40.0 : mix(${BED[0].toFixed(1)}, ${BED[1].toFixed(1)}, fract(vPane.x * 37.3));
        if (vPane.x < ${LIT.toFixed(2)} && evening.y < bed) {
          float curtain = mix(${WINDOW[0].toFixed(1)}, ${WINDOW[1].toFixed(1)}, own * own);
          curtain *= mix(0.55, 1.25, smoothstep(0.4, 2.2, vPane.y)); // the lamps hang from the ceiling
          totalEmissiveRadiance += vec3(${WARM.join(', ')}) * evening.x * curtain;
        }`);
    };
  }

  /** A house has been put up: `home` is its number, and `at` leads from the model of its first wing to the map. */
  add(home: number, { model }: Wing, at: THREE.Matrix4): void {
    const door = AT_DOOR[model];
    if (!door || home <= 0 || home > PORCH.share) return;
    this.porches.push({ at: new THREE.Vector3(...door).applyMatrix4(at), bed: BED[0] + (home / PORCH.share) * (BED[1] - BED[0] + LATER) });
  }

  update({ camera }: ViewInfo): void {
    const { conditions, lamps, root } = this;
    const dark = conditions.lux() < DUSK;
    const hour = evening(conditions.clock);
    this.now.value.set(dark ? lamps.unit : 0, hour);
    if (!dark) return;
    for (const { at, bed } of this.porches) {
      if (hour > bed) continue;
      place.copy(at).add(root.position);
      const far = place.distanceTo(camera.position);
      if (far > PORCH.seen) continue;
      const from = place.clone();
      lamps.see({ at: from, facing: UP, narrow: 0, candela: PORCH.candela, colour: WARM, half: PORCH.half }, true);
      if (far < PORCH.near) lamps.addGlow({ from, to: from, facing: DOWN, ...PORCH.shines, candela: PORCH.candela, colour: WARM });
    }
  }
}

/** Gives all corners of a pane the same number, and every pane another one: corners belong together if triangles join them. */
export function numbered(geometry: THREE.BufferGeometry): number[] {
  const index = geometry.getIndex()!;
  const pane = Array.from({ length: geometry.getAttribute('position').count }, (_, k) => k);
  const first = (k: number): number => (pane[k] === k ? k : (pane[k] = first(pane[k]!)));
  for (let k = 0; k < index.count; k += 3) for (const i of [1, 2]) pane[first(index.getX(k + i))] = first(index.getX(k));
  const numbers = new Map<number, number>();
  return pane.map((_, k) => {
    const own = first(k);
    if (!numbers.has(own)) numbers.set(own, numbers.size + 1);
    return numbers.get(own)!;
  });
}

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const place = new THREE.Vector3();
