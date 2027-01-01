// Tests the car, or the truck, on an endless flat track and compares it with real ones. Run it after changing numbers in
// src/config/physics.ts.
//   npm run measure
//   npm run measure -- supercar
//   npm run measure -- suv
//   npm run measure -- open4x4
//   npm run measure -- truck
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const what = process.argv[2] ?? 'car';
const WHERE = { truck: '../truck/report.ts', suv: 'fourByFours.ts', open4x4: 'fourByFours.ts' };
const { module } = await runnerImport(resolve(here, WHERE[what] ?? 'report.ts'), { configFile: false, logLevel: 'error' });
console.log(await ({ supercar: module.supercarReport, suv: module.suvReport, open4x4: module.open4x4Report }[what] ?? module.report)());
process.exit(0); // the physics engine keeps Node awake otherwise
