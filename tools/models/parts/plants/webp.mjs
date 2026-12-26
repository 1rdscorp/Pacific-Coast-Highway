// Packs the pictures that plants wear as WebP, which keeps them small. Node cannot do that by itself, so Python does (Python 3 with Pillow, as for the other pictures of
// the game). What it has packed stays in tools/plants/finished, with a fingerprint of the pixels in the name of each file: only whoever changes a plant needs Python.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FINISHED = fileURLToPath(new URL('../../../plants/finished/', import.meta.url));
/** How Python is started, which depends on the computer. */
const PYTHON = [['python3'], ['python'], ['py', '-3']];
/** Colours under clear pixels are kept: seen from afar they run into the edges of the leaves. */
const SCRIPT = `import sys, io
from PIL import Image
w, h, q = map(int, sys.argv[1:])
f = io.BytesIO()
Image.frombytes("RGBA", (w, h), sys.stdin.buffer.read()).save(f, "WEBP", quality=q, alpha_quality=90, method=6, exact=True)
sys.stdout.buffer.write(f.getvalue())`;

function pack({ width, height, data }, quality) {
  for (const [command, ...options] of PYTHON) {
    try {
      return execFileSync(command, [...options, '-I', '-c', SCRIPT, ...[width, height, quality].map(String)], { input: data, maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch { /* no such command, or no Pillow: perhaps the next one has it */ }
  }
  throw new Error('its picture has changed, and only Python can pack that. Install Python 3, then Pillow: python -m pip install pillow');
}

/** The picture of a plant as the bytes of a WebP file. `data` is red, green, blue and alpha of every pixel, 0 to 255. */
export function webp(plant, picture, quality) {
  const { width, height, data } = picture;
  const fingerprint = createHash('sha256').update(`${width} ${height} ${quality} `).update(data).digest('hex').slice(0, 16);
  const path = `${FINISHED}${plant}-${fingerprint}.webp`;
  if (existsSync(path)) return readFileSync(path);
  const file = pack(picture, quality);
  mkdirSync(FINISHED, { recursive: true });
  for (const old of readdirSync(FINISHED)) if (old.startsWith(`${plant}-`)) rmSync(`${FINISHED}${old}`);
  writeFileSync(path, file);
  return file;
}
