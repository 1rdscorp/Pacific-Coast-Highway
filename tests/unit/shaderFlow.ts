/**
 * Finds the places in shader text where a card has to look at the neighbouring pixels although they may be somewhere else in the program: textures read with an automatic level of detail, dFdx(),
 * dFdy() and fwidth(), inside of a branch, or after one in which the others may have finished. What comes out there is left open. A branch does no harm if all pixels take it together, because it
 * hangs on nothing but uniforms.
 *
 * It reads the text one statement after the other. Where a piece uses a function or a uniform from another file, the name is enough.
 */
import { closing, type Piece } from './shaderText';

const TYPE = '(?:void|bool|u?int|float|[bi]?vec[234]|mat[234]|[A-Z]\\w*)';
const LOOKS = /(?<![\w.])(texture2D|texture|dFdx|dFdy|fwidth)\(/;
const KNOWN = new Set(['true', 'false', 'bool', 'int', 'float', 'abs', 'min', 'max', 'clamp', 'mix', 'step', 'smoothstep', 'sqrt', 'floor', 'fract', 'length', 'dot', 'vec2', 'vec3', 'vec4']);

interface Function { file: string; name: string; takes: string; body: string; looks: boolean }

/** The names in an expression, without the parts of vectors behind a dot. */
const names = (text: string): string[] => [...text.matchAll(/(?<![\w.])[A-Za-z_]\w*/g)].map(([name]) => name);
/** Behind the statement that begins at a place: behind its block, with whatever follows after `else`, or behind the next semicolon that does not stand in brackets. */
function statementEnd(text: string, from: number): number {
  const rest = text.slice(from);
  const [test, block] = [/^\s*(?:if|for|while)\s*\(/.exec(rest), /^\s*\{/.exec(rest)];
  if (block) return closing(text, from + block[0].length - 1) + 1;
  if (test) {
    const end = statementEnd(text, closing(text, from + test[0].length - 1) + 1);
    const other = /^\s*else\b/.exec(text.slice(end));
    return other ? statementEnd(text, end + other[0].length) : end;
  }
  for (let k = from; k < text.length; k++) {
    if ('([{'.includes(text[k]!)) k = closing(text, k);
    else if (text[k] === ';') return k + 1;
  }
  return text.length;
}

export function openQuestions(all: readonly Piece[]): string[] {
  const pieces = all.map(({ file, text }) => ({ file, text: text.replace(/\/\*[\s\S]*?\*\/|\/\/.*|^\s*#.*/gm, '') }));
  const uniforms = new Set(pieces.flatMap(({ text }) => [
    ...[...text.matchAll(/\buniform\s+(?:(?:high|medium|low)p\s+)?\w+\s+([^;{]+);/g)].flatMap(([, list]) => names(list!)),
    ...[...text.matchAll(/\buniform\s+\w+\s*\{([^}]*)\}/g)].flatMap(([, block]) => names(block!)), // those that all shaders share
  ]));
  const functions: Function[] = pieces.flatMap(({ file, text }) => [...text.matchAll(new RegExp(`\\b${TYPE}\\s+(\\w+)\\s*\\(([^;{}()]*)\\)\\s*\\{`, 'g'))].map((m) => {
    const open = m.index + m[0].length - 1;
    const body = text.slice(open + 1, closing(text, open));
    return { file, name: m[1]!, takes: m[2]!, body, looks: LOOKS.test(body) };
  }));
  /** Two files may have different functions of one name: then a file means its own. */
  const meant = (file: string, name: string) => {
    const some = functions.filter((f) => f.name === name);
    return some.some((f) => f.file === file) ? some.filter((f) => f.file === file) : some;
  };
  const looks = (file: string, text: string): boolean => LOOKS.test(text) || [...text.matchAll(/(?<![\w.])(\w+)\(/g)].some(([, name]) => meant(file, name!).some((f) => f.looks));
  for (let more = true; more;) {
    more = false;
    for (const f of functions) if (!f.looks && looks(f.file, f.body)) more = f.looks = true;
  }
  const given = (list: string) => list.split(',').map((one) => names(one).at(-1) ?? '');
  /** Whether all pixels get the same out of an expression. `own` are the variables of the function: do they hold the same for all? `asking`: these functions are being looked at already. */
  const same = (file: string, text: string, own: Map<string, boolean>, asking: readonly string[] = []): boolean => names(text).every((name) => own.get(name) ?? (
    KNOWN.has(name) || uniforms.has(name) || asking.includes(name) || /^[A-Z][A-Z\d_]*$/.test(name)
    || meant(file, name).some((f) => /^\s*return\b/.test(f.body) && same(file, f.body.replace('return', ''), new Map(given(f.takes).map((one) => [one, true])), [...asking, name]))));

  const found = new Set<string>();
  const walk = (file: string, text: string, apart: boolean, own: Map<string, boolean>): boolean => {
    let done = false; // some pixels may have finished already
    const note = (part: string) => { if ((apart || done) && looks(file, part)) found.add(`${file}: ${part.trim().replace(/\s+/g, ' ').slice(0, 140)}`); };
    for (let k = 0; k < text.length;) {
      const rest = text.slice(k);
      const nothing = /^[\s;}]+/.exec(rest);
      const test = /^(if|for|while)\s*\(/.exec(rest);
      const block = /^([^;{}=]*)\{/.exec(rest);
      if (nothing) k += nothing[0].length;
      else if (test) {
        const end = closing(rest, test[0].length - 1);
        const asked = rest.slice(test[0].length, end);
        const splits = test[1] === 'if' && !same(file, asked, own);
        note(asked);
        k += end + 1;
        for (let other = true; other;) { // what belongs to it, and what comes behind `else`
          const end = statementEnd(text, k);
          if (walk(file, text.slice(k, end).replace(/^\s*\{/, ''), apart || done || splits, own) && splits) done = true;
          k = end;
          const next = /^\s*else\b/.exec(text.slice(k));
          k += next?.[0].length ?? 0;
          other = !!next;
        }
      } else if (block) { // a function, which begins with nothing but what it is given, or a struct
        const end = closing(rest, block[0].length - 1);
        const takes = /\(([^()]*)\)\s*$/.exec(block[1]!);
        if (takes) walk(file, rest.slice(block[0].length, end), false, new Map(given(takes[1]!).map((one) => [one, false])));
        k += end + 1;
      } else {
        const end = statementEnd(text, k);
        const statement = text.slice(k, end);
        note(statement);
        if (/^(return|discard|continue|break)\b/.test(statement)) done = true;
        const made = new RegExp(`^(?:const\\s+)?${TYPE}\\s+(\\w+)\\s*(?:=([^;]*))?`).exec(statement);
        if (made) own.set(made[1]!, !apart && !done && same(file, made[2] ?? '', own));
        else for (const [, name] of statement.matchAll(/(?:^|,\s*)(\w+)(?:\.\w+)?\s*[-+*/]?=(?!=)/g)) own.set(name!, false);
        k = end;
      }
    }
    return done;
  };
  for (const { file, text } of pieces) walk(file, text, false, new Map());
  return [...found];
}
