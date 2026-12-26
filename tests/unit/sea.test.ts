import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WEATHERS } from '../../src/config/conditions';
import { random } from '../../src/core/math';
import { SeaNet } from '../../src/world/ocean/SeaNet';
import { FULL_TILES, SIMPLE_TILES, SWELL } from '../../src/world/ocean/seaSettings';
import { chooseWaves, compass, roughnessOf } from '../../src/world/ocean/waveSpectrum';

describe('waves', () => {
  it('fit their tile a whole number of times and keep to its range of lengths', () => {
    for (const tile of [...FULL_TILES, ...SIMPLE_TILES]) {
      const waves = chooseWaves(tile, 3);
      expect(waves.length).toBeGreaterThan(tile.waves * 0.8);
      for (const w of waves) {
        expect(Number.isInteger(w.across) && Number.isInteger(w.along)).toBe(true);
        const length = tile.size / Math.hypot(w.across, w.along);
        expect(length).toBeLessThanOrEqual(tile.longest);
        expect(length).toBeGreaterThan(tile.shortest);
        // fine enough to draw: at least three texture pixels per wave
        expect(length / (tile.size / tile.pixels)).toBeGreaterThan(3);
      }
    }
  });

  it('add up to the sea that was asked for: swell of the right height from the right direction', () => {
    const tile = FULL_TILES[0]!;
    const waves = chooseWaves(tile, 11);
    const height = 4 * Math.sqrt(waves.reduce((sum, w) => sum + w.height ** 2 / 2, 0));
    expect(Math.abs(height - SWELL.height)).toBeLessThan(0.25);
    const turn = (tile.turn * Math.PI) / 180;
    let x = 0;
    let z = 0;
    for (const w of waves) {
      const power = w.height ** 2 / Math.hypot(w.across, w.along);
      x += power * (w.across * Math.cos(turn) - w.along * Math.sin(turn));
      z += power * (w.across * Math.sin(turn) + w.along * Math.cos(turn));
    }
    const [sx, sz] = compass(SWELL.towards);
    expect((x * sx + z * sz) / Math.hypot(x, z)).toBeGreaterThan(Math.cos((12 * Math.PI) / 180));
  });

  it('are as high together as on an ordinary day in June: 1.8 to 2.4 m, and higher in rain than in fog', () => {
    const height = 4 * Math.sqrt(FULL_TILES.reduce((sum, t, k) => sum + chooseWaves(t, 11 + k).reduce((all, w) => all + w.height ** 2 / 2, 0), 0));
    expect(height).toBeGreaterThan(1.8);
    expect(height).toBeLessThan(2.4);
    expect(height * WEATHERS.rain.sea).toBeGreaterThan(2.6);
    expect(height * WEATHERS.fog.sea).toBeLessThan(2);
  });

  it('never repeat to the eye: where one tile begins anew the others do not', () => {
    // how much the slopes of the sea are like those so many metres away, 1 for the same picture
    const all = FULL_TILES.map((tile, k) => {
      const [c, s] = [Math.cos((tile.turn * Math.PI) / 180), Math.sin((tile.turn * Math.PI) / 180)];
      return chooseWaves(tile, 11 + k).map((w) => {
        const [a, b] = [(w.across * 2 * Math.PI) / tile.size, (w.along * 2 * Math.PI) / tile.size];
        return { x: a * c - b * s, z: a * s + b * c, power: w.height ** 2 * (a * a + b * b) };
      });
    }).flat();
    const total = all.reduce((sum, w) => sum + w.power, 0);
    const alike = (x: number, z: number) => all.reduce((sum, w) => sum + w.power * Math.cos(w.x * x + w.z * z), 0) / total;
    expect(alike(0, 0)).toBeCloseTo(1, 6);
    for (const { size, turn, wander } of FULL_TILES) {
      const most = wander ? 0.7 : 0.5; // tiles that meander are never laid out side by side as straight as here
      const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
      const reach = Math.min(12, Math.ceil(4000 / size));
      for (let i = -reach; i <= reach; i++) {
        for (let j = 0; j <= reach; j++) {
          if (!i && !j) continue;
          expect(alike((i * c - j * s) * size, (i * s + j * c) * size), `${i}, ${j} times ${size} m`).toBeLessThan(most);
        }
      }
    }
  });

  it('are as rough as a breezy sea (slope variance 0.01 to 0.04)', () => {
    for (const tiles of [FULL_TILES, SIMPLE_TILES]) {
      const rough = tiles.reduce((sum, t, k) => sum + roughnessOf(chooseWaves(t, 11 + k), t.size), 0);
      expect(rough).toBeGreaterThan(0.01);
      expect(rough).toBeLessThan(0.04);
    }
  });
});

describe('net of the sea', () => {
  it('always covers the water in view, and skips most of what is not', () => {
    const [rings, spokes] = [10, 120];
    const net = new SeaNet(rings, spokes);
    const rnd = random(5);
    const p = new THREE.Vector3();
    let drawn = 0;
    const cameras = 300;
    for (let n = 0; n < cameras; n++) {
      const camera = new THREE.PerspectiveCamera(35 + 50 * rnd(), 0.8 + 1.6 * rnd(), 0.1, 40000);
      camera.position.set(0, 2 + 300 * rnd(), 0);
      camera.rotation.set((rnd() - 0.55) * 2.6, rnd() * 7, (rnd() - 0.5) * 0.6, 'YXZ');
      camera.updateMatrixWorld(true);
      net.fit(camera);
      const { start, count } = net.geometry.drawRange;
      const first = start / (rings * 6);
      const many = count / (rings * 6);
      expect(first + many).toBeLessThanOrEqual(spokes * 2);
      drawn += many / spokes;
      let water = false;
      for (let q = 0; q < 60; q++) {
        p.set(rnd() * 2 - 1, rnd() * 2 - 1, 0.5).unproject(camera).sub(camera.position).normalize();
        if (p.y >= 0) continue;
        water = true;
        const spoke = ((Math.atan2(p.z, p.x) / (2 * Math.PI)) * spokes + spokes) % spokes;
        const inside = (spoke - first + 2 * spokes) % spokes;
        expect(inside <= many, `camera ${n}: spoke ${spoke.toFixed(1)} outside ${first}+${many}`).toBe(true);
      }
      if (water) expect(net.sees(camera)).toBe(true);
    }
    expect(drawn / cameras).toBeLessThan(0.7);
    net.dispose();
  });
});
