/** A 4x4 that drops onto a rock and is dragged over it, with the real physics: what one hears of that is steel on stone, and never a crash. */
import { expect, it } from 'vitest';
import { Crashes } from '../../src/physics/Crashes';
import { CrashSounds } from '../../src/sound/voices/CrashSounds';
import { SUV } from '../../src/vehicles/Suv';
import { Bench } from '../../tools/offroad/Bench';
import { fixed, net, range, skin } from '../../tools/offroad/shapes';
import { loudness, stage } from './voiceStage';

it('steel on rock is heard as a blow and then grinds, and it is no crash', async () => {
  // a rock with a flat top under the middle of the vehicle, whose faces lean back
  const rock = skin(new Float32Array([-0.9, 0.9].flatMap((z) => [-0.45, 0.45].flatMap((x) => [x, 0, z, x * 0.8, 0.3, z * 0.33]))));
  const b = await Bench.create(SUV, { build: (p) => { net(p, range(-6, 6), range(-6, 12), () => 0); fixed(p, rock); } });
  b.physics.step();
  b.put(0, 0);
  const from = b.body.translation();
  b.body.setTranslation({ x: from.x, y: from.y + 0.12, z: from.z }, true);
  const crashes = new Crashes(b.physics);
  const s = stage((c) => new CrashSounds(c), { trail: 'suv' });
  Object.assign(s.heard, { crashes: crashes.blows, scraping: crashes.scraping });
  const vehicle = s.heard.vehicle as { speed: number; noises: unknown[] };
  /** Seconds of the real thing, whose blows and scraping the voice hears as in the game. */
  const ride = (seconds: number, each: () => void = () => {}): void => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      for (let spare = 1 / 60; spare > 1e-9; spare -= b.physics.dt) {
        each();
        b.car.tick(b.physics.dt, b.input);
        crashes.beforeStep(b.car);
        b.physics.step();
        b.car.afterStep();
        crashes.afterStep(b.car, b.physics.dt);
      }
      vehicle.noises.push(...b.car.noises);
      b.car.noises.length = 0;
      s.voice.listen(s.heard, 1 / 60);
      s.voice.sound(s.ear, 55);
      vehicle.noises.length = 0;
      crashes.clear();
      s.context.currentTime += 1 / 60;
    }
  };
  const names = (): Set<string> => new Set(s.started.map((q) => q.name));
  ride(1.5);
  expect([...names()].some((n) => n.startsWith('rock-hit'))).toBe(true);
  b.lock(1).car.gearbox.select('D');
  let most = 0;
  ride(9, () => {
    b.creep(0.7);
    const grinds = s.started.find((q) => q.name === 'scrape-rock');
    if (grinds) most = Math.max(most, loudness(grinds));
  });
  expect(b.z, 'it gets off the rock').toBeGreaterThan(1.5);
  expect(most, 'the plates grind over it').toBeGreaterThan(0.05);
  expect([...names()].filter((n) => n.startsWith('crash') || n === 'scrape')).toEqual([]);
});
