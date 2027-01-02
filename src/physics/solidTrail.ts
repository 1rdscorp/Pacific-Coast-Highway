/** Makes a trail solid, a few metres at a time: the very triangles of its net (map/trail/TrailGrid.ts) that are drawn and that Ground.ts answers with. */
import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../config/physics';
import { COLUMNS, netIndices, PIECE, ROW, type TrailGrid, type TrailPiece } from '../map/trail/TrailGrid';
import { COLLIDES, type PhysicsWorld } from './PhysicsWorld';
import { addFixed } from './solidGround';
import type { Fixture } from './StaticColliders';

/** Rows of the net in one solid piece: one of 16 m, as they are drawn, would take seven milliseconds, and these take two. */
const ROWS = 20;
const LONG = ROWS * ROW;
/** Solid this close to the vehicle, in any case when it is as close as the second number, and kept until so much further away, metres: there are more than a thousand triangles in every piece. */
const WITHIN = { reach: 26, urgent: 12, keep: 12 };

/** All the pieces of a trail, for StaticColliders.ts to make when the vehicle is near. */
export function trailFixtures(physics: PhysicsWorld, net: TrailGrid): Fixture[] {
  const { path } = net;
  return Array.from({ length: Math.ceil(net.rows / ROWS) }, (_, k): Fixture => {
    const index = Math.floor((k * LONG) / PIECE + 1e-6);
    const from = k * ROWS - Math.round((index * PIECE) / ROW);
    const mid = path.at((k + 0.5) * LONG);
    const long = Math.max(LONG / 2, Math.min((k + 1) * LONG, net.length) - mid.s); // the net may run on beyond the end
    const wide = Math.max(path.edge(mid.s, -1), path.edge(mid.s, 1)) + 1.3 * path.verge;
    let made: TrailPiece | null = null;
    return {
      x: mid.x, z: mid.z, r: Math.hypot(long, wide), within: WITHIN, body: null,
      make: () => addTrailPiece(physics, (made = net.piece(index)), from),
      // the land beside it has arrived since, and the net has been laid anew
      outdated: () => !made!.landed && net.known(index) !== made,
    };
  });
}

function addTrailPiece(physics: PhysicsWorld, piece: TrailPiece, from: number): RAPIER.RigidBody {
  const rows = Math.min(ROWS, piece.rows - from);
  const first = from * COLUMNS, count = (rows + 1) * COLUMNS;
  const place = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) {
    place[v * 3] = piece.x[first + v]!;
    place[v * 3 + 1] = piece.y[first + v]!;
    place[v * 3 + 2] = piece.z[first + v]!;
  }
  const shape = RAPIER.ColliderDesc.trimesh(place, Uint32Array.from(netIndices(0, rows)), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
  return addFixed(physics, piece.origin.x, 0, piece.origin.z, shape, COLLIDES.ground, PHYSICS.scenery.groundFriction);
}
