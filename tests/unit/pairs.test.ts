/** Two buttons of a gamepad pressed together: in the 4x4s the left bumper gives others a second meaning. */
import { describe, expect, it } from 'vitest';
import { Controls } from '../../src/input/Controls';
import { act, FakePad, FakeWheel, shelf } from './pretendedPads';
import { Page } from './pretendedPage';

const FOUR = { steeringLock: 9, dash: { offroad: {} } };
const CAR = { steeringLock: 9, dash: {} };
const TRUCK = { steeringLock: 14, dash: { truck: {} } };
const [A, B, X, LB, UP, DOWN, LEFT, RIGHT] = [0, 1, 2, 4, 12, 13, 14, 15];

function sit(vehicle: typeof FOUR | typeof CAR | typeof TRUCK): { page: Page; pad: FakePad; put: (button: number, to: 0 | 1) => void } {
  const pad = new FakePad();
  const page = new Page([pad]);
  page.input.fit(vehicle as typeof FOUR);
  page.run(0.2);
  const put = (button: number, to: 0 | 1) => { act(pad.buttons as Record<number, number>, { [button]: to }, 0.06, (dt) => page.frame(dt)); page.run(0.05); };
  put(LB, 1); put(LB, 0); // wakes it up
  page.pressed.length = 0;
  return { page, pad, put };
}

describe('the left bumper in a 4x4', () => {
  it('gives the direction pad another meaning while it is held, and only then', () => {
    const { page, put } = sit(FOUR);
    put(LB, 1);
    expect(page.pressed, 'by itself it does nothing').toEqual([]);
    for (const way of [UP, RIGHT, DOWN, LEFT]) { put(way, 1); put(way, 0); }
    expect(page.pressed).toEqual(['driveMode', 'lockers', 'hillDescent', 'tirePressure']);
    expect(page.input.asks).toBe(true);
    put(LB, 0);
    expect(page.input.asks).toBe(false);
    page.pressed.length = 0;
    for (const way of [UP, RIGHT, DOWN, LEFT]) { put(way, 1); put(way, 0); }
    expect(page.pressed).toEqual(['autodrive', 'signalRight', 'stability', 'signalLeft']);
  });

  it('works the winch with A, B and X, and neither the parking brake nor the gears', () => {
    const { page, put } = sit(FOUR);
    put(LB, 1);
    put(A, 1);
    expect([page.pressed, page.frame().handbrake]).toEqual([['winch'], false]);
    put(A, 0);
    put(B, 1);
    expect(page.frame()).toMatchObject({ cable: 1, handbrake: false });
    put(B, 0);
    put(X, 1);
    expect(page.frame().cable).toBe(-1);
    put(X, 0);
    expect([page.frame().cable, page.pressed.includes('shiftUp'), page.pressed.includes('shiftDown')]).toEqual([0, false, false]);
  });

  it('whoever lets go of the bumper first has not pressed the other button', () => {
    const { page, put } = sit(FOUR);
    put(LB, 1);
    put(A, 1);
    put(LB, 0);
    expect([page.pressed, page.frame().handbrake], 'A is still down').toEqual([['winch'], false]);
    put(A, 0);
    put(A, 1);
    expect(page.frame().handbrake, 'and the next time it is the parking brake again').toBe(true);
  });

  it('means nothing in the car, and the engine brake in the truck', () => {
    const car = sit(CAR);
    car.put(LB, 1); car.put(UP, 1); car.put(A, 1);
    expect([car.page.pressed, car.page.frame().handbrake, car.page.input.asks]).toEqual([['engineBrake', 'autodrive', 'handbrake', 'flyFast'], true, false]); // it says that only the truck has one
    const truck = sit(TRUCK);
    truck.put(LB, 1); truck.put(DOWN, 1);
    expect([truck.page.pressed, truck.page.input.asks]).toEqual([['engineBrake', 'mirrors'], false]);
  });
});

describe('a steering wheel whose buttons the game knows', () => {
  it('has the same under the button that lets the trailer of the truck go', () => {
    const wheel = new FakeWheel({ id: 'G29 (Vendor: 046d Product: c24f)', hat: [9, 1.2857142686843872], trembles: 0.004, asleep: 0 });
    const page = new Page([wheel]);
    page.input.fit(FOUR);
    page.run(0.2);
    wheel.down.add(3); page.run(0.1); wheel.down.delete(3); page.run(0.1); // its first word
    page.pressed.length = 0;
    wheel.down.add(10); page.run(0.1);
    for (const way of [0, 2, 4, 6]) { wheel.hatAt = way; page.run(0.1); wheel.hatAt = null; page.run(0.1); }
    expect(page.pressed).toEqual(['driveMode', 'lockers', 'hillDescent', 'tirePressure']);
    wheel.down.add(4); page.run(0.1); // the right paddle
    expect([page.frame().cable, page.pressed.includes('shiftUp')]).toEqual([1, false]);
    page.input.fit(TRUCK);
    wheel.down.clear(); page.run(0.1);
    page.pressed.length = 0;
    wheel.down.add(10); page.run(0.1);
    expect(page.pressed).toEqual(['trailer']);
  });
});

describe('on the controls screen', () => {
  it('a button that begins pairs is taken from all of them, and comes back', () => {
    const c = new Controls(shelf());
    expect(c.bind('pad', 'camera', 0, 'b4')).toEqual(['engineBrake', 'driveMode', 'lockers', 'hillDescent', 'tirePressure', 'winch', 'cableIn', 'cableOut']);
    expect([c.of('pad').engineBrake, c.of('pad').lockers]).toEqual([[], []]);
    c.reset('pad');
    expect(c.of('pad').lockers).toEqual(['b4&b15']);
    expect(c.bind('pad', 'hazards', 0, 'b8&b12'), 'the map is on b8').toEqual(['map']);
  });

  it('whoever has given the bumper to something else long ago keeps that', () => {
    const c = new Controls(shelf(JSON.stringify({ format: 1, boards: { pad: { camera: ['b4'] } }, dials: {}, devices: {} })));
    expect([c.of('pad').camera, c.of('pad').driveMode, c.of('keys').driveMode]).toEqual([['b4'], [], ['KeyV']]);
  });
});
