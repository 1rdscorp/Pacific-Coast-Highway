/** `npm run cabin` with a car made in the usual ways of Blender: tests/blender/car.py. */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Document, NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PROJECT = resolve(__dirname, '../..');
const COMMAND = resolve(PROJECT, 'tools/models/cabin.mjs');
const folder = mkdtempSync(join(tmpdir(), 'pch-'));
const file = join(folder, 'car.glb');
let nodes: Node[];
beforeAll(async () => {
  copyFileSync(resolve(__dirname, '../blender/car.glb'), file);
  expect(execFileSync(process.execPath, [COMMAND, file], { encoding: 'utf8' })).toMatch(/car\.glb[\s\S]*Done\. \d+ triangles/);
  nodes = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(file)).getRoot().listNodes();
});
afterAll(() => rmSync(folder, { recursive: true }));

/** Shares of the daylight at the corners of an object, or none. */
const shares = (name: string) => nodes.find((n) => n.getName() === name)!.getMesh()!.listPrimitives().flatMap((p) => {
  const colors = p.getAttribute('COLOR_0');
  return colors?.getType() === 'VEC4' ? Array.from({ length: colors.getCount() }, (_, k) => colors.getElement(k, [])[3]!) : [];
});
const mean = (list: number[]) => list.reduce((sum, v) => sum + v / list.length, 0);

describe('npm run cabin', () => {
  it('lights what hangs in the cabin, and nothing else', () => {
    for (const name of ['Seat', 'Seat.001', 'Dashboard', 'steering_wheel', 'Mirror housing']) expect(shares(name).length, name).toBeGreaterThan(8);
    for (const name of ['body', 'Wheel FL', 'Windshield', 'needle_speed', 'Dial', 'Mirror glass', 'Navigation']) expect(shares(name), name).toEqual([]);
  });

  it('gives linked seats a light of their own, and the rim of the steering wheel the same all round, although nothing of it was applied', () => {
    const [left, right] = ['Seat', 'Seat.001'].map((name) => nodes.find((n) => n.getName() === name)!.getMesh());
    expect(left).not.toBe(right);
    const rim = shares('steering_wheel');
    expect(Math.max(...rim) - Math.min(...rim)).toBeLessThan(0.2);
    expect(mean(rim)).toBeGreaterThan(0.2);
  });

  it('says so if there is no cabin, no such model or no such file', async () => {
    const says = (...what: string[]) => spawnSync(process.execPath, [COMMAND, ...what], { encoding: 'utf8' }).stderr;
    const van = new Document();
    van.createScene().addChild(van.createNode('body'));
    await new NodeIO().write(join(folder, 'van.glb'), van);
    expect(says(join(folder, 'van.glb'))).toMatch(/^Nothing in van\.glb is inside/);
    expect(says('bus')).toMatch(/^Which model\?/);
    expect(says(join(folder, 'bus.glb'))).toMatch(/^bus\.glb could not be read/);
  });
});
