import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { drawnGround } from '../../src/world/road/drawnGround';
import { features, finestTerrain, loadRoad } from './helpers';

type Feet = [x: number, y: number, z: number][];

/** The corners where a bridge model says that it stands on the ground. */
function feetOf(id: string): Feet {
  const file = readFileSync(resolve(__dirname, `../../public/models/bridges/${id}.glb`));
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) as { scenes: { extras?: { feet?: Feet } }[] };
  return json.scenes[0]!.extras?.feet ?? [];
}

describe('bridges', () => {
  it('stand on the ground with every foot, on steep hillsides too', async () => {
    const road = await loadRoad();
    const ground = drawnGround(await finestTerrain());
    for (const b of features().bridges) {
      const p = road.at(b.origin);
      const y = road.height(b.origin, 0);
      const turn = Math.PI - p.heading;
      const feet = feetOf(b.id);
      expect(feet.length, b.name).toBeGreaterThan(7);
      for (const [fx, fy, fz] of feet) {
        const x = p.x + fx * Math.cos(turn) + fz * Math.sin(turn);
        const z = p.z - fx * Math.sin(turn) + fz * Math.cos(turn);
        const h = ground(x, z)!;
        expect(y + fy, `${b.name}, foot ${fx.toFixed(1)} m left and ${fz.toFixed(1)} m along`).toBeLessThan(h - 0.3);
      }
    }
  });
});
