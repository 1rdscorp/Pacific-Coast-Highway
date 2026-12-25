/**
 * Loads the GLB models listed in public/models/models.json. Replace any GLB with your own Blender
 * export of the same name and it appears in the game; docs/MODELS.md lists sizes, axes and node names.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadBytes, loadJson, LostDownload, MANY } from '../core/files';
import { putRight } from './fromBlender';

/** `made` and `custom` are for tools/models/build.mjs, which must not overwrite your own models. */
export interface ModelEntry { file: string; about: string; nodes?: string[]; made?: string; custom?: boolean }
export interface ModelManifest { format: number; models: Record<string, ModelEntry> }

export class ModelLibrary {
  private manifest: Promise<ModelManifest> | null = null;
  private readonly cache = new Map<string, Promise<THREE.Group>>();
  private readonly loader = new GLTFLoader();

  /**
   * `report` tells the player about a model that cannot be used; without it only the browser console does. `prepare` gets every model once, when it has
   * arrived, and may change it.
   */
  constructor(private readonly base: string, private readonly report?: (message: string) => void, private readonly prepare?: (id: string, model: THREE.Group) => void) {}

  /** A fresh copy of a model. Geometry and materials are shared between copies. */
  async get(id: string): Promise<THREE.Group> {
    if (!this.manifest) {
      this.manifest = loadJson<ModelManifest>(`${this.base}models.json`, MANY);
      this.manifest.catch(() => (this.manifest = null)); // the next model may have better luck
    }
    let model = this.cache.get(id);
    if (!model) {
      model = this.manifest.then(async (m) => {
        const entry = m.models[id];
        if (!entry) throw new Error(`models.json has no entry called "${id}"`);
        const bytes = await loadBytes(this.base + entry.file, MANY);
        if (new TextDecoder().decode(bytes.subarray(0, 4)) !== 'glTF') {
          throw new Error(`Model ${entry.file} is not a GLB file. In Blender choose File, Export, glTF 2.0, with the format glTF Binary (.glb).`);
        }
        try {
          const { scene } = await this.loader.parseAsync(bytes.buffer, this.base);
          const missing = putRight(scene, entry.nodes ?? []);
          if (missing.length) console.warn(`Model ${entry.file} has no object called ${missing.join(' or ')} (see docs/MODELS.md)`);
          this.prepare?.(id, scene);
          return scene as THREE.Group;
        } catch (e) {
          const why = reason(e);
          throw new Error(`Model ${entry.file} could not be read: ${why}${/draco|meshopt|ktx/i.test(why) ? ' Export it with compression off.' : ''}`, { cause: e });
        }
      });
      this.cache.set(id, model);
      model.catch((e: unknown) => {
        this.cache.delete(id);
        console.error(e);
        this.report?.(e instanceof LostDownload ? 'A model could not be loaded. Check your internet connection.' : reason(e));
      });
    }
    return (await model).clone(true) as THREE.Group;
  }

  /** Tells the player about a model that can be read but will not work as it is. */
  complain(message: string): void {
    console.warn(message);
    this.report?.(message);
  }

  /** There is something about these models that the game cannot cope with. From now on they are as good as models that cannot be read. */
  refuse(ids: readonly string[], why: unknown): void {
    console.error(why);
    for (const id of ids) {
      const none = Promise.reject<THREE.Group>(why);
      none.catch(() => {}); // whoever asks for it hears of it
      this.cache.set(id, none);
    }
    this.report?.(`The game cannot use your ${ids.map((id) => `${id}.glb`).join(' or ')} and shows a plain shape instead. `
      + `To find out what is to blame, export it again without some of its objects. Details: ${reason(why)}`);
  }

  /** The meshes of a model baked into its own frame, ready for instancing. */
  async parts(id: string): Promise<{ geometry: THREE.BufferGeometry; material: THREE.Material; name: string }[]> {
    const g = await this.get(id);
    g.updateMatrixWorld(true);
    const out: { geometry: THREE.BufferGeometry; material: THREE.Material; name: string }[] = [];
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geometry = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld);
      out.push({ geometry, material: o.material as THREE.Material, name: o.name });
    });
    return out;
  }
}

const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e));
