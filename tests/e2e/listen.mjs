// Writes what one would hear on a drive into a WAV file, faster than real time, with a picture of it: spectrogram, loudness of the whole and of every voice, speeds. Tells in numbers how loud
// everything is. The drives are in tools/sounds/drives.ts.
//   node tests/e2e/listen.mjs out-dir                                          the drive "mix" with the car
//   node tests/e2e/listen.mjs out-dir launch vehicle=truck-full view=chase     another drive, vehicle (car, truck-empty, truck-full) and view (seat, hood, chase, orbit, fly)
//   node tests/e2e/listen.mjs out-dir rocks vehicle=open4x4                    one for the 4x4s (suv, open4x4): trail, ford, rocks or switches; on=fog-meadow is a trail of your own choice
//   ... weather=rain time=22 traffic=busy seconds=20 from=6300 way=-1 fps=15 name=my-drive
import { mkdirSync, writeFileSync } from 'node:fs';
import { open, serve } from './harness.mjs';
import { hear, wavFile } from './listening.mjs';

const [out, ...rest] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/listen.mjs out-dir [drive] [vehicle=...] [view=...] [weather=...] [time=...] [traffic=...] [seconds=...] [from=...] [on=...] [way=-1] [fps=...] [name=...]');
mkdirSync(out, { recursive: true });
const wishes = Object.fromEntries(rest.filter((r) => r.includes('=')).map((r) => r.split('=')));
const drive = rest.find((r) => !r.includes('=')) ?? 'mix';
const { vehicle = 'car', view = 'seat', weather = 'clear', time = '13', traffic = 'none', name = [drive, vehicle, view, weather].join('-') } = wishes;
const number = (key) => (wishes[key] === undefined || Number.isNaN(Number(wishes[key])) ? wishes[key] : Number(wishes[key]));

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 640, height: 360, query: `manual&quality=low&${new URLSearchParams({ vehicle, weather, time, traffic })}` });
const began = Date.now();
const heard = await hear(page, { drive, view, seconds: number('seconds'), from: number('from'), on: wishes.on, way: number('way'), fps: number('fps') }, { wave: true, picture: true });
await browser.close();
server.stop();
writeFileSync(`${out}/${name}.wav`, wavFile(Buffer.from(heard.wave, 'base64')));
writeFileSync(`${out}/${name}.png`, Buffer.from(heard.picture, 'base64'));

/** Loudest and quietest tenth of a second of so many seconds in a row, for a voice: its course has ten values a second. */
const line = (what, { lufs, peak, course }) => {
  const parts = [];
  for (let k = 0; k < course.length; k += 50) parts.push(Math.max(-99, course.slice(k, k + 50).reduce((a, b) => a + b, 0) / Math.min(50, course.length - k)).toFixed(0).padStart(4));
  console.log(`${what.padEnd(12)}${lufs.toFixed(1).padStart(7)}${peak.toFixed(1).padStart(8)}   ${parts.join(' ')}`);
};
console.log(`${out}/${name}.wav and .png: ${heard.seconds} s, made in ${((Date.now() - began) / 1000).toFixed(0)} s\n`);
console.log(`              LUFS    peak   LUFS for every 5 seconds`);
line('everything', heard.whole);
for (const [voice, numbers] of Object.entries(heard.voices)) line(voice, numbers);
console.log(`\n                               how far each voice stands out of the others, dB, in the third of an octave where it does so most: the clearest moment of every 5 s`);
for (const [voice, { clear }] of Object.entries(heard.voices)) {
  const parts = [];
  for (let k = 0; k < clear.length; k += 50) parts.push(Math.max(-99, ...clear.slice(k, k + 50)).toFixed(0).padStart(4));
  console.log(`${voice.padEnd(30)}${parts.join(' ')}`);
}
const every = (key, digits = 0) => heard.log.filter((_, k) => k % 50 === 25).map((l) => l[key].toFixed(digits).padStart(4)).join(' ');
console.log(`\n${'dBA'.padEnd(30)}${every('dBA')}\n${'mph'.padEnd(30)}${every('mph')}\n${'rpm'.padEnd(30)}${every('rpm')}`);
for (const [voice, { clicks }] of [['everything', heard.whole], ...Object.entries(heard.voices)]) {
  if (clicks.length) console.log(`short bursts above 9 kHz in ${voice}: ${clicks.slice(0, 15).map(({ at, level }) => `${at.toFixed(2)} s (${level.toFixed(0)} dB)`).join(', ')}`);
}
if (problems.length) console.log(problems.slice(0, 5).join('\n'));
process.exit(0);
