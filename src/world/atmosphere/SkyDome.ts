/** Draws the sky from the table made by skyModel, and hands the same colours to the sea and to reflections. */
import * as THREE from 'three';
import { HAZE_PHASE_GLSL } from './haze';
import { SKY_COLUMNS, SKY_ROWS, type SkyTable } from './skyModel';

/** Half the width of the sun, radians. */
const SUN_RADIUS = 0.00465;
/** Brightness of the disc next to white paper in sunlight. The real one is thousands of times brighter still. */
const SUN_DISC = 160;

/** `skyColour(direction)`: colour of the sky without the sun's disc. Below the horizon it stays at the horizon's colour. */
export const SKY_GLSL = /* glsl */ `
${HAZE_PHASE_GLSL}
uniform sampler2D skyTable;
uniform vec3 skySun;

vec3 skyColour(vec3 dir) {
  const vec2 size = vec2(${SKY_COLUMNS}.0, ${SKY_ROWS}.0);
  float row = sqrt(asin(clamp(dir.y, 0.0, 1.0)) * 0.63661977);
  float col = acos(clamp(dot(normalize(dir.xz + 1e-5), normalize(skySun.xz + 1e-5)), -1.0, 1.0)) * 0.31830989;
  vec2 at = (0.5 + vec2(col, row) * (size - 1.0)) / size * vec2(1.0, 0.5);
  return texture2D(skyTable, at).rgb + texture2D(skyTable, at + vec2(0.0, 0.5)).rgb * hazePhase(dot(dir, skySun));
}`;

export class SkyDome {
  readonly texture: THREE.DataTexture;
  /** Pass these to any shader that includes SKY_GLSL. */
  readonly uniforms: { skyTable: { value: THREE.Texture }; skySun: { value: THREE.Vector3 } };
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly half = new Uint16Array(SKY_COLUMNS * SKY_ROWS * 2 * 4);
  private readonly discColour = { value: new THREE.Color() };
  private readonly captureScene = new THREE.Scene();
  private readonly captureMaterial: THREE.ShaderMaterial;
  private readonly groundColour = { value: new THREE.Color() };
  private readonly hillColour = { value: new THREE.Color() };
  private maker: THREE.PMREMGenerator | null = null;
  private captured: THREE.WebGLRenderTarget | null = null;

  constructor(sun: THREE.Vector3) {
    this.texture = new THREE.DataTexture(this.half, SKY_COLUMNS, SKY_ROWS * 2, THREE.RGBAFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.uniforms = { skyTable: { value: this.texture }, skySun: { value: sun } };
    const vertexShader = /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position.z = 0.0; // as far away as the depth buffer goes
        #else
          gl_Position.z = gl_Position.w;
        #endif
      }`;
    const box = new THREE.BoxGeometry(2, 2, 2);
    this.mesh = new THREE.Mesh(box, new THREE.ShaderMaterial({
      name: 'Sky', side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { ...this.uniforms, discColour: this.discColour },
      vertexShader,
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        uniform vec3 discColour;
        varying vec3 vDirection;
        void main() {
          vec3 dir = normalize(vDirection);
          float away = length(dir - skySun) / ${SUN_RADIUS}; // 1 at the edge of the sun
          float disc = smoothstep(1.06, 0.94, away) * (0.45 + 0.55 * sqrt(max(0.0, 1.0 - away * away)));
          float above = smoothstep(-0.002, 0.002, dir.y);
          gl_FragColor = vec4(skyColour(dir) + discColour * (disc * above), 1.0);
        }`,
    }));
    this.mesh.name = 'sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000; // after everything solid, so only the pixels left over are painted
    this.captureMaterial = new THREE.ShaderMaterial({
      name: 'SkyCapture', side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
      uniforms: { ...this.uniforms, groundColour: this.groundColour, hillColour: this.hillColour },
      vertexShader,
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        uniform vec3 groundColour, hillColour;
        varying vec3 vDirection;
        void main() {
          vec3 dir = normalize(vDirection);
          // a hillside stands on one side of the road; which one is not known here, so half of it on both
          vec3 around = mix(skyColour(dir), hillColour, 0.5 * smoothstep(0.7, 0.3, dir.y));
          gl_FragColor = vec4(mix(around, groundColour, smoothstep(0.0, 0.1, -dir.y)), 1.0);
        }`,
    });
    const capture = new THREE.Mesh(box, this.captureMaterial);
    capture.frustumCulled = false;
    this.captureScene.add(capture);
  }

  /** Uploads a freshly built table. `ground` and `hill` are the light coming off flat ground and hillsides. */
  refresh(table: SkyTable, ground: THREE.Color, hill: THREE.Color): void {
    for (let k = 0; k < this.half.length; k++) this.half[k] = THREE.DataUtils.toHalfFloat(table.data[k]!);
    this.texture.needsUpdate = true;
    this.discColour.value.setRGB(...table.sun).multiplyScalar(SUN_DISC);
    this.groundColour.value.copy(ground);
    this.hillColour.value.copy(hill);
  }

  /** Photographs sky, hills and ground into the blurred cube map that lights the scene and shows up in shiny things. */
  capture(gl: THREE.WebGLRenderer): THREE.Texture {
    this.maker ??= new THREE.PMREMGenerator(gl); // kept, or its shaders would be compiled again for every picture
    const shot = this.maker.fromScene(this.captureScene, 0, 0.1, 10);
    this.captured?.dispose();
    this.captured = shot;
    return shot.texture;
  }

  dispose(): void {
    this.maker?.dispose();
    this.captured?.dispose();
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.captureMaterial.dispose();
  }
}
