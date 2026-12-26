/** The sky as one sees it: the picture of the whole sky (SkyMap), with sun and moon in it, which that is too coarse for, and the bank of fog in front. */
import * as THREE from 'three';
import type { Direction } from '../../conditions/sunPath';
import { MANY, persist } from '../../core/files';
import { HAZE_GLSL, hazeUniforms } from './haze';
import { SKY_GLSL, type SkyMap } from './SkyMap';

export { SKY_GLSL };

/** Average brightness of the picture of the moon, where 1 is white. */
const MOON_MEAN = 0.22;
/** Until that picture has arrived the moon has no spots. */
const plain = (): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array([150, 148, 142, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};

/** Half the width of the sun, radians. */
const SUN_RADIUS = 0.00465;
/**
 * Brightness of the disc next to white paper in sunlight. The real one is thousands of times brighter still. And it is never more than so many times brighter than the brightest sky
 * is allowed to be (SkyLights.glow): by day that means nothing, but the low sun shows its colour.
 */
const SUN_DISC = 160;
const ABOVE_SKY = 3.5;
/** Through clouds that let less than this through one sees no disc any more. */
const LOST = 0.02;
/** At the horizon the air lifts the lower edge of the sun more than the upper one: so much of its height is left there, and this many radians further up nothing is missing any more. */
const FLATTENED = { height: 0.83, until: 0.03 };

/**
 * The moon is as wide as the sun, but it is drawn a little larger: on a screen, which shows less of the world than eyes do, both look smaller than they are.
 * Its dark side gets a little light from the earth. In the picture its face can get so bright at most, where a white wall in the sun is 1, or it would be a white spot without a phase.
 */
const MOON = { radius: 0.0067, earthshine: 0.006, brightest: 0.8 };
/** Brightness of a full moon above the air, in the units of a clear afternoon: 4,900 candela per square metre. */
const MOON_GROUND = 0.2;

/** The sky is behind so many metres of whatever is in the air. */
const FAR = 60_000;
/** The clouds from which it rains are seen through so much of the rain that is in the way: with all of it nothing of them would be left. */
const THROUGH_RAIN = 0.5;

export class SkyDome {
  /** Pass these to any shader that includes SKY_GLSL. */
  readonly uniforms: SkyMap['uniforms'];
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly sun = {
    sunAt: { value: new THREE.Vector3(0, 1, 0) },
    /** Light at its lower and its upper edge: at sunset the one is far redder and darker than the other. */
    sunLow: { value: new THREE.Color() },
    sunHigh: { value: new THREE.Color() },
    sunFlat: { value: 1 },
  };
  private readonly moon = {
    moonAt: { value: new THREE.Vector3(0, -1, 0) },
    moonLight: { value: new THREE.Color() },
    /** To the right and up on its face as one sees it, and towards the sun. */
    moonRight: { value: new THREE.Vector3(1, 0, 0) },
    moonUp: { value: new THREE.Vector3(0, 1, 0) },
    moonLitFrom: { value: new THREE.Vector3() },
    moonFace: { value: plain() as THREE.Texture },
  };

  constructor(sky: SkyMap) {
    this.uniforms = sky.uniforms;
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
      name: 'Sky', side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { ...sky.uniforms, ...hazeUniforms, ...this.sun, ...this.moon },
      vertexShader: /* glsl */ `
        varying vec3 vDirection;
        void main() {
          vDirection = position;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          #ifdef USE_REVERSED_DEPTH_BUFFER
            gl_Position.z = 0.0; // as far away as the depth buffer goes
          #else
            gl_Position.z = gl_Position.w;
          #endif
        }`,
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        ${HAZE_GLSL}
        uniform vec3 sunAt, sunLow, sunHigh;
        uniform float sunFlat;
        uniform vec3 moonAt, moonLight, moonRight, moonUp, moonLitFrom;
        uniform sampler2D moonFace;
        varying vec3 vDirection;
        /** On the face of the moon, seen from its middle: half its width is 1. */
        vec2 onMoon(vec3 way) { return vec2(dot(way, moonRight), dot(way, moonUp)) / ${MOON.radius}; }
        void main() {
          vec3 dir = normalize(vDirection);
          vec3 dirX = dFdx(dir), dirY = dFdy(dir); // to the next pixel: further down, in a branch, no card would know
          float pixel = length(dirX); // radians
          vec4 sky = textureLod(skyMap, skyPlace(dir), 0.0);
          vec3 off = dir - sunAt;
          if (dot(off, off) < ${(16 * SUN_RADIUS ** 2).toExponential(4)}) {
            vec3 across = normalize(vec3(-sunAt.z, 0.0, sunAt.x) + vec3(1e-6, 0.0, 0.0));
            vec2 at = vec2(dot(off, across), dot(off, cross(across, sunAt)) / sunFlat) / ${SUN_RADIUS}; // one half width is 1
            float away = length(at);
            float disc = (1.0 - smoothstep(0.94, 1.06, away)) * (0.45 + 0.55 * sqrt(max(0.0, 1.0 - away * away)));
            disc *= smoothstep(-0.002, 0.002, dir.y) * max(0.0, sky.a - ${LOST.toFixed(3)});
            sky.rgb += disc * exp(mix(log(sunLow), log(sunHigh), clamp(0.5 + 0.5 * at.y, 0.0, 1.0)));
          }
          off = dir - moonAt;
          if (dot(off, off) < ${(1.4 * MOON.radius ** 2).toExponential(4)}) {
            // a ball that the sun shines on from one side: so its phase is always right
            vec2 at = onMoon(off);
            float r2 = dot(at, at);
            vec3 ground = moonRight * at.x + moonUp * at.y - moonAt * sqrt(max(0.0, 1.0 - r2));
            float lit = smoothstep(-0.04, 0.22, dot(ground, moonLitFrom)) + ${MOON.earthshine};
            float edge = max(1.2 * pixel / ${MOON.radius}, 1e-4);
            float disc = (1.0 - smoothstep(1.0 - edge, 1.0 + edge, sqrt(r2))) * smoothstep(-0.002, 0.002, dir.y) * sky.a;
            sky.rgb += moonLight * textureGrad(moonFace, at * 0.49 + 0.5, onMoon(dirX) * 0.49, onMoon(dirY) * 0.49).rgb * (lit * disc);
          }
          float veil = rainAlong(cameraPosition, dir, ${FAR.toFixed(1)});
          if (veil > 0.0) sky.rgb = mix(hazeColour(dir), sky.rgb, exp(-veil * ${THROUGH_RAIN.toFixed(2)}));
          float front;
          vec4 bank = fogBank(cameraPosition, dir, ${FAR.toFixed(1)}, front);
          if (bank.a < 1.0) { // fog at the horizon lies behind haze
            vec3 clear = hazeKept(cameraPosition.y, dir.y * front, front);
            sky.rgb = sky.rgb * bank.a + mix(hazeColour(dir) * (1.0 - bank.a), bank.rgb, clear);
          }
          gl_FragColor = vec4(sky.rgb, 1.0);
        }`,
    }));
    this.mesh.name = 'sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000; // after everything solid, so only the pixels left over are painted
  }

  /** Where the sun is seen, sunlight as it is at its lower and upper edge, and how bright the sky can get at most. */
  setSun(at: THREE.Vector3, low: THREE.Color, high: THREE.Color, glow: number): void {
    const { sunAt, sunLow, sunHigh, sunFlat } = this.sun;
    sunAt.value.copy(at);
    for (const [disc, { r, g, b }] of [[sunLow, low], [sunHigh, high]] as const) {
      const much = SUN_DISC / (1 + (SUN_DISC * (0.2126 * r + 0.7152 * g + 0.0722 * b)) / (ABOVE_SKY * glow));
      disc.value.setRGB(...([r, g, b].map((v) => Math.max(v * much, 1e-6)) as [number, number, number])); // the shader takes its logarithm
    }
    const { height, until } = FLATTENED;
    sunFlat.value = 1 - (1 - height) * THREE.MathUtils.clamp(1 - at.y / until, 0, 1) ** 2;
  }

  /** Where the moon is seen, where the sun and the celestial pole are, light on the moon as eyes see it, and the share of that which the air lets through. */
  setMoon(at: THREE.Vector3, sun: Direction, pole: THREE.Vector3, eye: number, through: THREE.Color): void {
    const { moonAt, moonLight, moonRight, moonUp, moonLitFrom } = this.moon;
    moonAt.value.copy(at);
    moonLitFrom.value.set(sun.x, sun.y, sun.z);
    moonUp.value.copy(pole).addScaledVector(at, -pole.dot(at)).normalize();
    moonRight.value.crossVectors(at, moonUp.value);
    const bright = MOON_GROUND * eye;
    moonLight.value.copy(through).multiplyScalar(bright / (1 + bright / MOON.brightest) / MOON_MEAN);
  }

  loadMoon(url: string): void {
    persist(() => new THREE.TextureLoader().loadAsync(url), MANY).then((face) => {
      face.colorSpace = THREE.SRGBColorSpace;
      this.moon.moonFace.value.dispose(); // the plain one that has stood there until now
      this.moon.moonFace.value = face;
    }).catch((e: unknown) => console.warn('The picture of the moon could not be loaded:', e));
  }

  /** Half the width of the sun, radians. */
  static readonly radius = SUN_RADIUS;

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.moon.moonFace.value.dispose();
  }
}
