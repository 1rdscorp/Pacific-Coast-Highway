// Somebody who sits at a pretended steering wheel (fakePads.mjs), and moves it as hands and feet do: gently at first and at the end, and not in one leap.
// Also steering wheels of many kinds, with what one has to know to work them.
//   const me = driver(page, CSL_ELITE);
//   await me.turn(-90); await me.pedal('gas'); await me.right();
import { G29_WINDOWS, LIKE_A_GAMEPAD, move, UNKNOWN_WHEEL } from './fakePads.mjs';

/** Nobody touches the direction pad. */
const REST = 1.2857142686843872;
export const MENU = 'b9';
/**
 * `works` is what the game has to find out: how far the wheel turns in all, degrees, which part each pedal is, with what that reads at rest and all the way
 * down, and which buttons the right and the left paddle are. No wheel reads exactly 0 where it lies. For the menu somebody chooses MENU, which is free on
 * all of them.
 */
const wheel = (id, axes, buttons, turns, gas, brake, right, left) => ({ id, axes: [0.002, ...axes], buttons, asleep: true, works: { turns, gas, brake, right, left } });
/** The game knows everything about this one. In Safari it knows only the name, because Safari counts the axes in another way. */
export const G29 = wheel(G29_WINDOWS.id, G29_WINDOWS.axes.slice(1), 25, 900, ['a2', 1, -1], ['a5', 1, -1], 'b4', 'b5');
export const G29_SAFARI = wheel('46d-c24f-G29 Driving Force Racing Wheel', [1, 1, 1], 25, 900, ['a1', 1, -1], ['a2', 1, -1], 'b4', 'b5');
/** It knows these two by name, and what is on their buttons, but not their pedals. */
export const CSL_ELITE = wheel('FANATEC CSL Elite Wheel Base (Vendor: 0eb7 Product: 0e03)', [1, 1, 0, 0, 1, 0, 0, 0, REST], 20, 1080, ['a2', 1, -1], ['a5', 1, -1], 'b4', 'b5');
export const TS_XW = wheel('TS-XW Racer (Vendor: 044f Product: b692)', [1, 0, 0, 0, 1, 1, 0, 0, REST], 14, 1080, ['a5', 1, -1], ['a1', 1, -1], 'b1', 'b0');
/** Nobody knows these. The paddles of the first one are the buttons that say no and yes in the menus, and the second one has none. */
export const UNKNOWN = { ...UNKNOWN_WHEEL, axes: [0.002, -1, -1], works: { turns: 900, gas: ['a1', -1, 1], brake: ['a2', -1, 1], right: 'b1', left: 'b0' } };
export const NO_PADDLES = wheel('Plain Racing Wheel (Vendor: 1114 Product: 2222)', [1, 1], 8, 540, ['a1', 1, -1], ['a2', 1, -1]);
/** The browser takes these for gamepads. The paddles of the first one are LB and RB, those of the second one X and A. Its pedals stop before their end. */
export const SMALL = { ...LIKE_A_GAMEPAD, axes: [0.002, 0, 0, 0], works: { turns: 270, gas: ['b7', 0, 1], brake: ['b6', 0, 1], right: 'b5', left: 'b4' } };
export const APEX = {
  ...SMALL, id: 'HORI Racing Wheel Apex (STANDARD GAMEPAD Vendor: 0f0d Product: 00a4)', works: { turns: 270, gas: ['b7', 0, 0.8], brake: ['b6', 0, 0.7], right: 'b0', left: 'b2' },
};
/** This one only turns. Its pedals are of another maker, and its paddles of a third one. */
export const BASE = wheel('Simucube 2 Pro (Vendor: 16d0 Product: 0d60)', [-1, -1], 0, 900);
export const PEDALS = { id: 'HE SIM PEDALS (Vendor: 10c4 Product: 8b02)', axes: [-1, -1, -1], buttons: 0, asleep: true, works: { gas: ['a2', -1, 1], brake: ['a1', -1, 1] } };
export const PADDLES = { id: 'Shifter Box (Vendor: 1209 Product: 0001)', axes: [0, 0], buttons: 10, works: { right: 'b2', left: 'b3' } };

/** In the page: moves parts of a pad to where they shall be, in so many seconds. Nothing is drawn meanwhile, which is slow without a graphics card. */
async function glide([index, goals, seconds]) {
  const FPS = 60;
  const game = window.pch;
  const pad = window.fakePads[index];
  if (pad.rests) { // its first word: now it tells where everything is
    pad.axes.splice(0, Infinity, ...pad.rests);
    pad.rests = null;
  }
  const parts = Object.entries(goals).map(([name, goal]) => {
    const [list, k] = [name[0] === 'a' ? pad.axes : pad.buttons, Number(name.slice(1))];
    return { list, k, goal, from: list[k].value ?? list[k] };
  });
  const frames = Math.max(1, Math.round(seconds * FPS));
  game.renderer.render = game.world.update = () => {};
  for (let i = 1; i <= frames; i++) {
    const x = i / frames;
    for (const { list, k, goal, from } of parts) {
      const at = from + (goal - from) * x * x * (3 - 2 * x);
      list[k] = typeof list[k] === 'number' ? at : { value: at, touched: at > 0, pressed: at > 0.5 };
    }
    game.frame(1 / FPS);
    if (i % 20 === 0) await new Promise((r) => setTimeout(r));
  }
  delete game.renderer.render;
  delete game.world.update;
}

/** The wheel is the first one in the browser's list. Pedals and paddles that have a plug of their own come after it. */
export function driver(page, { axes, works }, { pedals, paddles } = {}) {
  const go = (index, goals, seconds) => page.evaluate(glide, [index, goals, seconds]);
  const wait = (seconds) => go(0, {}, seconds);
  const angle = (degrees, seconds) => go(0, { a0: axes[0] + degrees / (works.turns / 2) }, seconds);
  const { gas, brake } = (pedals ?? { works }).works;
  const { right, left } = (paddles ?? { works }).works;
  const me = {
    wait,
    /** So many degrees to the right, and holds it there. */
    turn: async (degrees, hold = 1.2) => { await angle(degrees, 0.9); await wait(hold); },
    /** Lets the wheel go. */
    straight: async () => { await angle(0, 0.6); await wait(0.6); },
    /** Goes down by this share of its way. */
    pedal: async ([part, rest, full], share = 1) => {
      const at = pedals ? 1 : 0;
      await go(at, { [part]: rest + (full - rest) * share }, 0.3);
      await wait(0.4);
      await go(at, { [part]: rest }, 0.3);
      await wait(0.6);
    },
    gas: (share) => me.pedal(gas, share),
    brake: (share) => me.pedal(brake, share),
    /** Pulls a paddle, or presses a button. */
    pull: async (part) => {
      const at = paddles ? 2 : 0;
      await move(page, at, { [part]: 1 });
      await wait(0.15);
      await move(page, at, { [part]: 0 });
      await wait(0.2);
    },
    right: () => me.pull(right),
    left: () => me.pull(left),
    menu: () => me.pull(MENU),
    /** What the assistant asks for, step by step. */
    steps: [
      async () => {
        await me.gas();
        await me.brake();
        await me.turn(20, 0);
        await me.straight();
        await wait(1.5);
      },
      () => me.turn(-90),
      async () => {
        await me.turn(90);
        await me.straight();
      },
      () => me.gas(),
      () => me.brake(),
      () => me.right(),
      () => me.left(),
      () => me.menu(),
    ],
  };
  return me;
}
