/** The Pacific: puts together the wave tiles, the shore map, the net of triangles and the water shader. */
import * as THREE from 'three';
import type { LandView } from '../../render/LandView';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { hazeUniforms } from '../atmosphere/haze';
import { paintFoam } from './foamTexture';
import { FULL_TILES, NET, SIMPLE_TILES } from './seaSettings';
import { SeaNet } from './SeaNet';
import { ShoreMap } from './ShoreMap';
import { seaFragmentShader } from './water.glsl';
import { seaVertexShader } from './waves.glsl';
import { WaveTiles } from './WaveTiles';

/** Before all other see-through things, so glass and spray are painted over the sea and not under it. */
const FIRST_OF_CLEAR = -1000;
/** After the land, before the sky. */
const LAST_OF_SOLID = 900;

export class Ocean implements WorldPart {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly net: SeaNet;
  private readonly waves: WaveTiles;
  private readonly shore: ShoreMap;
  private foam: THREE.WebGLRenderTarget | null = null;
  private readonly simple: boolean;
  private readonly time = { value: 0 };
  private readonly patterns = { value: null as THREE.Texture | null };
  private readonly landKnown = { value: 0 };
  private readonly daylight = { value: new THREE.Color() };
  private readonly unshift: () => void;

  constructor(private readonly ctx: WorldContext) {
    this.simple = ctx.graphics.ocean === 'simple';
    const tiles = this.simple ? SIMPLE_TILES : FULL_TILES;
    const net = this.simple ? NET.simple : NET.full;
    this.waves = new WaveTiles(tiles, ctx.graphics.anisotropy);
    this.shore = new ShoreMap(ctx.section);
    this.net = new SeaNet(net.rings, net.spokes);
    const { atmosphere } = ctx;
    const material = new THREE.ShaderMaterial({
      name: 'Sea', fog: false, blending: THREE.NoBlending,
      transparent: !this.simple, // only decides when it is painted: after everything solid
      defines: { TILES: tiles.length },
      uniforms: {
        ...hazeUniforms, ...atmosphere.dome.uniforms, ...this.waves.uniforms, ...this.shore.uniforms, ...this.net.uniforms,
        time: this.time, patterns: this.patterns, sunlight: { value: atmosphere.sunlight }, daylight: this.daylight,
        landKnown: this.landKnown,
      },
      vertexShader: seaVertexShader(tiles, this.simple),
      fragmentShader: seaFragmentShader(tiles, this.simple),
    });
    this.mesh = new THREE.Mesh(this.net.geometry, material);
    this.mesh.name = 'ocean';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = this.simple ? LAST_OF_SOLID : FIRST_OF_CLEAR;
    this.mesh.onBeforeRender = (_gl, _scene, camera) => this.net.fit(camera as THREE.PerspectiveCamera);
    ctx.scene.add(this.mesh);
    this.anchor();
    this.unshift = ctx.origin.events.on('shift', () => this.anchor());
  }

  /** Lets the water show the land under it. Without this it guesses the depth from the distance to the shore. */
  lookAtLand(land: LandView): void {
    if (this.simple) return;
    Object.assign(this.mesh.material.uniforms, land.uniforms);
    this.mesh.onBeforeRender = (gl, _scene, camera) => {
      this.landKnown.value = land.capture(gl, camera) ? 1 : 0;
      this.net.fit(camera as THREE.PerspectiveCamera);
    };
  }

  /** The origin of local coordinates moved: slide all patterns back to where they were on the map. */
  private anchor(): void {
    this.waves.anchor(this.ctx.origin);
    this.shore.anchor(this.ctx.origin);
  }

  update(view: ViewInfo): void {
    this.time.value = view.time;
    view.camera.updateMatrixWorld();
    // whoever looks up at the sky can still have the sea in the truck's mirrors
    this.mesh.visible = this.net.sees(view.camera) || !!view.behind;
  }

  /** Repaints the waves for this moment. The renderer calls this once per frame, before anything else is drawn. */
  prepare(gl: THREE.WebGLRenderer): void {
    if (!this.foam) {
      this.foam = paintFoam(gl, this.ctx.graphics.anisotropy);
      this.patterns.value = this.foam.texture;
      this.shore.paint(gl);
    }
    if (!this.mesh.visible) return;
    this.waves.paint(gl, this.time.value);
    const { sunlight, skylight, sunDirection } = this.ctx.atmosphere;
    this.daylight.value.copy(sunlight).multiplyScalar(Math.max(0, sunDirection.y)).add(skylight).multiplyScalar(1 / Math.PI);
  }

  dispose(): void {
    this.unshift();
    this.ctx.scene.remove(this.mesh);
    this.mesh.material.dispose();
    this.net.dispose();
    this.waves.dispose();
    this.shore.dispose();
    this.foam?.dispose();
  }
}
