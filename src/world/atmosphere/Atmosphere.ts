/** Sun, sky and haze. One model of the air (skyModel) sets the colour of all three, so they always agree. */
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import type { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';
import type { GraphicsPreset } from '../../config/graphics';
import { setHaze } from './haze';
import { SkyDome } from './SkyDome';
import { SkyTable, type HazeAmount, type Rgb } from './skyModel';
import { SunShadows } from './SunShadows';

/** Early afternoon in Big Sur: the sun stands 38 degrees up in the south-west, over the sea. */
const SUN: [x: number, y: number, z: number] = [-0.62, 0.62, 0.48];
/** Sunlight above the air, red, green, blue. White ground in full sun comes out at about 1. */
const SUNLIGHT: Rgb = [5.2, 5.2, 5.25];
/** A clear day by the sea. Double the density for a dull one. */
const HAZE: HazeAmount = { density: 5.5e-5, height: 1200 };
/** Share of light thrown back by the ground (sea, road and grass mixed) and by the hillside next to the road. */
const GROUND: Rgb = [0.13, 0.125, 0.1];
const HILLSIDE: Rgb = [0.27, 0.23, 0.15];
/** Share of the light from above that comes off the hillside instead of the sky. Used on Low; see SkyDome for the others. */
const HILLSIDE_SHARE = 0.145;
/** The blurred picture of the sky used for ambient light is taken again when the sun has moved this far, radians. */
const RECAPTURE_ANGLE = 0.012;

export class Atmosphere {
  /** Unit vector towards the sun, local axes (x east, y up, z south). Change it with setSun. */
  readonly sunDirection = new THREE.Vector3(...SUN).normalize();
  readonly sun = new SunLight(0xffffff, 1);
  /** Null on Low. */
  readonly shadows: SunShadows | null;
  /** Ambient light on Low. Medium and High use a photo of the sky instead (scene.environment), and so does every material that wears it by itself. */
  readonly ambient = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  /** That photo. On Low only the vehicles wear it (render/VehicleSky.ts). */
  sky: THREE.Texture | null = null;
  readonly dome: SkyDome;
  /** Light on a surface facing the sun, and light from the whole sky on flat ground. */
  readonly sunlight = new THREE.Color();
  readonly skylight = new THREE.Color();
  private readonly table = new SkyTable();
  private readonly hazeAmount: HazeAmount = { ...HAZE };
  private readonly fog = new THREE.FogExp2(0xffffff);
  private readonly captured = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene, preset: GraphicsPreset) {
    this.shadows = preset.shadows && new SunShadows(preset.shadows.mapSize, preset.shadows.distance);
    if (this.shadows) {
      this.sun.shadow = this.shadows as unknown as SunLightShadow;
      this.sun.castShadow = true;
    }
    this.ambient.visible = preset.name === 'low';
    this.dome = new SkyDome(this.sunDirection);
    scene.background = null;
    scene.fog = this.fog; // switches haze on in every material; haze.ts decides what it looks like
    scene.add(this.sun, this.ambient, this.dome.mesh);
    this.rebuild();
  }

  get haze(): Readonly<HazeAmount> {
    return this.hazeAmount;
  }

  /** `density` is the light lost per metre at sea level (5e-5 clear, 5e-4 misty, 0.01 fog), `height` how high it reaches. */
  setHaze(density: number, height = this.hazeAmount.height): void {
    this.hazeAmount.density = density;
    this.hazeAmount.height = height;
    this.captured.set(0, 0, 0);
    this.rebuild();
  }

  /** Moves the sun. `direction` points from the ground towards it. Takes about 10 ms, so not for every frame. */
  setSun(direction: THREE.Vector3): void {
    this.sunDirection.copy(direction).normalize();
    this.rebuild();
  }

  private rebuild(): void {
    const { table, sunDirection: s } = this;
    table.build(s.y, this.hazeAmount, SUNLIGHT);
    this.sunlight.setRGB(...table.sun);
    this.skylight.setRGB(...table.sky);
    this.sun.position.copy(s);
    this.sun.intensity = Math.max(...table.sun, 1e-4);
    this.sun.color.copy(this.sunlight).multiplyScalar(1 / this.sun.intensity);
    const up = Math.max(0, s.y);
    const thrownBack = (albedo: Rgb): THREE.Color => new THREE.Color(...(albedo.map((a, k) => a * (table.sun[k]! * up + table.sky[k]!)) as Rgb));
    const ground = thrownBack(GROUND);
    const hill = thrownBack(HILLSIDE);
    this.ambient.color.copy(this.skylight).lerp(hill, HILLSIDE_SHARE);
    this.ambient.groundColor.copy(ground);
    this.dome.refresh(table, ground.multiplyScalar(1 / Math.PI), hill.multiplyScalar(1 / Math.PI));
    setHaze(this.hazeAmount, s, table.hazeLight);
    this.fog.color.setRGB(...table.hazeLight.base);
    this.fog.density = this.hazeAmount.density;
  }

  /** The renderer calls this before drawing a frame. */
  prepare(gl: THREE.WebGLRenderer): void {
    if (this.captured.angleTo(this.sunDirection) < RECAPTURE_ANGLE) return;
    this.sky = this.dome.capture(gl);
    this.captured.copy(this.sunDirection);
    if (!this.ambient.visible) this.scene.environment = this.sky;
  }

  /** Called every frame. The sun stands still for now, so there is nothing to do. */
  update(_camera: THREE.PerspectiveCamera, _dt: number): void {}

  dispose(scene: THREE.Scene): void {
    scene.remove(this.sun, this.ambient, this.dome.mesh);
    scene.environment = null;
    scene.fog = null;
    this.dome.dispose();
    this.sun.dispose();
  }
}

// ---------------------------------------------------------------- tell three.js that nothing needs both: the photo of the sky and the ambient light
const chunks = THREE.ShaderChunk as Record<string, string>;
for (const name of ['lights_pars_begin', 'lights_fragment_begin']) {
  const before = chunks[name]!;
  chunks[name] = before.replace('#if ( NUM_HEMI_LIGHTS > 0 )', '#if ( NUM_HEMI_LIGHTS > 0 ) && ! defined( USE_ENVMAP )');
  if (chunks[name] === before) throw new Error(`three.js r${THREE.REVISION} changed how it adds up ambient light; Atmosphere.ts needs a look`);
}
