// Plays the game in a hidden browser, one test after the other, and goes on when one of them fails:  npm run test:browser
// Only some of them:  npm run test:browser -- views mirrors
// Pictures from the tests go to tests/output.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** The name of each test, where its pictures go, and what else it wants to know. */
const TESTS = [
  ['interface'],
  ['controls'],
  ['remapping'],
  ['assistant', 'assistant'],
  ['trouble'],
  ['drive', 'drive'],
  ['supercar', 'supercar'],
  ['openCar', 'open-car'],
  ['byways', 'byways'],
  ['winch', 'winch'],
  ['truck', 'truck'],
  ['views', 'views'],
  ['cockpit', 'cockpit'],
  ['devices', 'devices'],
  ['feedback', 'feedback'],
  ['mirrors', 'mirrors'],
  ['signs', 'signs'],
  ['signs', 'signs-truck', '35', 'truck-full'],
  ['light', 'light'],
  ['hours', 'hours'],
  ['lamps', 'lamps'],
  ['signals', 'signals'],
  ['modes', 'modes'],
  ['offroad', 'offroad'],
  ['traffic', 'traffic'],
  ['crashes', 'crashes'],
  ['sound'],
  ['surroundings'],
  ['fog', 'fog'],
  ['rain', 'rain'],
  ['rain', 'rain-medium', 'medium'],
  ['road', 'road'],
  ['sea', 'sea'],
  ['cliffs', 'cliffs'],
  ['plants', 'plants'],
  ['plants', 'plants-low', 'low'],
  ['numbers', null, 'low'],
  ['numbers', null, 'medium'],
  ['numbers', null, 'low', 'firefox'],
  ['budget', null, 'low'],
  ['budget', null, 'medium'],
  ['budget', null, 'high'],
  ['memory', null, 'medium'],
];

const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !TESTS.some(([test]) => test === name));
if (unknown.length) {
  console.error(`There is no test called ${unknown.join(' or ')}. There are: ${[...new Set(TESTS.map(([test]) => test))].join(', ')}`);
  process.exit(1);
}

const project = fileURLToPath(new URL('../..', import.meta.url));
const results = [];
for (const [test, pictures, ...more] of TESTS) {
  if (wanted.length && !wanted.includes(test)) continue;
  const name = [test, ...more].join(' ');
  console.log(`\n===== ${name}`);
  const began = Date.now();
  const { status } = spawnSync(process.execPath, [`tests/e2e/${test}.mjs`, ...(pictures ? [`tests/output/${pictures}`] : []), ...more], { cwd: project, stdio: 'inherit' });
  results.push({ name, passed: status === 0, minutes: (Date.now() - began) / 60000 });
}

console.log('\n===== All together');
for (const { name, passed, minutes } of results) console.log(`${passed ? 'passed' : 'FAILED'}  ${name} (${minutes.toFixed(1)} min)`);
process.exit(results.every(({ passed }) => passed) ? 0 : 1);
