/**
 * The program that drives the motor of a steering wheel, windows/wheel/wheel.c, with a wheel that is only pretended (windows/wheel/pretended.c). It has to be built first, `npm run windows` does
 * that; on Linux it runs under Wine. Without the one or the other these tests are left out.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

const OUT = resolve(__dirname, '../../windows/out');
const [PROGRAM, WHEEL, HOURS] = [join(OUT, 'wheel-feedback.exe'), join(OUT, 'pretended.dll'), join(OUT, 'tests/hours.exe')];
const windows = process.platform === 'win32';
const { TMPDIR: _, TMP: __, TEMP: ___, ...plain } = process.env; // the Wine of Ubuntu cannot bear another folder for what is temporary
const environment = windows ? process.env : { ...plain, WINEDEBUG: '-all' };
const can = existsSync(PROGRAM) && (windows || spawnSync('wine', ['cmd', '/c', 'ver'], { env: environment, timeout: 90_000 }).status === 0);

interface Moment { t: number; force: number; at: number; held: boolean }
type Tell = (line: string) => void;
const wait = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000));

/** Starts it with a wheel like `like` (see pretended.c), does `play` with it, and tells what it has said, what the wheel went through, and how it ended. */
async function run(like: string, play: (tell: Tell, said: string[]) => Promise<void>, end: 'close' | 'gone' = 'close') {
  const folder = mkdtempSync(join(tmpdir(), 'wheel-'));
  const log = join(folder, 'log.txt');
  const env = { ...environment, PRETENDED_WHEEL: like, PRETENDED_LOG: windows ? log : `Z:${log}` };
  const args = [`--test=${WHEEL}`];
  const child = windows ? spawn(PROGRAM, args, { env, cwd: OUT }) : spawn('wine', [PROGRAM, `--test=Z:${WHEEL}`], { env, cwd: OUT });
  const said: string[] = [];
  child.stdout.setEncoding('utf8').on('data', (text: string) => said.push(...text.split(/\r?\n/).filter((line) => line && !/^(state|doing) /.test(line)))); // those are for the log
  const over = new Promise<number | null>((done) => { child.on('exit', done); });
  await play((line) => child.stdin.write(`${line}\n`), said);
  if (end === 'close') child.stdin.write('close\n');
  child.stdin.end();
  const status = await Promise.race([over, wait(5).then(() => 'hangs')]);
  if (status === 'hangs') child.kill();
  const moments = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((line): Moment => {
    const [t, force, at, held] = line.trim().split(' ').map(Number) as [number, number, number, number];
    return { t, force, at, held: held === 1 };
  }) : [];
  rmSync(folder, { recursive: true, force: true });
  return { said, status, moments };
}
const until = async (what: () => boolean, seconds = 14) => { for (let k = 0; k < seconds * 50 && !what(); k++) await wait(0.02); };
/** The same force for so long, told 60 times a second as the game does. */
const push = async (tell: Tell, force: number, seconds: number, { sign = 1, friction = 0, damper = 0, stop = 0 } = {}) => {
  for (let k = 0; k < seconds * 60; k++) {
    tell(`force ${sign} 17 ${friction} ${damper} 0 0 ${stop} ${stop ? 1 : 0} 0.015 ${force} ${force}`);
    await wait(1 / 60);
  }
};
const steepest = (moments: Moment[]) => Math.max(...moments.slice(1).map((m, k) => Math.abs(m.force - moments[k]!.force) / Math.max(0.02, m.t - moments[k]!.t)));

it.runIf(can).concurrent('finds the wheel by its numbers, begins softly, pushes to the right and lets go of it at the end', async () => {
  const { said, status, moments } = await run('stuck=1', async (tell, said) => {
    tell('open 346e 0004');
    await until(() => said.length > 0);
    await push(tell, 0.5, 2);
    tell('slack');
    await wait(0.3);
  });
  expect(said).toEqual(['open Pretended R5']);
  expect(status).toBe(0);
  const most = Math.max(...moments.map((m) => m.force));
  expect(most).toBeGreaterThan(0.47);
  expect(most).toBeLessThan(0.53);
  const [begins, full] = [moments.find((m) => m.force > 0.02)!.t, moments.find((m) => m.force > 0.45)!.t];
  expect(full - begins).toBeGreaterThan(0.4);
  expect(moments.at(-1)).toMatchObject({ force: 0, held: false });
}, 30_000);

it.runIf(can).concurrent('says that there is none, if there is none', async () => {
  const none = await run('hidden=1', async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); });
  expect(none.said).toEqual(['none']);
}, 30_000);

it.runIf(can).concurrent('takes an R5 with its other number, and one that nobody has a number for, and tells what there is', async () => {
  const { said } = await run('newer=1', async (tell, said) => {
    tell('look');
    await until(() => said.includes('looked'));
    tell('open 346e 0014');
    await until(() => said.some((line) => line.startsWith('open')));
  });
  expect(said).toEqual(['seen 045e 028e 0 Pretended Pad', 'seen 346e 0014 1 Pretended R5', 'looked', 'open Pretended R5']);
  const unknown = await run('', async (tell, said) => { tell('open 0000 0000'); await until(() => said.length > 0); });
  expect(unknown.said).toEqual(['open Pretended R5']);
}, 30_000);

it.runIf(can).concurrent.each([['way=1', 'tried 1 0'], ['way=-1', 'tried -1 0'], ['only=2', 'tried 1 1'], ['way=-1 only=3', 'tried -1 2']])('finds out how to push the wheel, and which way that goes (%s), with a small movement', async (like, answer) => {
  const { said, moments } = await run(like, async (tell, said) => {
    tell('open 346e 0004');
    await until(() => said.length > 0);
    tell('try');
    await until(() => said.length > 1);
    await wait(0.5);
  });
  expect(said).toEqual(['open Pretended R5', answer]);
  expect(Math.max(...moments.map((m) => Math.abs(m.at))) * 450).toBeLessThan(30); // degrees
  expect(Math.max(...moments.map((m) => Math.abs(m.force)))).toBeLessThan(like.includes('only') ? 0.46 : 0.2);
}, 30_000);

it.runIf(can).concurrent('pushes in the way that was found out before, and shakes it when it is asked to', async () => {
  const { moments } = await run('only=3', async (tell, said) => {
    tell('open 346e 0004 2');
    await until(() => said.length > 0);
    tell('shake');
    await wait(1.8);
    await push(tell, 0.35, 1.2);
  });
  const shaken = moments.filter((m) => m.t < 2).map((m) => m.force);
  expect(Math.max(...shaken)).toBeGreaterThan(0.3);
  expect(Math.min(...shaken)).toBeLessThan(-0.3);
  expect(Math.max(...moments.map((m) => m.at))).toBeGreaterThan(0.15); // it has really turned
}, 30_000);

/** A spring to the middle, as the game makes one, after a little push to the right. */
const spring = async (tell: Tell, seconds: number, pull = 0) => {
  for (let k = 0; k < seconds * 60; k++) {
    tell(`force 1 17 0.02 0.1 1.5 0 0.9 1 0.015 ${k < 75 && !pull ? '0.12 0.12' : `${-pull} ${-pull}`}`);
    await wait(1 / 60);
  }
};

it.runIf(can).concurrent('a wheel that runs away, because its motor works the other way round, is turned round and comes back', async () => {
  const { said, moments } = await run('way=-1', async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); await spring(tell, 7); });
  expect(said).toEqual(['open Pretended R5', 'turned']);
  expect(Math.max(...moments.map((m) => Math.abs(m.at)))).toBeGreaterThan(0.55); // it had run away
  expect(Math.max(...moments.filter((m) => m.held).slice(-50).map((m) => Math.abs(m.at)))).toBeLessThan(0.1);
}, 40_000);

/** What it is like, in how many seconds it is back half the way, and how far it flies, as a share of its way: a heavy one takes its time. */
it.runIf(can).concurrent.each([['', 5, 1.3], [' turns=5', 5, 1.3], [' rim=0.014', 5, 1.3], [' rim=0.06', 7, 1.6]] as const)('also if it has no end of steel and flies on: it does not get fast, never comes to the other side, and is found out at once (way=-1 free=1%s)', async (more, seconds, far) => {
  const { said, moments } = await run(`way=-1 free=1${more}`, async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); await spring(tell, 10); });
  expect(said).toEqual(['open Pretended R5', 'turned']);
  const held = moments.filter((m) => m.held).map((m) => ({ t: m.t, at: -m.at })); // pushed to the right it goes to the left
  const gone = held.findIndex((m) => m.at > 0.55);
  const back = held.findIndex((m, k) => k > gone && m.at < 0.5);
  expect(held[back]!.t - held[gone]!.t).toBeLessThan(seconds); // by then the motor has been turned round, and has softly brought it back half the way
  expect(Math.max(...held.map((m) => m.at))).toBeLessThan(far);
  expect(Math.min(...held.map((m) => m.at))).toBeGreaterThan(-0.4);
  expect(Math.max(...held.slice(5).map((m, k) => (Math.abs(m.at - held[k]!.at) * 1.25) / (m.t - held[k]!.t)))).toBeLessThan(5); // turns per second, over 0.1 s
  expect(Math.max(...held.slice(-50).map((m) => Math.abs(m.at)))).toBeLessThan(0.1);
}, 40_000);

it.runIf(can).concurrent('also if its end is a little before the place where Windows would say that it is there', async () => {
  const { said } = await run('way=-1 end=0.98', async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); await spring(tell, 7); });
  expect(said).toEqual(['open Pretended R5', 'turned']);
}, 40_000);

it.runIf(can).concurrent('and says that it is sure when the wheel has shown it, in the hands that hold it', async () => {
  const { said } = await run('way=-1 hold=0.75', async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); for (let k = 0; k < 14 && !said.includes('sure'); k++) await spring(tell, 1, 0.3); });
  expect(said).toEqual(['open Pretended R5', 'turned', 'sure']);
}, 40_000);

it.runIf(can).concurrent('but hands that hold a wheel at its end are no reason for that', async () => {
  const { said, moments } = await run('press=5', async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); await spring(tell, 7); });
  expect(said).toEqual(['open Pretended R5']);
  expect(Math.min(...moments.filter((m) => m.held).slice(-50).map((m) => m.at))).toBeGreaterThan(0.8);
}, 40_000);

it.runIf(can).concurrent('also if it is opened anew, and what the game remembers is wrong again', async () => {
  const { said, moments } = await run('way=-1', async (tell, said) => {
    for (const count of [1, 3]) {
      tell('open 346e 0004');
      await until(() => said.length >= count);
      await spring(tell, 6);
    }
  });
  expect(said).toEqual(['open Pretended R5', 'turned', 'open Pretended R5', 'turned']);
  expect(Math.max(...moments.filter((m) => m.held).slice(-50).map((m) => Math.abs(m.at)))).toBeLessThan(0.1);
}, 40_000);

it.runIf(can).concurrent('never pushes outward a wheel that hands hold in a hairpin, nor one that they turn back in any of these moments', async () => {
  const moments = [0, 3.3, 3.6, 3.9, 4.2, 4.5];
  for (const { said, moments: seen } of await Promise.all(moments.map((back) => run(`hold=0.75 back=${back}`, async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); await spring(tell, 6, 0.3); })))) {
    expect(said).toEqual(['open Pretended R5']);
    const held = seen.filter((m) => m.at > 0.55);
    expect(held.length).toBeGreaterThan(20);
    expect(Math.min(...held.map((m) => m.force))).toBeLessThan(-0.25);
    expect(Math.max(...held.map((m) => m.force))).toBeLessThan(0.02);
  }
}, 40_000);

/** The same program in a time of its own, with a wheel, hands and a vehicle of every kind (windows/wheel/hours.c). Numbers by their names. */
function hours(what: string, runs: number, seed: number): Record<string, number> {
  const [program, args] = windows ? [HOURS, []] : ['wine', [HOURS]];
  const words = spawnSync(program, [...args, what, `${runs}`, `${seed}`], { env: environment, encoding: 'utf8', timeout: 120_000 }).stdout.trim().split(' ');
  return Object.fromEntries(words.flatMap((word, k) => (k % 2 ? [] : [[word, Number(words[k + 1])]])));
}

it.runIf(can)('a motor that is right is never turned round, whatever the hands do and however often they correct something, not in ten minutes over rocks either', () => {
  const [hairpins, trail] = [hours('hairpins', 300, 3), hours('trail', 12, 3)];
  for (const { turned, seconds, eased } of [hairpins, trail]) {
    expect(turned).toBe(0);
    expect(seconds).toBeLessThan(0.1); // that it has pushed outward, in more than three hours
    expect(eased).toBeGreaterThan(1); // it has asked
    expect(eased).toBeLessThan(6); // but not all the time
  }
}, 180_000);

it.runIf(can)('and it is never driven on: a wheel that somebody whirls to its end, and lets go of there, does not come to the other end', () => {
  const { ran, sides, fastest } = hours('whirled', 300, 3);
  expect(ran).toBeGreaterThan(250); // the others have stayed at their end
  expect(sides).toBe(0);
  expect(fastest).toBeLessThan(12); // turns per second. Some have a light rim on a motor of 12 N m
}, 180_000);

it.runIf(can)('one that is wrong is found out: at once if nobody holds the wheel, and otherwise when it is held far out', () => {
  const [loose, held, fight, later] = [hours('loose', 200, 3), hours('held', 100, 3), hours('fight', 12, 3), hours('later', 20, 3)];
  for (const { found, ran, after, fastest, sides } of [loose, later]) { // the second: right at first, and reversed later by somebody
    expect(found).toBe(ran);
    expect(after).toBeLessThan(3);
    expect(fastest).toBeLessThan(10); // turns per second. Some have a light rim on a motor of 12 N m
    expect(sides).toBe(0);
  }
  expect(held.found! / held.ran!).toBeGreaterThan(0.75);
  expect(held.after).toBeLessThan(5);
  expect(fight.found! / fight.ran!).toBeGreaterThan(0.7);
}, 180_000);

it.runIf(can)('and a mistake is found out as soon as the hands let go', () => {
  const mistaken = hours('mistaken', 60, 3);
  expect(mistaken.found).toBe(mistaken.ran);
  expect(mistaken.after).toBeLessThan(4.5); // with the second in which it was still held
}, 180_000);

it.runIf(can).concurrent('says so if the wheel does not move, or if somebody holds and turns it', async () => {
  const once = (like: string) => run(like, async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); tell('try'); await until(() => said.length > 1); });
  const [stuck, hands] = await Promise.all([once('stuck=1'), once('hands=1')]);
  expect(stuck.said[1]).toBe('tried 0');
  expect(hands.said[1]).toBe('tried busy');
  expect(Math.max(...stuck.moments.map((m) => Math.abs(m.force)))).toBeLessThan(0.46);
}, 40_000);

it.runIf(can).concurrent('goes slack by itself when the game says nothing any more, and when the game is gone', async () => {
  const { moments, status } = await run('stuck=1', async (tell, said) => {
    tell('open 346e 0004');
    await until(() => said.length > 0);
    await push(tell, 0.6, 1.5);
    await wait(1);
  });
  const last = moments.findLast((m) => m.force > 0.55)!.t;
  const nothing = moments.find((m) => m.t > last && m.force === 0)!.t;
  expect(nothing - last).toBeLessThan(0.5);
  expect(status).toBe(0);
  const gone = await run('stuck=1', async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); await push(tell, 0.6, 1.2); }, 'gone');
  expect(gone.status).toBe(0);
  expect(gone.moments.at(-1)).toMatchObject({ force: 0, held: false });
}, 40_000);

it.runIf(can).concurrent('never jumps, whatever it is told, and never asks for more than all', async () => {
  const { moments } = await run('stuck=1', async (tell, said) => {
    tell('open 346e 0004');
    await until(() => said.length > 0);
    await push(tell, 1, 1.2);
    for (const force of [-1, 1, -5, 99, 0, -1]) await push(tell, force, 0.15);
    for (const line of ['force', 'force 1', 'force x y z', `force 1 17 0 0 0 0 0 0 0 ${'1 '.repeat(300)}`, 'force 1 nan inf 0 0 0 1e9', 'nonsense', '']) tell(line);
    await wait(0.1);
    await push(tell, 0.3, 0.3, { sign: -1 });
  });
  expect(Math.max(...moments.map((m) => Math.abs(m.force)))).toBeLessThanOrEqual(1);
  expect(steepest(moments)).toBeLessThan(90); // of all that there is, per second: from one side to the other in more than two hundredths, with what the clock of the log is off
}, 30_000);

it.runIf(can).concurrent('does not drive a wheel on that spins by itself', async () => {
  const { moments } = await run('', async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); await push(tell, 0.35, 2.5); });
  const speeds = moments.slice(5).map((m, k) => (Math.abs(m.at - moments[k]!.at) * 1.25) / (m.t - moments[k]!.t)); // turns per second, over 0.1 s
  expect(Math.max(...speeds)).toBeGreaterThan(0.8);
  expect(Math.max(...speeds)).toBeLessThan(3.4);
}, 30_000);

it.runIf(can).concurrent('friction and damping hold against the movement, also with a motor that works the other way round', async () => {
  const time = async (like: string, how: object) => {
    const { moments } = await run(like, async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); await push(tell, 0.12, 2.2, how); });
    return Math.max(...moments.map((m) => m.at));
  };
  const [free, calm, mirrored] = await Promise.all([time('', {}), time('', { damper: 0.3, friction: 0.03 }), time('way=-1', { sign: -1, damper: 0.3, friction: 0.03 })]);
  expect(free).toBeGreaterThan(0.6);
  expect(calm).toBeLessThan(0.5 * free);
  expect(calm).toBeGreaterThan(0.02);
  expect(mirrored / calm).toBeGreaterThan(0.6);
  expect(mirrored / calm).toBeLessThan(1.7);
}, 40_000);

it.runIf(can).concurrent('stops it like a wall where the game says, and it lies still there', async () => {
  const { moments } = await run('', async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 0); await push(tell, 0.35, 4, { stop: 0.6, damper: 0.1 }); });
  const end = moments.filter((m) => m.held).slice(-60, -20).map((m) => m.at);
  expect(Math.max(...moments.map((m) => m.at))).toBeLessThan(0.7); // it spins into it with nobody holding it
  expect(Math.min(...end)).toBeGreaterThan(0.58);
  expect(Math.max(...end) - Math.min(...end)).toBeLessThan(0.01);
}, 30_000);

it.runIf(can).concurrent('says when the wheel is pulled out, and takes it again when it is back', async () => {
  const { said, moments } = await run('stuck=1 lost=1.5', async (tell, said) => {
    tell('open 346e 0004');
    await until(() => said.length > 0);
    for (let k = 0; k < 7 && !said.includes('back'); k++) await push(tell, 0.4, 1);
    await push(tell, 0.4, 1.5);
  });
  expect(said).toEqual(['open Pretended R5', 'lost', 'back']);
  const pulled = moments.findLastIndex((m) => !m.held && m.t < moments.at(-1)!.t - 0.5);
  expect(Math.max(...moments.slice(pulled).map((m) => m.force))).toBeGreaterThan(0.3);
}, 40_000);

it.runIf(can).concurrent('tells what is wrong if another program holds the wheel', async () => {
  const { said, status } = await run('refuse=1', async (tell, said) => { tell('open 346e 0004'); await until(() => said.length > 1); });
  expect(said).toEqual([expect.stringMatching(/^error [0-9a-f]{8} start$/), 'none']);
  expect(status).toBe(0);
}, 30_000);
