// On a real Windows: installs the game from the installer in windows/out as a player does, starts it, looks at what it says about itself, and takes it away again.
//   node windows/test.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out');
const NAME = 'Pacific Coast Highway';
const folder = join(process.env.LOCALAPPDATA, 'Programs', NAME);
const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PacificCoastHighway';
const setup = join(OUT, readdirSync(OUT).find((f) => /Setup-.*\.exe$/.test(f)));
let failed = 0;
const check = (what, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(more)}`}`); };
const inRegistry = () => spawnSync('reg', ['query', KEY]).status === 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

execFileSync(setup, ['/S']);
const program = join(folder, `${NAME}.exe`);
check('the installer puts the game into the folder of this user, without asking an administrator', existsSync(program));
check('Windows has it in its list of programs', inRegistry());
const links = [join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs', `${NAME}.lnk`), join(process.env.USERPROFILE, 'Desktop', `${NAME}.lnk`)];
check('it is in the start menu and on the desktop', links.every(existsSync), links);
const about = execFileSync('powershell', ['-Command', `(Get-Item '${program}').VersionInfo | ConvertTo-Json`]).toString();
check('it has its own name', JSON.parse(about).ProductName.trim() === NAME, about);

const seen = join(OUT, 'smoke.json');
rmSync(seen, { force: true });
const how = spawnSync(program, [`--smoke-test=${seen}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], {
  timeout: 300_000, env: { ...process.env, PRETENDED_DLL: join(OUT, 'pretended.dll'), PRETENDED_LOG: join(OUT, 'wheel.txt') },
});
const report = existsSync(seen) ? JSON.parse(readFileSync(seen, 'utf8')) : { status: how.status, error: String(how.error ?? '') };
console.log(JSON.stringify(report, null, 1));
check('the game starts, and one can drive', report.ok === true, report);
check('it knows the way to the wheel', report.start?.bridge?.includes('wheel'), report);
check('it fills the screen, and the button in the menu changes that and back', JSON.stringify(report.screen) === JSON.stringify([true, 'Show in a window', false, 'Full screen', true, 'Show in a window']), report.screen);
check('from the page to the motor of the wheel and back', report.wheel?.join() === 'open Pretended R5,tried 1 0', report.wheel);
const pushed = existsSync(join(OUT, 'wheel.txt')) ? readFileSync(join(OUT, 'wheel.txt'), 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number)) : [];
check('the motor has pushed as hard as the page has asked, and is slack at the end', Math.max(...pushed.map((l) => l[1])) > 0.25 && pushed.at(-1)?.[1] === 0, pushed.slice(-3));
// GitHub's machines have no graphics card and no loudspeakers, and now and then the browser complains about that
check('nothing is wrong on the page', (report.said ?? ['?']).filter((m) => !/GPU stall|swiftshader|Automatic fallback|error from the audio device/i.test(m)).length === 0, report.said);
const log = join(process.env.APPDATA, NAME, 'log.txt');
const book = existsSync(log) ? readFileSync(log, 'utf8') : '';
check('it writes down how it is doing', /start: game \d/.test(book) && /draws with ANGLE/.test(book) && /pictures, longest wait/.test(book), book.slice(0, 600));
check('it keeps what one has chosen', report.drive?.kept === '1', report);

execFileSync(setup, ['/S']);
check('it can be installed over itself', existsSync(program));
writeFileSync(join(folder, 'mine.txt'), 'not from the installer');
execFileSync(join(folder, 'Uninstall.exe'), ['/S']);
for (let k = 0; k < 60 && inRegistry(); k++) await wait(500);
await wait(1500);
check('the uninstaller takes away the game and its links', !existsSync(program) && !inRegistry() && !links.some(existsSync));
check('and nothing that is not its own', existsSync(join(folder, 'mine.txt')) && readdirSync(folder).length === 1, existsSync(folder) && readdirSync(folder));
rmSync(folder, { recursive: true, force: true });
console.log(failed ? `${failed} checks failed` : 'All checks passed');
process.exit(failed ? 1 : 0);
