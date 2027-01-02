// Makes the installer for Windows:  npm run windows
// Works on Linux and on Windows. It needs a C compiler for Windows and NSIS: see docs/WINDOWS.md. The result is windows/out/Pacific-Coast-Highway-Setup-<version>.exe
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const OUT = join(HERE, 'out');
const CACHE = join(HERE, '.cache');
const APP = join(OUT, 'app');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const NAME = 'Pacific Coast Highway';
const run = (program, args, how = {}) => execFileSync(program, args, { stdio: 'inherit', ...how });
const say = (text) => console.log(`\n== ${text}`);
/** The first of some programs that is there. */
const find = (what, names) => {
  const found = names.find((name) => spawnSync(name, ['--version'], { stdio: 'ignore' }).error === undefined || existsSync(name));
  if (!found) throw new Error(`${what} is missing. docs/WINDOWS.md says how to get it.`);
  return found;
};

mkdirSync(CACHE, { recursive: true });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

say('The program for the motor of the steering wheel');
const compiler = find('A C compiler for Windows', ['x86_64-w64-mingw32-gcc', 'gcc']);
const WARNS = ['-O2', '-Wall', '-Wextra', '-Werror', '-static', '-s'];
const LIBRARIES = ['-ldinput8', '-ldxguid', '-lole32', '-luuid', '-lwinmm'];
run(compiler, [...WARNS, '-mwindows', '-o', join(OUT, 'wheel-feedback.exe'), join(HERE, 'wheel/wheel.c'), ...LIBRARIES]);
run(compiler, [...WARNS, '-Wno-cast-function-type', '-shared', '-o', join(OUT, 'pretended.dll'), join(HERE, 'wheel/pretended.c'), '-ldxguid', '-luuid']); // only for the tests
mkdirSync(join(OUT, 'tests'));
run(compiler, [...WARNS, '-o', join(OUT, 'tests/hours.exe'), join(HERE, 'wheel/hours.c'), ...LIBRARIES]); // this one, too
if (process.argv.includes('--wheel')) process.exit(0);

say('The game');
if (process.platform === 'win32') run('npx.cmd', ['vite', 'build', '--logLevel', 'warn'], { cwd: ROOT, shell: true });
else run('npx', ['vite', 'build', '--logLevel', 'warn'], { cwd: ROOT });

say('The window around it (Electron)');
const shell = JSON.parse(readFileSync(join(HERE, 'electron.json'), 'utf8'));
const zip = join(CACHE, shell.file);
const isRight = () => existsSync(zip) && createHash('sha256').update(readFileSync(zip)).digest('hex') === shell.sha256;
for (const from of shell.from) {
  if (isRight()) break;
  console.log(`Downloading ${from}${shell.file}`);
  const answer = await fetch(from + shell.file).catch(() => null);
  if (answer?.ok) writeFileSync(zip, Buffer.from(await answer.arrayBuffer()));
}
if (!isRight()) throw new Error('Electron could not be downloaded, or what came is not what its makers have released.');
mkdirSync(APP);
if (process.platform === 'win32') run('tar', ['-xf', zip, '-C', APP]);
else run('unzip', ['-q', zip, '-d', APP]);

say('Putting it together');
rmSync(join(APP, 'resources/default_app.asar'), { force: true });
for (const file of readdirSync(join(APP, 'locales'))) if (file !== 'en-US.pak') rmSync(join(APP, 'locales', file));
const inside = join(APP, 'resources/app');
mkdirSync(inside);
for (const file of ['main.cjs', 'preload.cjs', 'wheel.cjs', 'diary.cjs', 'smoke.cjs', 'icon.ico']) cpSync(join(HERE, file), join(inside, file));
cpSync(join(ROOT, 'dist'), join(inside, 'game'), { recursive: true });
writeFileSync(join(inside, 'package.json'), JSON.stringify({ name: 'pacific-coast-highway', productName: NAME, version, main: 'main.cjs' }));
cpSync(join(OUT, 'wheel-feedback.exe'), join(APP, 'resources/wheel-feedback.exe'));
renameSync(join(APP, 'LICENSE'), join(APP, 'LICENSE.electron.txt'));
for (const [from, to] of [['CREDITS.md', 'CREDITS.md'], ['public/THIRD_PARTY_LICENSES.txt', 'THIRD_PARTY_LICENSES.txt']]) cpSync(join(ROOT, from), join(APP, to));

// its own name and picture instead of those of Electron
const program = join(APP, `${NAME}.exe`);
const exe = NtExecutable.from(readFileSync(join(APP, 'electron.exe')));
const parts = NtExecutableResource.from(exe);
const icon = Data.IconFile.from(readFileSync(join(HERE, 'icon.ico')));
for (const group of Resource.IconGroupEntry.fromEntries(parts.entries)) Resource.IconGroupEntry.replaceIconsForResource(parts.entries, group.id, group.lang, icon.icons.map((i) => i.data));
const [info] = Resource.VersionInfo.fromEntries(parts.entries);
const numbers = [...version.split('.').map(Number), 0];
info.setFileVersion(...numbers);
info.setProductVersion(...numbers);
info.setStringValues(info.getAvailableLanguages()[0] ?? { lang: 1033, codepage: 1200 }, {
  ProductName: NAME, FileDescription: NAME, CompanyName: NAME, InternalName: NAME, OriginalFilename: `${NAME}.exe`, LegalCopyright: 'See CREDITS.md and the licenses beside this program',
});
info.outputToResourceEntries(parts.entries);
parts.outputResource(exe);
writeFileSync(program, Buffer.from(exe.generate()));
rmSync(join(APP, 'electron.exe'));

say('The installer');
/** Every file is named, so that the uninstaller takes away these and nothing else, wherever the player has put the game. */
const files = readdirSync(APP, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(APP, join(e.parentPath, e.name)));
const folders = [...new Set(files.flatMap((f) => { const all = []; for (let d = dirname(f); d !== '.'; d = dirname(d)) all.push(d); return all; }))].sort((a, b) => a.length - b.length);
const win = (path) => path.split(sep).join('\\');
writeFileSync(join(OUT, 'install.nsh'), ['', ...folders].flatMap((folder) => {
  const own = files.filter((f) => (dirname(f) === '.' ? '' : dirname(f)) === folder);
  return own.length ? [`SetOutPath "$INSTDIR${folder && `\\${win(folder)}`}"`, ...own.map((f) => `File "${join(APP, f)}"`)] : [];
}).join('\n'));
writeFileSync(join(OUT, 'remove.nsh'), [...files.map((f) => `Delete "$INSTDIR\\${win(f)}"`), ...folders.reverse().map((d) => `RMDir "$INSTDIR\\${win(d)}"`)].join('\n'));
const setup = join(OUT, `Pacific-Coast-Highway-Setup-${version}.exe`);
const size = files.reduce((sum, f) => sum + statSync(join(APP, f)).size, 0);
const nsis = find('NSIS', ['makensis', 'C:\\Program Files (x86)\\NSIS\\makensis.exe']);
run(nsis, ['-V2', `-DVERSION=${version}`, `-DSIZE=${Math.round(size / 1024)}`, `-DOUT=${setup}`, `-DHERE=${HERE}`, `-DLISTS=${OUT}`, join(HERE, 'installer.nsi')]);
console.log(`\n${basename(setup)}: ${(statSync(setup).size / 1e6).toFixed(0)} MB, ${files.length} files, ${(size / 1e6).toFixed(0)} MB when installed`);
