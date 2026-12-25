/** What every part of the world gets handed when it is built. */
import type * as THREE from 'three';
import type { ModelLibrary } from '../assets/ModelLibrary';
import type { TextureLibrary } from '../assets/TextureLibrary';
import type { GraphicsPreset } from '../config/graphics';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import type { MapSection } from '../map/MapSection';
import type { Atmosphere } from './atmosphere/Atmosphere';

export interface WorldContext {
  gl: THREE.WebGLRenderer;
  /** Scene root, LOCAL coordinates. Lights, sky, sea and vehicles go here. */
  scene: THREE.Scene;
  /** Child of the scene kept at -origin: add things here with MAP coordinates as their position. */
  root: THREE.Group;
  origin: FloatingOrigin;
  section: MapSection;
  ground: Ground;
  graphics: GraphicsPreset;
  /** Address of the folder with maps/, models/, textures/ and signs/. */
  assets: string;
  models: ModelLibrary;
  textures: TextureLibrary;
  atmosphere: Atmosphere;
}

export interface ViewInfo {
  camera: THREE.PerspectiveCamera;
  /** Camera position in map coordinates. */
  x: number; y: number; z: number;
  /** A camera that sees everything that the mirrors show, or null while nobody can see them. */
  behind: THREE.PerspectiveCamera | null;
  /** Plants right in front of the camera shall not be in the way. */
  clearing: boolean;
  dt: number;
  time: number;
}

/** One part of the world: terrain, road, signs... */
export interface WorldPart {
  update(view: ViewInfo): void;
  dispose(): void;
}
