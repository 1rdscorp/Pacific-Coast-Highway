/** Which shaders for shadows are asked for ahead of time (src/render/shadowShaders.ts). That three.js needs no others later is watched in the browser: tests/e2e/budget.mjs. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { shadowShaders } from '../../src/render/shadowShaders';

const shape = new THREE.BoxGeometry();
const { FrontSide, BackSide, DoubleSide } = THREE;

type Kind = [name: string, side: number, copies: boolean, picture: boolean, holes: boolean];
/** A scene in the haze, and what is asked for it: kind of material, side of the triangles, many copies or one, and whether there is a picture on it, and holes in that. */
function asked(...things: THREE.Mesh[]): Kind[] {
  const scene = new THREE.Scene().add(...things);
  const fog = new THREE.FogExp2(0xffffff);
  const environment = new THREE.Texture();
  Object.assign(scene, { fog, environment });
  const list: Kind[] = [];
  const compile = (stage: THREE.Object3D, _: THREE.Camera, lit: THREE.Scene) => {
    expect([lit, lit.fog, lit.environment], 'with the lights of the scene, but without its haze').toEqual([scene, null, null]);
    stage.traverse((o) => {
      const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshDepthMaterial>;
      expect(mesh.isMesh && mesh.geometry).toBeTruthy();
      const { name, type, side, map, alphaTest } = mesh.material;
      list.push([name || type, side, mesh instanceof THREE.InstancedMesh, !!map, alphaTest > 0]);
    });
  };
  let steps = 0;
  for (const _ of shadowShaders({ shadowMap: { enabled: true }, compile } as unknown as THREE.WebGLRenderer, { things, scene }, new THREE.PerspectiveCamera())) {
    expect(list.length, 'one with every step').toBe(++steps);
    expect([scene.fog, scene.environment], 'and nobody else misses the haze meanwhile').toEqual([fog, environment]);
  }
  return list;
}
const casting = <T extends THREE.Mesh>(mesh: T, custom?: THREE.Material): T => Object.assign(mesh, { castShadow: true, ...(custom && { customDepthMaterial: custom }) });
const looks = (side: THREE.Side, shadowSide: THREE.Side | null = null) => new THREE.MeshStandardMaterial({ side, shadowSide });

/** Whatever may come later without a material of its own: single things, copies, and copies in colours of their own, without a picture and with one. */
const LATER: Kind[] = [false, true].flatMap((picture) => [false, true, true].flatMap((copies) => [BackSide, DoubleSide].map((side): Kind => ['MeshDepthMaterial', side, copies, picture, false])));

it('asks for whatever may come later, whether it is in the scene or not', () => {
  expect(asked()).toEqual(LATER);
  const [plain, open] = [casting(new THREE.Mesh(shape, looks(FrontSide))), casting(new THREE.Mesh(shape, looks(DoubleSide)))];
  const painted = casting(new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ map: new THREE.Texture() }), 3));
  expect(asked(plain, plain.clone(), open, painted), 'each only once').toEqual(LATER);
});

it('goes by the picture on a thing and the holes in it, as three.js does', () => {
  const fence = casting(new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ map: new THREE.Texture(), alphaTest: 0.4, side: DoubleSide })));
  const soft = casting(new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ map: new THREE.Texture(), alphaToCoverage: true })));
  expect(asked(fence, soft).slice(LATER.length)).toEqual([['MeshDepthMaterial', DoubleSide, false, true, true], ['MeshDepthMaterial', BackSide, false, true, true]]);
});

it('asks for a material of its own with the side of the triangles that throws the shadow', () => {
  const custom = new THREE.MeshDepthMaterial({ name: 'leaves' });
  const leaves = casting(new THREE.Mesh(shape, looks(DoubleSide)), custom);
  custom.customProgramCacheKey = () => 'leaves';
  expect(asked(leaves, leaves.clone(), new THREE.Mesh(shape, looks(FrontSide))).slice(LATER.length)).toEqual([['leaves', DoubleSide, false, false, false]]);
});

it('asks for both sides of the land, which changes them with the distance, also while it is too far away to throw a shadow', () => {
  const depth = new THREE.MeshDepthMaterial({ name: 'land' });
  depth.customProgramCacheKey = () => 'land';
  const land = Object.assign(new THREE.Mesh(shape, looks(FrontSide, BackSide)), { customDepthMaterial: depth });
  expect(asked(land).slice(LATER.length)).toEqual([BackSide, DoubleSide].map((side) => ['land', side, false, false, false]));
});

it('asks for nothing on Low, which has no shadows', () => {
  const compile = () => { throw new Error('nobody needs that'); };
  const things = [casting(new THREE.Mesh(shape, looks(FrontSide)))];
  const steps = shadowShaders({ shadowMap: { enabled: false }, compile } as unknown as THREE.WebGLRenderer, { things, scene: new THREE.Scene() }, new THREE.PerspectiveCamera());
  expect([...steps]).toEqual([]);
});
