/**
 * Boats far out that fish for squid. They lure it at night with lamps as strong as those of a stadium, and from April to September people on this coast see
 * them as a few greenish-white lights on the horizon, with their light on the water. Nothing else of them can be made out from the shore.
 */
import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { HAZE_GLSL, hazeUniforms } from '../atmosphere/haze';
import type { WorldContext, WorldPart } from '../context';
import type { LampColour } from '../light/Lamps';

/** Where they lie: metres along the route, and out to sea from there. */
const BOATS = [[3200, 6400], [8100, 8800], [8600, 9300], [14_800, 7300], [21_000, 10_200]] as const;
/** Height of their lamps above the water, metres. */
const HEIGHT = 7;
/**
 * Their lamps are shielded towards the sides, so this is a tenth of what they give downwards. Candela, half the width of the row of lamps in metres, and the
 * colour.
 */
const LIGHT = { candela: 26_000, half: 5, colour: [0.82, 1.06, 0.9] as LampColour };
/** They fish while it is darker than this, lux. */
const DARK = [0.5, 8] as const;
/** The path of light on the water: how far towards the viewer it reaches, as a share of the way, and half its width as an angle, radians. */
const PATH = { along: 0.8, wide: 0.0035, light: 0.5, above: 2 };
/** Frames in which that is drawn even by day, without any light, so that its shader is ready. */
const WARM_UP = 3;

const vertexShader = /* glsl */ `
${HAZE_GLSL}
attribute vec2 aBoat;
varying vec2 vAt; // across from -1 to 1, and along from the boat to the viewer
varying float vLeft;
void main() {
  vec3 boat = (modelMatrix * vec4(aBoat.x, ${PATH.above.toFixed(1)}, aBoat.y, 1.0)).xyz;
  vec3 ray = boat - cameraPosition;
  float far = length(ray.xz);
  vec2 aside = vec2(-ray.z, ray.x) / far;
  float along = ${PATH.along.toFixed(2)} * position.y * position.y;
  vec3 place = boat - vec3(ray.x, 0.0, ray.z) * along;
  place.xz += aside * position.x * ${PATH.wide.toFixed(4)} * far * (1.0 - along);
  vAt = position.xy;
  vLeft = throughHaze(vec3(1.0), ray).g - throughHaze(vec3(0.0), ray).g;
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
}`;
const fragmentShader = /* glsl */ `
uniform vec3 light;
varying vec2 vAt;
varying float vLeft;
void main() {
  float across = 1.0 - vAt.x * vAt.x;
  gl_FragColor = vec4(light * (vLeft * across * across * exp(-5.0 * vAt.y) * (1.0 - vAt.y)), 1.0);
}`;

export class SquidBoats implements WorldPart {
  private readonly places: THREE.Vector3[];
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private warm = WARM_UP;

  constructor(private readonly ctx: WorldContext) {
    const { road, features } = ctx.section;
    // only where the open sea lies on the right of the road
    this.places = features.landmarks.length ? BOATS.filter(([s]) => s < road.length).map(([s, d]) => {
      const { x, z } = road.offset(s, d);
      return new THREE.Vector3(x, HEIGHT, z);
    }) : [];
    const geometry = new THREE.InstancedBufferGeometry();
    const rows = 8;
    // a strip of two squares side by side in each row
    const corners = Array.from({ length: rows + 1 }, (_, k) => [-1, 0, 1].flatMap((x) => [x, k / rows, 0]));
    const squares = Array.from({ length: 2 * rows }, (_, k) => 3 * (k >> 1) + (k % 2));
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
    geometry.setIndex(squares.flatMap((a) => [a, a + 1, a + 4, a, a + 4, a + 3]));
    geometry.setAttribute('aBoat', new THREE.InstancedBufferAttribute(new Float32Array(this.places.flatMap(({ x, z }) => [x, z])), 2));
    geometry.instanceCount = this.places.length;
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      name: 'BoatLight', vertexShader, fragmentShader, uniforms: { ...hazeUniforms, light: { value: new THREE.Color() } }, side: THREE.DoubleSide,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    }));
    this.mesh.name = 'light of the squid boats';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -900; // right after the sea
    ctx.root.add(this.mesh);
  }

  update(): void {
    const { ctx, places, mesh } = this;
    const { lamps, conditions, root } = ctx;
    const lit = 1 - smoothstep(DARK[0], DARK[1], conditions.lux(0));
    mesh.visible = (lit > 0 || this.warm > 0) && places.length > 0;
    if (this.warm > 0) this.warm--;
    const [red, green, blue] = LIGHT.colour;
    (mesh.material.uniforms.light!.value as THREE.Color).setRGB(red, green, blue).multiplyScalar(PATH.light * lit * Math.min(1, lamps.unit / 0.17));
    if (lit <= 0) return;
    const lamp = { facing: UP, narrow: 0, candela: LIGHT.candela * lit, colour: LIGHT.colour, half: LIGHT.half };
    for (const place of places) lamps.see({ at: place.clone().add(root.position), ...lamp }, true);
  }

  dispose(): void {
    this.ctx.root.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
