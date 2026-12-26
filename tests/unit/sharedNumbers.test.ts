import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SHARED_GLSL, SharedBlock, sharedNumbers } from '../../src/render/sharedNumbers';
import { SHARED_PICTURES } from '../../src/render/sharedPictures';
import { HAZE_GLSL, setRain } from '../../src/world/atmosphere/haze';
import { WETTEN_GLSL } from '../../src/world/atmosphere/wet';
import { counts, eye, GLOWS, LAMP_GLSL, PAIRS, ROWS } from '../../src/world/light/lampShader';

const texts = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts')).map((file) => [file, readFileSync(join('src', file), 'utf8')] as const);
const OWN = join('render', 'sharedNumbers.ts');
const NAMES = Object.keys(sharedNumbers) as (keyof typeof sharedNumbers)[];

describe('the numbers that all shaders share', () => {
  it('have room for all that is written into them', () => {
    expect(sharedNumbers.lampValues).toHaveLength(4 * (ROWS * (PAIRS + GLOWS) + 2));
    expect([counts.length, eye.length]).toEqual([4, 4]);
    setRain(0.01, 700); // goes into the last row for the haze
    expect([...sharedNumbers.hazeValues.slice(-4)]).toEqual([expect.closeTo(0.01), 700, 0, 0]);
    setRain(0, 0);
  });

  it('are told to shaders by one text, and to no material', () => {
    const names = NAMES.join('|');
    for (const [file, text] of texts.filter(([file]) => file !== OWN)) {
      expect(new RegExp(`uniform [^;]*\\b(${names})\\b`).exec(text)?.[0], file).toBeUndefined();
      expect(new RegExp(`\\b(${names}): \\{ value`).exec(text)?.[0], file).toBeUndefined();
    }
    for (const name of NAMES) expect(SHARED_GLSL).toContain(`highp vec4 ${name}`);
    for (const code of [HAZE_GLSL, WETTEN_GLSL, LAMP_GLSL]) expect(code).toContain(SHARED_GLSL);
  });

  it('are the only block, or a shader would have to be told which is which', () => {
    const blocks = texts.filter(([, text]) => /layout\s*\(std140\)|uniformsGroups|UniformsGroup\(/.test(text)).map(([file]) => file);
    expect(blocks).toEqual([OWN]);
  });

  it('go to the graphics card as one piece, and again when it has been away', () => {
    const calls: string[] = [];
    let held = new Float32Array(0);
    const card = {
      UNIFORM_BUFFER: 1, DYNAMIC_DRAW: 2, createBuffer: () => ({}),
      bindBufferBase: (target: number, place: number) => calls.push(`bind ${target} ${place}`),
      bufferData: (_target: number, data: Float32Array) => { calls.push('make'); held = data.slice(); },
      bufferSubData: (_target: number, from: number, data: Float32Array) => { calls.push('send'); held.set(data, from); },
    } as unknown as WebGL2RenderingContext;
    const block = new SharedBlock(card);
    sharedNumbers.wetNow[2] = 0.25;
    block.send();
    expect(calls).toEqual(['bind 1 0', 'make', 'send']);
    expect(held).toHaveLength(NAMES.reduce((sum, name) => sum + sharedNumbers[name].length, 0));
    expect(held).toContain(0.25);
    block.restart();
    expect(calls.slice(3)).toEqual(['bind 1 0', 'make']);
    sharedNumbers.wetNow.fill(0);
  });
});

describe('the pictures that most shaders share', () => {
  /** A shader of three.js with all the pieces that it includes. */
  const whole = (text: string): string => text.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, name: string) => whole((THREE.ShaderChunk as Record<string, string>)[name]!));

  it('are declared ahead of all others, so that they stay in the same places', () => {
    for (const name of ['basic', 'lambert', 'phong', 'physical', 'depth'] as const) {
      const { fragmentShader } = THREE.ShaderLib[name];
      const text = whole(fragmentShader.slice(fragmentShader.indexOf('#include <common>'))); // ahead of that are only maps for sheen and the like, which no model here has
      const pictures = (text: string) => [...text.matchAll(/uniform (?:\w+ )?sampler\w+ (\w+)/g)].map(([, picture]) => picture);
      const shared = ['overhead', 'lampPattern', 'dfgLUT', 'envMap'];
      expect(pictures(text).slice(0, 4), name).toEqual(shared);
      expect(pictures(text.replaceAll(SHARED_PICTURES, '')).filter((picture) => shared.includes(picture!)), `${name}: declared twice`).toEqual([]);
    }
  });

  it('come first too where a material adds something to the shader', () => {
    for (const [file, text] of texts) expect(/\+ shader\.fragmentShader/.test(text) && /uniform sampler/.test(text) && !/MeshBasicMaterial/.test(text), file).toBe(false);
  });
});
