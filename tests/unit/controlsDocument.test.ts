/** docs/CONTROLS.md: its tables are what the game really begins with, and what it names in bold is on the screen. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS, DEFAULT_PAD, type Action } from '../../src/config/controls';
import { partsOf } from '../../src/input/parts';
import { KeyNames } from '../../src/ui/keyNames';
import { padPart } from '../../src/ui/partNames';

const DOCUMENT = readFileSync('docs/CONTROLS.md', 'utf8');
/** The cells of the table under a heading, row by row. */
function table(heading: string): string[][] {
  const part = DOCUMENT.split(`\n## ${heading}\n`)[1]!.split('\n## ')[0]!;
  const rows = part.split('\n').filter((line) => line.startsWith('|')).slice(2);
  return rows.map((row) => row.split('|').slice(1, -1).map((cell) => cell.trim()));
}
const firsts = (rows: readonly (readonly string[])[]): string[] => rows.map(([first]) => first!);

/** What each row of the two tables is about. */
type Row = [first: string, ...actions: Action[]];
const KEYS: Row[] = [
  ['W, S or up, down', 'throttle', 'brake'],
  ['A, D or left, right', 'left', 'right'],
  ['Space', 'handbrake'],
  ['E, Q', 'shiftUp', 'shiftDown'],
  ['T', 'gearbox'],
  ['X', 'stability', 'antiLock'],
  ['V', 'engineBrake', 'driveMode'],
  ['G', 'trailer', 'lockers'],
  ['Z', 'mirrors', 'hillDescent'],
  ['\'', 'tirePressure'],
  ['\\\\', 'winch'], // twice, or Markdown would take it for a sign of its own
  ['], [', 'cableIn', 'cableOut'],
  ['P', 'autodrive'],
  ['R', 'reset'],
  ['5, 6, 7', 'headlights', 'highBeams', 'wipers'],
  ['Comma, period', 'signalLeft', 'signalRight'],
  ['8', 'hazards'],
  ['Y', 'horn'],
  ['C', 'camera'],
  ['1, 2, 3, 4', 'viewSeat', 'viewHood', 'viewChase', 'viewOrbit'],
  ['J, L, I, K', 'lookLeft', 'lookRight', 'lookUp', 'lookDown'],
  ['O', 'lookBack'],
  ['+, -', 'zoomIn', 'zoomOut'],
  ['U', 'instruments'],
  ['F', 'fly'],
  ['N, B', 'nextLandmark', 'previousLandmark'],
  ['M, H, Escape', 'map', 'help', 'pause'],
  ['0', 'sound'],
  ['F3 or the backquote key', 'stats'],
];
const PAD: Row[] = [
  ['Left stick', 'left', 'right'],
  ['Right trigger, left trigger', 'throttle', 'brake'],
  ['Right stick, right stick pressed', 'lookLeft', 'lookRight', 'lookUp', 'lookDown', 'lookBack'],
  ['A', 'handbrake'],
  ['B, X', 'shiftUp', 'shiftDown'],
  ['Y', 'reset'],
  ['Right bumper', 'camera'],
  ['Left bumper', 'engineBrake', 'driveMode', 'lockers', 'hillDescent', 'tirePressure', 'winch', 'cableIn', 'cableOut'],
  ['Left stick pressed', 'horn'],
  ['Direction pad', 'signalLeft', 'signalRight', 'autodrive', 'mirrors', 'stability', 'zoomIn', 'zoomOut'],
  ['Small left button, small right button', 'map', 'pause'],
];
/** These stand in a sentence. */
const FLYING: Action[] = ['flyUp', 'flyDown', 'flyFast'];

/** What the document calls keys and parts of a gamepad where the screen has a sign, or says it in another way. */
const KEY_WORDS: Record<string, string> = {
  Escape: 'Escape', Backslash: '\\\\', Backquote: 'the backquote key', Comma: 'Comma', Period: 'period', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
};
const PAD_WORDS: Record<string, string> = { 'View button': 'small left button', 'Menu button': 'small right button' };
const names = new KeyNames('en-US');
const keyWord = (code: string): string => KEY_WORDS[code] ?? names.of(code);
/** Of two buttons that are pressed together: the one that is held. */
const says = (action: Action): string => padPart(partsOf(DEFAULT_PAD[action][0]!)[0]!, 'letters').says;
const padWord = (action: Action): string => PAD_WORDS[says(action)] ?? says(action).replace(/ (button|left|right|up|down)$/, '');

/** "E, Q", or "W, S or up, down" if there are second keys. The number pad has a line of its own. */
function keysOf([, ...actions]: Row): string {
  const round = (slot: number) => actions.flatMap((a) => DEFAULT_KEYS[a][slot] ?? []).filter((code) => !code.startsWith('Numpad'));
  return [0, 1].map((slot) => [...new Set(round(slot).map(keyWord))].join(', ')).filter(Boolean).join(' or ');
}
const about = (rows: Row[]): Action[] => rows.flatMap(([, ...actions]) => actions);

describe('the document about the controls', () => {
  it('names the keys that the game begins with, every one of them', () => {
    expect(firsts(table('Keyboard'))).toEqual(firsts(KEYS));
    expect(KEYS.map(keysOf)).toEqual(firsts(KEYS));
    expect([...about(KEYS), ...FLYING].sort()).toEqual(Object.keys(DEFAULT_KEYS).sort());
    expect(table('Keyboard').find(([keys]) => keys === 'F')![1]).toContain('E and Q go up and down, Shift makes it faster');
    expect(FLYING.map((a) => keyWord(DEFAULT_KEYS[a][0]!))).toEqual(['E', 'Q', 'Shift']);
  });

  it('and the buttons of a gamepad', () => {
    expect(firsts(table('Gamepad'))).toEqual(firsts(PAD));
    const parts = PAD.map(([, ...actions]) => [...new Set(actions.map(padWord))].join(', '));
    expect(parts.map((text) => text[0]!.toUpperCase() + text.slice(1))).toEqual(firsts(PAD));
    const all = (Object.keys(DEFAULT_PAD) as Action[]).filter((a) => DEFAULT_PAD[a].length);
    expect([...about(PAD), ...FLYING].sort()).toEqual(all.sort());
    const pad = (['signalLeft', 'signalRight', 'autodrive', 'mirrors', 'stability', 'zoomIn', 'zoomOut'] as const).map((a) => says(a).split(' ').at(-1));
    expect(pad).toEqual(['left', 'right', 'up', 'down', 'down', 'up', 'down']);
    expect(table('Gamepad').find(([buttons]) => buttons === 'Direction pad')![1])
      .toContain('Left, right: turn signals. Up: auto-drive. Down: mirrors in the truck, stability control in the car. '
        + 'In the view from all around, up and down go closer and farther away instead');
    expect(DOCUMENT).toContain('While you fly, B and X go up and down, and A makes it faster.');
    expect(FLYING.map(padWord)).toEqual(['B', 'X', 'A']);
    const held = (['driveMode', 'lockers', 'hillDescent', 'tirePressure', 'winch', 'cableIn', 'cableOut'] as const).map((a) => padPart(partsOf(DEFAULT_PAD[a][0]!)[1]!, 'letters').says.split(' '));
    expect(held.map((words) => (words[0] === 'direction' ? words.at(-1) : words[0]))).toEqual(['up', 'right', 'down', 'left', 'A', 'B', 'X']);
    expect(table('Gamepad').find(([buttons]) => buttons === 'Left bumper')![1])
      .toContain('Direction pad up: drive, right: lockers, down: hill descent control, left: tire pressure. A: winch, B and X: pull in and let out');
  });

  it('calls everything on the screen by the words that stand there', () => {
    const files = readdirSync('src/ui', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts'));
    const screen = files.map((file) => readFileSync(`src/ui/${file}`, 'utf8')).join('\n');
    const bold = [...DOCUMENT.matchAll(/\*\*(.+?)\*\*/gs)].map(([, words]) => words!.replace(/\s+/g, ' '));
    const headings = ['In the menus', 'A key that did something else', 'A newer version of the game', 'Turn signals', 'horn']; // of paragraphs, as all that end with a point or a colon
    const named = bold.filter((words) => !/[.:]$/.test(words) && !headings.includes(words));
    expect(named.length).toBeGreaterThan(15);
    for (const name of named) expect(screen, name).toContain(name === 'Wheel and pedals' ? "name: PAGES.wheel, rest: ' and pedals'" : `'${name}'`);
  });
});
