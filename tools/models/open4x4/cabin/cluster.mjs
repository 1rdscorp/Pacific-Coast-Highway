// What the driver looks at through the steering wheel: a hood that keeps the sun away, under it two dials with the display between them, and below that the heat of the engine and the
// fuel. The scales come from src/config/gauges.ts, so that the faces always fit what the game does with the needles.
import { THREE } from '../../lib.mjs';
import { ease, lerp } from '../../shared/curves.mjs';
import { dial, INK, needle, ring, scales } from '../../shared/dials.mjs';
import { Drawing } from '../../shared/drawing.mjs';
import { contour, lid, loft, moulding, oblong, paper, slab } from '../../shared/forms.mjs';
import { ribbon } from '../../shared/surfaces.mjs';
import { DIALS, made, surfaces } from './plan.mjs';

/** The panel: half its width, and its edges below and above the middle. */
const PANEL = { half: 0.182, low: -0.064, high: 0.074 };
/** The hood over it: how thick it is, and how far its lip reaches towards the driver. */
const HOOD = { thick: 0.013, lip: 0.062 };

const LARGE = { needle: { long: 0.0420, tail: 0.009, wide: 0.0031, cap: 0.0080 }, sides: 48 };
const SMALL = { needle: { long: 0.0172, tail: 0.0028, wide: 0.0022, cap: 0.0036 }, sides: 26 };
const RED = (from, to) => ({ from, to, colour: INK.red });
const small = (at, letters, readings, sign, zones) => ({
  at, radius: 0.0222, figures: 0.0078, narrow: 0.85, size: SMALL,
    look: { numbers: readings, write: (v) => letters[readings.indexOf(v)], marks: [readings, []], unit: { text: sign, size: 0.0048, y: -0.52 }, zones },
});
/** Place on the panel, to the driver's right and up, and face of every dial. */
const DIAL = (redline) => ({
  needle_revs: { at: [-0.1170, 0.0050], radius: 0.0555, figures: 0.0100, size: LARGE,
    look: { numbers: 1000, write: (v) => String(v / 1000), marks: [1000, 500, 250], unit: { text: 'x1000', size: 0.0054, y: -0.42 }, zones: [RED(redline, 8000)] } },
  needle_speed: { at: [0.1170, 0.0050], radius: 0.0555, figures: 0.0100, narrow: 0.94, size: LARGE, look: { numbers: 20, marks: [20, 10, 5], unit: { text: 'mph', size: 0.0062, y: -0.42 } } },
  needle_coolant: small([-0.0270, -0.0380], ['C', 'H'], [120, 270], 'WATER', [RED(245, 270)]), needle_fuel: small([0.0270, -0.0380], ['E', 'F'], [0, 1], 'FUEL', [RED(0, 0.125)]),
});
/** The display between the dials, metres. */
export const DISPLAY = { at: [0, 0.0315], wide: 0.100, high: 0.066 };

const place = paper(DIALS.at, { lean: DIALS.lean });
const onPanel = (u, v, off = 0) => place.clone().multiply(new THREE.Matrix4().makeTranslation(u, v, off));
const lay = (m, ...shapes) => shapes.flat(Infinity).map((g) => g.applyMatrix4(m));

/** The arch of the hood, on paper: from its lower left corner over the top to the lower right one. */
const ARCH = contour([[-PANEL.half - 0.006, PANEL.low - 0.012], [-PANEL.half, PANEL.high, 0.040], [PANEL.half, PANEL.high, 0.040], [PANEL.half + 0.006, PANEL.low - 0.012]], { steps: 5 });
function hood() {
  const { thick, lip } = HOOD;
  const reach = (v) => lerp(0.026, lip, ease(PANEL.low, PANEL.high * 0.9, v));
  // on paper z comes towards the driver; the outer side goes back to the windshield, and a lid closes it there
  const rows = ARCH.map(({ q: [, v] }) => (
    contour([[-0.001, -0.004], [0.002, reach(v), 0.006], [thick, reach(v), 0.006], [thick + 0.002, 0.0, 0.2], [thick - 0.010, -0.058, 0.03], [-0.020, -0.072]], { steps: 3 })));
  const put = (k, out, up) => {
    const { q, n } = ARCH[k];
    return new THREE.Vector3(q[0] + n[0] * out, q[1] + n[1] * out, up).applyMatrix4(place).toArray();
  };
  const facing = (x, y, z) => new THREE.Vector3(x, y, z).transformDirection(place).toArray();
  const back = lid(ARCH.map((_, k) => ({ p: put(k, -0.020, -0.072) })), facing(0, 0, -1));
  const seam = [...ARCH.keys()].filter((k) => ARCH[k].q[1] > 0);
  const stitches = ribbon(seam.map((k) => put(k, thick + 0.0008, reach(ARCH[k].q[1]) - 0.020)), seam.map((k) => facing(...ARCH[k].n, 0)), surfaces.width('dash'));
  return [...made('soft', 'dash', loft(rows, put), back), surfaces.seam('dash', stitches)];
}

/** { interior, gauge, needles: [[name, shapes, where it stands], ...], display, drawing }. `redline`: where the revs turn red. */
export async function cluster(redline) {
  const scale = await scales('open4x4');
  const drawing = new Drawing(1024, 512, { density: 2900 });
  const edge = [[-1, PANEL.low - 0.012], [1, PANEL.low - 0.012], [1, PANEL.high], [-1, PANEL.high]].map(([s, v]) => ({ p: [s * (PANEL.half + 0.002), v, 0] }));
  const interior = [...hood(), ...made('hard', 'shade', lay(onPanel(0, 0), lid(edge, [0, 0, 1])))];
  const [gauge, needles] = [[], []];
  for (const [name, { at: [u, v], radius, figures, narrow = 1, size, look }] of Object.entries(DIAL(redline))) {
    const { face, stand } = dial(drawing, { ...look, scale: scale[name], radius, figures, narrow, sides: size.sides });
    gauge.push(...lay(onPanel(u, v, 0.0016), face));
    interior.push(...made('satin', size === LARGE ? 'metal' : 'plastic',
      lay(onPanel(u, v, 0.0016), ring(radius, { wide: size === LARGE ? 0.0040 : 0.0022, high: 0.0042, deep: 0.0015, sides: size.sides }))));
    needles.push([name, needle(drawing, size.needle), stand(onPanel(u, v, 0.0016), 0.0028)]);
  }
  const frame = moulding(oblong(DISPLAY.wide + 0.003, DISPLAY.high + 0.003, 0.004, 3), contour([[-0.0022, 0.0008], [-0.0008, 0.0026, 0.0008], [0.0014, 0.0026, 0.0008], [0.0022, 0]], { steps: 2 }));
  interior.push(...made('gloss', 'gloss', lay(onPanel(...DISPLAY.at, 0.0006), frame)));
  const display = lay(onPanel(...DISPLAY.at, 0.0010), slab(oblong(DISPLAY.wide, DISPLAY.high, 0.0025, 2), { high: 0.0008, round: 0.0002, steps: 1 }).slice(1));
  return { interior, gauge, needles, display, drawing };
}
