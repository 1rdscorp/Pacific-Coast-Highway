// The vehicles of traffic. Each is drawn by a file in ../traffic/kinds; sizes, axles and hitches come from the settings of the game, so that both always agree.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { boxTruck } from '../traffic/kinds/box-truck.mjs';
import { bus } from '../traffic/kinds/bus.mjs';
import { camper } from '../traffic/kinds/camper.mjs';
import { convertible } from '../traffic/kinds/convertible.mjs';
import { dumpTruck } from '../traffic/kinds/dump-truck.mjs';
import { hatch } from '../traffic/kinds/hatch.mjs';
import { motorcycle } from '../traffic/kinds/motorcycle.mjs';
import { pickup } from '../traffic/kinds/pickup.mjs';
import { rvA } from '../traffic/kinds/rv-a.mjs';
import { rvC } from '../traffic/kinds/rv-c.mjs';
import { sedan2 } from '../traffic/kinds/sedan2.mjs';
import { semi } from '../traffic/kinds/semi.mjs';
import { suvLarge } from '../traffic/kinds/suv-large.mjs';
import { suv } from '../traffic/kinds/suv.mjs';
import { trailerSemi } from '../traffic/kinds/trailer-semi.mjs';
import { trailerTravel } from '../traffic/kinds/trailer-travel.mjs';
import { van } from '../traffic/kinds/van.mjs';
import { write } from '../traffic/levels.mjs';

const KINDS = {
  hatch, sedan2, convertible, suv, 'suv-large': suvLarge, van, pickup, camper, 'rv-c': rvC, 'rv-a': rvA, 'trailer-travel': trailerTravel, motorcycle, 'box-truck': boxTruck,
  'dump-truck': dumpTruck, bus, semi, 'trailer-semi': trailerSemi,
};

const settings = resolve(dirname(fileURLToPath(import.meta.url)), '../../../src/config/trafficModels.ts');
const { module: { TRAFFIC_MODELS } } = await runnerImport(settings, { configFile: false, logLevel: 'error' });

const WHEELS = [['wheel_f'], ['wheel_f', 'wheel_r'], ['wheel_f', 'wheel_m', 'wheel_r']];
const wheels = ({ axles, track }) => WHEELS[axles.length - 1].flatMap((name) => (track[0] ? [`${name}l`, `${name}r`] : [name]));

export default Object.entries(KINDS).map(([id, draw]) => {
  const size = TRAFFIC_MODELS[id];
  return {
    id: `traffic-${id}`, file: `traffic/${id}.glb`, nodes: ['lod0', 'lod1', 'lod2', ...wheels(size)],
    about: `${size.about}, ${size.length.toFixed(2)} m long${size.drives || size.hitch.z < size.ahead ? '' : ' without its drawbar'}. Front faces +Z, ground at y = 0, origin half way between the first and the last axle. See [Traffic](#traffic).`,
    build: async (m) => write(m, size, await draw(size)),
  };
});
