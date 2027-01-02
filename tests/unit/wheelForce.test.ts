/** The lines that the game sends to the program for the wheel's motor, and what it makes of the answers. */
import { describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { Controls } from '../../src/input/Controls';
import type { Device } from '../../src/input/Devices';
import { shareOf, WheelForce, type WheelWire } from '../../src/input/WheelForce';
import type { Vehicle } from '../../src/vehicles/Vehicle';

const wheel = (id = '346e-0004') => ({ id, board: id, kind: 'wheel', name: 'MOZA R5', index: 0, ready: true, note: null }) as Device;
const vehicle = (torques: number[] = [1, 1], shakes: number[] = []) => {
  const velocity = { x: 0, y: 0, z: 10 };
  return { velocity, rim: { torques, shakes, friction: 0.25, damper: 2, stiffness: 1 }, bodies: [{ rigid: { linvel: () => ({ ...velocity }), rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) } }] };
};
const asVehicle = (v: ReturnType<typeof vehicle>) => v as unknown as Vehicle;

function setUp(motor?: 1 | -1) {
  const told: string[] = [];
  let say: (news: string) => void = () => {};
  const wire: WheelWire = { tell: (line) => told.push(line), hear: (listener) => { say = listener; } };
  const controls = new Controls(null as never);
  if (motor) controls.setDevice('346e-0004', { motor, pushed: 1 });
  const found = vi.fn();
  const force = new WheelForce(controls, found, wire);
  return { told, controls, force, found, say: (news: string) => say(news), last: () => told.at(-1) };
}
const TURNED = { at: 0.1, half: 7.85 };

describe('in a browser', () => {
  it('there is no motor, and nothing goes wrong', () => {
    const force = new WheelForce(new Controls(null as never), () => {}, null);
    force.update(1 / 60, asVehicle(vehicle()), wheel());
    force.tryOut();
    expect(force.motor).toBe('no wire');
  });
});

describe('in the Windows program', () => {
  it('asks for the very wheel that is in hand, once, and for the only one with a motor if the browser tells no numbers', () => {
    const { force, told } = setUp();
    force.update(1 / 60, null, null);
    force.update(1 / 60, null, wheel('unknown'));
    expect(told).toEqual(['look', 'open 0000 0000 0']);
    told.length = 0;
    for (let k = 0; k < 5; k++) force.update(1 / 60, null, wheel());
    expect(told).toEqual(['open 346e 0004 0']);
  });

  it('knows what Windows sees, and who else has the motor', () => {
    const { force, say } = setUp();
    for (const line of ['seen 045e 028e 0 Some Pad', 'seen 346e 0014 1 MOZA R5 Base', 'looked']) say(line);
    expect(force.seen).toEqual([{ maker: '045e', model: '028e', pushes: false, name: 'Some Pad' }, { maker: '346e', model: '0014', pushes: true, name: 'MOZA R5 Base' }]);
    say('looked');
    expect(force.seen).toEqual([]);
    force.update(1 / 60, null, wheel());
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const line of ['error 80070005 start', 'none']) say(line);
    expect(force).toMatchObject({ motor: 'none', trouble: 'taken' });
    say('back');
    expect(force).toMatchObject({ motor: 'new', trouble: null });
    warn.mockRestore();
  });

  it('pushes nothing until it has been tried out which way the motor works', () => {
    const { force, told, say, found, controls } = setUp();
    force.update(1 / 60, null, wheel());
    say('open MOZA R5 Racing Wheel');
    expect(force).toMatchObject({ motor: 'new', name: 'MOZA R5 Racing Wheel' });
    expect(found).toHaveBeenCalledOnce();
    force.update(1 / 60, asVehicle(vehicle()), wheel());
    expect(told.some((line) => line.startsWith('force'))).toBe(false);
    force.tryOut();
    expect(told.slice(-2)).toEqual(['slack', 'try']);
    force.update(1 / 60, asVehicle(vehicle()), wheel());
    expect(told.at(-1)).toBe('try');
    say('tried -1 2');
    expect(force).toMatchObject({ motor: 'ready', trouble: null });
    expect(controls.device('346e-0004')).toMatchObject({ motor: -1, pushed: 2 });
    force.update(1 / 60, asVehicle(vehicle()), wheel());
    expect(told.at(-1)).toMatch(/^force -1 17 /);
  });

  it('knows a wheel again that has been tried out before', () => {
    const { force, say, found, told } = setUp(1);
    force.update(1 / 60, null, wheel());
    expect(told.at(-1)).toBe('open 346e 0004 1');
    say('open MOZA R5');
    expect(force.motor).toBe('ready');
    expect(found).not.toHaveBeenCalled();
    force.shake();
    expect(told.at(-1)).toBe('shake');
  });

  it('does not trust what versions before 1.2.5 have found out: a hand on the wheel could be taken for the motor', () => {
    const { force, say, controls } = setUp();
    controls.setDevice('346e-0004', { motor: 1 });
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    expect(force.motor).toBe('new');
  });

  it('says what it was if the try has failed, and one can try again', () => {
    const { force, say, last } = setUp();
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    for (const [news, trouble] of [['tried 0', 'still'], ['tried busy', 'busy'], ['lost', 'gone']] as const) {
      if (force.motor === 'none') say('back');
      force.tryOut();
      expect(last()).toBe('try');
      say(news);
      expect(force.trouble).toBe(trouble);
    }
    expect(force.motor).toBe('none');
  });

  it('sends every tick of the vehicle, with the place of the wheel, and never more than there is', () => {
    const { force, say, last } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    const v = vehicle([2, -4, 60]);
    force.update(1 / 60, asVehicle(v), wheel(), TURNED);
    const [word, sign, ms, friction, damper, stiffness, place, ...rest] = last()!.split(' ');
    expect([word, sign, ms, place]).toEqual(['force', '1', '17', '0.1']);
    const forces = rest.slice(3);
    const share = 0.8 / PHYSICS.rim.full;
    expect(Number(friction)).toBeCloseTo(0.25 * share, 3);
    expect(Number(damper)).toBeCloseTo(2 * share, 3);
    expect(Number(stiffness)).toBeCloseTo(7.85 * share, 3);
    expect(forces.map(Number)).toEqual([expect.closeTo(2 * share, 3), expect.closeTo(-4 * share, 3), expect.closeTo(1, 1)]);
    expect(Number(forces[2])).toBeLessThanOrEqual(1);
    expect(v.rim.torques).toEqual([]);
  });

  it('adds what shakes it, as much as the player wants, and tells where the wheel has to stop', () => {
    const { force, say, last, controls } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    const share = 0.8 / PHYSICS.rim.full;
    const parts = () => {
      force.update(1 / 60, asVehicle(vehicle([1, 1], [1, -1])), wheel(), { ...TURNED, stop: 0.9 });
      return last()!.split(' ').slice(7).map(Number);
    };
    expect(parts()).toEqual([0.9, 1, PHYSICS.rim.stop.gives, expect.closeTo(2 * share, 3), 0]);
    controls.turn('roadFeel', 0);
    expect(parts().slice(3)).toEqual([expect.closeTo(share, 3), expect.closeTo(share, 3)]);
    controls.turn('roadFeel', 1);
    controls.turn('wheelForce', 0.2); // a light wheel stops as well
    expect(parts()[1]).toBeCloseTo(0.7, 5);
  });

  it('is as stiff as the player wants, and shakes the same all the while', () => {
    const { force, say, last, controls } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    const parts = (torque: number, shake: number) => {
      force.update(1 / 60, asVehicle(vehicle([torque], [shake])), wheel(), TURNED);
      const [, , , friction, damper, stiffness, , , , , pull] = last()!.split(' ').map(Number);
      return [friction!, damper!, stiffness!, pull!];
    };
    const [now, shaken] = [parts(1, 0), parts(0, 1)];
    for (const stiff of [0.5, 2]) {
      controls.turn('wheelStiffness', stiff);
      parts(1, 0).forEach((v, k) => expect(v).toBeCloseTo(now[k]! * stiff, 2));
      expect(parts(0, 1)[3]).toBeCloseTo(shaken[3]!, 3);
    }
  });

  it('knocks for a moment when something small is run over', () => {
    const { force, say, last } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    const now = () => { force.update(1 / 60, asVehicle(vehicle([0])), wheel(), TURNED); return Number(last()!.split(' ').at(-1)); };
    now();
    force.thump(2);
    expect(now()).toBeGreaterThan(0.1);
    for (let k = 0; k < 8; k++) now();
    expect(now()).toBe(0);
  });

  /** With a motor that is kept as 1. `way` is what the program is told, and `kept` what the next start of the game begins with. */
  const turning = () => {
    const { force, say, last, controls } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    return { force, say, kept: () => controls.device('346e-0004').motor, way: () => { force.update(1 / 60, asVehicle(vehicle()), wheel(), TURNED); return last()!.split(' ')[1]; } };
  };

  it('remembers when the program has turned it round, as soon as that is sure, and goes on telling that program the old way until it opens the wheel anew', () => {
    const { force, say, kept, way } = turning();
    expect(way()).toBe('1');
    say('turned');
    expect(way()).toBe('1');
    expect(kept()).toBe(1);
    say('sure');
    expect(kept()).toBe(-1);
    expect(way()).toBe('1');
    say('gone');
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    expect(way()).toBe('-1');
    force.reverse(); // and the player can do so as well
    expect(way()).toBe('1');
    expect(kept()).toBe(1);
  });

  it('does not remember it if the program has turned it back, if the wheel is opened anew before it was sure, or if the player says that it was wrong', () => {
    const { force, say, kept, way } = turning();
    for (const line of ['turned', 'turned', 'sure']) say(line);
    expect([kept(), way()]).toEqual([1, '1']);
    for (const line of ['turned', 'gone']) say(line);
    force.update(1 / 60, null, wheel());
    for (const line of ['open MOZA R5', 'sure']) say(line);
    expect([kept(), way()]).toEqual([1, '1']);
    say('turned');
    force.reverse(); // the program goes on turning round what it is told, so it has to be told the other way
    expect([kept(), way()]).toEqual([1, '-1']);
    for (const line of ['turned', 'sure']) say(line); // and should that be wrong as well, it is found out like everything else
    expect([kept(), way()]).toEqual([-1, '-1']);
  });

  it('lets the wheel go slack, once, when nobody drives, when the slider is at 0 and when another one is in hand', () => {
    const { force, say, told, controls } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    const drive = () => force.update(1 / 60, asVehicle(vehicle()), wheel(), TURNED);
    for (const stop of [() => force.update(1 / 60, null, wheel()), () => { controls.turn('wheelForce', 0); drive(); drive(); controls.turn('wheelForce', 0.6); }, () => force.update(1 / 60, asVehicle(vehicle()), null)]) {
      drive();
      expect(told.at(-1)).toMatch(/^force/);
      const before = told.length;
      stop();
      expect(told.slice(before)).toEqual(['slack']);
    }
  });

  it('jerks to the side to which a hit throws the front, and not when the vehicle is only put down somewhere else', () => {
    const { force, say, last } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    const v = vehicle();
    const push = () => { v.rim.torques.push(0); force.update(1 / 60, asVehicle(v), wheel(), TURNED); return Number(last()!.split(' ').at(-1)); };
    push();
    expect(push()).toBe(0);
    v.velocity.x = 3; // +x is to the left of a vehicle that looks towards +z
    expect(push()).toBeLessThan(-0.1);
    for (let k = 0; k < 20; k++) push();
    expect(push()).toBeCloseTo(0, 5);
    v.velocity.x = -6;
    force.jump();
    expect(push()).toBeCloseTo(0, 5);
  });

  it('asks anew when the program for the motor has ended', () => {
    const { force, say, told } = setUp(1);
    force.update(1 / 60, null, wheel());
    say('open MOZA R5');
    say('gone');
    expect(force.motor).toBe('none');
    force.update(1 / 60, null, wheel());
    expect(told.filter((line) => line.startsWith('open'))).toHaveLength(2);
  });
});

it('the strength goes in proportion at first, and bends over instead of cutting off', () => {
  const { full } = PHYSICS.rim;
  expect(shareOf(full / 2, 1)).toBeCloseTo(0.5, 6);
  expect(shareOf(-full / 2, 0.5)).toBeCloseTo(-0.25, 6);
  const [near, over, far] = [shareOf(0.8 * full, 1), shareOf(full, 1), shareOf(2 * full, 1)];
  expect(near).toBeLessThan(over);
  expect(over).toBeLessThan(far);
  expect(far).toBeLessThanOrEqual(1);
});
