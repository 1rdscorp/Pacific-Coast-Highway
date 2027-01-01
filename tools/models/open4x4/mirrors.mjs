// The three mirrors of the open 4x4. Each glass is turned half way between the driver's eyes and what he should see in it, as one turns a real one: both come from `views` in
// src/config/physics.ts, so that the glass always fits the picture that the game paints on it.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { THREE } from '../lib.mjs';
import { block, contour, loft, oblong, pipe, placed, slab, spun } from '../shared/forms.mjs';
import { vec } from '../shared/skin.mjs';
import { made } from './cabin/plan.mjs';
import { onGlass } from './hoop.mjs';
import { fitted, HEX } from './plan.mjs';
import { shape } from './shape.mjs';

const { minus, unit } = vec;
const { module: { PHYSICS } } = await runnerImport(resolve(dirname(fileURLToPath(import.meta.url)), '../../../src/config/physics.ts'), { configFile: false, logLevel: 'error' });
const { driver, mirrors } = PHYSICS.open4x4.views;
/** Heights of the glasses, metres. How much wider they are is `shape` in the settings. */
const HIGH = { inside: 0.060, left: 0.148, right: 0.148 };

/** The glass of a mirror on paper, and the matrix that puts it in its place: +z looks out of the glass, and its upper edge is level. */
function pane(name) {
  const { at, shape: wider, out, down } = mirrors[name];
  const aside = name === 'right' ? -out : out;
  const back = [Math.sin(aside) * Math.cos(down), -Math.sin(down), -Math.cos(aside) * Math.cos(down)];
  const z = new THREE.Vector3(...unit(unit(minus(driver, at)).map((v, k) => v + back[k])));
  const x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
  const turn = new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(...at);
  return { wide: wider * HIGH[name], high: HIGH[name], at, lay: (...shapes) => shapes.flat(Infinity).map((g) => g.applyMatrix4(turn)) };
}
const glass = ({ wide, high, lay }, round) => lay(slab(oblong(wide, high, round, 4), { high: 0.0006, round: 0.0002, steps: 1 }).slice(1));
/** A shell behind a glass: an outline that gets smaller the further it is from the glass, [share of its size, metres behind]. */
const shell = ({ wide, high }, round, more, steps) => {
  const edge = oblong(wide + more, high + more, round + more / 2, 5);
  const rim = slab(edge, { high: 0.006, round: 0.0025, steps: 2, holes: [oblong(wide + 0.001, high + 0.001, round, 4)], deep: 0.0025 }).map((g) => g.translate(0, 0, -0.0035));
  const back = loft(steps.map(() => edge), (k, u, v) => [u * steps[k][0], v * steps[k][0], -0.0035 - steps[k][1]], { ring: true });
  return [...rim, back];
};

/** One on each side, on a bent tube that grows out of the corner below the windshield: { fittings, glass: { left, right } }. */
export function outside() {
  const list = ['left', 'right'].map((name) => {
    const s = name === 'left' ? 1 : -1;
    const m = pane(name);
    const housing = m.lay(shell(m, 0.034, 0.022, [[1, 0], [1, 0.022], [0.96, 0.045], [0.84, 0.066], [0.60, 0.080], [0.02, 0.084]]));
    const [x, y, z] = m.at;
    const from = z + 0.030; // where the tube grows out of the shoulder of the bodywork
    const low = shape.crest(from) - 0.010;
    const side = shape.wide(low, from);
    const arm = pipe([[s * (side - 0.006), low, from], [s * (side + 0.065), low + 0.017, from - 0.004], [x, low + 0.050, z + 0.055], [x, y - 0.035, z + 0.058]], 0.0115,
      { sides: 10, steps: 14, up: [0, 0, 1], caps: true });
    const foot = placed(spun(contour([[0.027, -0.012], [0.027, 0.006, 0.003], [0.018, 0.010, 0.003], [0, 0.010]], { steps: 1, flip: true }), 14), [s * side, low + 0.001, from],
      [0, s * (Math.PI / 2 - 0.1), 0]);
    return { housing: [...fitted('dull', HEX.trim, housing), ...fitted('satin', HEX.trim, arm, foot)], glass: glass(m, 0.034) };
  });
  return { fittings: list.flatMap(({ housing }) => housing), glass: { left: list[0].glass, right: list[1].glass } };
}

/** The one that hangs at the upper edge of the windshield: { interior, glass }. */
export function inside() {
  const m = pane('inside');
  const [x, y, z] = m.at;
  const holder = onGlass(x / 0.67, 0.945, -0.006);
  return {
    interior: [
      ...made('hard', 'plastic', m.lay(shell(m, 0.022, 0.012, [[1, 0], [0.98, 0.010], [0.90, 0.017], [0.02, 0.019]]))),
      ...made('hard', 'plastic', pipe([[x, y + 0.002, z + 0.012], [x, y + 0.026, z + 0.026], holder], 0.0065, { sides: 8 }), placed(block(0.040, 0.050, 0.012, 0.004), holder, [-0.487, 0, 0])),
    ],
    glass: glass(m, 0.022),
  };
}
