/**
 * The signs of the trails: the way to them, the board at the trailhead, START, FINISH and the posts that count the checkpoints. They have a picture of their own for their faces, so that those of the highway
 * stay as sharp as they are, but the same models, shaders and physics: what is hit breaks off, and the slim posts lie down and swing back up.
 */
import * as THREE from 'three';
import { METRES_PER_MILE } from '../../core/math';
import type { Breakable } from '../../physics/Breakable';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { BreakableSign, Copies, THICK, type SignCopies } from '../signs/BreakableSign';
import { drawSigns, dropSigns, type SignPart } from '../signs/drawSigns';
import { FaceAtlas } from '../signs/FaceAtlas';
import type { Plate } from '../signs/faces';
import type { SignLayout } from '../signs/layout';
import { splinters } from '../signs/splinters';
import { MarkerPost } from './MarkerPost';
import { boardPlate, cornerPlate, markerPlate, onlyPlate, runPlate, turnoffPlate } from './trailFaces';
import { CLEAR, signPlaces, type SignPlace } from './trailPlaces';

/** Pixels across the picture with all faces. */
const ATLAS = { low: 1024, medium: 1024, high: 2048 } as const;
/** They are drawn up to so many metres away, the guide signs and boards, and the slim posts. From further off they are a few pixels, but each kind costs its draw calls on miles of the highway. */
const REACH = { signs: 700, markers: 300 } as const;
/** Everything is drawn in the first frames, so that no shader has to be prepared when the first sign breaks. */
const WARM_UP = 3;
/** Height of the letters on a guide sign, inches: beside the highway, and where nobody is fast. */
const CAPS = { highway: 5, byway: 3.5 } as const;
/** Metres from the ground up to the lowest plate, between two plates, and how far posts go into the ground, which may slope. */
const HIGH = { turnoff: { highway: 1.3, byway: 1 }, board: 0.72, run: 1.15 } as const;
const GAP = 0.025;
const BURIED = 0.9;
/** The post of the board, metres square; how far its posts are from its middle, as a share of its width; and by how much they stand out above it. */
const BOARD = { post: 0.14, at: 0.46, over: 0.07, front: 0.095 } as const;
/** In front of the posts of road signs hangs the plate, metres. */
const FRONT = 0.065;
/** Plates wider than this have two posts, at this share of their width. */
const TWO_POSTS = { from: 1.3, at: 0.3 } as const;
/** The ground under a sign is asked for again when the camera is this close and the finest land has arrived, metres; and that is tried again after so many seconds. */
const SEATS = { within: 130, every: 0.25 } as const;

/** A sign that can be put onto the ground when that is known. */
type Seated = Breakable & { seat(y: number): void };

/** Plates from top to bottom on one or two posts. Wide ones grow away from the road, so that nothing hangs over it. */
export function trailLayout({ x, y, z, yaw, away, beyond }: SignPlace, plates: readonly Plate[], clear: number, board = false): SignLayout {
  const width = Math.max(...plates.map((p) => p.width));
  const further = Math.max(0, width / 2 + CLEAR - beyond);
  const top = y + clear + plates.reduce((h, p) => h + p.height, 0) + GAP * (plates.length - 1);
  const across = board ? [-BOARD.at * width, BOARD.at * width] : width > TWO_POSTS.from ? [-TWO_POSTS.at * width, TWO_POSTS.at * width] : [0];
  let edge = top;
  return {
    x: x + away.x * further, y, z: z + away.z * further, yaw, paddle: false, ...(board ? { thick: BOARD.post } : {}),
    plates: plates.map((plate) => {
      const middle = edge - plate.height / 2;
      edge -= plate.height + GAP;
      return { plate, y: middle, z: board ? BOARD.front : FRONT };
    }),
    posts: across.map((at) => ({ x: at, foot: y - BURIED, top: board ? top + BOARD.over : top - 0.03 })),
  };
}

export class TrailSigns implements WorldPart {
  private readonly group = new THREE.Group();
  private readonly atlas: FaceAtlas;
  readonly reach = { value: 0 };
  readonly eye = new THREE.Vector3();
  private closed = false;
  private warm = WARM_UP;
  private broken: Copies[] = [];
  /** Those whose ground nobody has seen yet. */
  private waiting: Seated[] = [];
  private asked = 0;

  /** Every sign is added to `breakables` once it can be seen. */
  constructor(private readonly ctx: WorldContext, private readonly breakables: Breakable[]) {
    this.group.name = 'trail signs';
    ctx.root.add(this.group);
    this.reach.value = Math.min(ctx.graphics.propDistance * 1.3, REACH.signs);
    this.atlas = new FaceAtlas('', ATLAS[ctx.graphics.name], ctx.graphics.anisotropy);
    this.build().catch((e: unknown) => console.error('The signs of the trails could not be built:', e));
  }

  private async build(): Promise<void> {
    const { section, models } = this.ctx;
    const places = signPlaces(section);
    if (!places.length) return;
    await document.fonts.load('700 40px Overpass', 'ABC 123').catch(() => undefined); // widths of plates go by it
    const none = new Copies();
    const plain: SignCopies = { panels: new Copies(), diamonds: none, paddles: none, rods: none, posts: new Copies(), splinters: new Copies() };
    const boards: SignCopies = { panels: new Copies(), diamonds: none, paddles: none, rods: none, posts: new Copies(), splinters: new Copies() };
    const markers = new Copies();
    const area = (plate: Plate): THREE.Vector4 => this.atlas.add(plate);
    const visible = this.reach.value;
    const signs = places.map((place): Seated => {
      const { kind, trail, road, number, turn } = place;
      const level = trail.level ?? 'easy';
      if (kind === 'marker') return new MarkerPost(place, markers, area(markerPlate(number!, level)), REACH.markers);
      if (kind === 'board') {
        const run = section.course.trails?.find(({ id }) => id === trail.id);
        const plate = boardPlate({ name: trail.name, level, miles: trail.length / METRES_PER_MILE, blurb: run?.blurb ?? '' });
        return new BreakableSign(trailLayout(place, [plate], HIGH.board, true), boards, area, visible);
      }
      if (kind === 'start' || kind === 'finish') return new BreakableSign(trailLayout(place, [runPlate(kind)], HIGH.run), plain, area, visible);
      const on = road === section.road ? 'highway' : 'byway';
      if (kind === 'corner') return new BreakableSign(trailLayout(place, [cornerPlate(level, turn!, CAPS[on])], HIGH.turnoff[on]), plain, area, visible);
      return new BreakableSign(trailLayout(place, [turnoffPlate(trail.name, level, turn!, CAPS[on]), onlyPlate(CAPS[on])], HIGH.turnoff[on]), plain, area, visible);
    });
    const texture = await this.atlas.finish();
    const [panel, post, board, timber, marker] = await Promise.all(['sign-panel', 'sign-post', 'trail-board', 'trail-post', 'trail-marker'].map((id) => models.parts(id)));
    if (this.closed) return;
    const draw = (parts: readonly SignPart[], copies: Copies, reach = this.reach): void => drawSigns(this.ctx, this.group, parts, copies, texture, { eye: this.eye, reach });
    draw(panel!, plain.panels);
    draw(board!, boards.panels);
    draw(marker!, markers, { value: REACH.markers });
    for (const [wood, set, thick] of [[post!, plain, THICK.sign], [timber!, boards, BOARD.post]] as const) {
      draw(wood, set.posts);
      const torn = (wood[0]!.material as THREE.Material).clone();
      torn.vertexColors = true;
      draw([{ geometry: splinters(thick), material: torn, name: 'splinters' }], set.splinters);
      this.broken.push(set.splinters);
    }
    this.waiting = signs;
    this.breakables.push(...signs);
  }

  update(view: ViewInfo): void {
    this.eye.copy(view.camera.position);
    if (!this.group.children.length) return;
    if (this.warm > 0) this.warm--;
    for (const m of this.group.children) m.frustumCulled = this.warm === 0;
    for (const { meshes, broken } of this.broken) for (const m of meshes) m.visible = this.warm > 0 || broken > 0;
    if (this.waiting.length && Math.abs(view.time - this.asked) > SEATS.every) {
      this.asked = view.time;
      this.waiting = this.waiting.filter((sign) => !this.seat(sign, view));
    }
  }

  /** Puts a sign onto the ground if that has arrived. */
  private seat(sign: Seated, view: ViewInfo): boolean {
    const { section, ground } = this.ctx;
    if (Math.hypot(sign.x - view.x, sign.z - view.z) > SEATS.within || section.finestTile(sign.x, sign.z)?.level !== 0) return false;
    sign.seat(ground.height(sign.x, sign.z, sign.y + 2));
    return true;
  }

  dispose(): void {
    this.closed = true;
    this.ctx.root.remove(this.group);
    dropSigns(this.group);
    this.atlas.dispose();
  }
}
