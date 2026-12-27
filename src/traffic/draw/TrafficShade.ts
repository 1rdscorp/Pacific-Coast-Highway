/**
 * The soft dark patch on the road under every vehicle of traffic, where daylight cannot reach. On Low, which has no real shadows, it is what keeps them from seeming to float. All of them take one draw
 * call: a flat square for every row of the page (trafficPage.ts), which says where it lies and how large it is. The player's vehicle has a better one, which bends with the ground (vehicles/SoftShadow.ts).
 */
import * as THREE from 'three';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import { HAZE_GLSL, hazeUniforms } from '../../world/atmosphere/haze';
import { PAGE_GLSL, ROWS, trafficUniforms } from './trafficPage';

/** Height above the road, and how much nearer to the eye it counts than it is, so that bumps in the road do not hide it, metres. */
const LIFT = 0.03;
const NEARER = 0.15;
/** It begins to fade so far inside the outline of the body, and ends so far outside of it, metres. At the outline, which is where one sees it, most of it is still there. */
const FADES = { from: -0.1, to: 0.55 };

const vertexShader = /* glsl */ `
${HAZE_GLSL}
${PAGE_GLSL}
varying vec2 vAt;   // metres from the middle
varying vec2 vBody; // half the width and length of the body, metres
varying float vDark;
void main() {
  vec4 size = pageOf(gl_InstanceID, 6);
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  if (size.w <= 0.0) return;
  vBody = 0.5 * size.yz;
  vAt = position.xy * (vBody + ${FADES.to.toFixed(2)});
  float ahead = vAt.y + pageOf(gl_InstanceID, 7).x; // the origin is between the axles, and not in the middle of the body
  // on the road below the vehicle: how it leans or whether it has been stretched does not matter
  mat4 place = placeOf(gl_InstanceID);
  vec3 at = place[3].xyz + normalize(place[0].xyz) * vAt.x + normalize(place[2].xyz) * ahead + normalize(place[1].xyz) * ${LIFT};
  vec3 ray = at - cameraPosition;
  vDark = size.w * (throughHaze(vec3(1.0), ray).g - throughHaze(vec3(0.0), ray).g);
  vec4 eye = viewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * eye;
  vec4 nearer = projectionMatrix * vec4(eye.xyz * (1.0 - ${NEARER.toFixed(2)} / max(length(eye.xyz), 1.0)), 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;
const fragmentShader = /* glsl */ `
varying vec2 vAt;
varying vec2 vBody;
varying float vDark;
void main() {
  vec2 past = abs(vAt) - vBody;
  float beside = length(max(past, 0.0)) + min(max(past.x, past.y), 0.0);
  gl_FragColor = vec4(vec3(0.0), vDark * (1.0 - smoothstep(${FADES.from.toFixed(2)}, ${FADES.to.toFixed(2)}, beside)));
}`;

export class TrafficShade {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, -1, 1, 0, 1, 1, 0, 1, -1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = ROWS;
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      name: 'TrafficShade', vertexShader, fragmentShader, uniforms: { ...hazeUniforms, ...trafficUniforms },
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
    }));
    this.mesh.name = 'shade under traffic';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1; // before all glass
    this.mesh.layers.set(ONLY_MAIN_VIEW);
  }

  /** How many rows of the page are in use. */
  set rows(many: number) {
    this.mesh.geometry.instanceCount = many;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
