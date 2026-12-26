/**
 * The second coat of a wet road: what is mirrored in it (mirrorShader.ts). It has the shape of the road and is added to the picture after everything solid and the
 * sky, and before the sea. On a dry road it is not painted at all, and in the mirrors of the vehicle never: there the road's own shader mirrors the blurred sky.
 */
import * as THREE from 'three';
import type { LandView } from '../../render/LandView';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import { hazeUniforms } from '../atmosphere/haze';
import { wetNow } from '../atmosphere/wet';
import type { WorldContext } from '../context';
import { lampUniforms } from '../light/lampShader';
import { mirrorFragment, mirrorVertex } from './mirrorShader';
import { LOOK } from './roadLook';
import { SqueezedPage } from './SqueezedPage';

/** Before the sea, which is painted first of all see-through things. */
const FIRST = -1100;
/** On a road that is hardly damp nothing is mirrored yet. */
const DAMP = 0.3;

export class WetMirror {
  private readonly material: THREE.ShaderMaterial;
  private readonly landKnown = { value: 0 };
  private land: LandView | null = null;
  private squeezed: SqueezedPage | null = null;
  /** Which picture of the land that was made from. */
  private taken = 0;

  /** `road` are the uniforms of the road itself. */
  constructor(ctx: WorldContext, road: Record<string, THREE.IUniform>, { steps, looks }: { steps: number; looks: number }) {
    this.material = new THREE.ShaderMaterial({
      name: 'WetRoad', fog: false, transparent: true, depthWrite: false, vertexShader: mirrorVertex, fragmentShader: mirrorFragment(steps, looks),
      // added to what is there
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      // cards may round the depth of the same place in another way in another shader
      polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -1,
      uniforms: {
        ...hazeUniforms, ...lampUniforms, ...ctx.atmosphere.map.uniforms, ...road,
        landColour: { value: null }, landDepth: { value: null }, squeezed: { value: null }, landKnown: this.landKnown,
      },
    });
  }

  /** Lets it look at what has been painted so far. Without that there is only the sky in it. */
  lookAtLand(land: LandView): void {
    this.land = land;
    this.squeezed?.dispose();
    this.squeezed = new SqueezedPage(land);
    Object.assign(this.material.uniforms, land.uniforms, this.squeezed.uniforms);
  }

  /** The second coat of a piece of road. */
  cover(piece: THREE.Mesh): THREE.Mesh {
    const mesh = new THREE.Mesh(piece.geometry, this.material);
    mesh.name = `${piece.name}, mirrored`;
    mesh.layers.set(ONLY_MAIN_VIEW);
    mesh.renderOrder = FIRST;
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(piece.matrix);
    mesh.intersectsFrustum = piece.intersectsFrustum;
    mesh.visible = false;
    mesh.onBeforeRender = (gl, _scene, camera) => {
      const { land } = this;
      this.landKnown.value = land?.capture(gl, camera) ? 1 : 0;
      if (!land || !this.landKnown.value || land.taken === this.taken) return;
      this.taken = land.taken;
      this.squeezed?.paint(gl, camera);
    };
    return mesh;
  }

  /** Whether there is water on the road that mirrors anything. Puddles are there longer than the road is wet. */
  get wanted(): boolean {
    const [wet, puddles] = wetNow;
    return wet! > DAMP || puddles! > 0;
  }

  /** The same for a piece of road so many metres away. */
  shows(away: number): boolean {
    return this.wanted && away < LOOK.rain.mirrors;
  }

  dispose(): void {
    this.squeezed?.dispose();
    this.material.dispose();
  }
}
