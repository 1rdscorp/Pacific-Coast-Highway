/** Everything you can see outside the car, for one map section. */
import * as THREE from 'three';
import type { ModelLibrary } from '../assets/ModelLibrary';
import { TextureLibrary } from '../assets/TextureLibrary';
import type { Conditions } from '../conditions/Conditions';
import type { GraphicsPreset } from '../config/graphics';
import type { FloatingOrigin } from '../core/origin';
import { Ground } from '../map/Ground';
import type { MapSection } from '../map/MapSection';
import type { Breakable } from '../physics/Breakable';
import type { Trunk } from '../physics/TreeColliders';
import type { TrafficModels } from '../traffic/draw/TrafficModels';
import { TrafficView } from '../traffic/draw/TrafficView';
import type { TrafficVehicle } from '../traffic/types';
import type { Vehicle, WinchAnchor } from '../vehicles/Vehicle';
import { Atmosphere } from './atmosphere/Atmosphere';
import { Hills } from './atmosphere/Hills';
import { setWet } from './atmosphere/wet';
import './atmosphere/wetPatch';
import type { ViewInfo, WorldContext, WorldPart } from './context';
import { hideInFog } from './inView';
import { Lamps } from './light/Lamps';
import { Ocean } from './ocean/Ocean';
import { SquidBoats } from './ocean/SquidBoats';
import { Plants } from './plants/Plants';
import { Road } from './road/Road';
import { Crags } from './rocks/Crags';
import { Rocks } from './rocks/Rocks';
import { Signs } from './signs/Signs';
import { Bridges } from './structures/Bridges';
import { Buildings } from './structures/Buildings';
import { Cones } from './structures/Cones';
import { Guardrails } from './structures/Guardrails';
import { Terrain } from './terrain/Terrain';
import { anchorsNear } from './trails/Anchors';
import { TrailSigns } from './trails/TrailSigns';
import { WinchPosts } from './trails/WinchPosts';
import { Creeks } from './trails/Creeks';
import { FlungStones } from './trails/FlungStones';
import { Trails } from './trails/Trails';
import { Drips } from './weather/Drips';
import { Rain } from './weather/Rain';
import { Splashes } from './weather/Splashes';

export class World {
  readonly ctx: WorldContext;
  readonly terrain: Terrain;
  readonly road: Road;
  readonly trails: Trails;
  private readonly creeks: Creeks;
  readonly ocean: Ocean;
  /** Signs and posts that give way when they are hit. More are added as their models arrive. */
  readonly breakables: Breakable[] = [];
  /** Plants right in front of the camera are in the way, because it looks at something behind them. */
  clearing = false;
  /** The vehicle of the player, whose lamps light the world. */
  vehicle: Vehicle | null = null;
  /** Everybody else on the road, and whether there will be anybody: then their models are worth a download. */
  traffic: readonly TrafficVehicle[] = [];
  expectsTraffic = false;
  readonly cars: TrafficView;
  /** For deliveries and in the driving school. */
  readonly cones: Cones;
  private readonly plants: Plants;
  private readonly winchPosts: WinchPosts;
  private readonly bridges: Bridges;
  /** Rock faces in front of the smooth land. Null on Low. */
  readonly crags: Crags | null;
  /** Loose rocks on the ground. */
  readonly rocks: Rocks;
  private readonly parts: WorldPart[] = [];
  private readonly unshift: () => void;
  private readonly view: ViewInfo;

  constructor(gl: THREE.WebGLRenderer, scene: THREE.Scene, origin: FloatingOrigin, section: MapSection, graphics: GraphicsPreset, conditions: Conditions, assets: string, models: ModelLibrary, trafficModels: TrafficModels) {
    const root = new THREE.Group();
    root.name = 'map';
    root.position.set(-origin.x, 0, -origin.z);
    scene.add(root);
    this.unshift = origin.events.on('shift', () => {
      root.position.set(-origin.x, 0, -origin.z);
      root.updateMatrixWorld(true);
    });
    const atmosphere = new Atmosphere(scene, graphics, conditions, origin, Hills.of(section), section);
    conditions.bank = atmosphere.bank;
    hideInFog((box) => atmosphere.fogHides.hides(box, this.view.camera.position));
    this.ctx = {
      gl, scene, root, origin, section, graphics, conditions, assets, models,
      ground: new Ground(section),
      textures: new TextureLibrary(`${assets}textures/`, graphics.anisotropy),
      atmosphere,
      lamps: new Lamps(scene, root, atmosphere, conditions, graphics),
    };
    this.ctx.atmosphere.dress(`${assets}sky/`);
    this.terrain = new Terrain(this.ctx);
    this.road = new Road(this.ctx, this.terrain);
    this.trails = new Trails(this.ctx, this.terrain);
    this.creeks = new Creeks(this.ctx);
    this.ocean = new Ocean(this.ctx);
    this.plants = new Plants(this.ctx, () => this.vehicle);
    this.bridges = new Bridges(this.ctx);
    this.crags = graphics.crags && new Crags(this.ctx, this.terrain, graphics.crags);
    this.rocks = new Rocks(this.ctx, this.terrain, graphics.rocks);
    this.cars = new TrafficView(this.ctx, trafficModels, () => this.traffic, () => this.expectsTraffic && this.built);
    this.cones = new Cones(this.ctx, this.breakables);
    this.winchPosts = new WinchPosts(this.ctx);
    this.parts.push(
      this.terrain,
      ...(this.crags ? [this.crags] : []),
      this.rocks,
      new FlungStones(this.ctx, this.rocks, () => this.vehicle),
      this.road,
      this.trails,
      this.creeks,
      this.ocean,
      new SquidBoats(this.ctx),
      this.bridges,
      new Guardrails(this.ctx, this.breakables),
      new Signs(this.ctx, this.breakables),
      new TrailSigns(this.ctx, this.breakables),
      this.winchPosts,
      new Buildings(this.ctx),
      this.cones,
      this.plants,
      this.cars,
      new Rain(this.ctx, () => this.vehicle),
      new Splashes(this.ctx, () => this.vehicle),
      new Drips(this.ctx, () => this.vehicle),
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
    setWet(this.ctx.conditions, v.time);
    this.ctx.atmosphere.update(camera, dt);
    this.ctx.lamps.begin();
    if (this.vehicle) this.ctx.lamps.carry(this.vehicle, dt);
    for (const p of this.parts) p.update(v);
    this.ctx.lamps.end(v);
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
    const { terrain, road, trails, creeks, plants, bridges, crags, rocks, ocean } = this;
    return terrain.waitingTiles === 0 && road.complete && !trails.missing && !creeks.missing && !plants.bare && !bridges.waiting && !crags?.missing && !rocks.missing && ocean.ready;
  }

  /** True when nothing at all is still being put in, near or far: for tests that count what is drawn. */
  get finished(): boolean {
    return this.built && !this.settling && !this.crags?.left && !this.rocks.left;
  }

  /** Tree trunks near a map position, for the physics, and what stands as fast as they do. */
  trunks(x: number, z: number, reach: number): Trunk[] {
    return [...this.plants.trunks(x, z, reach), ...this.winchPosts.trunks(x, z, reach)];
  }

  /** What the winch of a vehicle can hook on to near a map position, nearest first. */
  anchors(x: number, z: number, reach: number): WinchAnchor[] {
    return anchorsNear({ trunks: (...at) => this.plants.trunks(...at), rocks: this.rocks, posts: (...at) => this.winchPosts.near(...at) }, x, z, reach);
  }

  /** True for a few seconds after arriving somewhere, while the last plants are put in. */
  get settling(): boolean {
    return this.plants.hurrying;
  }

  dispose(): void {
    this.unshift();
    hideInFog(null);
    for (const p of this.parts) p.dispose();
    this.ctx.lamps.dispose();
    this.ctx.atmosphere.dispose(this.ctx.scene);
    this.ctx.textures.dispose();
    this.ctx.scene.remove(this.ctx.root);
  }
}
