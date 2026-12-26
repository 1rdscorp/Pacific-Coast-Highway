/**
 * The stars: every one that an eye can see, at its place at this hour. Each is a soft spot of the same size, and only its brightness differs, so that it does not flicker while
 * the picture turns. It comes out at dusk when the sky behind it has got dark enough for it, and hides behind clouds, all by itself: its shader looks at the picture of the sky.
 *
 * The list is that of the Henry Draper Catalogue (public/sky/stars.bin, made by tools/sky/stars.py): six bytes per star, the brightest first.
 */
import * as THREE from 'three';
import { DICE_GLSL } from '../../core/dice';
import { loadBytes, MANY } from '../../core/files';
import { HAZE_GLSL, hazeUniforms } from './haze';
import { SKY_GLSL, type SkyMap } from './SkyMap';

/** Two numbers of two bytes for the place, and one byte each for brightness and temperature: see tools/sky/stars.py. */
const BYTES = 6;
/** Half the width of a spot, pixels, for the faintest and for the brightest stars, and the width of the square that it is painted in. Finer ones would flicker. */
const SPOT = { faint: 0.62, bright: 0.95, square: 6 };
/** A star of the first magnitude is so bright on the screen, and each magnitude more takes a share of that away. In truth it would be far more: a screen has no such range. */
const LIGHT = { first: 1, each: 0.24 };
/** The sky is too bright for any star while 1 in the picture is more than so many candela per square metre: until the sun is 5 degrees below the horizon. */
const LATE = 100;

export class Stars {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly turn = { value: new THREE.Matrix3() };
  /** From the light in the picture of the sky to candela per square metre. */
  private readonly candela = { value: 1 };
  private readonly time = { value: 0 };

  /** `faintest` is the magnitude of the faintest stars that are drawn. */
  constructor(sky: SkyMap, private readonly faintest: number) {
    const material = new THREE.ShaderMaterial({
      name: 'Stars', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
      uniforms: { ...sky.uniforms, ...hazeUniforms, turn: this.turn, candela: this.candela, time: this.time },
      vertexShader: /* glsl */ `
        ${SKY_GLSL}
        ${HAZE_GLSL}
        ${DICE_GLSL}
        attribute vec2 star; // magnitude, temperature in 10,000 kelvin
        uniform mat3 turn;
        uniform float candela, time;
        varying vec3 vLight;
        varying float vNarrow;
        void main() {
          vec3 dir = turn * position;
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
          gl_PointSize = ${SPOT.square.toFixed(1)};
          vLight = vec3(0.0);
          if (dir.y < -0.01) return;
          vec4 sky = textureLod(skyMap, skyPlace(dir), 0.0);
          float front;
          vec4 bank = fogBank(cameraPosition, dir, 1e5, front);
          sky = vec4(sky.rgb * bank.a + bank.rgb, sky.a * bank.a);
          // the faintest star that an eye finds before a sky of this brightness (B. Schaefer, 1990)
          float behind = 12.58 - 1.0857 * log(max(candela * dot(sky.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-6));
          float faintest = 7.93 - 2.1715 * log(exp(9.938 - 0.46052 * behind) + 1.0);
          float up = max(dir.y, 0.0);
          float magnitude = star.x + 0.25 / (up + 0.05) - 0.24; // low above the horizon the air takes light away
          float there = smoothstep(-0.6, 0.5, faintest - magnitude) * sky.a * sky.a;
          if (there < 0.01) return;
          // and there it twinkles
          float beat = dice(gl_VertexID).x;
          there *= 1.0 - 0.35 * (1.0 - smoothstep(0.05, 0.45, up)) * (0.5 + 0.5 * sin(time * (7.0 + 9.0 * beat) + 40.0 * beat));
          float warm = clamp(star.y, 0.28, 1.2);
          vec3 colour = warm < 0.65 ? mix(vec3(1.25, 0.86, 0.55), vec3(1.05, 1.0, 0.92), (warm - 0.28) / 0.37) : mix(vec3(1.05, 1.0, 0.92), vec3(0.82, 0.95, 1.25), (warm - 0.65) / 0.55);
          float wide = mix(${SPOT.bright.toFixed(2)}, ${SPOT.faint.toFixed(2)}, smoothstep(0.5, 3.5, magnitude));
          vNarrow = 0.5 / (wide * wide);
          vLight = colour * there * min(1.6, ${LIGHT.first.toFixed(2)} * exp2(-${(LIGHT.each * Math.log2(10)).toFixed(4)} * (magnitude - 1.0)));
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * dir, 1.0);
          #ifdef USE_REVERSED_DEPTH_BUFFER
            gl_Position.z = 0.0; // as far away as the depth buffer goes
          #else
            gl_Position.z = gl_Position.w;
          #endif
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vLight;
        varying float vNarrow;
        void main() {
          vec2 off = (gl_PointCoord - 0.5) * ${SPOT.square.toFixed(1)};
          gl_FragColor = vec4(vLight * exp(-dot(off, off) * vNarrow), 1.0);
        }`,
    });
    this.points = new THREE.Points(new THREE.BufferGeometry(), material);
    this.points.name = 'stars';
    this.points.frustumCulled = false;
    this.points.renderOrder = 1001; // after the sky
    this.points.visible = false;
  }

  /** Without the file there are no stars, and nothing else is missing. */
  load(url: string): void {
    loadBytes(url, MANY).then((file) => this.fill(file)).catch((e: unknown) => console.warn('The stars could not be loaded:', e));
  }

  fill(file: Uint8Array): void {
    const data = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const places: number[] = [];
    const looks: number[] = [];
    for (let at = 0; at + BYTES <= file.length; at += BYTES) {
      const magnitude = data.getUint8(at + 4) / 30 - 1.6;
      if (magnitude > this.faintest) break;
      const ascension = (data.getUint16(at, true) / 65535) * 2 * Math.PI;
      const declination = (data.getInt16(at + 2, true) / 32767) * (Math.PI / 2);
      places.push(Math.cos(declination) * Math.cos(ascension), Math.cos(declination) * Math.sin(ascension), Math.sin(declination));
      looks.push(magnitude, data.getUint8(at + 5) / 50);
    }
    this.points.geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    this.points.geometry.setAttribute('star', new THREE.Float32BufferAttribute(looks, 2));
  }

  /** `turn` has the rows of starsTurn, and `candela` turns light in the picture of the sky into candela per square metre. */
  follow(turn: readonly (readonly [number, number, number])[], candela: number, dt: number): void {
    // before the brightest one can be seen there is nothing to draw
    this.points.visible = candela < LATE && this.points.geometry.hasAttribute('star');
    if (!this.points.visible) return;
    this.turn.value.set(...(turn.flat() as [number, number, number, number, number, number, number, number, number]));
    this.candela.value = candela;
    this.time.value = (this.time.value + dt) % 1000;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
