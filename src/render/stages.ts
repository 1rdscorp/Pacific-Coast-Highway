/** Having the shaders of things made before one sees them. Otherwise the page would stand still for each of them, at the moment when it is painted for the first time. */
import * as THREE from 'three';

/**
 * Scenes of their own beside that of the game: they fill textures, or add something to the finished picture. Each is on this list while it is in use, so that the renderer can have the
 * shaders of all of them made at the same time as those of the game.
 */
export const stages = new Set<THREE.Scene>();

/** What three.js knows about a shader, besides what its types say. `getUniforms` asks the driver, the first time, what numbers it takes. */
export interface Program { program: WebGLProgram; isReady(): boolean; getUniforms(): unknown }
export const programsOf = (gl: THREE.WebGLRenderer): Program[] => gl.info.programs as unknown as Program[];

/**
 * Whether the browser makes shaders beside the page and tells when each is ready, as Chrome and Edge do. Firefox does not: `isReady` is always true there, and whoever asks a shader for anything waits
 * for all that have been asked for so far. So there they have to be asked for one at a time.
 */
export const sideBySide = (gl: THREE.WebGLRenderer): boolean => gl.extensions.has('KHR_parallel_shader_compile');

/** Things that shaders are wanted for, and the scene whose light falls on them. */
export interface Wanted { things: readonly THREE.Object3D[]; scene: THREE.Scene }

type Worn = Partial<Pick<THREE.InstancedMesh, 'geometry' | 'material' | 'customDepthMaterial' | 'instanceColor' | 'isInstancedMesh'>>
  & { isBatchedMesh?: boolean; isSkinnedMesh?: boolean; isPoints?: boolean; castShadow: boolean };

/** What a shader depends on besides the material: facts about the thing that wears it, as three.js looks at them. */
function kindOf({ geometry, isInstancedMesh, instanceColor, isBatchedMesh, isSkinnedMesh, isPoints, castShadow }: Worn): number {
  const { attributes: { position, normal, tangent, uv, color }, morphAttributes } = geometry!;
  const facts = [isInstancedMesh, instanceColor, isBatchedMesh, isSkinnedMesh, isPoints, castShadow, position, normal, tangent, uv, color?.itemSize === 4, morphAttributes.position];
  let kind = 0;
  for (let k = 0; k < facts.length; k++) if (facts[k]) kind += 1 << k;
  return kind;
}
/** There are not more kinds than this. */
const KINDS = 2 ** 12;

/** Finds the things in a scene that may need a shader which nobody has asked for: those that wear a new material, or are the first of their kind to wear it. */
export class Newcomers {
  private known = new WeakMap<THREE.Material, Set<number>>();

  /** Everything is new again, for example because another picture quality needs other shaders. */
  forget(): void {
    this.known = new WeakMap();
  }

  in(scene: THREE.Scene): Wanted {
    const things: THREE.Object3D[] = [];
    scene.traverse((thing) => { if (this.isNew(thing as Worn)) things.push(thing); });
    return { things, scene };
  }

  private isNew(thing: Worn): boolean {
    const { geometry, material, customDepthMaterial } = thing;
    if (!geometry || !material) return false;
    const kind = kindOf(thing);
    let news = false;
    for (const looks of [material, customDepthMaterial ?? []].flat()) {
      let known = this.known.get(looks);
      if (!known) this.known.set(looks, (known = new Set()));
      const worn = looks.version * KINDS + kind; // the version goes up when a material changes in such a way that it takes another shader
      if (known.has(worn)) continue;
      known.add(worn);
      news = true;
    }
    return news;
  }
}

/** Asks for the shaders of these things. After every new one it hands back what share of the things is done. */
export function* shadersOf(gl: THREE.WebGLRenderer, wanted: readonly Wanted[], camera: THREE.Camera): Generator<number> {
  const all = wanted.reduce((sum, { things }) => sum + things.length, 0);
  let done = 0;
  for (const { things, scene } of wanted) {
    for (let k = 0; k < things.length;) {
      const known = programsOf(gl).length;
      // compile() of three.js takes a whole scene. Here it gets the next few things, up to the first one that brings a new shader
      const few = { traverseVisible: () => {}, traverse: (visit: (o: THREE.Object3D) => void) => { while (k < things.length && programsOf(gl).length === known) visit(things[k++]!); } };
      gl.compile(few as unknown as THREE.Object3D, camera, scene);
      yield (done + k) / all;
    }
    done += things.length;
  }
}

/** three.js makes other shaders for a picture with real light in it than for the page. This stands in for the picture while they are asked for. */
const PICTURE = new THREE.WebGLRenderTarget(1, 1);
const CAMERA = new THREE.Camera();
/** Milliseconds between two looks at whether they are ready, or between two shaders where the page stands still for each. */
const PAUSE = 10;

/** For something that arrives while one is driving: asks for its shaders, in the light of this scene, and is done when they are there. Only then put it into the scene. */
export async function shadersFor(thing: THREE.Object3D, { gl, scene }: { gl: THREE.WebGLRenderer; scene: THREE.Scene }): Promise<void> {
  const pause = () => new Promise((again) => { setTimeout(again, PAUSE); });
  const things: THREE.Object3D[] = [];
  thing.traverse((part) => things.push(part));
  const [steps, known] = [shadersOf(gl, [{ things, scene }], CAMERA), new Set(programsOf(gl))];
  for (let more = true; more;) {
    const target = gl.getRenderTarget();
    gl.setRenderTarget(PICTURE);
    more = !steps.next().done;
    gl.setRenderTarget(target);
    if (sideBySide(gl)) continue;
    for (const program of programsOf(gl)) if (!known.has(program)) program.getUniforms();
    await pause();
  }
  // compileAsync() of three.js waits in the same way, but it complains in the console about every browser that cannot tell when a shader is ready
  while (!programsOf(gl).every((program) => program.isReady())) await pause();
}
