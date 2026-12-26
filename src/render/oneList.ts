/**
 * Numbers of its own for a material of which there are many in one picture, such as those of plants and of the tiles of the land.
 *
 * three.js hands every uniform to the graphics card by itself, a call for each, and a dozen for every material that it puts on. So the numbers that never change after a material has been made
 * travel as one list. In the shader they keep their names. This works on the finished text, so whoever writes a shader declares its uniforms as always.
 */
import type * as THREE from 'three';

type Numbers = number | { toArray(): number[] };
interface Shader { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }

/** How many numbers a type has, and what those are called that begin at one of four places. */
const SIZES: Record<string, number> = { float: 1, vec2: 2, vec3: 3, vec4: 4 };
const DECLARED = /^[ \t]*uniform\s+(float|vec[234])\s+([^;{]+);/gm;

/** Call it at the end of onBeforeCompile. `own` are the uniforms that do not change any more. Those that no shader declares, and pictures, are left as they are. */
export function oneList(shader: Shader, own: Record<string, THREE.IUniform<unknown>>): void {
  const types = new Map<string, string>();
  const without = (text: string): string => text.replace(DECLARED, (line, type: string, names: string) => {
    const others = names.split(',').map((name) => name.trim()).filter((name) => {
      if (name in own) types.set(name, type);
      return !(name in own);
    });
    return others.length === names.split(',').length ? line : others.length ? `uniform ${type} ${others.join(', ')};` : '';
  });
  shader.vertexShader = without(shader.vertexShader);
  shader.fragmentShader = without(shader.fragmentShader);
  if (!types.size) return;
  // the large ones first: so what is left of a row has room for the small ones
  const rows: number[] = [];
  const list: number[] = [];
  const names = [...types].sort(([a, one], [b, other]) => SIZES[other]! - SIZES[one]! || (a < b ? -1 : 1)).map(([name, type]) => {
    const size = SIZES[type]!;
    let row = rows.findIndex((used) => used + size <= 4);
    if (row < 0) row = rows.push(0) - 1;
    const from = rows[row]!;
    rows[row] = from + size;
    const value = own[name]!.value as Numbers;
    (typeof value === 'number' ? [value] : value.toArray()).forEach((v, k) => { list[4 * row + from + k] = v; });
    delete shader.uniforms[name];
    return `#define ${name} ownNumbers[${row}]${size < 4 ? `.${'xyzw'.slice(from, from + size)}` : ''}`;
  });
  const head = `uniform highp vec4 ownNumbers[${rows.length}];\n${names.join('\n')}\n`;
  shader.vertexShader = head + shader.vertexShader;
  shader.fragmentShader = head + shader.fragmentShader;
  shader.uniforms.ownNumbers = { value: Float32Array.from({ length: 4 * rows.length }, (_, k) => list[k] ?? 0) };
}
