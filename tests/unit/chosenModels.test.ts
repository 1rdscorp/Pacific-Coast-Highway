/** Which models `npm run models -- <word>` makes: docs/MODELS.md and README.md say so. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const { chosen } = (await import(new URL('../../tools/models/chosen.mjs', import.meta.url).href)) as { chosen(ids: string[], word: string): string[] };
const ids = Object.keys((JSON.parse(readFileSync('public/models/models.json', 'utf8')) as { models: object }).models);

describe('npm run models with a word', () => {
  it.each(['sedan', 'tractor', 'trailer', 'traffic-suv', 'traffic-bus'])('makes only the model that is called %s, although others have that in their names', (word) => {
    expect(chosen(ids, word)).toEqual([word]);
  });

  it('makes all models with the word in their names if none is called so', () => {
    expect(chosen(ids, 'traffic')).toHaveLength(17);
    expect(chosen(ids, 'traffic').every((id) => id.startsWith('traffic-'))).toBe(true);
    expect(chosen(ids, 'no such model')).toEqual([]);
  });
});
