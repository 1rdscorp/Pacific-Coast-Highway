/**
 * Runs functions of a shader in a test, without a graphics card. It reads their real text, so that a test finds out when somebody changes it, which a copy of the
 * formula would not. Vectors are lists of numbers, a matrix is a list of its columns, a struct is an object, and yes and no are 1 and 0:
 *
 *   const { hazeColour } = functionsOf(HAZE_GLSL, { hazeValues });
 *   hazeColour([0, 0, 1]);
 *
 * It knows as much of the language as these functions need. If one uses something else, an error says what is missing here.
 */
export type Value = number | Value[] | Struct;
export interface Struct { [name: string]: Value }
type Formula = (...args: Value[]) => Value;
type Scope = Map<string, Value>;
type Run<T = Value> = (at: Scope) => T;

/** Does the same with every part of a vector. A single number goes with each of them. */
const each = (does: (...numbers: number[]) => number): Formula => (...args) => {
  const vector = args.find((a) => Array.isArray(a));
  return vector ? vector.map((_, k) => does(...args.map((a) => (Array.isArray(a) ? a[k] : a) as number))) : does(...args as number[]);
};
const dot = (a: Value, b: Value): number => (a as number[]).reduce((sum, v, k) => sum + v * (b as number[])[k]!, 0);
const length = (a: Value): number => Math.sqrt(dot(a, a));
const vector = (size: number): Formula => (...args) => (args.length === 1 && !Array.isArray(args[0]) ? Array<Value>(size).fill(args[0]!) : args.flat().slice(0, size));
/** Part k of a vector of three, going round. */
const part = (a: Value, k: number): number => (a as number[])[k % 3]!;
const between = (a: number, b: number, v: number): number => Math.min(1, Math.max(0, (v - a) / (b - a)));

const product = each((a, b) => a * b);
const isMatrix = (a: Value | undefined): a is Value[][] => Array.isArray(a) && Array.isArray(a[0]);
/** A matrix times a vector or times another matrix, or anything else times something. */
const times: Formula = (a, b) => (!isMatrix(a) ? product(a!, b!) : isMatrix(b) ? b.map((column) => times(a, column)) : a[0]!.map((_, row) => dot(a.map((column) => column[row]!), b!)));

const FUNCTIONS: Record<string, Formula> = {
  ...Object.fromEntries((['abs', 'sign', 'sqrt', 'exp', 'log', 'log2', 'pow', 'sin', 'cos', 'asin', 'acos', 'floor', 'min', 'max'] as const).map((name) => [name, each(Math[name])])),
  float: (a) => a, atan: each((y, x = 1) => Math.atan2(y, x)),
  inversesqrt: each((v) => 1 / Math.sqrt(v)), fract: each((v) => v - Math.floor(v)), mod: each((v, by) => v - by * Math.floor(v / by)), clamp: each((v, a, b) => Math.min(b, Math.max(a, v))), step: each((a, v) => Number(v >= a)),
  mix: each((a, b, t) => a + (b - a) * t), smoothstep: each((a, b, v) => between(a, b, v) ** 2 * (3 - 2 * between(a, b, v))),
  cross: (a, b) => [0, 1, 2].map((k) => part(a, k + 1) * part(b, k + 2) - part(a, k + 2) * part(b, k + 1)),
  dot, length, normalize: (a) => each((v) => v / length(a))(a), vec2: vector(2), vec3: vector(3), vec4: vector(4), int: each(Math.trunc),
  mat3: (...args) => [0, 3, 6].map((k) => args.slice(k, k + 3)),
};
/** What comes first in a sum, and what each sign does. */
const SIGNS: Record<string, { rank: number; does: Formula }> = {
  '||': { rank: 0.3, does: each((a, b) => Number(a || b)) }, '&&': { rank: 0.6, does: each((a, b) => Number(a && b)) },
  '==': { rank: 0.9, does: each((a, b) => Number(a === b)) },
  '<': { rank: 1, does: each((a, b) => Number(a < b)) }, '>': { rank: 1, does: each((a, b) => Number(a > b)) },
  '<=': { rank: 1, does: each((a, b) => Number(a <= b)) }, '>=': { rank: 1, does: each((a, b) => Number(a >= b)) },
  '+': { rank: 2, does: each((a, b) => a + b) }, '-': { rank: 2, does: each((a, b) => a - b) },
  '*': { rank: 3, does: times }, '/': { rank: 3, does: each((a, b) => a / b) },
};
const TYPE = /^(bool|int|float|vec[234]|mat3)$/;
const WORDS = /\/\/.*|\/\*[\s\S]*?\*\/|#.*|[A-Za-z_]\w*|(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[-+*/<>=!]=|\|\||&&|\S/g;
/** Which parts of a vector `xz` or `rgb` are, and these parts of one. */
const parts = (names: string): number[] => [...names].map((c) => Math.max('xyzw'.indexOf(c), 'rgba'.indexOf(c)));
const pick = (from: Value, some: number[]): Value => { const all = from as Value[]; return some.length > 1 ? some.map((k) => all[k]!) : all[some[0]!]!; };
const isStruct = (v: Value | undefined): v is Struct => typeof v === 'object' && !Array.isArray(v);

function missing(name: string): never {
  throw new Error(`runShader.ts does not know what "${name}" is`);
}

class Reader {
  private next = 0;
  constructor(private readonly words: readonly string[], private readonly functions: Record<string, Formula>, private readonly structs: ReadonlySet<string>) {}

  private take(wanted?: string): string {
    const word = this.words[this.next++]!;
    if (wanted && word !== wanted) throw new Error(`runShader.ts cannot read this: "${word}" instead of "${wanted}" after "${this.words.slice(Math.max(0, this.next - 9), this.next - 1).join(' ')}"`);
    return word;
  }

  private is(word: string): boolean {
    if (this.words[this.next] !== word) return false;
    this.next++;
    return true;
  }

  /** A statement. It gives back the answer of the function once there is one. */
  statement(): Run<Value | undefined> {
    if (this.is('{')) {
      const list: Run<Value | undefined>[] = [];
      while (!this.is('}')) list.push(this.statement());
      return (at) => {
        for (const run of list) {
          const answer = run(at);
          if (answer !== undefined) return answer;
        }
        return undefined;
      };
    }
    if (this.is('if')) {
      this.take('(');
      const test = this.value();
      this.take(')');
      const yes = this.statement();
      const no = this.is('else') ? this.statement() : null;
      return (at) => (test(at) ? yes(at) : no?.(at));
    }
    if (this.is('for')) {
      this.take('(');
      const [first, test] = [this.statement(), this.value()];
      this.take(';');
      const next = this.assignment();
      this.take(')');
      const round = this.statement();
      return (at) => {
        for (first(at); test(at); next(at)) {
          const answer = round(at);
          if (answer !== undefined) return answer;
        }
        return undefined;
      };
    }
    if (this.is('return')) {
      const answer = this.value();
      this.take(';');
      return answer;
    }
    if (this.is('const') || TYPE.test(this.words[this.next]!)) this.take();
    else if (this.structs.has(this.words[this.next]!)) {
      this.take();
      if (this.words[this.next + 1] === ';') { // its parts come later, one by one
        const name = this.take();
        this.take(';');
        return (at) => { at.set(name, {}); };
      }
    }
    const list: Run<void>[] = [];
    do list.push(this.assignment()); while (this.is(','));
    this.take(';');
    return (at) => { for (const run of list) run(at); };
  }

  /** With `=`, with a sign as in `+=`, or `k++`. */
  private assignment(): Run<void> {
    const name = this.take();
    const part = this.is('.') ? this.take() : '';
    const some = part ? parts(part) : null;
    const [, sign] = /^([-+*/]?)=?$/.exec(this.take()) ?? missing(this.words[this.next - 1]!);
    const value: Run = sign === '+' && this.is('+') ? () => 1 : this.value();
    return (at) => {
      const old = at.get(name)!;
      const inStruct = isStruct(old) && !!part;
      const before = inStruct ? old[part]! : some ? pick(old, some) : old;
      const now = sign ? SIGNS[sign]!.does(before, value(at)) : value(at);
      if (inStruct) at.set(name, { ...old, [part]: now });
      else if (some) at.set(name, (old as Value[]).map((v, k) => (some.includes(k) ? (Array.isArray(now) ? now[some.indexOf(k)]! : now) : v)));
      else at.set(name, now);
    };
  }

  private value(): Run {
    const test = this.sum(0);
    if (!this.is('?')) return test;
    const yes = this.value();
    this.take(':');
    const no = this.value();
    return (at) => (test(at) ? yes(at) : no(at));
  }

  private sum(rank: number): Run {
    let all = this.single();
    for (let sign = SIGNS[this.words[this.next]!]; sign && sign.rank > rank; sign = SIGNS[this.words[this.next]!]) {
      this.next++;
      const [{ does }, left, right] = [sign, all, this.sum(sign.rank)];
      all = (at) => does(left(at), right(at));
    }
    return all;
  }

  private single(): Run {
    if (this.is('-')) {
      const value = this.single();
      return (at) => SIGNS['-']!.does(0, value(at));
    }
    const word = this.take();
    let value: Run = (at) => at.get(word) ?? missing(word);
    if (word === '(') {
      value = this.value();
      this.take(')');
    } else if (/^[\d.]/.test(word)) value = () => Number(word);
    else if (this.is('(')) value = this.call(word);
    for (;;) {
      const whole = value;
      if (this.is('.')) {
        const part = this.take();
        const some = parts(part);
        value = (at) => {
          const from = whole(at);
          return isStruct(from) ? from[part] ?? missing(`${word}.${part}`) : pick(from, some);
        };
      } else if (this.is('[')) {
        const number = this.value();
        this.take(']');
        value = (at) => (whole(at) as Value[])[number(at) as number]!;
      } else return value;
    }
  }

  private call(name: string): Run {
    const does = this.functions[name] ?? missing(name);
    const args: Run[] = [];
    while (!this.is(')')) {
      args.push(this.value());
      this.is(',');
    }
    return (at) => does(...args.map((arg) => arg(at)));
  }
}

/** The functions in a text. `given` are its uniforms, and functions that only a graphics card has, such as those that read textures. */
export function functionsOf(text: string, given: Record<string, Value | Formula> = {}): Record<string, Formula> {
  const words = [...text.matchAll(WORDS)].map(([word]) => word).filter((word) => !/^(\/\/|\/\*|#)/.test(word));
  const [uniforms, known] = [new Map<string, Value>(), { ...FUNCTIONS }];
  for (const [name, value] of Object.entries(given)) {
    if (typeof value === 'function') known[name] = value;
    else uniforms.set(name, value);
  }
  const found: Record<string, Formula> = {};
  const structs = new Set(words.filter((_, k) => words[k - 1] === 'struct'));
  for (let k = 0, open = 0; k < words.length; k++) {
    if (words[k] === '{' && !open++ && words[k - 1] === ')') {
      const from = words.lastIndexOf('(', k);
      const takes = words.slice(from + 1, k - 1).join(' ').split(',').map((one) => one.trim().split(' ').at(-1)!);
      let run: Run<Value | undefined> | null = null; // it is read when somebody asks for it: there may be others that nobody here can read
      known[words[from - 1]!] = found[words[from - 1]!] = (...args) => {
        run ??= new Reader(words.slice(k), known, structs).statement();
        return run(new Map([...uniforms, ...takes.map((name, n) => [name, args[n]!] as const)]))!;
      };
    } else if (words[k] === '}') open--;
  }
  return found;
}
