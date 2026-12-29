// Tests the car, or the truck, on an endless flat track and compares it with real ones. Run it after changing numbers in
// src/config/physics.ts.
//   npm run measure
//   npm run measure -- supercar
//   npm run measure -- truck
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const { module } = await runnerImport(resolve(here, process.argv[2] === 'truck' ? '../truck/report.ts' : 'report.ts'), { configFile: false, logLevel: 'error' });
console.log(await (process.argv[2] === 'supercar' ? module.supercarReport() : module.report()));
process.exit(0); // the physics engine keeps Node awake otherwise
