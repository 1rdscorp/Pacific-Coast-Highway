/**
 * What the rim of a wheel looks like while it turns. From one picture to the next its spokes move by about as much as they are apart: at 28 and 55 mph those of the car
 * seemed to stand still on the screen, and just below that to turn backwards. In life one sees a blur. So with speed the spokes melt into a thin round sheet with their
 * colours (rimShape.ts), through which one sees what lies behind. What is round about a wheel stays as it is.
 */
import * as THREE from 'three';
import { smoothstep } from '../core/math';
import { SHOWN, withSheet } from './rimShape';

/**
 * How fast the wheel turns when the spokes begin to melt, and when nothing is left of them, radians per second: from 8 to 17 mph for the car and from 12 to 26 mph for the
 * truck. At 60 pictures a second ten spokes seem to turn backwards from 19 on.
 */
const MELTS = [10, 23] as const;
/** Before everything else that one can see through, also before the picture is taken that wet roads mirror. */
const FIRST = -1200;

const VERTEX_HEAD = /* glsl */ `
attribute vec2 ${SHOWN};
uniform float rimBlur;
varying float vRimShown;
`;
const VERTEX = /* glsl */ `
#include <begin_vertex>
vRimShown = ${SHOWN}.x + ${SHOWN}.y * rimBlur;
if (vRimShown <= 0.0) transformed = vec3(0.0); // nothing to paint
`;

/** What was worked out for a rim, for the next vehicle with the same one: null if all of it is round. */
const known = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry | null>>();

export class SpinningRim {
  /** 0 at a standstill, 1 at speed. */
  private readonly blur = { value: 0 };

  private constructor(private readonly rim: THREE.Mesh, private readonly turning: THREE.Mesh<THREE.BufferGeometry, THREE.Material>) {
    const { material } = turning;
    const { onBeforeCompile } = material;
    const key = material.customProgramCacheKey();
    Object.assign(material, { transparent: true, forceSinglePass: true });
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer);
      shader.uniforms.rimBlur = this.blur;
      shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERTEX);
      shader.fragmentShader = `varying float vRimShown;\n${shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vRimShown;')}`;
    };
    material.customProgramCacheKey = () => `${key} spinning rim`;
    turning.visible = false;
  }

  /** `hub` is what turns about its x axis, and `side` tells where the outside of the wheel is on that: 1 or -1. Null if the rim looks the same at any speed. */
  static of(rim: THREE.Mesh, hub: THREE.Object3D, side: 1 | -1): SpinningRim | null {
    if (Array.isArray(rim.material)) return null;
    hub.updateWorldMatrix(true, true);
    const toHub = hub.matrixWorld.clone().invert().multiply(rim.matrixWorld);
    const key = `${side} ${toHub.elements.map((v) => v.toFixed(3)).join()}`;
    if (!known.has(rim.geometry)) known.set(rim.geometry, new Map());
    const shapes = known.get(rim.geometry)!;
    if (!shapes.has(key)) shapes.set(key, withSheet(rim.geometry, toHub, side));
    const shape = shapes.get(key);
    if (!shape) return null;
    const turning = rim.clone(false) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    turning.geometry = shape;
    turning.material = rim.material.clone();
    // a copy of a material goes without what was added to its shader
    Object.assign(turning.material, { onBeforeCompile: rim.material.onBeforeCompile, customProgramCacheKey: rim.material.customProgramCacheKey });
    Object.assign(turning, { castShadow: false, renderOrder: FIRST });
    rim.parent!.add(turning);
    return new SpinningRim(rim, turning);
  }

  /** `speed` is how fast the wheel turns, radians per second. */
  turn(speed: number): void {
    this.blur.value = smoothstep(MELTS[0], MELTS[1], Math.abs(speed));
    this.turning.visible = this.blur.value > 0;
    this.rim.visible = !this.turning.visible;
  }

  dispose(): void {
    this.turning.material.dispose();
  }
}
