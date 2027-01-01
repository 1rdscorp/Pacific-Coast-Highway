/** docs/MODELS.md, for people who bring models of their own: its names and numbers are those that the game goes by. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAUGES, type Needle } from '../../src/config/gauges';
import { PHYSICS } from '../../src/config/physics';
import type { CarNumbers } from '../../src/vehicles/carSpec';
import { SPECIAL } from '../../src/vehicles/prepareModel';
import { isPlaceholder } from './ownModel';

const GUIDE = readFileSync('docs/MODELS.md', 'utf8');
/** What stands under a heading, up to the next one. */
const part = (heading: string): string => GUIDE.split(`\n## ${heading}\n`)[1]!.split('\n## ')[0]!;
/** The cells of all table rows there. */
const rows = (text: string): string[][] => text.split('\n').filter((line) => line.startsWith('|')).map((row) => row.split('|').slice(1, -1).map((cell) => cell.trim()));

// whoever has put a model of their own there may have changed the settings to fit it
describe.runIf(['sedan', 'tractor', 'trailer'].every(isPlaceholder))('the guide for models from Blender', () => {
  it('tells of every object that the game looks for in a vehicle', () => {
    const { models } = JSON.parse(readFileSync('public/models/models.json', 'utf8')) as { models: Record<string, { nodes: string[] }> };
    for (const [id, heading] of [['sedan', 'Cars'], ['tractor', 'The truck'], ['trailer', 'The trailer']] as const) {
      for (const name of models[id]!.nodes) expect(part(name.startsWith('needle_') ? 'The dashboard' : heading), id).toContain(`\`${name}\``);
    }
  });

  it('tells of everything that a 4x4 has', () => {
    const { models } = JSON.parse(readFileSync('public/models/models.json', 'utf8')) as { models: Record<string, { nodes: string[] }> };
    const told = ['Cars', 'The 4x4s', 'The dashboard'].map(part).join('\n');
    const names = ['suv', 'open4x4'].flatMap((id) => models[id]?.nodes ?? []);
    expect(names.length).toBeGreaterThan(20);
    for (const name of names) expect(told.includes(`\`${name}\``) || /^(arm|link)_/.test(name), name).toBe(true);
  });

  it('leaves room for the wheels of the 4x4s as far as the physics lets them go', () => {
    const table = rows(part('The 4x4s'));
    for (const [says, { suspension, beams }, end] of [['SUV, in front', PHYSICS.suv, 'front'], ['SUV, behind', PHYSICS.suv, 'rear'], ['Open 4x4, both axles', PHYSICS.open4x4, 'front'], ['Open 4x4, both axles', PHYSICS.open4x4, 'rear']] as [string, CarNumbers, 'front' | 'rear'][]) {
      const [, both, one, down] = table.find(([name]) => name === says)!.map(Number) as [number, number, number, number];
      const up = suspension[end].up + suspension.rubber;
      const low = suspension[end].down;
      // the stops of a beam sit between its wheels: how far it leans when it lies on the one and hangs in the other
      const leans = beams?.[end] ? (up + low) / 2 / beams[end].stops : (up + low) / 2;
      const wanted = [up, (up - low) / 2 + leans, leans - (up - low) / 2].map((metres) => 100 * metres);
      [both, one, down].forEach((cm, k) => expect(Math.abs(cm - wanted[k]!), `${says}: ${wanted.map((v) => v.toFixed(1)).join(', ')}`).toBeLessThan(1));
    }
  });

  it('gives every needle the scale that it has in the game', () => {
    const table = rows(part('The dashboard'));
    for (const needle of new Set([...Object.keys(GAUGES.car), ...Object.keys(GAUGES.truck)]) as Set<Needle>) {
      const [, , ...cells] = table.find(([name]) => name!.split(', ').includes(`\`${needle}\``))!;
      [GAUGES.car, GAUGES.truck].forEach((gauges, k) => {
        const gauge = gauges[needle];
        const scale = gauge && needle !== 'needle_fuel' ? `${gauge.from} to ${gauge.to}` : '';
        expect(cells[k], needle).toMatch(gauge ? new RegExp(`^${scale}.*\\b${gauge.turns} degrees$`) : /^$/);
      });
    }
  });

  it('places the driver where the game has him', () => {
    const inBlender = ([left, up, ahead]: readonly number[]) => `X ${left}, Y ${-ahead!}, Z ${up}`;
    expect(part('Cars')).toContain(`eyes are at ${inBlender(PHYSICS.sedan.views.driver)}.`);
    expect(part('Cars').replace(/\s+/g, ' ')).toContain(`between the front seats, ${inBlender(PHYSICS.sedan.views.back.at)}:`);
    expect(part('The truck')).toContain(`eyes are at ${inBlender(PHYSICS.truck.views.driver)}.`);
  });

  it('gives the sizes that the physics has', () => {
    const { sedan, truck, trailer } = PHYSICS;
    const sizes: [string, Record<string, number[]>][] = [
      ['Cars', { wheelbase: [sedan.wheelbase, sedan.track.front, sedan.track.rear], 'wheels.radius': [sedan.wheels.radius] }],
      ['The truck', {
        wheelbase: [truck.wheelbase, truck.tandem], track: [truck.track.front, truck.track.rear], wheels: [truck.wheels.radius, truck.wheels.width, truck.wheels.dual],
        fifthWheel: [truck.fifthWheel.ahead, truck.fifthWheel.height], size: [truck.size.width, truck.size.height, truck.size.length], bodywork: [truck.bodywork.panels.width],
      }],
      ['The trailer', {
        size: [trailer.size.width, trailer.size.height, trailer.size.length], kingpin: [trailer.kingpin, trailer.floor], wheelbase: [trailer.wheelbase, trailer.tandem], track: [trailer.track],
      }],
    ];
    for (const [heading, numbers] of sizes) {
      for (const [name, wanted] of Object.entries(numbers)) {
        const [, text] = rows(part(heading)).find(([first]) => first!.startsWith(`\`${name}\``))!;
        const told = [...text!.matchAll(/([\d.]+) m\b/g)].map(([, metres]) => Number(metres));
        for (const metres of wanted) expect(told, `${heading}, ${name}`).toContain(metres);
      }
    }
  });

  it('lists no material for vehicles that means nothing to the game', () => {
    const names = rows(part('Names with a meaning')).filter(([what, on]) => what!.startsWith('Material') && /Cars|Truck|truck/.test(on!)).flatMap(([what]) => [...what!.matchAll(/`([^`]+)`/g)].map(([, name]) => name!));
    expect(names.length).toBeGreaterThan(12);
    for (const name of names) expect(SPECIAL.test(name) || /^(mirror(_wide|_hood)?|interior(_\.\.\.)?)$/.test(name), name).toBe(true);
  });
});
