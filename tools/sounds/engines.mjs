// Measures how loud the engines are, and writes src/config/engineLoudness.ts. Run it after changing numbers in src/config/engineSounds.ts.
//   npm run engines
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const { module } = await runnerImport(resolve(here, 'measureEngines.ts'), { configFile: false, logLevel: 'error' });
writeFileSync(resolve(here, '../../src/config/engineLoudness.ts'), module.table());
console.log('src/config/engineLoudness.ts has been written');
