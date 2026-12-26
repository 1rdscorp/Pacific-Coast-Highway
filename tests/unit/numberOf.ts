import type * as THREE from 'three';

/** What a shader is told under a name, when oneList() of render/oneList.ts has put it on the list of its material. */
export function numberOf({ uniforms, vertexShader }: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }, name: string): number[] {
  const [, row, places = 'xyzw'] = new RegExp(`#define ${name} ownNumbers\\[(\\d+)\\](?:\\.(\\w+))?`).exec(vertexShader) ?? [];
  if (!row) throw new Error(`${name} is not on the list`);
  return [...places].map((place) => (uniforms.ownNumbers!.value as Float32Array)[4 * Number(row) + 'xyzw'.indexOf(place)]!);
}
