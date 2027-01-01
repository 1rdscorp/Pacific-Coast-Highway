/** The invented names of the vehicles: the same everywhere, looked up before they were taken (docs/notes/names.md), and none of them one that belongs to a real vehicle. */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { TRAFFIC_MODELS } from '../../src/config/trafficModels';

const ROOT = resolve(__dirname, '../..');
const read = (path: string): string => readFileSync(resolve(ROOT, path), 'utf8');
const page = read('docs/notes/names.md');
/** The first cells of the table under a heading. */
const listed = (heading: string): string[] => page.split(`\n## ${heading}\n`)[1]!.split('\n## ')[0]!.split('\n').filter((line) => line.startsWith('| ')).slice(1)
  .flatMap((line) => line.split('|')[1]!.trim().split(', '));
/** Maker and name of each vehicle of the traffic. The semi truck and its trailer have none. */
const named = Object.entries(TRAFFIC_MODELS).flatMap(([id, { about }]) => {
  const [, maker, name] = /^([A-Z][a-z]+) ([A-Z][a-z]+), /.exec(about) ?? [];
  return maker ? [{ id, maker, name: name! }] : [];
});

it('every maker and every name in the game has been looked up', () => {
  expect(named).toHaveLength(15);
  const driven = ['Sedan', 'Supercar', 'Suv', 'Open4x4', 'Truck'].flatMap((file) => /\bname[:=]? =? ?'(\w+ \w+)'/.exec(read(`src/vehicles/${file}.ts`))![1]!.split(' '));
  const all = [...named.flatMap(({ maker, name }) => [maker, name]), ...driven];
  expect(new Set(all)).toEqual(new Set(listed('The names in the game')));
});

it('no name that belongs to a real vehicle stands anywhere in the settings, the scripts for the models or their list', () => {
  const givenUp = listed('Names that were given up');
  expect(givenUp.length).toBeGreaterThan(12);
  const kinds = readdirSync(resolve(ROOT, 'tools/models/traffic/kinds')).map((file) => `tools/models/traffic/kinds/${file}`);
  const files = ['src/config/trafficModels.ts', 'public/models/models.json', 'docs/MODELS.md', ...kinds];
  const found = files.flatMap((file) => givenUp.filter((name) => new RegExp(`\\b${name}\\b`).test(read(file))).map((name) => `${name} in ${file}`));
  expect(found).toEqual([]);
});

it.each(named)('the $id is called $maker $name in its script, in the list of models and in the guide', ({ id, maker, name }) => {
  expect(read(`tools/models/traffic/kinds/${id}.mjs`).split('\n')[0]).toContain(`${maker} ${name}, `);
  const { models } = JSON.parse(read('public/models/models.json')) as { models: Record<string, { custom?: boolean; about: string }> };
  const { custom, about } = models[`traffic-${id}`]!;
  if (custom) return; // somebody's own model
  expect(about).toMatch(new RegExp(`^${maker} ${name}, `));
  expect(read('docs/MODELS.md')).toContain(`| \`traffic/${id}.glb\` | ${maker} ${name}, `);
});
