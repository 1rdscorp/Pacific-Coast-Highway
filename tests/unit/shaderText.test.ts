/** Looks through the text of all shaders for two things that GLSL leaves open. There every graphics card may do as it likes, and the one in front of the player may do something else. */
import { beforeAll, describe, expect, it } from 'vitest';
import { random } from '../../src/core/math';
import { openQuestions } from './shaderFlow';
import { closing, shaderText, type Piece } from './shaderText';

let pieces: Piece[];
beforeAll(async () => { pieces = await shaderText(); });

/** What stands between commas, but not inside of brackets. */
function list(text: string): string[] {
  const parts = [''];
  for (let k = 0; k < text.length; k++) {
    const end = '([{'.includes(text[k]!) ? closing(text, k) + 1 : k + 1;
    if (text[k] === ',') parts.push('');
    else parts[parts.length - 1] += text.slice(k, end);
    k = end - 1;
  }
  return parts.map((part) => part.trim());
}

const VARIABLE = /(?<![\w.])[A-Za-z_]\w*(?:\.\w+)*(?![\w.(])/g;
const { abs, min, max, sqrt } = Math;
const FORMULAS = { abs, min, max, sqrt, mix: (a: number, b: number, t: number) => a + (b - a) * t, vec2: (v: number) => v, vec3: (v: number) => v };
/** Whether the first of two numbers in a shader is never below the second, whatever the variables in them are between 0 and 1. If they have no variable in common nobody can tell. */
function backwards(a: string, b: string): boolean {
  const variables = (text: string): string[] => text.match(VARIABLE) ?? [];
  const [inA, inB] = [variables(a), variables(b)];
  if (`${a}${b}`.includes('$') || (inA.some((one) => !inB.includes(one)) && inB.some((one) => !inA.includes(one)))) return false;
  const all = [...new Set([...inA, ...inB])];
  const at = (text: string) => new Function('v', ...Object.keys(FORMULAS), `return ${text.replace(VARIABLE, (name) => `v[${all.indexOf(name)}]`)};`) as (...args: unknown[]) => number;
  const [first, second, rnd] = [at(a), at(b), random(1)];
  return Array.from({ length: 20 }, () => all.map(() => 0.01 + 0.99 * rnd())).every((v) => first(v, ...Object.values(FORMULAS)) >= second(v, ...Object.values(FORMULAS)));
}
/** The edges of every smoothstep() in a text that are not in order. */
const mixedUp = (text: string): string[] => [...text.matchAll(/\bsmoothstep\(/g)].flatMap(({ index }) => {
  const open = index + 'smoothstep'.length;
  const call = text.slice(open + 1, closing(text, open));
  const [from, to] = list(call);
  return backwards(from!, to!) ? [`smoothstep(${call})`] : [];
});

describe('the shaders', () => {
  it('are all looked at, with their settings filled in', () => {
    expect(new Set(pieces.map(({ file }) => file)).size).toBeGreaterThan(75);
    expect(pieces.filter(({ text }) => !text.includes('${')).length).toBeGreaterThan(150);
    expect(pieces.some(({ text }) => text.includes('gl_FragColor'))).toBe(true);
  });

  it('hand smoothstep() the lower edge first: with edges that run backwards it promises nothing', () => {
    expect(mixedUp('smoothstep(0.0, 1.0, x) + smoothstep(1.0, 0.5 * (1.0 + 0.2), f(x, y)) + smoothstep(edge, edge + 0.1, x)')).toEqual(['smoothstep(1.0, 0.5 * (1.0 + 0.2), f(x, y))']);
    expect(mixedUp('smoothstep(soft, -soft, x); smoothstep(1.0, 0.3 + 0.45 * mix(0.1, 1.0, v.x), x); smoothstep(0.5, 0.5, x); smoothstep(low, high, x)').length).toBe(3);
    expect(pieces.reduce((sum, { text }) => sum + text.split('smoothstep(').length - 1, 0)).toBeGreaterThan(400);
    expect([...new Set(pieces.flatMap(({ file, text }) => mixedUp(text).map((one) => `${file}: ${one}`)))]).toEqual([]);
  });

  it('read textures with automatic levels, and ask for differences between pixels, only where the neighbours are sure to do the same', () => {
    const found = (text: string) => openQuestions([{ file: 'here', text: `uniform float wet; uniform sampler2D map; varying vec2 vAt;
      vec4 look(vec2 at) { return texture2D(map, at); } float much() { return 2.0 * wet; } void main() { ${text} }` }]).length;
    expect(found('vec4 c = look(vAt); if (wet > 0.5) c = texture2D(map, 2.0 * vAt); float a = much() + 1.0; if (a > 1.0) { c += look(vAt); }')).toBe(0);
    expect(found('vec4 c = vec4(0.0); if (vAt.x > 0.5) c = textureLod(map, vAt, 0.0); else c = textureGrad(map, vAt, vec2(0.0), vec2(0.0));')).toBe(0);
    expect(found('vec4 c = vec4(0.0); if (vAt.x > 0.5) c.a = 1.0; else if (vAt.y > 0.5) { c.a = 0.5; } c += look(vAt);')).toBe(0);
    expect(found('if (vAt.x > 0.5) { gl_FragColor = texture2D(map, vAt); }')).toBe(1);
    expect(found('vec4 c = vec4(0.0); if (vAt.x > 0.5) c.a = 1.0; else if (wet > 0.1) c = look(vAt);')).toBe(1);
    expect(found('float a = vAt.x; if (a < 0.1) discard; vec2 d = fwidth(vAt);')).toBe(1);
    expect(found('for (int k = 0; k < 3; k++) { if (vAt.y > 0.2) continue; gl_FragColor += look(vAt); }')).toBe(1);
    expect(openQuestions(pieces)).toEqual([]);
  });
});
