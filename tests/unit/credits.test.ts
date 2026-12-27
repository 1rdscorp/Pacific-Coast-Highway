/** Everything that comes from others is named in CREDITS.md, and that page goes along with every copy of the game. */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import config from '../../vite.config';

const ROOT = resolve(__dirname, '../..');
const read = (path: string): string => readFileSync(resolve(ROOT, path), 'utf8');
const files = (folder: string, kind: RegExp): string[] => readdirSync(resolve(ROOT, folder), { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && kind.test(f.name) && !f.parentPath.includes('.cache')).map((f) => resolve(f.parentPath, f.name));
const credits = read('CREDITS.md');
const named = (what: string): boolean => credits.toLowerCase().includes(what.toLowerCase());

describe('CREDITS.md', () => {
  it('names every package that the game or its tools need', () => {
    const { dependencies, devDependencies } = JSON.parse(read('package.json')) as Record<string, Record<string, string>>;
    const imported = files('tools', /\.mjs$/)
      .flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/(?:from |import\(|url\)\()'((?:@[\w-]+\/)?[\w-]+)[^':]*'/g)].map((m) => m[1]!));
    const python = [...read('tools/map/requirements.txt').matchAll(/^(\w+)(?:\[(\w+)\])?/gm)].flatMap((m) => [m[1], m[2]]).filter((name) => name !== undefined);
    const alias: Record<string, string> = { three: 'three.js', '@gltf-transform/core': 'glTF Transform', '@gltf-transform/extensions': 'glTF Transform' };
    const all = new Set([...Object.keys(dependencies!), ...Object.keys(devDependencies!), ...imported, ...python]);
    for (const name of ['meshoptimizer', 'playwright', 'lazrs']) expect(all).toContain(name);
    // packages of types hold no code, and belong to what they describe
    expect([...all].filter((name) => !name.startsWith('@types/') && !named(alias[name] ?? name))).toEqual([]);
  });

  it('names every picture, and every scan that the tools download', () => {
    const pictures = [...readdirSync(resolve(ROOT, 'public/textures')).map((f) => f.replace(/(_[cn])?\.\w+$/, '')), ...readdirSync(resolve(ROOT, 'public/sky'))];
    expect([...new Set(pictures)].filter((name) => !credits.includes(`\`${name}\``))).toEqual([]);
    const found = (script: string, pattern: RegExp): string[] => [...read(`tools/${script}`).matchAll(pattern)].map((m) => m[1]!);
    const scans = [
      ...[
        ...found('textures/build.py', /"polyhaven", "(\w+)"/g), ...found('textures/build.py', /"(marble_cliff_\w+)"/g), ...found('models/parts/rocks.mjs', /SCAN = '(\w+)'/g),
        ...found('plants/photograph.mjs', /^  \w+: \['(\w+)', /gm),
      ].map((name) => `polyhaven.com/a/${name}`),
      ...[...found('textures/build.py', /"ambientcg", "(\w+)"/g), ...found('textures/foam.py', /"(Foam\d+)"/g)].map((name) => `ambientcg.com/a/${name}`),
    ];
    expect(new Set(scans).size).toBeGreaterThan(20);
    expect([...new Set(scans)].filter((address) => !credits.includes(address))).toEqual([]);
  });

  it('names every sound that is made from the old film recordings, whose license somebody has doubted', () => {
    const [, words] = /replaces the eight files that are made from them: ([^.]+)\./.exec(credits)!;
    const names = (text: string): string[] => [...text.matchAll(/`([\w-]+)`/g)].map((m) => m[1]!).sort();
    const made = [...credits.matchAll(/^\|.*\| USC School of Cinematic Arts \|.*\|([^|]+)\|$/gm)].flatMap((m) => names(m[1]!));
    expect(made).toHaveLength(8);
    expect(names(words!)).toEqual(made.sort());
  });

  it('goes into every build, next to the full license texts, and so does the license of every map', () => {
    const out: Record<string, string> = {};
    const plugins = (config as { plugins: { generateBundle?: (this: unknown) => void }[] }).plugins;
    const emitFile = ({ fileName, source }: { fileName: string; source: string }) => { out[fileName] = source; };
    for (const { generateBundle } of plugins) generateBundle?.call({ emitFile });
    expect(out['CREDITS.md']).toBe(credits);
    for (const who of ['© OpenStreetMap contributors', 'U.S. Geological Survey', 'NASA']) expect(credits).toContain(who);
    expect(read('public/THIRD_PARTY_LICENSES.txt')).toContain('CREDITS.md');
    const maps = readdirSync(resolve(ROOT, 'public/maps'), { withFileTypes: true }).filter((f) => f.isDirectory());
    for (const { name } of maps) expect(read(`public/maps/${name}/LICENSE.txt`)).toContain('OpenStreetMap contributors');
  });
});

it('random numbers for whole numbers come from src/core/dice.ts, and from no formula that goes round among shaders', () => {
  // they have authors and licenses, and most of them give another result on another graphics card
  const others = /fract\(\s*sin\(|43758\.5|0\.1031|0\.3183099|159733467\d|3812015801|1274126177|0xb5297a4d|0x297a2d39/i;
  expect(files('src', /\.ts$/).filter((f) => others.test(readFileSync(f, 'utf8')))).toEqual([]);
});
