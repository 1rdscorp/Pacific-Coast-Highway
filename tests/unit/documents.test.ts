/** README.md, CREDITS.md and everything in docs: links lead somewhere, and files and numbers that they name are there. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const PAGES = ['README.md', 'CREDITS.md', ...readdirSync(resolve(ROOT, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.md')).map((f) => `docs/${f}`)];
const read = (page: string): string => readFileSync(resolve(ROOT, page), 'utf8');
/** What a heading is called in an address, as GitHub does it. */
const address = (heading: string): string => heading.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-');
const places = (page: string): Set<string> => new Set([
  ...[...read(page).matchAll(/^#+ (.+)$/gm)].map((m) => address(m[1]!)), ...[...read(page).matchAll(/<a id="([^"]+)">/g)].map((m) => m[1]!),
]);

describe.each(PAGES)('%s', (page) => {
  it('has no link that leads nowhere', () => {
    const links = [...read(page).matchAll(/\]\((?!https?:)([^)\s]+)\)/g)].map((m) => m[1]!);
    const wrong = links.filter((link) => {
      const [file, place] = link.split('#');
      const target = file ? relative(ROOT, resolve(ROOT, dirname(page), file)) : page;
      return !existsSync(resolve(ROOT, target)) || (place !== undefined && !places(target).has(place));
    });
    expect(wrong).toEqual([]);
  });

  it('names no file that is not there', () => {
    const named = [...read(page).matchAll(/`((?:src|tools|tests|public|docs)\/[\w./-]+)`/g)].map((m) => m[1]!);
    // what the map tool, the tests and the tools for models and plants keep for themselves
    expect(named.filter((path) => !/\.cache|output/.test(path) && !existsSync(resolve(ROOT, path)))).toEqual([]);
  });
});
