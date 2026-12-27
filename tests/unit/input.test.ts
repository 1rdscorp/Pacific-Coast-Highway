/** The whole way from keys, sticks, wheels and pedals to what the driver does: who has the vehicle, menus, windows and auto-drive. */
import { describe, expect, it } from 'vitest';
import { FEEL } from '../../src/config/controls';
import { Controls } from '../../src/input/Controls';
import { act, CHROME_LINUX, FakePad, FakeWheel, letGo, type WheelHabits } from './pretendedPads';
import { Page, withDocument } from './pretendedPage';

const g29 = () => new FakeWheel({ id: 'G29 (Vendor: 046d Product: c24f)', hat: [9, 1.2857142686843872], trembles: 0.004, asleep: 0 });
const CAR = { steeringLock: (487.4 * Math.PI) / 180, dash: {} };
const TRUCK = { steeringLock: (840 * Math.PI) / 180, dash: { truck: {} } };

function sit(...things: (FakePad | FakeWheel)[]): Page {
  const page = new Page(things);
  page.input.fit(CAR);
  page.run(0.2);
  return page;
}
/** Presses it like a finger does, not from one frame to the next. */
const pull = (page: Page, pad: FakePad, button: number, to: number, seconds = 0.1) => act(pad.buttons as Record<number, number>, { [button]: to }, seconds, (dt) => page.frame(dt));

describe('keys', () => {
  it('steer and work the pedals, all or nothing, with careful hands and feet', () => {
    const page = sit();
    page.key('KeyW', true);
    page.key('ArrowLeft', true);
    expect(page.frame()).toEqual({ throttle: 1, brake: 0, steer: -1, handbrake: false, steering: 'keys', pedals: 'keys', quick: { hands: 1, feet: 1 }, reverse: 'brake' });
    page.key('KeyD', true);
    expect(page.frame().steer).toBe(0);
    page.key('KeyW', false);
    page.key('ArrowLeft', false);
    page.key('Space', true);
    expect(page.frame()).toMatchObject({ throttle: 0, steer: 1, handbrake: true });
  });

  it('the player can have them quicker or slower', () => {
    const page = sit();
    page.controls.turn('keySteering', 0.7);
    page.controls.turn('keyPedals', 1.4);
    expect(page.frame().quick).toEqual({ hands: 0.7, feet: 1.4 });
  });

  it('do what they are for once each time, not with Ctrl, and not while something is typed', () => {
    const page = sit();
    page.key('KeyC', true);
    page.key('KeyC', true, { repeat: true });
    page.key('KeyC', false);
    page.key('KeyR', true, { ctrlKey: true });
    expect(page.pressed).toEqual(['camera']);
  });
});

describe('a gamepad', () => {
  it('the stick steers, from its dead zone on without a jump, and all the way at its worn end', () => {
    const pad = new FakePad(0, { rests: [0.07, -0.05], trembles: 0.02, end: 0.96 });
    const page = sit(pad);
    expect(page.run(2)).toMatchObject({ steer: 0, throttle: 0, brake: 0, steering: 'keys' });
    expect(page.using).toEqual([]); // it only lies there and trembles
    act(pad, { x: 0.13 }, 0.1, (dt) => page.frame(dt));
    expect(Math.abs(page.frame().steer)).toBeLessThan(0.09);
    act(pad, { x: 0.5 }, 0.1, (dt) => page.frame(dt));
    const half = page.frame();
    expect(half.steering).toBe('stick');
    expect(half.steer).toBeGreaterThan(0.22);
    expect(half.steer).toBeLessThan(0.45);
    act(pad, { x: -1 }, 0.2, (dt) => page.frame(dt));
    expect(page.run(0.2)).toMatchObject({ steer: -1, steering: 'stick' });
    expect(page.input.using).toBe('pad');
  });

  it('steering grows all the way with the stick, whatever the player has set', () => {
    for (const [zone, strength] of [[0.1, 1], [0, 0.4], [0.3, 1.6], [0.25, 0.4]] as const) {
      const pad = new FakePad();
      const page = sit(pad);
      page.controls.turn('stickDeadZone', zone);
      page.controls.turn('stickSteering', strength);
      act(pad, { x: 1 }, 0.1, (dt) => page.frame(dt));
      let before = -1;
      for (let x = 0; x <= 1.001; x += 0.01) {
        pad.x = Math.min(1, x);
        const { steer } = page.frame();
        expect(steer - before, `${zone}, ${strength} at ${x.toFixed(2)}`).toBeGreaterThanOrEqual(0);
        if (x > 0) expect(steer - before).toBeLessThan(0.07);
        if (x < zone) expect(steer).toBe(0);
        before = steer;
      }
      expect(before).toBe(1);
      const middle = zone + (0.95 - zone) * 0.2;
      pad.x = middle;
      const answer = page.frame().steer / 0.2;
      expect(answer, 'near the middle').toBeCloseTo(strength === 1 ? 0.57 : strength === 0.4 ? 0.2 : 1, 1);
    }
  });

  it('its triggers are pedals: the throttle in a straight line, the brake gently at first', () => {
    const pad = new FakePad();
    const page = sit(pad);
    pull(page, pad, 7, 0.5);
    expect(page.frame()).toMatchObject({ throttle: expect.closeTo(0.5, 2), brake: 0, pedals: 'real', reverse: 'brake', steering: 'keys' });
    pull(page, pad, 7, 0.97);
    expect(page.frame().throttle).toBe(1);
    pull(page, pad, 7, 0);
    pull(page, pad, 6, 0.5);
    expect(page.frame().brake).toBeCloseTo(0.5 ** FEEL.brake.car, 2);
    page.input.fit(TRUCK);
    expect(page.frame().brake).toBeCloseTo(0.5 ** FEEL.brake.truck, 2);
    pull(page, pad, 6, 1);
    expect(page.frame().brake).toBe(1);
  });

  it('triggers that are only on or off get the careful feet of the keys', () => {
    const pad = new FakePad();
    const page = sit(pad);
    pad.buttons[7] = 1;
    expect(page.frame()).toMatchObject({ throttle: 1, pedals: 'keys' });
    pad.buttons[7] = 0;
    pad.buttons[6] = 1;
    expect(page.frame()).toMatchObject({ throttle: 0, brake: 1, pedals: 'keys' });
    expect(page.input.using).toBe('pad');
  });

  it('gas and brake on a stick begin where it leaves its dead zone, as steering does', () => {
    const pad = new FakePad(0, { trembles: 0.02 });
    const page = sit(pad);
    page.controls.bind('pad', 'throttle', 0, 'a3-');
    page.controls.bind('pad', 'brake', 0, 'a3+');
    const at = (rightY: number, zone = 0.15) => {
      page.controls.turn('stickDeadZone', zone);
      act(pad, { rightY }, 0.1, (dt) => page.frame(dt));
      return page.run(0.3);
    };
    expect(at(-0.12), 'a worn stick that rests off the middle').toMatchObject({ throttle: 0, brake: 0 });
    expect(at(0.12)).toMatchObject({ throttle: 0, brake: 0 });
    expect(at(-0.25, 0.3)).toMatchObject({ throttle: 0, brake: 0 });
    expect(page.input.has('pad')).toBe(false);
    expect(at(-0.22).throttle).toBeLessThan(0.13); // without a jump
    expect(at(-0.6)).toMatchObject({ throttle: expect.closeTo(0.45 / 0.8, 1), brake: 0, pedals: 'real' });
    expect(at(-1).throttle).toBe(1);
    expect(at(1)).toMatchObject({ throttle: 0, brake: 1 });
  });

  it('steering and throttle on buttons are like keys as well', () => {
    const pad = new FakePad();
    const page = sit(pad);
    page.controls.bind('pad', 'left', 1, 'b14');
    page.controls.bind('pad', 'throttle', 1, 'b3');
    pad.buttons[14] = 1;
    pad.buttons[3] = 1;
    expect(page.frame()).toMatchObject({ steer: -1, steering: 'keys', throttle: 1, pedals: 'keys' });
    pad.buttons[14] = 0;
    act(pad, { x: 0.6 }, 0.1, (dt) => page.frame(dt));
    expect(page.frame()).toMatchObject({ steering: 'stick' });
  });

  it('the right stick looks around, with a round dead zone', () => {
    const pad = new FakePad();
    const page = sit(pad);
    Object.assign(pad, { rightX: 0.1, rightY: 0.1 });
    page.frame();
    expect([page.input.look.x, page.input.look.y]).toEqual([0, 0]);
    Object.assign(pad, { rightX: 0, rightY: -1 });
    page.frame();
    expect([page.input.look.x, page.input.look.y]).toEqual([0, 1]);
    pad.rightY = 0;
    pad.buttons[11] = 1;
    page.frame();
    expect(page.input.look.back).toBe(true);
    page.key('KeyJ', true);
    page.frame();
    expect(page.input.look.x).toBe(-1);
  });

  it('reversed, a stick that is pulled back looks up, while keys and buttons for looking up still do that', () => {
    const pad = new FakePad();
    const page = sit(pad);
    const up = () => {
      page.frame();
      return page.input.look.y;
    };
    pad.rightY = 1; // towards the player
    expect(up()).toBe(-1);
    page.controls.turn('invertLook', 1);
    expect(up()).toBe(1);
    Object.assign(pad, { rightX: 1, rightY: 0 });
    expect(up()).toBeCloseTo(0);
    expect(page.input.look.x, 'to the side nothing changes').toBe(1);
    pad.rightX = 0;
    page.key('KeyI', true);
    expect(up()).toBe(1);
    page.key('KeyI', false);
    page.controls.bind('pad', 'lookUp', 1, 'b12');
    pad.buttons[12] = 1;
    expect(up()).toBe(1);
  });

  it('a button gives one press, however it trembles near the middle', () => {
    const pad = new FakePad();
    const page = sit(pad);
    for (const v of [0.2, 0.55, 0.45, 0.55, 0.4, 0.6, 0.1, 0.7]) { pad.buttons[5] = v; page.frame(); }
    expect(page.pressed).toEqual(['camera', 'camera']);
  });

  it('down on the direction pad is for stability in the car and for the mirrors in the truck, and so is any key with two meanings', () => {
    const pad = new FakePad();
    const page = sit(pad);
    page.controls.bind('keys', 'mirrors', 1, 'KeyX');
    const both = () => {
      page.pressed.length = 0;
      pad.buttons[13] = 1; page.frame(); pad.buttons[13] = 0; page.frame();
      page.key('KeyX', true); page.key('KeyX', false);
      pad.buttons[4] = 1; page.frame(); pad.buttons[4] = 0; page.frame();
      return page.pressed.slice();
    };
    expect(both()).toEqual(['stability', 'stability', 'engineBrake']); // the car says that it has none
    page.input.fit(TRUCK);
    expect(both()).toEqual(['mirrors', 'mirrors', 'engineBrake']);
  });

  it('X is for stability control in the car and for the anti-lock brakes in the truck', () => {
    const page = sit();
    const x = () => {
      page.pressed.length = 0;
      page.key('KeyX', true); page.key('KeyX', false);
      return page.pressed.slice();
    };
    expect(x()).toEqual(['stability']);
    page.input.fit(TRUCK);
    expect(x()).toEqual(['antiLock']);
  });

  it('in the view from all around, up and down on the direction pad go closer and further away, on a wheel as well', () => {
    const pad = new FakePad();
    const page = sit(pad);
    const press = (k: number) => { pad.buttons[k] = 1; page.run(0.2); const { zoom } = page.input.look; pad.buttons[k] = 0; page.frame(); return zoom; };
    press(12);
    press(13);
    expect(page.pressed.splice(0)).toEqual(['autodrive', 'stability']);
    page.input.around = true;
    expect([press(12), press(13), page.input.look.zoom]).toEqual([1, -1, 0]);
    expect(page.pressed.filter((a) => !/^zoom/.test(a)), 'nothing else happens').toEqual([]);
    page.key('KeyP', true); // which has nothing to do with zooming
    expect(page.pressed.at(-1)).toBe('autodrive');

    const w = g29();
    const other = sit(w);
    other.input.fit(TRUCK);
    other.input.around = true;
    w.hatAt = 0;
    other.run(0.2);
    expect([other.input.look.zoom, other.pressed]).toEqual([1, ['zoomIn']]); // and not the instruments
  });

  it('one that is plugged in with the engine running only wakes up at the first press, whatever is pressed', () => {
    for (const [k, does] of [[3, 'reset'], [12, 'autodrive'], [1, 'shiftUp'], [5, 'camera'], [9, 'pause'], [0, 'handbrake']] as const) {
      const pad = new FakePad();
      pad.plugged = false;
      const page = sit(pad);
      for (let time = 0; time < 2; time++) { // and once more after its plug was pulled
        Object.assign(pad, { plugged: true }).buttons[k] = 1; // the browser shows it only now
        page.frame();
        expect(page.run(0.5), does).toMatchObject({ handbrake: false });
        expect(page.pressed).toEqual([]);
        expect(page.input.using).toBe('pad');
        pad.buttons[k] = 0;
        page.frame();
        pad.buttons[k] = 1;
        expect(page.frame().handbrake).toBe(does === 'handbrake');
        expect(page.pressed.splice(0)).toContain(does);
        Object.assign(pad, { plugged: false }).buttons[k] = 0;
        page.run(0.2);
      }
    }
  });

  it('but its stick and its triggers steer and give gas as soon as they are moved on, and what others hold stays held', () => {
    const [first, pad] = [new FakePad(0), new FakePad(1, { trembles: 0.01 })];
    pad.plugged = false;
    const page = sit(first, pad);
    first.buttons[0] = 1;
    expect(page.run(0.2).handbrake).toBe(true);
    Object.assign(pad, { plugged: true, x: 0.6, rightX: 0.9 }).buttons[7] = 0.4;
    expect(page.run(0.3)).toMatchObject({ steer: 0, throttle: 0, handbrake: true });
    expect(page.input.look.x, 'looking around has to begin anew').toBe(0);
    pull(page, pad, 7, 0.7);
    act(pad, { x: 0.8, rightX: 0 }, 0.1, (dt) => page.frame(dt));
    expect(page.frame()).toMatchObject({ steering: 'stick', steer: expect.closeTo(0.65, 1), throttle: expect.closeTo(0.7, 1) });
    pad.rightX = 0.9;
    page.frame();
    expect(page.input.look.x).toBeGreaterThan(0.5);
  });

  it('a trigger that was pulled all the way to wake it up has to be let go once', () => {
    const pad = new FakePad();
    pad.plugged = false;
    const page = sit(pad);
    Object.assign(pad, { plugged: true }).buttons[7] = 1;
    expect(page.run(0.5).throttle).toBe(0);
    pull(page, pad, 7, 0);
    pull(page, pad, 7, 1);
    expect(page.frame().throttle).toBe(1);
  });
});

describe('a steering wheel', () => {
  it('turns the vehicle\'s wheel along with it near the middle, and all the way to the end stop, in the car and in the truck', () => {
    for (const [vehicle, lock] of [[CAR, 487.4], [TRUCK, 840]] as const) {
      for (const rotation of [180, 270, 540, 900, 1080]) {
        const w = new FakeWheel({ id: 'G29 (Vendor: 046d Product: c24f)', rotation });
        const page = sit(w);
        page.input.fit(vehicle);
        page.controls.setDevice('046d-c24f', { rotation });
        act(w, { angle: 30 }, 0.3, (dt) => page.frame(dt));
        const degrees = () => page.frame().steer * lock;
        for (const at of [0, 10, -10, 40, rotation / 4, -rotation / 4]) { w.angle = at; expect(degrees(), `${rotation} in ${lock}: at ${at}`).toBeCloseTo(at, 0); }
        let before = -Infinity;
        for (let at = -rotation / 2; at <= rotation / 2; at += rotation / 200) {
          w.angle = at;
          const now = degrees();
          expect(now).toBeGreaterThanOrEqual(before - 1e-6);
          before = now;
        }
        w.angle = rotation / 2;
        expect(degrees(), `${rotation} in ${lock}: at its end`).toBeCloseTo(lock, 3);
        expect(page.frame()).toMatchObject({ steering: 'wheel', steer: 1 });
      }
    }
  });

  it('follows the smallest movement, and as strongly as the player wants', () => {
    const w = new FakeWheel({ id: 'G29 (Vendor: 046d Product: c24f)' });
    const page = sit(w);
    act(w, { angle: 20 }, 0.2, (dt) => page.frame(dt));
    const at = (angle: number) => { w.angle = angle; return page.frame().steer * 487.4; };
    expect(at(0.3) - at(0)).toBeCloseTo(0.3, 1);
    page.controls.turn('wheelSteering', 2);
    expect(at(50)).toBeCloseTo(100, 0);
    expect(at(450)).toBeCloseTo(487.4, 3);
    page.controls.turn('wheelSteering', 0.5);
    expect(at(50)).toBeCloseTo(25, 0);
    expect(at(-450)).toBeCloseTo(-487.4, 3);
  });

  it('its brake pedal only brakes, as hard as it is pressed and the player wants', () => {
    const w = g29();
    const page = sit(w);
    act(w, { gas: 0.5 }, 0.2, (dt) => page.frame(dt));
    expect(page.frame()).toMatchObject({ throttle: expect.closeTo(0.5, 1), pedals: 'real', reverse: 'selector', steering: 'wheel' });
    act(w, { gas: 0, brake: 0.5 }, 0.2, (dt) => page.frame(dt));
    const usual = page.frame().brake;
    expect(usual).toBeCloseTo(0.5 ** FEEL.brake.car, 1);
    page.controls.turn('brakePressure', 2);
    expect(page.frame().brake).toBeLessThan(usual * 0.5);
    page.controls.turn('brakePressure', 0.5);
    expect(page.frame().brake).toBeGreaterThan(usual * 1.5);
    page.controls.turn('brakeReverses', 1);
    expect(page.frame().reverse).toBe('brake');
    act(w, { brake: 1 }, 0.2, (dt) => page.frame(dt));
    expect(page.frame().brake).toBe(1);
    act(w, { brake: 0.02 }, 0.2, (dt) => page.frame(dt));
    expect(page.frame().brake).toBe(0); // a foot that only rests on it
  });

  it('its direction pad does nothing either when it has only made the browser notice the wheel', () => {
    for (const w of [g29(), new FakeWheel({ id: 'Logitech G29 (Vendor: 046d Product: c24f)', axes: 6, brake: [3, 1, -1], hat: undefined })]) {
      const linux = w.how.axes === 6;
      w.plugged = false;
      const page = new Page([w], undefined, linux ? CHROME_LINUX : undefined);
      page.input.fit(CAR);
      page.run(0.2);
      const down = (on: boolean) => { if (linux) w.how.stuck = { 4: 0, 5: on ? 1 : 0 }; else w.hatAt = on ? 4 : null; w.gas = 0.001; };
      down(true);
      w.plugged = true;
      page.run(0.5);
      expect(page.input.look.back).toBe(false);
      down(false);
      page.frame();
      down(true);
      page.frame();
      expect(page.input.look.back).toBe(true);
    }
  });

  it('may have its pedals from another maker', () => {
    const base = new FakeWheel({ id: 'Simucube 2 Pro (Vendor: 16d0 Product: 0d60)', gas: null, brake: null });
    const pedals = new FakeWheel({ id: 'MOZA CRP Pedals (Vendor: 346e Product: 0001)', index: 1, steers: null, gas: [3, -1, 1], brake: [4, -1, 1], buttons: 0 });
    const page = sit(base, pedals);
    act(base, { angle: 45 }, 0.2, (dt) => page.frame(dt));
    act(pedals, { gas: 1 }, 0.2, (dt) => page.frame(dt));
    expect(page.frame()).toMatchObject({ steering: 'wheel', steer: expect.closeTo(45 / 487.4, 2), throttle: 1, pedals: 'real' });
  });
});

describe('several things in hand', () => {
  it('a key takes over from the wheel, one that lies turned leaves it alone, and it has the vehicle again once it is moved', () => {
    const w = g29();
    const page = sit(w);
    act(w, { angle: 60 }, 0.3, (dt) => page.frame(dt));
    expect(page.frame()).toMatchObject({ steering: 'wheel', steer: expect.closeTo(60 / 487.4, 2) });
    page.key('KeyA', true);
    expect(page.frame()).toMatchObject({ steering: 'keys', steer: -1 });
    act(w, { angle: 100 }, 0.3, (dt) => page.frame(dt)); // while the key is down the wheel has no say
    expect(page.frame().steer).toBe(-1);
    page.key('KeyA', false);
    expect(page.run(3)).toMatchObject({ steering: 'keys', steer: 0 }); // it lies there, trembles, and does not fight
    act(w, { angle: 90 }, 0.2, (dt) => page.frame(dt));
    expect(page.frame()).toMatchObject({ steering: 'wheel', steer: expect.closeTo(90 / 487.4, 2) });
  });

  it('a wheel that has never been touched does not take part, however it lies', () => {
    const w = g29();
    w.how.asleep = undefined;
    w.angle = -200;
    const page = sit(w);
    expect(page.run(5)).toMatchObject({ steering: 'keys', steer: 0 });
    page.key('KeyD', true);
    page.run(1);
    page.key('KeyD', false);
    expect(page.run(2)).toMatchObject({ steering: 'keys', steer: 0 });
    expect(page.using).toEqual([]);
  });

  it('steering and pedals change hands by themselves: a throttle key with the wheel in hand, a trigger with steering keys', () => {
    const w = g29();
    const page = sit(w);
    act(w, { angle: 60 }, 0.3, (dt) => page.frame(dt));
    page.key('KeyW', true);
    expect(page.frame()).toMatchObject({ steering: 'wheel', throttle: 1, pedals: 'keys', reverse: 'brake' });
    page.key('KeyW', false);
    act(w, { gas: 0.4 }, 0.2, (dt) => page.frame(dt));
    expect(page.frame()).toMatchObject({ steering: 'wheel', pedals: 'real', reverse: 'selector' });
    const pad = new FakePad();
    const other = sit(pad);
    other.key('KeyA', true);
    pull(other, pad, 7, 0.6);
    expect(other.frame()).toMatchObject({ steering: 'keys', steer: -1, throttle: expect.closeTo(0.6, 1), pedals: 'real' });
  });

  it('whoever presses the pedals of a wheel steers with it as well, though it has not been turned yet', () => {
    const w = g29();
    w.how.asleep = undefined;
    w.angle = 30;
    const page = sit(w);
    act(w, { gas: 0.4 }, 0.2, (dt) => page.frame(dt));
    expect(page.frame()).toMatchObject({ steering: 'wheel', steer: expect.closeTo(30 / 487.4, 2) });
  });

  it('and whoever brakes with a key has left a wheel that lies still for a while', () => {
    const w = g29();
    const page = sit(w);
    act(w, { angle: 60, gas: 0.4 }, 0.3, (dt) => page.frame(dt));
    page.run(6);
    page.key('KeyS', true);
    expect(page.frame()).toMatchObject({ steering: 'keys', steer: 0, brake: 1 });
  });

  it('a foot that stays on the pedal of the wheel does not fight with the keys either', () => {
    const w = g29();
    const page = sit(w);
    act(w, { gas: 0.5 }, 0.2, (dt) => page.frame(dt));
    page.key('KeyS', true);
    expect(page.frame()).toMatchObject({ throttle: 0, brake: 1, pedals: 'keys' });
    page.key('KeyS', false);
    expect(page.run(1)).toMatchObject({ throttle: 0, brake: 0 });
    act(w, { gas: 0.7 }, 0.2, (dt) => page.frame(dt));
    expect(page.frame().throttle).toBeCloseTo(0.7, 1);
  });

  it('messages follow what is used, but a camera key beside the wheel changes nothing', () => {
    const w = g29();
    const pad = new FakePad(1, { rests: [0.06, 0.02], trembles: 0.02 });
    const page = sit(w, pad);
    page.key('KeyC', true);
    page.key('KeyC', false);
    expect(page.input.using).toBe('keys');
    act(w, { angle: 50 }, 0.2, (dt) => page.frame(dt));
    page.key('KeyC', true);
    page.key('KeyC', false);
    page.frame();
    expect(page.input.using).toBe('wheel');
    page.key('KeyA', true);
    page.key('KeyA', false);
    expect(page.input.using).toBe('keys');
    w.down.add(4);
    page.frame();
    expect(page.input.using).toBe('wheel');
    page.run(5);
    page.key('KeyC', true); // the wheel has been put down
    expect(page.input.using).toBe('keys');
    pad.buttons[5] = 1;
    page.frame();
    expect(page.input.using).toBe('pad');
    expect(page.using).toEqual(['wheel', 'keys', 'wheel', 'keys', 'pad']);
  });
});

describe('something that has not been set up yet', () => {
  const WHEEL = 'Speedster Racing Wheel (Vendor: 1111 Product: 2222)';
  const GAMEPAD = 'USB Gamepad (Vendor: 0079 Product: 0006)';
  const strange = (more: WheelHabits = {}) => new FakeWheel({ id: WHEEL, buttons: 12, trembles: 0.01, asleep: 0, ...more });
  /** On the road with it, and some seconds have passed. */
  const drive = (...things: (FakePad | FakeWheel)[]) => { const page = sit(...things); page.run(2); return page; };
  const tap = (page: Page, w: FakeWheel, button: number, menu = false) => { w.down.add(button); page.frame(1 / 60, menu); w.down.delete(button); page.frame(1 / 60, menu); };

  it.each<[string, WheelHabits, Partial<Record<'angle' | 'gas' | 'brake', number>>]>([
    ['the wheel', {}, { angle: -60 }], ['its gas pedal', {}, { gas: 1 }], ['its brake pedal, a little', {}, { brake: 0.2 }], ['a wheel that already tells where it is', { asleep: undefined, offset: 0.3 }, { angle: 60 }],
    ['the stick of a gamepad', { id: GAMEPAD, rotation: 180 }, { angle: 80 }], ['pedals without any button', { id: 'Sprint Pedals', steers: null, buttons: 0 }, { gas: 0.5 }],
  ])('is noticed as soon as somebody moves %s in vain, and for long enough to read what to do', (_what, habits, to) => {
    const w = strange(habits);
    const page = drive(w);
    expect(page.input.stranger).toBe(null);
    act(w, to, 0.3, (dt) => page.frame(dt));
    expect(page.input.stranger).toMatchObject({ index: 0, ready: false });
    page.run(6);
    expect(page.input.stranger).not.toBe(null);
    page.run(3);
    expect(page.input.stranger).toBe(null);
    act(w, { angle: 0, gas: 0, brake: 0 }, 0.3, (dt) => page.frame(dt));
    expect(page.input.stranger, 'and again').not.toBe(null);
  });

  it('or presses a button on it. While the player reads that, the next one opens the menu, once', () => {
    for (const id of [WHEEL, GAMEPAD]) {
      const w = strange({ id });
      const page = drive(w);
      tap(page, w, 7);
      expect([page.input.stranger?.index, page.pressed]).toEqual([0, []]);
      w.down.add(3);
      page.frame();
      expect(page.pressed).toEqual(['pause']);
      page.frame(1 / 60, true);
      expect(page.input.stranger, 'that belongs to the road').toBe(null);
      w.down.delete(3);
      tap(page, w, 5, true);
      page.run(1);
      expect([page.input.stranger, page.pressed]).toEqual([null, ['pause']]);
    }
  });

  it('but the press that makes the browser notice it does not count: a message says so already', () => {
    const w = strange();
    w.plugged = false;
    const page = drive(w);
    w.down.add(3);
    w.plugged = true;
    page.run(0.3);
    w.down.delete(3);
    page.run(1);
    expect(page.input.stranger).toBe(null);
  });

  it.each<[string, WheelHabits]>([
    ['at rest', {}], ['a throttle at its end', { id: 'TWCS Throttle (Vendor: 044f Product: b687)', stuck: { 3: 1 } }], ['pressed down to one side', { offset: 0.7 }],
    ['an axis that never lies still', { restless: 7 }], ['nonsense at first', { asleep: -1 }],
  ])('is left alone while it only lies there: %s', (_what, habits) => {
    const w = strange(habits);
    const page = sit(w);
    let seen = 0;
    const count = () => { seen += Number(page.input.stranger !== null); };
    page.run(5, count);
    page.frame(1 / 60, true);
    tap(page, w, 0, true); // it is only used in the menu, and so tells for the first time where everything is
    page.run(20, count);
    expect(seen).toBe(0);
  });

  it.each<[string, (page: Page, wheel: FakeWheel, pad: FakePad) => () => void]>([
    ['with keys', (page) => { page.key('KeyW', true); return () => page.key('KeyW', false); }],
    ['with a gamepad', (_page, _wheel, pad) => { pad.buttons[7] = 0.3; return () => { pad.buttons[7] = 0; }; }],
    ['with a wheel, gently and with a calm foot', (_page, wheel) => { wheel.gas = 0.25; return () => { wheel.gas = 0; }; }],
  ])('whoever drives %s is not told about what lies beside it, and not at once afterwards', (_what, begin) => {
    const [w, wheel, pad] = [strange({ index: 2 }), g29(), new FakePad(1)];
    const page = drive(wheel, pad, w);
    page.input.rolling = true;
    const end = begin(page, wheel, pad);
    page.run(10);
    const bump = () => { tap(page, w, 3); act(w, { angle: w.angle ? 0 : 200 }, 0.2, (dt) => page.frame(dt)); page.run(1.5); return page.input.stranger?.index; };
    expect([bump(), bump()]).toEqual([undefined, undefined]);
    end();
    page.run(0.1);
    expect(bump(), 'a moment later').toBe(undefined);
    page.run(4);
    expect([bump(), page.pressed.filter((a) => a === 'pause')], 'but when nothing else has been used for a while').toEqual([2, []]);
  });

  it.each<[string, (page: Page, wheel: FakeWheel, pad: FakePad) => void]>([
    ['a wheel', (page, wheel) => act(wheel, { angle: wheel.angle ? 0 : 300 }, 0.5, (dt) => page.frame(dt))],
    ['a gamepad', (page, _wheel, pad) => { pad.x = pad.x ? 0 : 1; page.run(0.5); }],
  ])('whoever steers with %s that works, and has pedals that do not, is told while the vehicle stands still', (_what, steer) => {
    const wheel = new FakeWheel({ id: 'Simucube 2 Pro (Vendor: 16d0 Product: 0d60)', gas: null, brake: null, trembles: 0.001 });
    const [pad, pedals] = [new FakePad(1, { rests: [0.02, 0.01], trembles: 0.002 }), strange({ id: 'Sprint Pedals', index: 2, steers: null, buttons: 0 })];
    const page = drive(wheel, pad, pedals);
    const both = () => {
      steer(page, wheel, pad);
      act(pedals, { gas: pedals.gas ? 0 : 1 }, 0.2, (dt) => page.frame(dt));
      page.run(1.2);
      return page.input.stranger?.name;
    };
    expect(both()).toBe('Sprint Pedals');
    page.input.rolling = true;
    expect([both(), both()], 'on the move').toEqual([undefined, undefined]);
  });

  it('on one that the game knows only by name the buttons and the steering work, but not the pedals', () => {
    const w = strange({ id: 'FANATEC CSL Elite Wheel Base (Vendor: 0eb7 Product: 0e03)', buttons: 20 });
    const page = drive(w);
    act(w, { angle: 100 }, 0.3, (dt) => page.frame(dt));
    expect([page.input.stranger, page.frame().steering]).toEqual([null, 'wheel']);
    tap(page, w, 4);
    expect([page.input.stranger, page.pressed]).toEqual([null, ['shiftUp']]);
    act(w, { gas: 1 }, 0.3, (dt) => page.frame(dt));
    expect(page.input.stranger?.name).toBe('Fanatec CSL Elite');
    tap(page, w, 4);
    expect(page.pressed, 'now every button opens the menu, and does nothing else').toEqual(['shiftUp', 'pause']);
  });

  it('nobody is told in a menu, in the air, or when it has been set up or pulled out', () => {
    const w = strange();
    const page = drive(w);
    const push = () => { act(w, { gas: w.gas ? 0 : 1 }, 0.2, (dt) => page.frame(dt)); return page.input.stranger !== null; };
    expect(push()).toBe(true);
    page.input.flying = true;
    page.run(2);
    expect(push()).toBe(false);
    page.input.flying = false;
    page.run(2);
    expect(push()).toBe(true);
    w.plugged = false;
    page.frame();
    expect(page.input.stranger).toBe(null);
    w.plugged = true;
    page.run(2);
    page.controls.setDevice('1111-2222', { found: { left: ['a0-'], right: ['a0+'], throttle: ['A2-'], brake: ['A5-'] } });
    page.run(2);
    expect([push(), page.input.devices.list[0]?.ready]).toEqual([false, true]);
  });
});

describe('auto-drive', () => {
  it('is not taken over by things that lie there turned or pressed, tremble, or go back to rest', () => {
    const w = g29();
    const pad = new FakePad(1, { rests: [0.08, 0], trembles: 0.03 });
    const page = sit(w, pad);
    act(w, { angle: 120, gas: 0.6, brake: 0.3 }, 0.3, (dt) => page.frame(dt));
    act(pad, { x: 0.8 }, 0.1, (dt) => page.frame(dt));
    page.input.letGo();
    const never = () => expect(page.input.taken).toBe(false);
    page.run(1, never);
    act(w, { angle: 0, gas: 0, brake: 0 }, 0.4, (dt) => { page.frame(dt); never(); }); // its spring brings it back
    act(pad, { x: 0 }, 0.05, (dt) => { page.frame(dt); never(); });
    act(w, { angle: -8, gas: 1 }, 0.4, (dt) => { page.frame(dt); never(); }); // hands that rest on it, and the throttle
    for (const b of [1, 4, 5, 12, 13]) { pad.buttons[b] = 1; page.frame(); never(); pad.buttons[b] = 0; page.frame(); }
    for (const b of [2, 3, 5, 7]) { w.down.add(b); page.frame(); never(); w.down.delete(b); page.frame(); }
    page.key('KeyC', true);
    page.key('KeyW', true);
    page.run(1, never);
    never();
  });

  it.each<[string, (page: Page, w: FakeWheel, pad: FakePad) => void]>([
    ['turning the wheel', (page, w) => act(w, { angle: 145 }, 0.2, (dt) => page.frame(dt))],
    ['turning it the other way, past the middle', (page, w) => { act(w, { angle: -20 }, 0.4, (dt) => page.frame(dt)); page.run(0.3); }],
    ['the brake pedal', (page, w) => act(w, { brake: 0.4 }, 0.2, (dt) => page.frame(dt))],
    ['the stick', (page, _w, pad) => act(pad, { x: -0.5 }, 0.1, (dt) => page.frame(dt))],
    ['the left trigger', (page, _w, pad) => pull(page, pad, 6, 0.4)],
    ['the button of the parking brake', (page, _w, pad) => { pad.buttons[0] = 1; page.frame(); }],
    ['a steering key', (page) => { page.key('ArrowRight', true); page.frame(); }],
    ['the brake key', (page) => { page.key('KeyS', true); page.frame(); }],
    ['the parking brake key', (page) => { page.key('Space', true); page.frame(); }],
  ])('is taken over by %s', (_name, go) => {
    const w = g29();
    const pad = new FakePad(1);
    const page = sit(w, pad);
    act(w, { angle: 120 }, 0.3, (dt) => page.frame(dt));
    page.input.letGo();
    page.run(0.5);
    expect(page.input.taken).toBe(false);
    go(page, w, pad);
    expect(page.input.taken).toBe(true);
    page.input.letGo();
    expect(page.input.taken).toBe(false);
  });

  it.each([[90, 28], [90, 15], [45, 14], [200, 60], [30, 20]])('is not taken over by a wheel that its spring brings back from %i degrees and that swings %i past the middle', (from, past) => {
    for (const pull of [600, 1500, 3000]) {
      for (const fps of [144, 60, 30]) {
        const w = g29();
        Object.assign(w.how, { trembles: 0.0002 });
        const page = sit(w);
        act(w, { angle: from }, 0.3, (dt) => page.frame(dt), fps);
        page.input.letGo();
        page.run(0.5); // the hands are still on it when they press the button
        const drag = (pull * (from - past)) / (from + past); // which lets it swing just so far
        const got = letGo(w, { pull, within: 5, drag }, 3, (dt) => { page.frame(dt); expect(page.input.taken, `${pull}, ${fps}`).toBe(false); }, fps);
        expect(got / past).toBeCloseTo(1, 0);
        act(w, { angle: w.angle + 20 }, 0.15, (dt) => page.frame(dt), fps); // now it lies still, and hands take it at once
        expect(page.input.taken).toBe(true);
      }
    }
  });

  it('but hands that turn it past the middle, or catch it there, have it within a third of a second', () => {
    for (const [from, ...way] of [[90, [-25, 0.3]], [120, [-30, 0.4]], [90, [0, 0.4], [-25, 0.3]], [60, [-28, 0.25], [-22, 0.1]], [-90, [40, 0.5]]] as const) {
      for (const fps of [60, 30]) {
        const w = g29();
        Object.assign(w.how, { trembles: 0.0002 });
        const page = sit(w);
        act(w, { angle: from }, 0.3, (dt) => page.frame(dt), fps);
        page.input.letGo();
        for (const [angle, seconds] of way) act(w, { angle }, seconds, (dt) => page.frame(dt), fps);
        act(w, {}, 1 / 3, (dt) => page.frame(dt), fps);
        expect(page.input.taken, `${from} to ${way.map(([to]) => to).join()}`).toBe(true);
      }
    }
    const w = g29();
    const page = sit(w);
    act(w, { angle: 90 }, 0.3, (dt) => page.frame(dt));
    page.input.letGo();
    act(w, { angle: -12 }, 1.7, (dt) => page.frame(dt)); // somebody turns it on and on, slowly
    act(w, { angle: -32 }, 1 / 3, (dt) => page.frame(dt));
    expect(page.input.taken).toBe(true);
  });

  it('is not taken over by whoever flies the camera', () => {
    const pad = new FakePad();
    const page = sit(pad);
    page.input.letGo();
    page.input.flying = true;
    act(pad, { x: 1 }, 0.1, (dt) => page.frame(dt));
    pull(page, pad, 6, 1);
    page.key('KeyA', true);
    expect(page.frame()).toMatchObject({ steer: 0, throttle: 0, brake: 0.2, handbrake: false });
    expect(page.input.taken).toBe(false);
  });
});

describe('the horn', () => {
  /** Whether it sounds after a few frames. */
  const honks = (page: Page, menu = false) => { page.run(0.1, undefined, menu); return page.input.horn; };

  it('sounds for as long as its key is held, and no longer', () => {
    const page = sit();
    page.key('KeyY', true);
    expect(honks(page)).toBe(true);
    page.key('KeyY', true, { repeat: true });
    page.key('KeyW', true);
    expect(honks(page), 'whatever else is pressed').toBe(true);
    page.key('KeyY', false);
    expect(honks(page)).toBe(false);
  });

  it('stops in a menu, and what is held there does not honk afterwards until it has been let go once', () => {
    const page = sit();
    page.key('KeyY', true);
    expect([honks(page), honks(page, true)]).toEqual([true, false]);
    page.key('KeyY', false);
    page.input.menu = true;
    page.key('KeyY', true);
    expect([honks(page, true), honks(page)]).toEqual([false, false]);
    page.key('KeyY', false);
    page.key('KeyY', true);
    expect(honks(page)).toBe(true);
  });

  it('stops when the window loses the keyboard or is out of sight, also if nobody ever tells that the key came up', () => {
    const page = sit();
    page.key('KeyY', true);
    page.leave();
    expect([page.input.horn, honks(page)], 'at once').toEqual([false, false]);
    page.return();
    expect(honks(page)).toBe(false);
    withDocument((hide) => {
      const other = sit();
      other.key('KeyY', true);
      hide(true);
      hide(false);
      expect(honks(other)).toBe(false);
    });
  });

  it('does not get stuck on a Mac, where no key that is let go says so while Cmd is down', () => {
    const page = sit();
    page.key('KeyY', true);
    page.key('MetaLeft', true, { metaKey: true });
    page.key('MetaLeft', false);
    expect(honks(page)).toBe(false);
  });

  it('is not for whoever flies the camera', () => {
    const page = sit();
    page.key('KeyY', true);
    page.input.flying = true;
    expect(honks(page)).toBe(false);
  });

  it('is on the left stick of a gamepad, and ends when that is pulled out or its window is left', () => {
    const pad = new FakePad();
    const page = sit(pad);
    pull(page, pad, 0, 1);
    pull(page, pad, 0, 0);
    pull(page, pad, 10, 1);
    expect(honks(page)).toBe(true);
    page.leave();
    expect(honks(page)).toBe(false);
    page.return();
    expect(honks(page), 'it is still held').toBe(true);
    pad.plugged = false;
    expect(honks(page)).toBe(false);
  });
});

describe('turn signals on a gamepad', () => {
  it('are on the sides of the direction pad, in both vehicles and in every view', () => {
    const pad = new FakePad();
    const page = sit(pad);
    pull(page, pad, 0, 1);
    pull(page, pad, 0, 0);
    page.pressed.length = 0;
    for (const [vehicle, around] of [[CAR, false], [CAR, true], [TRUCK, false], [TRUCK, true]] as const) {
      page.input.fit(vehicle);
      page.input.around = around;
      for (const button of [14, 15]) { pull(page, pad, button, 1); pull(page, pad, button, 0); }
    }
    expect(page.pressed).toEqual(Array(4).fill(['signalLeft', 'signalRight']).flat());
  });
});

describe('menus and windows', () => {
  it('while a menu is open nothing drives, and what was pressed there does nothing afterwards until it has been let go once', () => {
    const pad = new FakePad();
    const page = sit(pad);
    page.run(0.1, undefined, true);
    pad.buttons[0] = 1; // A presses "Drive"
    page.key('KeyL', true);
    expect(page.run(0.2, undefined, true)).toMatchObject({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    expect(page.pressed).not.toContain('handbrake');
    expect(page.run(0.5)).toMatchObject({ handbrake: false });
    expect([page.input.isHeld('handbrake'), page.input.isHeld('lookRight')]).toEqual([false, false]);
    pad.buttons[0] = 0;
    page.key('KeyL', false);
    page.frame();
    pad.buttons[0] = 1;
    page.key('KeyL', true);
    expect(page.frame()).toMatchObject({ handbrake: true });
    expect(page.input.isHeld('lookRight')).toBe(true);
  });

  it('but whoever has the gas or the brake down already when the menu closes drives off or brakes at once', () => {
    const page = sit();
    page.run(0.1, undefined, true);
    page.key('KeyW', true);
    page.key('KeyA', true);
    expect(page.run(0.2, undefined, true)).toMatchObject({ steer: 0, throttle: 0 });
    expect(page.frame()).toMatchObject({ steer: -1, throttle: 1 });
    const pad = new FakePad();
    const sofa = sit(pad);
    sofa.run(0.1, undefined, true);
    act(pad.buttons as Record<number, number>, { 6: 0.8 }, 0.1, (dt) => sofa.frame(dt, true));
    expect(sofa.run(0.2, undefined, true)).toMatchObject({ brake: 0 });
    expect(sofa.run(0.1).brake).toBeGreaterThan(0.7);
  });

  it('what closes the menu does not shift a gear on the road in the same moment', () => {
    const pad = new FakePad();
    const page = sit(pad);
    page.run(0.1, undefined, true);
    page.input.devices.events.on('down', () => { page.input.menu = false; }); // B goes back to the road
    pad.buttons[1] = 1;
    page.frame(1 / 60, true);
    page.run(0.2);
    expect(page.pressed).toEqual([]);
    pad.buttons[1] = 0;
    page.frame();
    pad.buttons[1] = 1;
    page.frame();
    expect(page.pressed).toEqual(['shiftUp', 'flyUp']); // which of the two is meant the game knows
  });

  it('a trigger that was held when the menu opened still counts when it closes', () => {
    const pad = new FakePad();
    const page = sit(pad);
    pull(page, pad, 7, 0.8);
    pad.buttons[9] = 1;
    page.frame();
    pad.buttons[9] = 0;
    page.run(0.5, undefined, true);
    expect(page.frame().throttle).toBeCloseTo(0.8, 1);
  });

  it('a stick that walks through a menu does not steer when that closes, but a wheel and its pedals are where they are', () => {
    const pad = new FakePad();
    const w = g29();
    const page = sit(pad, w);
    act(pad, { x: 0.9 }, 0.1, (dt) => page.frame(dt, true));
    expect(page.run(0.2)).toMatchObject({ steer: 0 });
    pad.x = 0;
    page.frame();
    act(w, { angle: 90, brake: 0.5 }, 0.3, (dt) => page.frame(dt, true));
    expect(page.frame()).toMatchObject({ steering: 'wheel', steer: expect.closeTo(90 / 487.4, 2), brake: expect.closeTo(0.33, 1) });
  });

  it('some buttons work in a menu too', () => {
    const pad = new FakePad();
    const page = sit(pad);
    page.frame(1 / 60, true);
    for (const b of [9, 8, 5, 3]) { pad.buttons[b] = 1; page.frame(1 / 60, true); pad.buttons[b] = 0; page.frame(1 / 60, true); }
    expect(page.pressed).toEqual(['pause', 'map']);
  });

  it('behind another window everything is let go, and nothing looks around', () => {
    const pad = new FakePad();
    const page = sit(pad);
    act(pad, { x: 0.8, rightX: 1 }, 0.1, (dt) => page.frame(dt));
    pull(page, pad, 7, 1);
    page.key('KeyW', true);
    expect(page.frame()).toMatchObject({ throttle: 1, steering: 'stick' });
    page.leave();
    expect(page.run(0.2)).toMatchObject({ throttle: 0, brake: 0, steer: 0 });
    expect([page.input.away, page.input.look.x]).toEqual([true, 0]);
    page.return();
    expect(page.run(0.2).steer).toBeGreaterThan(0.4); // the thumb is still there, but the key has to be pressed anew
  });

  it('is noticed even if the player is back before the next picture, as after a look at another tab', () => {
    withDocument((hide) => {
      const page = sit();
      const away = () => { page.frame(); return page.input.away; };
      page.key('KeyW', true);
      expect([away(), page.frame().throttle]).toEqual([false, 1]);
      for (const [gone, back] of [
        [() => page.leave(), () => page.return()],
        [() => { page.leave(); hide(true); }, () => { page.return(); hide(false); }],
        [() => hide(true), () => hide(false)], // a page that never had the keyboard, in a frame
      ] as const) {
        gone();
        back();
        expect(page.frame()).toMatchObject({ throttle: 0 });
        expect([page.input.away, away(), away()]).toEqual([true, false, false]);
        page.key('KeyW', true);
        expect(page.frame().throttle).toBe(1);
      }
    });
  });

  it('a button that is pressed there asks to come back, and does nothing else', () => {
    const [pad, page] = [new FakePad(), new Page()];
    page.things.push(pad);
    let asked = 0;
    page.input.events.on('back', () => asked++);
    page.run(0.1);
    pad.buttons[5] = 1;
    page.run(0.1);
    pad.buttons[5] = 0;
    page.run(0.1);
    expect([asked, page.pressed.splice(0)]).toEqual([0, ['camera']]);
    page.leave();
    page.run(0.1);
    expect(asked).toBe(0);
    pad.buttons[5] = 1;
    page.run(0.5);
    expect([asked, page.pressed]).toEqual([1, []]);
    page.return(); // which the page around the game may allow
    page.run(0.2);
    expect(page.pressed).toEqual([]);
    pad.buttons[5] = 0;
    page.frame();
    pad.buttons[5] = 1;
    page.run(0.1);
    expect([asked, page.pressed]).toEqual([1, ['camera']]);
  });

  it('nor does anything there change the view, or walk through the menu, when somebody plays another game with the gamepad', () => {
    const pad = new FakePad();
    const page = sit(pad);
    const down: string[] = [];
    page.input.devices.events.on('down', ({ part }) => down.push(part));
    page.leave();
    pad.buttons[5] = 1;
    page.run(0.1);
    page.return();
    page.run(0.1);
    expect([page.pressed, down, page.input.using]).toEqual([[], [], 'keys']);
    pad.buttons[5] = 0;
    page.run(0.1);
    pad.buttons[5] = 1;
    page.run(0.1);
    expect([page.pressed, down, page.input.using]).toEqual([['camera'], ['b5'], 'pad']);
  });

  it('a key that was pressed in a menu and let go in another window works again at once', () => {
    const page = sit();
    page.run(0.1, undefined, true);
    page.key('KeyL', true);
    page.leave(); // and there the key goes up, which nobody tells
    page.return();
    page.run(0.1);
    page.key('KeyL', true);
    page.frame();
    expect(page.input.isHeld('lookRight')).toBe(true);
  });

  it('coming back to the window changes nothing: a wheel that lies there turned neither takes the steering from the keys nor ends auto-drive', () => {
    const w = g29();
    const page = sit(w);
    act(w, { angle: 80 }, 0.3, (dt) => page.frame(dt));
    page.key('KeyA', true);
    page.frame();
    page.key('KeyA', false);
    page.input.letGo();
    page.leave();
    page.run(1);
    page.return();
    expect(page.run(1)).toMatchObject({ steering: 'keys', steer: 0 });
    expect(page.input.taken).toBe(false);
  });

  it('something that is pulled out lets go of everything, and works again when it comes back', () => {
    const w = g29();
    const page = sit(w);
    act(w, { angle: 90, gas: 0.8 }, 0.3, (dt) => page.frame(dt));
    expect(page.input.has('wheel')).toBe(true);
    w.plugged = false;
    expect(page.frame()).toMatchObject({ steer: 0, throttle: 0, steering: 'keys', pedals: 'keys' });
    expect(page.input.has('wheel')).toBe(false);
    Object.assign(w, { plugged: true, angle: 40, gas: 0 });
    page.run(0.1);
    act(w, { angle: 55, gas: 0.5 }, 0.2, (dt) => page.frame(dt));
    expect(page.frame()).toMatchObject({ steering: 'wheel', steer: expect.closeTo(55 / 487.4, 2), throttle: expect.closeTo(0.5, 1) });
  });
});

it('whatever is set, everything stays between its ends, with all things moved at random', () => {
  const pad = new FakePad(0, { trembles: 0.05 });
  const w = g29();
  const controls = new Controls(null);
  const page = new Page([pad, w], controls);
  page.input.fit(CAR);
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const seen = new Set<string>();
  for (let k = 0; k < 20000; k++) {
    if (k % 7 === 0) pad.x = rnd() * 2 - 1;
    if (k % 11 === 0) pad.buttons[6 + Math.floor(rnd() * 2)] = rnd();
    if (k % 13 === 0) w.angle = (rnd() * 2 - 1) * 450;
    if (k % 17 === 0) w.gas = rnd();
    if (k % 19 === 0) w.brake = rnd();
    if (k % 23 === 0) page.key(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space'][Math.floor(rnd() * 5)]!, rnd() > 0.5);
    if (k % 301 === 0) controls.turn('wheelSteering', 0.4 + rnd() * 2.1);
    if (k % 401 === 0) (rnd() > 0.5 ? page.leave() : page.return());
    if (k % 503 === 0) w.plugged = rnd() > 0.3;
    const d = page.frame(1 / 60, rnd() > 0.995);
    for (const v of [d.throttle, d.brake, Math.abs(d.steer)]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    seen.add(`${d.steering} ${d.pedals}`);
  }
  expect(seen.size).toBe(6);
});
