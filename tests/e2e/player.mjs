// What the tests of the menus do again and again: press keys and buttons, let frames pass, and read what is on the page.
//   const { check, is, count } = checks();
//   const { press, tap, line } = player(page);
import { move } from './fakePads.mjs';

/** `check` prints whether something is true, `is` whether two things are the same. `count()` is how many were not. */
export function checks() {
  let failed = 0;
  const check = (what, ok, detail = '') => {
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || detail === '' ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
  };
  const is = (what, got, wanted) => check(what, JSON.stringify(got) === JSON.stringify(wanted), { got, wanted });
  return { check, is, count: () => failed };
}

export function player(page) {
  /** Runs frames without drawing them, which is slow without a graphics card. */
  const frames = (count = 1, dt = 0.05) => page.evaluate(async ([count, dt]) => {
    const g = window.pch;
    g.renderer.render = () => {};
    for (let k = 0; k < count; k++) { g.frame(dt); if (k % 10 === 9) await new Promise((r) => setTimeout(r)); }
    delete g.renderer.render;
  }, [count, dt]);
  /** Runs frames until the land has arrived and the fog lifts. */
  const clear = () => page.evaluate(async () => {
    const g = window.pch;
    g.renderer.render = () => {};
    for (let t = performance.now(); g.ui.fog.up || (g.state !== 'driving' && g.ui.screen === 'driving'); await new Promise((r) => setTimeout(r, 10))) {
      if (performance.now() - t > 180000) throw new Error('The land has not arrived after three minutes. This computer may be busy with something else.');
      g.frame(0.05);
    }
    delete g.renderer.render;
  });
  const text = (q) => page.locator(q).first().evaluate((n) => n.textContent);
  /** A button or a stick is moved for one frame, and let go. */
  const push = async (part, value, index = 0) => {
    await move(page, index, { [part]: value });
    await frames(1);
    await move(page, index, { [part]: 0 });
    await frames(1);
  };
  return {
    frames, clear, text, push,
    press: async (...keys) => { for (const k of keys) await page.keyboard.press(k); },
    tap: (part, index = 0) => push(part, 1, index),
    now: () => page.evaluate(() => {
      const { ui, input } = window.pch;
      const a = document.activeElement;
      const focus = a === document.body ? 'nothing' : a.getAttribute('aria-label') ?? (a.type === 'radio' ? `${a.name} ${a.value}` : a.textContent.trim());
      return { screen: ui.screen, panel: ui.panel, using: input.using, focus };
    }),
    /** What the line under the tabs of the controls screen says. */
    line: () => text('.line p'),
    /** Which keys an action has, or which buttons. */
    keysOf: (action, board = 'keys') => page.evaluate(([b, a]) => window.pch.input.controls.of(b)[a], [board, action]),
    dial: (name) => page.evaluate((n) => window.pch.input.controls.dial(n), name),
    openPage: (name) => page.getByRole('tab', { name }).click(),
    /** The first or second key of an action on the page of the controls screen that is open. */
    slot: (action, k = 0) => page.locator(`.page:not([inert]) [data-action=${action}] .slot`).nth(k),
    /** What a list of controls shows: "Accelerate: W or Up arrow". Drawings count by the names that screen readers say. */
    list: (where) => page.locator(`${where} .keys > div`).evaluateAll((rows) => rows.map((row) => {
      const copy = row.cloneNode(true);
      for (const n of copy.querySelectorAll('[aria-hidden]')) n.remove();
      const said = [];
      for (let words = document.createTreeWalker(copy.lastElementChild, NodeFilter.SHOW_TEXT); words.nextNode();) said.push(words.currentNode.textContent.trim());
      return `${copy.firstElementChild.textContent}: ${said.filter(Boolean).join(' ')}`;
    })),
  };
}
