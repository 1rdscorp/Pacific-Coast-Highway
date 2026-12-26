/**
 * Asks for the shaders with which things are painted into shadow pictures. three.js makes each of them only at the moment when it needs it, and the page stands still meanwhile: that would
 * happen again and again on the road, whenever something of another kind comes near enough to throw a shadow.
 *
 * Which shader it takes depends on the object, on the side of its triangles that throws the shadow, on whether there is a picture on it, which might have holes, and on the lights of the
 * scene. It is asked here with exactly the same, so that it finds what it needs later. After each one it hands back, so that somebody can wait for it (stages.ts).
 */
import * as THREE from 'three';
import type { Wanted } from './stages';

type Looks = THREE.Material & Partial<Pick<THREE.MeshStandardMaterial, 'map' | 'alphaMap'>>;
type Thing = THREE.Mesh<THREE.BufferGeometry, Looks | Looks[]>;

/** What three.js uses for everything that does not bring a material of its own for this. It finds the shaders of one by what is in them, not by who has asked for them. */
const plain = new THREE.MeshDepthMaterial();
/** The side that throws the shadow if a material does not say it: the one away from the sun. */
const AWAY = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as const;
/** Land changes its side with the distance (TileView.ts), and what comes later may have one or the other. */
const EITHER = [THREE.BackSide, THREE.DoubleSide] as const;

/** Bridges and houses only come when one gets near them. They are of one of these kinds: a single thing, many copies, and copies in colours of their own; and all of them with a picture or without. */
const LATER: readonly Thing[] = [null, new THREE.Texture()].flatMap((map) => {
  const [box, looks] = [new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map })];
  const [many, coloured] = [new THREE.InstancedMesh(box, looks, 1), new THREE.InstancedMesh(box, looks, 1)];
  coloured.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
  return [new THREE.Mesh(box, looks), many, coloured];
});

/** For these things in a scene, and for whatever may come later. */
export function* shadowShaders(gl: THREE.WebGLRenderer, { things, scene }: Wanted, camera: THREE.Camera): Generator<void> {
  if (!gl.shadowMap.enabled) return;
  const asked = new Set<string>();
  function* ask(thing: Thing, { map, alphaMap, alphaToCoverage, alphaTest }: Looks, depth: THREE.Material, sides: readonly THREE.Side[]): Generator<void> {
    const { instanceColor } = thing as unknown as THREE.InstancedMesh;
    for (const side of sides) {
      // three.js hands the pictures of the thing on to the material for its shadow, and where a hole in them begins
      Object.assign(depth, { map: map ?? null, alphaMap: alphaMap ?? null, alphaTest: alphaToCoverage ? 0.5 : alphaTest });
      const holes = [map?.channel, alphaMap?.channel, depth.alphaTest > 0];
      const kind = [depth.type, depth.customProgramCacheKey(), side, thing instanceof THREE.InstancedMesh, !!instanceColor, !!thing.geometry.attributes.normal, ...holes].join();
      if (asked.has(kind)) continue;
      asked.add(kind);
      depth.side = side;
      const stand = Object.create(thing, { material: { value: depth } }) as THREE.Object3D;
      const { fog, environment } = scene;
      scene.fog = scene.environment = null; // shadows are painted without either
      gl.compile({ traverse: (visit: (o: THREE.Object3D) => void) => visit(stand), traverseVisible: () => {} } as unknown as THREE.Object3D, camera, scene);
      Object.assign(scene, { fog, environment });
      yield;
    }
  }
  for (const thing of LATER) yield* ask(thing, thing.material as Looks, plain, EITHER);
  for (const thing of things as readonly Thing[]) {
    if (!(thing instanceof THREE.Mesh && (thing.castShadow || thing.customDepthMaterial))) continue;
    for (const looks of [thing.material].flat()) yield* ask(thing, looks, thing.customDepthMaterial ?? plain, looks.shadowSide === null ? [AWAY[looks.side]] : EITHER);
  }
}
