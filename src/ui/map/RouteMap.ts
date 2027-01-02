/** The route map: the whole drive at a glance, and a way to jump anywhere on it. */
import { METRES_PER_MILE } from '../../core/math';
import type { Byway } from '../../map/Byway';
import type { MapSection } from '../../map/MapSection';
import type { BridgeInfo, Landmark } from '../../map/types';
import type { HudState } from '../Ui';
import { creditLine } from '../credit';
import { DIFFICULTY, difficultySign } from '../difficulty';
import { el, Live } from '../dom';
import { LiveLine, wayBack } from '../prompts';
import { bound, course, distance, feet, nearestLandmark, postmile } from '../words';
import { ElevationStrip } from './ElevationStrip';
import { placeLabels, placeSigns, type Box, type MapStop, type PlacedLabel, type PlacedSign } from './labels';
import { drawPicture, fitView, MARGIN, screenX, screenY, type MapView } from './picture';
import { paintRelief, type Relief } from './relief';
import { RouteOutline } from './RouteOutline';

/** The pointer picks a spot when it is this close to the road, rem. */
const REACH = 2.2;
/** A bridge this close to a landmark shares its label, metres. */
const SAME_PLACE = 400;
const SCALE_MILES = 2;
/** If the signs of the trails only have room further than this from them, rem, they do without their names. */
const FAR = 2.5;

export interface MapActions {
  visit(landmark: Landmark): void;
  jump(s: number): void;
  /** Starts before a stretch of road: at `s0` driving along the route, at `s1` coming back. */
  approach(s0: number, s1: number): void;
  /** Starts on one of the smaller roads. */
  turnOff(byway: string): void;
  close(): void;
}

export class RouteMap {
  readonly root: HTMLElement;
  private readonly route: RouteOutline;
  private readonly stops: MapStop[];
  private readonly smaller: { byway: Byway; line: RouteOutline }[];
  private readonly strip: ElevationStrip;
  private readonly canvas = el('canvas', { role: 'img', 'aria-label': 'Map of the road along the coast' });
  private readonly land: HTMLElement;
  private readonly names = el('div', { class: 'map-names' });
  /** A sign for each trail: on a map of the whole coast a trail is a short curl beside the road. */
  private readonly trails: { line: RouteOutline; name: HTMLElement; sign: HTMLButtonElement }[];
  private readonly car = el('i', { class: 'map-car' });
  private readonly pin = el('i', { class: 'map-pin', hidden: true });
  private readonly invites = new Live(el('p'));
  /** Where a delivery or a lesson goes to. */
  private readonly goal = el('i', { class: 'map-goal', hidden: true });
  private readonly scaleBar = el('i');
  private readonly scale = el('p', { class: 'map-scale', 'aria-hidden': 'true' }, el('b', {}, 'N'), this.scaleBar, `${SCALE_MILES} mi`);
  private readonly closeButton = el('button', { class: 'button', type: 'button', onclick: () => this.actions.close() }, 'Close', wayBack('map'));
  private readonly title = new LiveLine();
  private readonly postmile = new Live(el('b'));
  private readonly place = new Live(el('b'));
  private readonly detail = new Live(el('span'));
  private view: MapView | null = null;
  private relief: Relief | null = null;
  private painting: Promise<void> | null = null;
  private state: HudState | null = null;
  /** The spot that the pin marks, and what the player can do there. Null while the map tells about the car. */
  private marked: { s: number; title: string } | null = null;

  constructor(private readonly section: MapSection, private readonly actions: MapActions) {
    this.route = new RouteOutline(section.road);
    this.smaller = section.byways.map((byway) => ({ byway, line: new RouteOutline(byway) }));
    this.trails = this.smaller.filter(({ byway }) => byway.level).map(({ byway, line }) => {
      const name = el('span', {}, byway.short);
      return { line, name, sign: this.trailSign(byway, name) };
    });
    this.stops = this.findStops();
    this.strip = new ElevationStrip(this.route, section.features.landmarks, {
      preview: (s, title) => this.preview(s, title),
      go: (s) => actions.jump(s),
    });
    this.land = el('div', {
      class: 'map-land',
      onpointermove: (e) => this.point(e as PointerEvent, false),
      onpointerleave: () => this.preview(null),
      onclick: (e) => this.point(e as PointerEvent, true),
    },
      this.canvas, el('p', { class: 'map-sea', 'aria-hidden': 'true' }, 'Pacific Ocean'), this.names,
      el('div', { class: 'map-trails' }, ...this.trails.map(({ sign }) => sign)), this.goal, this.car, this.pin,
      this.scale,
    );
    this.root = el('section', { class: 'cover', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'map-title', hidden: true },
      el('div', { class: 'map' },
        this.land,
        el('header', { class: 'map-title' },
          el('h2', { id: 'map-title' }, 'Route map'),
          this.invites.node,
        ),
        this.closeButton,
        el('div', { class: 'map-readout' },
          el('p', { class: 'plate paddle' }, el('span', {}, 'PM'), this.postmile.node),
          el('p', {}, this.title.node, this.place.node, this.detail.node),
        ),
        this.strip.root,
        creditLine(),
      ),
    );
    new ResizeObserver(() => this.layout()).observe(this.root);
  }

  /** Every landmark, plus any bridge that is not already at one. */
  private findStops(): MapStop[] {
    const { landmarks, bridges } = this.section.features;
    const middle = (b: BridgeInfo) => (b.s0 + b.s1) / 2;
    const taken = new Set<BridgeInfo>();
    const stops = landmarks.map((l): MapStop => {
      const bridge = bridges.find((b) => Math.abs(l.s - middle(b)) < SAME_PLACE) ?? null;
      if (bridge) taken.add(bridge);
      const name = bridge && !l.name.includes('Bridge') ? `${l.name} and bridge` : l.name;
      return { name, s: bridge ? middle(bridge) : l.s, bridge, go: () => this.actions.visit(l) };
    });
    for (const b of bridges) {
      if (!taken.has(b)) stops.push({ name: b.name, s: middle(b), bridge: b, go: () => this.actions.approach(b.s0 - SAME_PLACE, b.s1 + SAME_PLACE) });
    }
    return stops;
  }

  /** Paints the hills and sea in the background, so the map is complete the first time it opens. */
  prepare(): void {
    this.painting ??= paintRelief(this.section, this.route.north - MARGIN, this.route.south + MARGIN).then((relief) => {
      this.relief = relief;
      this.layout();
    }, (e: unknown) => console.warn('The route map has no hills:', e));
  }

  open(): void {
    this.root.hidden = false;
    this.prepare();
    this.strip.slider.value = String(this.state?.s ?? 0);
    this.strip.slider.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
    this.preview(null);
  }

  update(state: HudState): void {
    this.state = state;
    if (this.root.hidden) return;
    this.showCar();
    if (!this.marked) this.readCar();
  }

  /** Draws everything afresh: when the hills are painted, and in a window of another size. */
  private layout(): void {
    if (this.root.hidden) return;
    const unit = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const { clientWidth, clientHeight } = this.land;
    const view = (this.view = fitView(clientWidth, clientHeight, this.route, this.relief?.x1 ?? Infinity));
    const labels = placeLabels(this.stops, this.section, view, unit * 1.45, unit * 0.9);
    this.scaleBar.style.width = `${SCALE_MILES * METRES_PER_MILE * view.scale}px`;
    const signs = this.placeTrails(view, unit);
    signs.forEach(({ left, y }, k) => { this.trails[k]!.sign.style.translate = `${left}px ${y}px`; });
    drawPicture(this.canvas, view, this.route, labels, this.relief, unit, this.smaller.map(({ line, byway }) => ({ line, trail: byway.kind === 'trail' })), signs);
    const focused = [...this.names.children].indexOf(document.activeElement!);
    this.names.replaceChildren(...labels.map((l) => this.name(l, view)));
    (this.names.children[focused] as HTMLElement | undefined)?.focus({ preventScroll: true }); // the names are new, and in the same order
    this.strip.draw(unit);
    this.showCar();
    if (this.marked) this.preview(this.marked.s, this.marked.title);
    else this.readCar();
  }

  /** The signs of the trails, with their names if that keeps them beside their trails. */
  private placeTrails(view: MapView, unit: number): PlacedSign[] {
    const roads = [this.route, ...this.smaller.map(({ line }) => line)];
    const taken = [this.scale, this.closeButton].map((n) => this.boxOf(n));
    let signs: PlacedSign[] = [];
    for (const bare of [false, true]) {
      for (const { name } of this.trails) name.classList.toggle('visually-hidden', bare);
      signs = placeSigns(this.trails.map(({ line, sign }) => ({ line, width: sign.offsetWidth })), roads, taken, view, unit * 1.7, unit * 0.55);
      if (signs.every(({ left, y, nodeX, nodeY }) => Math.hypot(nodeX - left, nodeY - y) < FAR * unit)) break;
    }
    return signs;
  }

  /** Where something lies on the map. */
  private boxOf(node: HTMLElement): Box {
    const { left, top, right, bottom } = node.getBoundingClientRect();
    const land = this.land.getBoundingClientRect();
    return { left: left - land.left, top: top - land.top, right: right - land.left, bottom: bottom - land.top };
  }

  private trailSign(byway: Byway, name: HTMLElement): HTMLButtonElement {
    return el('button', {
      type: 'button',
      onclick: (e) => {
        e.stopPropagation();
        this.actions.turnOff(byway.id);
      },
      onpointerenter: () => this.offer(byway),
      onfocus: () => this.offer(byway, 'Press {enter} to drive there'),
      onblur: () => this.preview(null),
    }, difficultySign(byway.level!), name);
  }

  private name(label: PlacedLabel, view: MapView): HTMLElement {
    const { name, s, go } = label.stop;
    const button = el('button', {
      type: 'button',
      onclick: (e) => {
        e.stopPropagation(); // the map behind would jump too
        go();
      },
      onpointerenter: () => this.preview(s, 'Click to drive there'),
      onfocus: () => this.preview(s, 'Press {enter} to drive there'),
      onblur: () => this.preview(null),
    }, name);
    button.style.right = `${view.width - label.right}px`;
    button.style.top = `${label.y}px`;
    return button;
  }

  private point(e: PointerEvent, go: boolean): void {
    if (e.target !== this.canvas || !this.view) return;
    const unit = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const { s, pixels } = this.route.nearest(this.view, e.offsetX, e.offsetY);
    const near = pixels < REACH * unit;
    const side = this.smaller.map(({ byway, line }) => ({ byway, pixels: line.nearest(this.view!, e.offsetX, e.offsetY).pixels })).reduce<{ byway: Byway; pixels: number } | null>((a, b) => (a && a.pixels <= b.pixels ? a : b), null);
    if (side && side.pixels < Math.min(pixels, (REACH / 2) * unit)) {
      this.land.classList.add('on-road');
      if (go) this.actions.turnOff(side.byway.id);
      else this.offer(side.byway);
      return;
    }
    this.land.classList.toggle('on-road', near);
    if (near && go) this.actions.jump(s);
    else this.preview(near ? s : null);
  }

  private showCar(): void {
    if (!this.view || !this.state) return;
    const { s, direction, byway } = this.state;
    const p = this.section.road.at(s);
    if (byway) this.put(this.car, this.state.x, this.state.z);
    else this.put(this.car, p.x, p.z);
    this.car.style.rotate = `${byway?.heading ?? p.heading + (direction > 0 ? 0 : Math.PI)}rad`;
    this.strip.showCar(s);
    const { task } = this.state;
    this.goal.hidden = !task;
    this.invites.text(task ? `The flag marks where to go. Choose a place on the road, and you drive from there without ${task.trail ? 'the clock' : 'a score'}.` : 'Choose a place, or any spot on the road, to drive from there.');
    if (!task) return;
    this.put(this.goal, task.goal.x, task.goal.z);
  }

  private put(marker: HTMLElement, x: number, z: number): void {
    marker.style.translate = `${screenX(this.view!, x)}px ${screenY(this.view!, z)}px`;
  }

  /** Marks the spot on the road that a click or Enter would take you to. Null goes back to showing the car. */
  private preview(s: number | null, title = 'Click to drive from here'): void {
    this.marked = s === null ? null : { s, title };
    this.pin.hidden = s === null;
    this.strip.showPin(s);
    if (s === null || !this.view) {
      if (!this.root.hidden) this.readCar();
      return;
    }
    const { road } = this.section;
    const p = road.at(s);
    this.put(this.pin, p.x, p.z);
    const away = this.state ? `, ${distance(Math.abs(this.state.s - s) / METRES_PER_MILE)} from you` : '';
    this.read(title, s, `${feet(p.y)} above the sea${away}`);
  }

  private readCar(): void {
    if (!this.state) return;
    const { s, direction, byway, place, course: way } = this.state;
    if (byway) this.say('You are here', null, place, `${bound(way)}, ${feet(byway.height)} above the sea`);
    else this.read('You are here', s, `${bound(course(this.section.manifest.direction, direction))}, ${feet(this.section.road.at(s).y)} above the sea`);
  }

  /** What a click on one of the smaller roads does. */
  private offer({ name, length, kind, level, ch }: Byway, title = 'Click to drive there'): void {
    this.marked = null;
    this.pin.hidden = true;
    this.strip.showPin(null);
    const what = level ? `${DIFFICULTY[level]} trail, ${distance(length / METRES_PER_MILE)}` : `${distance(length / METRES_PER_MILE)}${kind === 'dirt' ? ' of dirt road' : ''}`;
    this.say(title, null, name, `${what}, up to ${feet(Math.max(...ch.y))} above the sea`);
  }

  /** `mark` is the postmile. Only the highway has those. */
  private say(title: string, mark: string | null, place: string, detail: string): void {
    this.title.text(title);
    this.postmile.node.parentElement!.style.visibility = mark === null ? 'hidden' : '';
    if (mark !== null) this.postmile.text(mark);
    this.place.text(place);
    this.detail.text(detail);
  }

  private read(title: string, s: number, detail: string): void {
    const place = `Near ${nearestLandmark(this.section.features.landmarks, s).name}`;
    const mark = postmile(this.section.road.value('postmile', s));
    this.say(title, mark, place, detail);
    this.strip.slider.setAttribute('aria-valuetext', `Postmile ${mark}. ${place}. ${detail}.`);
  }
}
