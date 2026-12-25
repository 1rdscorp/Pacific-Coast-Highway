/**
 * Sees to it that no sign on the picture covers anything that the player needs.
 *
 * The stylesheet has a place for each of them. From outside the vehicle there is nothing more to say, only that a message must not come up on top of a
 * sign. From the driver's seat the stylesheet cannot know what is behind the signs: the gauges, the navigation screen and the mirrors are somewhere else
 * in every model, window and field of view. So there the signs look for their places, one after the other: each begins in its usual corner and goes on
 * along the edges of the window until it covers nothing. Only the instruments stay in their corner and rather get narrower. The lines of text take the room
 * that is left. Where there is too little for everything, what the navigation screen says as well goes away.
 *
 * All of this is for a driver who looks ahead. When he turns his head the signs stay where they are, or they would dance about. Only what is in front of a
 * mirror on a door fades for as long as he looks there.
 */
import type { Place } from '../cameras/Sights';
import type { Cabin } from '../game/DisplaySwitch';
import type { DrivingDisplay } from './DrivingDisplay';
import { area, around, common, cost, stretches, TOO_MUCH, within, type Box, type Taken } from './room';
import type { HudState } from './Ui';

/** What stays free between two signs, and around what the driver looks at, because his head moves a little. Rem. */
const GAP = 0.45;
const AROUND = 0.5;
/**
 * What it is worth that nothing covers it: signs, the road ahead, what is needed, and what helps. While the instruments are on the screen a dial matters
 * less than anything that is needed, and one that says the same as they do hardly at all.
 */
const WORTH = { sign: 4, road: 2, needed: 1, dial: 0.5, helps: 0.3, again: 0.1 };
/** A thing shows nothing if there is less than this share of it in the picture, or if it is a screen or a mirror that is lower than this, rem. */
const HARDLY = 0.15;
const TINY = { screen: 3.8, mirror: 1.8 };
/** Lines of text begin so far below the upper edge of the window. Long ones are not made narrower than `least` if they need not be, rem. */
const LINES = { top: 4.6, least: 15, narrow: 9 };
/** The least room for the name of a place, rem. */
const NAME = 11;
/** Shapes of the instruments, the narrowest last: as from outside the vehicle, with the lamps in a row above the plates, and all of that smaller. */
const SMALL = 'stacked small';
const SHAPES = ['', 'stacked', SMALL];
/** A place has to be better by so much than one that comes before it, if all of them have their price. The highest is that of one where signs stick out. */
const BETTER = 0.3;
const STICKS_OUT = 20;

type Side = 'left' | 'right';
/** A place to try: a point that the corner of some signs keeps to, and how wide they may be from there. */
interface Spot { side: Side; edge: 'top' | 'bottom'; x: number; y: number; room: number }
interface Size { width: number; height: number }
/** Places to try for signs that need at least so much room, the best first. */
type Way = (least: Size) => Spot[];

export class Arrangement {
  /** What everything has been arranged for. */
  private done = '';
  private places: readonly Place[] = [];
  private rem = 16;
  /** The window without its margins. */
  private page: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  /** What the next sign has to keep clear of. */
  private taken: Taken[] = [];
  private faded = false;

  constructor(private readonly display: DrivingDisplay, private readonly toast: HTMLElement) {}

  /** Call it as often as you like: nothing moves as long as the signs, the window and what is behind them stay as they are. */
  update(state: HudState): void {
    const { display, toast } = this;
    const { view, instruments, cabin } = state;
    const says = toast.classList.contains('shown') ? toast.textContent : '';
    const now = [window.innerWidth, window.innerHeight, document.fonts.status, view, instruments, cabin.readable, display.looks, says].join('|');
    if (now !== this.done || cabin.places !== this.places) {
      this.done = now;
      this.places = cabin.places;
      this.arrange(state);
    }
    this.fade(view === 'seat' ? cabin.doors : []);
  }

  /** While a menu is open the stylesheet has a place for messages. */
  clear(): void {
    this.done = '';
    release(this.toast);
    this.fade([]);
  }

  /** The driver looks at these mirrors. Signs that stand together fade together. */
  private fade(doors: readonly Place[]): void {
    if (!doors.length && !this.faded) return;
    this.faded = doors.length > 0;
    const { next, tools, hint, car, where, signs } = this.display;
    const [left, right] = [this.display.signsIn(car), this.display.signsIn(where)];
    const alone = [next, tools, hint.node, this.toast].map((sign): [HTMLElement, HTMLElement[]] => [sign, [sign]]);
    const groups = new Map([...alone, [car, left], [where, right], [signs, [...left, ...right]]]);
    const glass = doors.map((door) => ({ ...onPage(door), worth: WORTH.needed }));
    const lit = (sign: HTMLElement) => sign.checkVisibility({ visibilityProperty: true }); // the other warning lamps have a place, but nothing is there
    for (const [group, parts] of groups) group.classList.toggle('faint', cost(parts.filter(lit).map(boxOf), glass) > 0);
  }

  private arrange({ view, instruments, cabin }: HudState): void {
    const { display, toast } = this;
    const { root, next, tools, signs, car, where, hint } = display;
    this.rem = parseFloat(getComputedStyle(root).fontSize);
    this.page = boxOf(root);
    this.taken = [];
    delete root.dataset.without;
    delete root.dataset.plates;
    for (const node of [next, tools, signs, car, where, hint.node]) release(node);
    this.keep(...root.querySelectorAll<HTMLElement>('.mirror'));
    if (view === 'seat') {
      const [panels, plates] = [this.taken.length > 0, instruments];
      this.taken.push(...cabin.places.flatMap((place) => this.behind(place, cabin, plates, panels)));
      for (const [node, side] of [[next, 'left'], [tools, 'right']] as const) {
        this.settle(node, [node], sizeOf(node), [this.along('top', side), this.corner('top', side)]);
        this.keep(node);
      }
      if (instruments) this.placeInstruments();
      else this.placeSigns();
      const sofar = [...this.taken];
      if (instruments) this.placeWhere();
      if (!this.write(hint.node) && instruments) { // what to do next matters more
        root.dataset.without = 'where';
        this.taken = sofar;
        this.write(hint.node);
      }
    } else this.keep(next, tools, ...display.signsIn(car), ...display.signsIn(where));
    hint.hold();
    this.keep(hint.node);
    if (toast.classList.contains('shown')) this.write(toast);
  }

  /**
   * Something that the driver sees behind the signs, with some room around it. None if it is of no use to him as it is. `plates` and `panels` say whether
   * instruments and mirrors are on the page as well.
   */
  private behind({ name, ...place }: Place, { readable, again }: Cabin, plates: boolean, panels: boolean): Taken[] {
    const whole = onPage(place);
    const seen = common(whole, { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
    const high = (whole.bottom - whole.top) / this.rem;
    let worth = area(seen) < HARDLY * area(whole) ? 0 : WORTH.needed;
    if (name.startsWith('road_')) return [{ ...seen, worth: WORTH.road }];
    if (name === 'screen') worth *= Number(high > TINY.screen);
    else if (name.startsWith('mirror_')) worth *= high < TINY.mirror || (panels && name !== 'mirror_inside') ? 0 : name.endsWith('_hood') ? WORTH.helps : 1;
    else if (plates) worth *= !readable ? 0 : again.includes(name) ? WORTH.again : WORTH.dial;
    const free = AROUND * this.rem;
    return worth ? [{ left: seen.left - free, top: seen.top - free, right: seen.right + free, bottom: seen.bottom + free, worth }] : [];
  }

  /** Without the instruments: speed limit, postmile and auto-drive side by side, and above them the name of the place, which goes if there is no room. */
  private placeSigns(): void {
    const { root, signs, limit, paddle, auto, spot } = this.display;
    const [first, second] = [sizeOf(limit), sizeOf(paddle)];
    const least = { width: first.width + GAP * this.rem + second.width, height: first.height };
    const all = [limit, paddle, auto, spot];
    const ways = [...this.onThe('left'), ...this.onThe('right')];
    if (this.settle(signs, all, least, ways) >= TOO_MUCH) {
      root.dataset.without = 'spot';
      all.pop();
      if (this.settle(signs, all, least, ways) >= TOO_MUCH) this.settle(signs, all, { ...least, width: 0 }, [...ways, ...this.anywhere]);
    }
    this.keep(...all);
  }

  /**
   * The instruments with the speed limit. They belong in the lower left corner, where they are from outside the vehicle too: higher up they would stand in
   * front of the road in some bends. So rather than leave it they get narrower, and then they cover a dial. Only if something that matters more is in the
   * way there do they stand where they cover least.
   */
  private placeInstruments(): void {
    const { root, car } = this.display;
    const plates = shown(this.display.signsIn(car));
    const corner = [this.along('bottom', 'left', 0.5)];
    /** Puts them in this shape to the best place where so large a share of their width is free, and returns what that costs. */
    const price = (shape: string, ways: readonly Way[], share = 1): number => {
      root.dataset.plates = shape;
      const box = around(plates.map(boxOf));
      return this.settle(car, plates, { width: (box.right - box.left) * share, height: box.bottom - box.top }, ways);
    };
    const fits = SHAPES.some((shape) => price(shape, corner) < TOO_MUCH) || price(SMALL, corner, 0) < WORTH.needed;
    if (!fits) price(SMALL, [...this.onThe('left'), ...this.onThe('right'), ...this.anywhere], 0);
    this.keep(...plates);
  }

  /** Beside the instruments: the postmile and the name of the place. They are on the navigation screen as well, so they go if there is no room. */
  private placeWhere(): void {
    const { root, where, paddle, spot } = this.display;
    const least = { width: NAME * this.rem, height: sizeOf(paddle).height };
    const ways = [this.along('bottom', 'right', 0), this.down('left'), this.down('right'), this.along('bottom', 'right'), this.corner('bottom', 'right')];
    if (this.settle(where, [paddle, spot], least, ways) >= TOO_MUCH && this.places.some(({ name }) => name === 'screen')) root.dataset.without = 'where';
    this.keep(paddle, spot);
  }

  /**
   * Tries one place after another for `signs`, which move together in their `block`. Takes the first where they cover nothing that matters, or else the
   * one where they cover least. Returns what that costs, or endlessly much if there is no place to try.
   */
  private settle(block: HTMLElement, signs: readonly HTMLElement[], least: Size, ways: readonly Way[]): number {
    let best: { spot: Spot; price: number } | null = null;
    for (const spot of ways.flatMap((way) => way(least))) {
      put(block, spot, this.page);
      const boxes = shown(signs).map(boxOf);
      const now = cost(boxes, this.taken) + (within(boxes, this.page) ? 0 : STICKS_OUT);
      if (now < TOO_MUCH) return now;
      if (!best || now < best.price - BETTER) best = { spot, price: now };
    }
    if (!best) return Infinity;
    put(block, best.spot, this.page);
    return best.price;
  }

  /** From the lower corner on one side along the lower edge, and then down that side. */
  private onThe(side: Side): Way[] {
    return [this.along('bottom', side, 0.5), this.down(side)];
  }

  /** The last way out where there is too little room for everything. */
  private get anywhere(): Way[] {
    return [this.down('left', 0.5), this.down('right', 0.5), this.corner('bottom', 'left'), this.corner('bottom', 'right')];
  }

  /** A corner of the window, whatever is there. */
  private corner(edge: Spot['edge'], side: Side): Way {
    const { page } = this;
    return () => [{ side, edge, x: page[side], y: page[edge], room: page.right - page.left }];
  }

  /** Along the upper or lower edge of the window: the corner on one side, then whatever else begins and ends within this share of the width. */
  private along(edge: Spot['edge'], side: Side, reach = 1): Way {
    return ({ width, height }) => {
      const { page } = this;
      const strip = edge === 'top' ? { ...page, bottom: page.top + height } : { ...page, top: page.bottom - height };
      return this.row(strip, side, width, reach).map((place) => ({ ...place, side, edge, y: page[edge] }));
    };
  }

  /** Down one side of the window, from under what is at the top. Right at the side, or also within this share of the width from there. */
  private down(side: Side, reach = 0): Way {
    return ({ width, height }) => {
      const { page } = this;
      const tops = this.taken.filter(({ worth }) => worth >= WORTH.needed).map(({ bottom }) => bottom + GAP * this.rem);
      return tops.filter((y) => y > page.top && y + height <= page.bottom).sort((a, b) => a - b)
        .flatMap((y) => this.row({ ...page, top: y, bottom: y + height }, side, width, reach).map((place): Spot => ({ ...place, side, edge: 'top', y })));
    };
  }

  /** Where there is so much room between two heights, the nearest to one side first. */
  private row(strip: Box, side: Side, width: number, reach: number): Pick<Spot, 'x' | 'room'>[] {
    const { page } = this;
    const far = ({ x }: { x: number }): number => Math.abs(x - page[side]);
    return stretches(strip, this.taken, GAP * this.rem).map((stretch) => ({ x: stretch[side], room: stretch.right - stretch.left }))
      .filter((place) => place.room >= width && (!far(place) || far(place) + width <= reach * (page.right - page.left))).sort((a, b) => far(a) - far(b));
  }

  /**
   * Puts a line of text as high as it can stand without covering anything, and as near to the middle. A long one gets several rows. Tells whether there was a
   * place for it. If not it stands where the stylesheet has it.
   */
  private write(line: HTMLElement): boolean {
    release(line);
    if (!line.checkVisibility()) return true;
    const { page, rem, taken } = this;
    const { width, height } = sizeOf(line);
    const home = LINES.top * rem;
    const tops = [...new Set([home, ...taken.map(({ bottom }) => Math.max(home, bottom + GAP * rem))])].sort((a, b) => a - b);
    const from = boxOf(line.offsetParent!);
    const middle = (page.left + page.right) / 2;
    const off = ({ left, right }: { left: number; right: number }): number => Math.max(0, left - middle, middle - right);
    const beside = (top: number) => stretches({ ...page, top, bottom: top + height }, taken, GAP * rem).sort((a, b) => off(a) - off(b));
    const rooms = tops.flatMap((top) => beside(top).map((room) => ({ top, ...room })));
    for (const least of [LINES.least, LINES.narrow]) {
      for (const { top, left, right } of rooms.filter((room) => room.right - room.left >= Math.min(width, least * rem))) {
        const wide = shrink(line, Math.min(width, right - left));
        const at = Math.max(left + wide / 2, Math.min(right - wide / 2, middle));
        line.style.inset = `${top - from.top}px auto auto ${at - from.left}px`;
        const bottom = top + sizeOf(line).height;
        if (bottom <= page.bottom && cost([{ left: at - wide / 2, top, right: at + wide / 2, bottom }], taken) < TOO_MUCH) return true;
      }
    }
    release(line);
    return false;
  }

  private keep(...signs: HTMLElement[]): void {
    for (const sign of shown(signs)) if (area(boxOf(sign))) this.taken.push({ ...boxOf(sign), worth: WORTH.sign });
  }
}

/** From shares of the picture, which fills the window, to pixels. */
const onPage = ({ left, top, right, bottom }: Omit<Place, 'name'>): Box => {
  const { innerWidth: width, innerHeight: height } = window;
  return { left: left * width, top: top * height, right: right * width, bottom: bottom * height };
};
const boxOf = (node: Element): Box => {
  const { left, top, right, bottom } = node.getBoundingClientRect();
  return { left, top, right, bottom };
};
/** Those that are there, or at least have their place. */
const shown = (signs: readonly HTMLElement[]): HTMLElement[] => signs.filter((sign) => sign.checkVisibility());
/** Rounded up, or a line that is made so wide would not fit in any more. */
const sizeOf = (node: HTMLElement): Size => {
  const { width, height } = node.getBoundingClientRect();
  return { width: Math.ceil(width), height: Math.ceil(height) };
};

/** Puts a sign back to where the stylesheet has it. */
function release(node: HTMLElement): void {
  for (const name of ['inset', 'transform-origin', '--room', '--most']) node.style.removeProperty(name);
  delete node.dataset.side;
}
/** Puts signs that move together to a place on the display, whose edges are those of the page. */
function put({ style, dataset }: HTMLElement, { side, edge, x, y, room }: Spot, page: Box): void {
  style.inset = 'auto';
  style.transformOrigin = `${side} ${edge}`;
  style[side] = `${Math.abs(x - page[side])}px`;
  style[edge] = `${Math.abs(y - page[edge])}px`;
  style.setProperty('--room', `${room}px`);
  dataset.side = side;
}
/** Makes a line of text no wider than this, and also no wider than its rows are then. Returns how wide it is. */
function shrink(line: HTMLElement, most: number): number {
  const limit = (width: number) => line.style.setProperty('--most', `${width}px`);
  limit(most);
  const { paddingLeft, paddingRight } = getComputedStyle(line);
  const text = document.createRange();
  text.selectNodeContents(line);
  const wide = Math.min(most, Math.ceil(text.getBoundingClientRect().width + parseFloat(paddingLeft) + parseFloat(paddingRight)));
  limit(wide);
  return wide;
}
