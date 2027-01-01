/**
 * What the hook of a winch can hold on to: trees with a real trunk, boulders that one vehicle cannot pull along, and the posts that stand beside a trail where neither grows or lies.
 *
 * Nothing of this is kept. It is asked for when somebody hooks on his winch, and by then everything around him has been planted and laid out.
 */
import type { Trunk } from '../../physics/TreeColliders';
import type { RockGround } from '../../physics/RockColliders';
import type { WinchAnchor } from '../../vehicles/Vehicle';

/** The strap lies so high around a trunk, and a thinner one than this would bend or break, metres. */
const TRUNK = { strap: 0.75, least: 0.11 };
/**
 * A boulder holds when it measures at least so much from its middle to its side, metres: about two tonnes, and it lies in the ground with a third of it. One that lies on a trail for wheels to climb over has to
 * be larger. The strap goes around it a little above its middle, and never lower above the ground than the last number.
 */
const BOULDER = { least: 0.5, onTrail: 0.7, strap: 0.12, clear: 0.15 };

/** Who knows where they are: World.ts, Rocks.ts and WinchPosts.ts. */
export interface Holds {
  trunks(x: number, z: number, reach: number): readonly Trunk[];
  rocks: Pick<RockGround, 'near'>;
  posts(x: number, z: number, reach: number): readonly WinchAnchor[];
}

/** All of them within so many metres of a place on the map, nearest first. */
export function anchorsNear({ trunks, rocks, posts }: Holds, x: number, z: number, reach: number): WinchAnchor[] {
  const all = [...posts(x, z, reach)];
  for (const t of trunks(x, z, reach)) if (t.radius >= TRUNK.least) all.push({ x: t.x, y: t.y + TRUNK.strap, z: t.z, radius: t.radius, what: 'tree' });
  for (const { x: rx, y, z: rz, size, ground, climb } of rocks.near(x, z, reach, BOULDER.least)) {
    if (size >= (climb ? BOULDER.onTrail : BOULDER.least)) all.push({ x: rx, y: Math.max(y + BOULDER.strap * size, ground + BOULDER.clear), z: rz, radius: size, what: 'boulder' });
  }
  const far = (a: WinchAnchor): number => (a.x - x) ** 2 + (a.z - z) ** 2;
  return all.sort((a, b) => far(a) - far(b));
}
