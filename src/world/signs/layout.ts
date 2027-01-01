/** Works out where every plate and post of a road sign goes. Drawing is left to Signs.ts, so tests can use this as well. */
import type { SignInfo } from '../../map/types';
import { clearance, type Plate } from './faces';

export interface SignLayout {
  /** Map position under the middle of the plates, and the height of the ground there. */
  x: number; y: number; z: number;
  /** three.js rotation.y: the front looks along the sign's own +z, and +x runs across it. */
  yaw: number;
  /** A postmile paddle: a narrow plate on a thin steel post. All other signs stand on timber. */
  paddle: boolean;
  /** Width of its posts, metres, if they are other ones than those of road signs. */
  thick?: number;
  /** Top to bottom. `y` is the height of the middle above the sea, `z` how far it is in front of the posts. */
  plates: { plate: Plate; y: number; z: number }[];
  /** `x` is across the sign from its middle; `foot` (in the ground) and `top` are heights above the sea. */
  posts: { x: number; foot: number; top: number }[];
}

/** Metres between the plates of one sign. */
const GAP = 0.025;
/** How far posts go into the ground, metres. */
const BURIED = 0.5;
/** Signs wider than this have two posts, this share of the width to either side. Metres. */
const TWO_POSTS = 1.4;
const POST_AT = 0.3;

/** `ground` is the height of the terrain, where it is known. */
export function signLayout(sign: SignInfo, plates: Plate[], ground: (x: number, z: number) => number | undefined): SignLayout {
  const paddle = sign.plates[0] === 'postmile';
  const { face } = sign;
  // the front looks back at the traffic that should read it, turned a few degrees off to avoid glare
  const yaw = -sign.heading + (face === 1 ? 0 : Math.PI) + 0.06 * (sign.side === 'r' ? 1 : -1) * face;
  const across = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  // heights are measured from the road edge or the ground at the post, whichever is higher
  const base = Math.max(sign.y, sign.road_y - 0.35);
  const top = base + clearance(sign) + plates.reduce((h, p) => h + p.height, 0) + GAP * (plates.length - 1);
  const width = Math.max(...plates.map((p) => p.width));
  // wide signs grow away from the road, not over it
  const outward = (sign.side === 'r' ? 1 : -1) * face * Math.max(0, width / 2 - 0.45);
  const x = sign.x + across.x * outward;
  const z = sign.z + across.z * outward;
  let edge = top;
  return {
    x, y: sign.y, z, yaw, paddle,
    plates: plates.map((plate) => {
      const y = edge - plate.height / 2;
      edge -= plate.height + GAP;
      return { plate, y, z: paddle ? 0.012 : 0.065 };
    }),
    posts: (width > TWO_POSTS ? [-POST_AT * width, POST_AT * width] : [0]).map((at) => ({
      x: at, foot: Math.min(ground(x + across.x * at, z + across.z * at) ?? sign.y, sign.y) - BURIED, top: top - 0.03,
    })),
  };
}
