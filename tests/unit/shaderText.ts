/**
 * All shader text of the game with its settings filled in, for tests that look through it. Every piece of it in src is a template string behind the mark for GLSL. Here a function takes the place
 * of that mark, and notes what the string turns out to be. A piece inside of a function that nobody has called yet comes as it is written, with whatever is to be filled in still in it.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runnerImport, type Plugin } from 'vite';

const SRC = resolve(import.meta.dirname, '../../src');
const MARK = '/* glsl */ `';

export interface Piece { file: string; text: string }

/** Where the bracket ends that opens at a place in a text. */
export function closing(text: string, open: number): number {
  let depth = 0;
  for (let k = open; k < text.length; k++) {
    if ('([{'.includes(text[k]!)) depth++;
    else if (')]}'.includes(text[k]!) && !--depth) return k;
  }
  return text.length;
}

/** The template strings behind the marks in a file, as they are written. */
function* written(source: string): Generator<string> {
  for (let from = source.indexOf(MARK); from >= 0; from = source.indexOf(MARK, from)) {
    from += MARK.length;
    const open = ['`']; // strings and brackets that have begun
    let k = from;
    for (; open.length; k++) {
      const c = source[k]!;
      if (c === '\\') k++;
      else if (c === '`' && open.at(-1) === '`') open.pop();
      else if (c === '`' || (c === '{' && open.at(-1) === '{')) open.push(c);
      else if (c === '$' && source[k + 1] === '{' && open.at(-1) === '`') open.push(source[++k]!);
      else if (c === '}' && open.at(-1) === '{') open.pop();
    }
    yield source.slice(from, k - 1);
    from = k;
  }
}

export async function shaderText(): Promise<Piece[]> {
  const files = new Map<string, string>();
  for (const name of readdirSync(SRC, { recursive: true, encoding: 'utf8' })) {
    const source = name.endsWith('.ts') ? readFileSync(resolve(SRC, name), 'utf8') : '';
    if (source.includes(MARK)) files.set(name, source);
  }
  const pieces: Piece[] = [];
  const seen = new Set<string>();
  const noteShader = (file: string, n: number) => (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = String.raw({ raw: strings }, ...values);
    pieces.push({ file, text });
    seen.add(`${file} ${n}`);
    return text;
  };
  Object.assign(globalThis, { noteShader });
  const plugin: Plugin = {
    name: 'shader text',
    enforce: 'pre',
    resolveId: (id) => (id === 'all shaders' ? '\0all shaders' : null),
    load: (id) => (id === '\0all shaders' ? [...files.keys()].map((name) => `import ${JSON.stringify(resolve(SRC, name))};`).join('\n') : null),
    transform(code, id) {
      const name = id.slice(SRC.length + 1);
      let n = 0;
      return files.has(name) ? code.replaceAll(MARK, () => `/* glsl */ noteShader(${JSON.stringify(name)}, ${n++})\``) : null;
    },
  };
  await runnerImport('all shaders', { configFile: false, logLevel: 'error', plugins: [plugin] });
  for (const [file, source] of files) [...written(source)].forEach((text, n) => { if (!seen.has(`${file} ${n}`)) pieces.push({ file, text }); });
  return pieces;
}
