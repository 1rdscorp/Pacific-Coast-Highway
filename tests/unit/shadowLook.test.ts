import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { shadowLook } from '../../src/render/shadowLook';

const SRC = resolve(__dirname, '../../src');
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));

it('looks into a shadow picture without asking for the next pixel', () => {
  expect(shadowLook('map', 'at')).toBe('textureGrad(map, at, vec2(0.0), vec2(0.0))');
});

it('does so everywhere: Direct3D cannot make a shader for corners that uses textureLod() there, and the picture would stand still for good', () => {
  let seen = 0;
  for (const file of files) {
    const text = readFileSync(join(SRC, file), 'utf8');
    const maps = new Set([...text.matchAll(/sampler2DShadow (\w+)/g)].map((m) => m[1]!).concat('sunShadowMap'));
    for (const map of maps) {
      expect(text, file).not.toMatch(new RegExp(String.raw`texture(Lod|Offset|LodOffset)?\(\s*${map}\b`));
      seen += text.split(`shadowLook('${map}`).length - 1;
    }
  }
  expect(seen).toBeGreaterThanOrEqual(7);
});
