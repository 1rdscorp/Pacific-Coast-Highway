/** The help says how far it takes to stop, and docs/CAR.md and docs/TRUCK.md say more. All of that has to be what the vehicles really do. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { STOPS } from '../../src/ui/stoppingDistances';
import { WEATHERS } from '../../src/config/conditions';
import { braking as carStops } from '../../tools/car/measure';
import { TestTrack } from '../../tools/car/TestTrack';
import { braking as truckStops } from '../../tools/truck/measure';

vi.mock('../../src/config/physics', async (original) => (await import('./deliveredCar')).withDeliveredCar(original));

const FEET = 0.3048;
const [dry, wet, film, deep] = [{}, { wet: 1 }, { wet: 1, water: 1 }, { wet: 1, water: 3 }];
const stop = async (vehicle: string, mph: number, road: object): Promise<number> => {
  const load = /full|empty/.exec(vehicle)?.[0] as 'full' | 'empty' | undefined;
  return load ? truckStops(mph, load, { heat: 66, ...road }) : (await carStops(mph, road)).feet;
};

it('the help is right about stopping from 60 mph', async () => {
  for (const [vehicle, onDry, onWet] of STOPS) {
    for (const [[feet, metres], road] of [[onDry, dry], [onWet, wet]] as const) {
      const real = await stop(vehicle, 60, road);
      expect(Math.abs(feet - real), `${vehicle}, ${feet} ft`).toBeLessThan(3);
      expect(Math.abs(metres - real * FEET), `${vehicle}, ${metres} m`).toBeLessThan(1);
    }
  }
});

describe('the documents', () => {
  const text = (file: string) => readFileSync(resolve(__dirname, '../../docs', file), 'utf8').replace(/\s+/g, ' ');

  it('are right about the damp road in fog', async () => {
    const [, feet, metres] = /In fog the car stops from 60 mph in (\d+) ft \((\d+) m\)/.exec(text('CAR.md'))!.map(Number);
    const real = await stop('car', 60, { wet: WEATHERS.fog.damp });
    expect(Math.abs(feet! - real)).toBeLessThan(1.5);
    expect(Math.abs(metres! - real * FEET)).toBeLessThan(0.8);
  });

  it('are right about the little weight on the tires of the empty truck', async () => {
    expect(text('TRUCK.md')).toContain('Its drive and trailer tires carry a third of that weight');
    const weight = async (load: 'empty' | 'full'): Promise<number> => {
      const track = await TestTrack.truck(load);
      track.run(4); // until it stands still
      return [...track.car.chassis.wheels.slice(2), ...track.car.trailer.chassis.wheels].reduce((sum, wheel) => sum + wheel.load, 0);
    };
    expect(Math.abs((await weight('empty')) / (await weight('full')) - 1 / 3)).toBeLessThan(0.04);
  });
});

describe('the tables in the documents', () => {
  const rows = (file: string) => readFileSync(resolve(__dirname, '../../docs', file), 'utf8').split('\n')
    .filter((line) => /^\| \d+ mph \|/.test(line)).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));

  it.each([['CAR.md', 4], ['TRUCK.md', 4]] as const)('%s', async (file, count) => {
    const found = rows(file);
    expect(found).toHaveLength(count);
    for (const row of found) {
      const load = file === 'TRUCK.md' ? row[1]! : 'car';
      const cells = row.slice(-4);
      for (const [k, road] of [dry, wet, film, deep].entries()) {
        const [, feet, metres] = /^(\d+) ft \((\d+) m\)$/.exec(cells[k]!)!.map(Number);
        const real = await stop(load, parseInt(row[0]!, 10), road);
        expect(Math.abs(feet! - real), `${file}: ${row[0]}, ${load}, ${cells[k]}`).toBeLessThan(1.5);
        expect(Math.abs(metres! - real * FEET), `${file}: ${row[0]}, ${load}, ${cells[k]}`).toBeLessThan(0.8);
      }
    }
  });
});
