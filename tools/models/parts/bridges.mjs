// The five Highway 1 bridges, shaped from the measurements in ../bridges/specs.json and the real road line.
//
// A bridge model's origin is on the road surface at the middle of its main span. +Z runs along the
// route (south in Big Sur), +X is the left (inland) side. The road surface itself is drawn by the game.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bridgeFrame } from '../bridges/frame.mjs';
import { archRibs, bent, columnPier, deck, girders, pylon, spandrels, wallPier } from '../bridges/structure.mjs';
import { railing } from '../bridges/railing.mjs';

const specs = JSON.parse(readFileSync(fileURLToPath(new URL('../bridges/specs.json', import.meta.url)), 'utf8'));

/** A bridge nobody has measured: plain girders on evenly spaced bents. */
function genericSpec(b) {
  const [a, z] = [b.s0 - b.origin, b.s1 - b.origin];
  const spans = Math.max(1, Math.round((z - a) / 18));
  return { ends: [a, z], girders: 4, girderDepth: 1.2, half: 4.6, rail: 'arched', bents: Array.from({ length: spans - 1 }, (_, k) => a + ((z - a) * (k + 1)) / spans) };
}

function build(m, map, info) {
  const spec = specs[info.id] ?? genericSpec(info);
  const concrete = m.material('concrete', 0xaaa292, { roughness: 0.92 });
  const frame = bridgeFrame(map.road, info);
  const shape = [];
  if (spec.arch) {
    shape.push(...deck(frame, spec), ...archRibs(frame, spec), ...spandrels(frame, spec));
    for (const p of spec.piers) shape.push(...{ column: columnPier, wall: wallPier, pylon }[p.kind](frame, spec, p));
  } else shape.push(...girders(frame, spec));
  for (const u of spec.bents) shape.push(...bent(frame, spec, u));
  m.mesh('structure', [[shape, concrete]]);
  railing(m, frame, spec, concrete);
  m.scene.setExtras({ feet: frame.feet.map((p) => p.map((v) => Math.round(v * 100) / 100)) }); // tests/unit/bridges.test.ts checks them
}

export default (map) => map.features.bridges.map((b) => ({
  id: `bridge-${b.id}`,
  file: `bridges/${b.id}.glb`,
  about: `${b.name}${b.year ? ` (${b.year})` : ''}, ${Math.round(b.s1 - b.s0)} m long. Origin on the road at the middle of the main span, +Z along the route, +X inland. Leave the road surface out: the game draws it.`,
  nodes: ['structure'],
  build: (m) => build(m, map, b),
}));
