import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { drawByShader } from '../../src/render/drawOrder';

interface Item { id: number; material: THREE.Material; groupOrder: number; renderOrder: number; materialVariant: number; z: number }

/** The sorting as three.js gets it. `shaders` tells which shader a material has, if it has been drawn before. */
function sorting(shaders: Map<THREE.Material, number>): (a: Item, b: Item) => number {
  let sort: unknown;
  drawByShader({
    properties: { get: (m: THREE.Material) => (shaders.has(m) ? { currentProgram: { id: shaders.get(m) } } : {}) },
    setOpaqueSort: (f: unknown) => { sort = f; },
  } as unknown as THREE.WebGLRenderer);
  return sort as (a: Item, b: Item) => number;
}

describe('the order in which solid things are drawn', () => {
  const material = () => new THREE.MeshStandardMaterial();
  const [land, road, leaves, grass] = [material(), material(), material(), material()];
  const shaders = new Map<THREE.Material, number>([[land, 8], [road, 3], [leaves, 8], [grass, 3]]);
  let id = 0;
  const item = (material: THREE.Material, more: Partial<Item> = {}): Item => ({ id: id++, material, groupOrder: 0, renderOrder: 0, materialVariant: 0, z: 0, ...more });
  const drawn = (items: Item[]) => items.sort(sorting(shaders)).map((i) => i.material);

  it('brings together what has the same shader, and within that what wears the same material', () => {
    expect(drawn([item(land), item(road), item(leaves), item(grass), item(land), item(leaves), item(road)])).toEqual([road, road, grass, land, land, leaves, leaves]);
  });

  it('is the one that was asked for where somebody has asked for one', () => {
    expect(drawn([item(land, { renderOrder: 1 }), item(leaves), item(road, { groupOrder: 1 }), item(grass, { renderOrder: 2 })])).toEqual([leaves, land, grass, road]);
  });

  it('is from near to far for the same material', () => {
    const items = [0.9, 0.2, 0.5].map((z) => item(land, { z })).sort(sorting(shaders));
    expect(items.map((i) => i.z)).toEqual([0.2, 0.5, 0.9]);
  });

  it('knows no shader for what is drawn for the first time, and learns it then', () => {
    const fresh = new THREE.MeshStandardMaterial();
    const known = new Map(shaders);
    const sort = sorting(known);
    const items = () => [item(land), item(fresh), item(road)].sort(sort).map((i) => i.material);
    expect(items()).toEqual([fresh, road, land]);
    known.set(fresh, 5);
    expect(items()).toEqual([road, fresh, land]);
  });
});
