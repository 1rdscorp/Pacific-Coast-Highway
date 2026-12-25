/** Everything you can see outside the car, for one map section. */
import * as THREE from 'three';
import type { ModelLibrary } from '../assets/ModelLibrary';
import { TextureLibrary } from '../assets/TextureLibrary';
import type { GraphicsPreset } from '../config/graphics';
import type { FloatingOrigin } from '../core/origin';
import { Ground } from '../map/Ground';
import type { MapSection } from '../map/MapSection';
import type { Breakable } from '../physics/Breakable';
import type { Trunk } from '../physics/TreeColliders';
import { Atmosphere } from './atmosphere/Atmosphere';
import type { ViewInfo, WorldContext, WorldPart } from './context';
import { Ocean } from './ocean/Ocean';
import { Plants } from './plants/Plants';
import { Road } from './road/Road';
import { Signs } from './signs/Signs';
import { Bridges } from './structures/Bridges';
import { Buildings } from './structures/Buildings';
import { Guardrails } from './structures/Guardrails';
import { Terrain } from './terrain/Terrain';

export class World {
  readonly ctx: WorldContext;
  readonly terrain: Terrain;
  readonly road: Road;
  readonly ocean: Ocean;
  /** Signs and posts that give way when they are hit. More are added as their models arrive. */
  readonly breakables: Breakable[] = [];
  /** Plants right in front of the camera are in the way, because it looks at something behind them. */
  clearing = false;
  private readonly plants: Plants;
  private readonly bridges: Bridges;
  private readonly parts: WorldPart[] = [];
  private readonly unshift: () => void;
  private readonly view: ViewInfo;

  constructor(gl: THREE.WebGLRenderer, scene: THREE.Scene, origin: FloatingOrigin, section: MapSection, graphics: GraphicsPreset, assets: string, models: ModelLibrary) {
    const root = new THREE.Group();
    root.name = 'map';
    root.position.set(-origin.x, 0, -origin.z);
    scene.add(root);
    this.unshift = origin.events.on('shift', () => {
      root.position.set(-origin.x, 0, -origin.z);
      root.updateMatrixWorld(true);
    });
    this.ctx = {
      gl, scene, root, origin, section, graphics, assets, models,
      ground: new Ground(section),
      textures: new TextureLibrary(`${assets}textures/`, graphics.anisotropy),
      atmosphere: new Atmosphere(scene, graphics),
    };
    this.terrain = new Terrain(this.ctx);
    this.road = new Road(this.ctx);
    this.ocean = new Ocean(this.ctx);
    this.plants = new Plants(this.ctx);
    this.bridges = new Bridges(this.ctx);
    this.parts.push(
      this.terrain, this.road, this.ocean, this.bridges, new Guardrails(this.ctx, this.breakables),
      new Signs(this.ctx, this.breakables), new Buildings(this.ctx), this.plants,
    );
    this.view = { camera: null as unknown as THREE.PerspectiveCamera, x: 0, y: 0, z: 0, behind: null, clearing: false, dt: 0, time: 0 };
  }

  /** `behind` is a camera that sees everything that the mirrors show, if they show anything now. */
  update(camera: THREE.PerspectiveCamera, dt: number, behind: THREE.PerspectiveCamera | null = null): void {
    const v = this.view;
    v.camera = camera;
    v.behind = behind;
    v.clearing = this.clearing;
    v.x = this.ctx.origin.toMapX(camera.position.x);
    v.y = camera.position.y;
    v.z = this.ctx.origin.toMapZ(camera.position.z);
    v.dt = dt;
    v.time += dt;
    this.ctx.section.update(v.x, v.z, this.ctx.graphics.stream);
    this.ctx.atmosphere.update(camera, dt);
    for (const p of this.parts) p.update(v);
  }

  /** True when everything near the camera has arrived and is on screen. */
  isReady(x: number, z: number): boolean {
    return this.ctx.section.isReady(x, z, this.ctx.graphics.stream) && this.terrain.waitingTiles === 0;
  }

  /**
   * True when nothing close by is still being built from the map data that has arrived. Until then a coarse
   * stand-in for the land is drawn, which can cover the road.
   */
  get built(): boolean {
    return this.terrain.waitingTiles === 0 && this.road.complete && !this.plants.bare && !this.bridges.waiting;
  }

  /** Tree trunks near a map position, for the physics. */
  trunks(x: number, z: number, reach: number): Trunk[] {
    return this.plants.trunks(x, z, reach);
  }

  /** True for a few seconds after arriving somewhere, while the last plants are put in. */
  get settling(): boolean {
    return this.plants.hurrying;
  }

  dispose(): void {
    this.unshift();
    for (const p of this.parts) p.dispose();
    this.ctx.atmosphere.dispose(this.ctx.scene);
    this.ctx.textures.dispose();
    this.ctx.scene.remove(this.ctx.root);
  }
}
