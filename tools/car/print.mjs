// Tests the car on an endless flat track and compares it with real ones. Run it after changing numbers in src/config/physics.ts.
//   npm run measure
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const { module } = await runnerImport(resolve(dirname(fileURLToPath(import.meta.url)), 'report.ts'), { configFile: false, logLevel: 'error' });
console.log(await module.report());
process.exit(0); // the physics engine keeps Node awake otherwise
