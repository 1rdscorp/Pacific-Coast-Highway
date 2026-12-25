/**
 * Walking over a menu in four directions, with a gamepad or the arrow keys: to the button, slider or choice that lies next that way. Left and right
 * change a slider. In a row of choices they choose, as the arrow keys do in every browser. In a list from top to bottom one can pass by
 * without choosing.
 */
import { nearest, type Box, type Way } from './nearest';

const THINGS = 'button, input, a[href]:not([target])'; // a script must not open a new window, so links that want one stay with the mouse
/** Text between two things is not to be jumped over: at most this share of the window at a time. */
const LEAP = 0.55;

type Thing = HTMLElement;
const isRadio = (t: Element | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.type === 'radio';
const isTab = (t: Element): boolean => t.getAttribute('role') === 'tab';
export const isSlider = (t: Element | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.type === 'range';
export const isSwitch = (t: Element | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.type === 'checkbox';

/** Everything in `scope` that can be pressed or moved now. */
function things(scope: HTMLElement, over = THINGS): Thing[] {
  return [...scope.querySelectorAll<Thing>(over)]
    .filter((t) => !(t as HTMLButtonElement).disabled && t.checkVisibility({ visibilityProperty: true }) && !t.closest('[inert]'));
}

/** What a player takes for the thing: a choice is as large as its card. */
const boxOf = (t: Thing): Box => ((isRadio(t) && t.closest('label')) || t).getBoundingClientRect();

/** The choices that belong together with this one if they stand side by side, from left to right. */
function rowOf(t: Thing, scope: HTMLElement): Thing[] {
  const group = isRadio(t) ? things(scope).filter((o) => isRadio(o) && o.name === t.name) : isTab(t) ? [...t.parentElement!.querySelectorAll<Thing>('[role=tab]')] : [];
  if (group.length < 2) return [];
  const [a, b] = [boxOf(group[0]!), boxOf(group[1]!)];
  return a.bottom > b.top && b.bottom > a.top ? group : [];
}
const chosen = (t: Thing): boolean => (isTab(t) ? t.getAttribute('aria-selected') === 'true' : isRadio(t) && t.checked);

const around = (boxes: Box[]): Box => ({
  left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)),
  right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)),
});

/** What has the focus in `scope`, if it can still be seen. */
export function focused(scope: HTMLElement): Thing | null {
  const now = document.activeElement as Thing | null;
  return now && scope.contains(now) && now.checkVisibility({ visibilityProperty: true }) && !now.closest('[inert]') ? now : null;
}

/** Goes to the main button, or to whatever comes first. */
export function enter(scope: HTMLElement): void {
  const all = things(scope);
  go(all.find((t) => t.matches('.primary')) ?? all[0]);
}

/** One step. `far` is how many notches a slider moves. `over` is what one walks over, if not everything: a selector. */
export function step(scope: HTMLElement, way: Way, { far = 1, over = THINGS }: { far?: number; over?: string } = {}): void {
  const now = focused(scope);
  if (!now) return enter(scope);
  const sideways = way === 'left' || way === 'right';
  const on = way === 'right';
  if (sideways && isSlider(now)) return slide(now, on ? far : -far);
  if (sideways && isSwitch(now)) {
    if (now.checked !== on) now.click();
    return;
  }
  const row = rowOf(now, scope);
  const next = sideways ? row[row.indexOf(now) + (on ? 1 : -1)] : undefined;
  if (next) {
    next.click();
    go(next);
    return;
  }
  // a row of choices counts as one thing, and one enters it at the choice that is made
  const goals = new Map<Thing, Box>();
  for (const t of things(scope, over)) {
    if (t === now || row.includes(t)) continue;
    const group = rowOf(t, scope);
    if (!group.length) goals.set(t, boxOf(t));
    else if (chosen(t)) goals.set(t, around(group.map(boxOf)));
  }
  const list = [...goals.keys()];
  const goal = list[nearest(boxOf(now), [...goals.values()], way)];
  if (sideways) return go(goal);
  const [down, sheet] = [way === 'down' ? 1 : -1, scroller(now, scope)];
  const leap = innerHeight * LEAP;
  if (goal && (!sheet || !sheet.contains(goal) || beyond(goal, sheet, down) < leap)) go(goal);
  else sheet?.scrollBy({ top: down * leap });
}

function go(t: Thing | undefined): void {
  t?.focus({ preventScroll: true });
  ((isRadio(t ?? null) && t!.closest('label')) || t)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Moves a slider by some notches, and lets the page know as if a hand had done it. */
export function slide(slider: HTMLInputElement, notches: number): void {
  if (notches > 0) slider.stepUp(notches);
  else slider.stepDown(-notches);
  for (const type of ['input', 'change']) slider.dispatchEvent(new Event(type, { bubbles: true }));
}

/** What scrolls when somebody reads on from here. */
export function scroller(from: Element | null, scope: HTMLElement): HTMLElement | null {
  const scrolls = (n: Element): n is HTMLElement => n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY);
  for (let n = from; n && scope.contains(n); n = n.parentElement) if (scrolls(n)) return n;
  return [scope, ...scope.querySelectorAll('.pages')].find(scrolls) ?? null;
}

/** How far a thing lies outside the part of the sheet that can be seen, in this direction, pixels. */
function beyond(t: Thing, sheet: HTMLElement, down: number): number {
  const [box, view, { scrollPaddingTop, scrollPaddingBottom }] = [boxOf(t), sheet.getBoundingClientRect(), getComputedStyle(sheet)];
  return down > 0 ? box.bottom - view.bottom + (parseFloat(scrollPaddingBottom) || 0) : view.top + (parseFloat(scrollPaddingTop) || 0) - box.top;
}
