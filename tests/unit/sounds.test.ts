/** The recordings and the sounds that the browser makes: everything that a voice asks for is there, and sounds like it should as far as numbers can tell. */
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { STORED } from '../../src/config/sound';
import { BUZZER, CRICKET, NOISES, STRIP } from '../../src/config/voices';
import { MADE } from '../../src/sound/made';
import { PAD, turnOver, type SoundList } from '../../src/sound/Recordings';
import { bandLevel, course, seam, weighed } from '../../tools/sounds/levels';

const ROOT = resolve(__dirname, '../..');
const FOLDER = resolve(ROOT, 'public/sounds');
const list = JSON.parse(readFileSync(resolve(FOLDER, 'sounds.json'), 'utf8')) as SoundList;
const recipes = JSON.parse(readFileSync(resolve(ROOT, 'tools/sounds/recipes.json'), 'utf8')) as Record<string, { from: string; about: string }>;
const RATE = 48000;

const fingerprint = (folder: string, name: string): string => createHash('sha256').update(readFileSync(resolve(folder, `${name}.mp3`))).digest('hex').slice(0, 16);
/** Whether a file is still the one that came with the game. What somebody has put in is not looked at here. */
const isOurs = (folder: string, name: string, { made }: SoundList[string]): boolean => made === fingerprint(folder, name);

/** How long an MP3 file plays, seconds: the number of its frames, each of which says its own length. */
function secondsOf(file: Uint8Array): number {
  const KBIT = [[0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]];
  const RATES = [44100, 48000, 32000];
  let at = file[0] === 0x49 ? 10 + ((file[6]! << 21) | (file[7]! << 14) | (file[8]! << 7) | file[9]!) : 0; // behind the names that some programs write in front
  let seconds = 0;
  for (; at + 4 < file.length;) {
    if (file[at] !== 0xff || (file[at + 1]! & 0xe0) !== 0xe0) { at++; continue; }
    const old = (file[at + 1]! & 0x18) !== 0x18; // MPEG 2, for low sample rates
    const kbit = KBIT[old ? 1 : 0]![file[at + 2]! >> 4]!;
    const rate = RATES[(file[at + 2]! >> 2) & 3]! / (old ? 2 : 1);
    const samples = old ? 576 : 1152;
    seconds += samples / rate;
    at += Math.floor(((samples / 8) * kbit * 1000) / rate) + ((file[at + 2]! >> 1) & 1);
  }
  return seconds;
}

/** Loops of the game that are not as long as the list says, with a piece of themselves at both ends. */
const misfits = (folder: string, sounds: SoundList): string[] => Object.entries(sounds).flatMap(([name, about]) => {
  if (about.loop === undefined || !isOurs(folder, name, about)) return [];
  const more = secondsOf(readFileSync(resolve(folder, `${name}.mp3`))) - about.loop - 2 * PAD;
  return more > -0.01 && more < 0.15 ? [] : [`${name}: ${more.toFixed(2)} s`]; // the format adds a little
});

describe('public/sounds', () => {
  it('has a file for every line of the list, and a line for every file', () => {
    expect(readdirSync(FOLDER).filter((f) => f.endsWith('.mp3')).sort()).toEqual(Object.keys(list).map((name) => `${name}.mp3`).sort());
  });

  it('is no larger than what a player may be asked to wait for', () => {
    const bytes = Object.entries(list).reduce((sum, [name, about]) => sum + (isOurs(FOLDER, name, about) ? statSync(resolve(FOLDER, `${name}.mp3`)).size : 0), 0);
    expect(bytes).toBeLessThan(3.5e6);
  });

  it('has loops that are as long as the list says, with a piece of themselves at both ends', () => {
    expect(misfits(FOLDER, list)).toEqual([]);
  });

  describe('with sounds of your own in it, as docs/SOUNDS.md tells', () => {
    const folder = mkdtempSync(join(tmpdir(), 'sounds-'));
    afterAll(() => { rmSync(folder, { recursive: true }); });
    it('is as good as before, but a file of the game that has gone wrong is still found', () => {
      cpSync(FOLDER, folder, { recursive: true });
      const yours: SoundList = { ...list, 'wind-inside': { about: 'Wind at the windows', rate: 44100, louder: 0, loop: 20 } };
      copyFileSync(resolve(FOLDER, 'tire-skid.mp3'), resolve(folder, 'gravel.mp3')); // much shorter than the one that the list knows
      copyFileSync(resolve(FOLDER, 'rain-truck.mp3'), resolve(folder, 'wind-inside.mp3'));
      expect(misfits(folder, yours)).toEqual([]);
      expect(misfits(folder, { ...yours, gravel: { ...list.gravel!, made: fingerprint(folder, 'gravel') } })).toHaveLength(1);
    });
  });

  it('has everything that the voices ask for', () => {
    const folder = resolve(ROOT, 'src/sound/voices');
    const text = readdirSync(folder).filter((f) => f !== 'Horns.ts') // that names vehicles, and no recordings
      .map((f) => readFileSync(resolve(folder, f), 'utf8')).join('\n');
    const known = new Set([...Object.keys(list), ...Object.keys(NOISES), ...Object.keys(MADE)]);
    const asked = [...text.matchAll(/'((?:[a-z]+-)+[a-z0-9]+|buzzer|cricket|gravel|scrape|rail|sparrow)'/g)].map((m) => m[1]!).filter((name) => name !== 'k-rate');
    expect(new Set(asked).size).toBeGreaterThan(30);
    expect([...new Set(asked)].filter((name) => !known.has(name))).toEqual([]);
    expect(Object.keys(list).filter((name) => !asked.includes(name)), 'nobody asks for these').toEqual([]);
  });

  it('comes from recordings that CREDITS.md names, and docs/SOUNDS.md lists it', () => {
    const [credits, page] = ['CREDITS.md', 'docs/SOUNDS.md'].map((f) => readFileSync(resolve(ROOT, f), 'utf8'));
    for (const [name, { from, about }] of Object.entries(recipes)) {
      expect(credits, name).toContain(`\`${from}\``);
      expect(credits, name).toContain(`\`${name}\``);
      expect(page).toContain(`| \`${name}\` | ${about} |`);
    }
    expect(Object.keys(recipes).filter((name) => !(name in list))).toEqual([]);
    // whoever adds a line puts a file in the place of something that the browser makes
    expect(Object.keys(list).filter((name) => !(name in recipes || name in NOISES || name in MADE))).toEqual([]);
    expect(existsSync(resolve(ROOT, 'tools/sounds/build.py'))).toBe(true);
  });
});

describe('a loop', () => {
  const wave = (seconds: number): Float32Array => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, k) => Math.sin((2 * Math.PI * 100 * k) / RATE));
  it('of the game loses its two ends, also when the browser has left the silence of the format in', () => {
    const loop = wave(1);
    const file = new Float32Array(Math.round((1 + 2 * PAD) * RATE) + 1500);
    file.set(loop.subarray(loop.length - PAD * RATE), 1105);
    file.set(loop, 1105 + PAD * RATE);
    file.set(loop.subarray(0, PAD * RATE), 1105 + PAD * RATE + loop.length);
    const out = turnOver(file, RATE, 1);
    expect(out.length).toBe(RATE);
    expect(seam(out)).toBeLessThan(1.2);
  });
  it('of somebody else is closed by laying its end over its beginning', () => {
    let state = 1;
    const noise = Float32Array.from({ length: 6 * RATE }, () => { state = (state * 16807) % 2147483647; return state / 1073741824 - 1; });
    for (let k = 1; k < noise.length; k++) noise[k] = 0.99 * noise[k - 1]! + 0.01 * noise[k]!; // slow enough for a jump to be seen
    noise.fill(0, 0, 1105); // and the silence in front of it
    const out = turnOver(noise, RATE, 20);
    expect(out.length).toBeGreaterThan(5 * RATE);
    expect(out.length).toBeLessThan(6 * RATE);
    expect(seam(out)).toBeLessThan(1);
    const power = (from: number): number => out.subarray(from, from + RATE / 4).reduce((sum, v) => sum + v * v, 0);
    expect(power(0) / power(2 * RATE)).toBeGreaterThan(0.3);
    expect(power(0) / power(2 * RATE)).toBeLessThan(3);
  });
});

describe('sounds that are made in the browser', () => {
  it('the knock of a tire is where small loudspeakers play, and short', () => {
    const knock = MADE['tire-knock']!(RATE);
    const low = Math.max(...[60, 80, 100, 125].map((hertz) => bandLevel(knock, RATE, hertz)));
    const high = Math.max(...[250, 315, 400, 500, 630].map((hertz) => bandLevel(knock, RATE, hertz)));
    expect(high - low).toBeGreaterThan(10);
    const power = (from: number, to: number): number => knock.subarray(from * RATE, to * RATE).reduce((sum, v) => sum + v * v, 0);
    expect(power(0, 0.06) / power(0.06, 0.2)).toBeGreaterThan(8);
  });
  it('are stored as loud as everything else, in their loudest moment', () => {
    for (const [name, make] of Object.entries(MADE)) {
      const samples = make(RATE);
      const heard = weighed(Float32Array.from([...new Float32Array(RATE / 4), ...samples, ...new Float32Array(RATE / 4)]), RATE);
      const eighth = RATE / 8;
      let most = 0;
      for (let k = 0; k + eighth < heard.length; k += eighth / 4) most = Math.max(most, heard.subarray(k, k + eighth).reduce((sum, v) => sum + v * v, 0) / eighth);
      expect(-0.691 + 10 * Math.log10(most), name).toBeGreaterThan(STORED - 3);
      expect(-0.691 + 10 * Math.log10(most), name).toBeLessThan(STORED + 3);
      expect(samples.every((v) => Math.abs(v) < 1), name).toBe(true);
    }
  });
  it('the rumble strip has the beat of its dents, and closes', () => {
    const strip = MADE['rumble-strip']!(RATE);
    expect(strip.length / RATE).toBeCloseTo((STRIP.every * STRIP.dents) / STRIP.speed, 2);
    expect(seam(strip)).toBeLessThan(1);
  });
  it('the cricket sings where crickets do, with pauses', () => {
    const cricket = MADE.cricket!(RATE);
    expect(bandLevel(cricket, RATE, CRICKET.hertz)).toBeGreaterThan(bandLevel(cricket, RATE, 1500) + 40);
    const levels = course([cricket], RATE);
    expect(Math.max(...levels.slice(4)) - Math.min(...levels.slice(4))).toBeGreaterThan(2);
  });
  it('the buzzer goes on without a gap', () => {
    const levels = course([Float32Array.from([...MADE.buzzer!(RATE), ...MADE.buzzer!(RATE)])], RATE).slice(4);
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(0.5);
    expect(BUZZER.strokes * BUZZER.seconds).toBe(Math.round(BUZZER.strokes * BUZZER.seconds));
  });
});
