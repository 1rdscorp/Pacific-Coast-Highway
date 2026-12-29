// A graphics card that forgives nothing. GLSL leaves open what comes out of pow() below 0, of the root of a negative number, of normalize() for nothing and so on: Chromium's software renderer
// gives an ordinary number, other cards give none, and one such pixel can light up half the page (src/core/finite.ts). This one finds every place in a shader where that happens.
//   const { page } = await open(url, { before: strictCard });   then paint inside of   await faults(page, () => page.evaluate(...))
//
// It writes a check around every such function, in every shader. While it is watching, everything that is painted is painted a second time, invisibly and only where a check has failed, and the
// card is asked whether there was any such pixel.
//
// It also rounds badly: the product of two vectors one unit long comes out a hair above 1 now and then on every card, which may happen to one pixel in many millions. Here lengths and products are
// off by up to 20 parts in a million, and so it happens in every picture. `roughly` paints that way, too: then a card that gives no number shows it on the page.

/** Hand this to open() as `before`. */
export const strictCard = (page) => page.addInitScript(() => {
  /** For what numbers the result is left open. */
  const ONE = { sqrt: 'x < 0.0', inversesqrt: 'x <= 0.0', log: 'x <= 0.0', log2: 'x <= 0.0', acos: 'abs(x) > 1.0', asin: 'abs(x) > 1.0', exp: 'x > 88.0', exp2: 'x > 127.0', atan: 'false' };
  const TWO = { pow: 'x < 0.0 || (x == 0.0 && y <= 0.0)', mod: 'y == 0.0', atan: 'x == 0.0 && y == 0.0' };
  const VECTORS = [['vec2', 'xy'], ['vec3', 'xyz'], ['vec4', 'xyzw']];
  /** Lengths and products of vectors are off by up to this share. */
  const ROUNDS = 2e-5.toFixed(8);
  const parts = (letters, one) => [...letters].map((c) => one(c)).join(', ');
  const lines = [
    'uniform highp int strict_only;', // see the end of `checked`
    'int strict_wrong = 0;', // the first check that has failed
    'void strict_note(int at) { if (strict_wrong == 0) strict_wrong = at; }',
    // only when it looks for faults: some things have to come out the same in two passes, to the last bit
    `float strict_off(float x) { return strict_only == 0 ? 1.0 : 1.0 + ${ROUNDS} * (fract(x * 91.7 + 0.37 * float(strict_wrong)) * 2.0 - 1.0); }`,
  ];
  for (const [name, open] of Object.entries(ONE)) {
    lines.push(`float strict_${name}(int at, float x) { if (${open}) strict_note(at); return ${name}(x); }`);
    for (const [type, letters] of VECTORS) lines.push(`${type} strict_${name}(int at, ${type} x) { return ${type}(${parts(letters, (c) => `strict_${name}(at, x.${c})`)}); }`);
  }
  for (const [name, open] of Object.entries(TWO)) {
    lines.push(`float strict_${name}(int at, float x, float y) { if (${open}) strict_note(at); return ${name}(x, y); }`);
    for (const [type, letters] of VECTORS) {
      lines.push(`${type} strict_${name}(int at, ${type} x, ${type} y) { return ${type}(${parts(letters, (c) => `strict_${name}(at, x.${c}, y.${c})`)}); }`);
      if (name === 'mod') lines.push(`${type} strict_mod(int at, ${type} x, float y) { if (y == 0.0) strict_note(at); return mod(x, y); }`);
    }
  }
  for (const [type] of [['float'], ...VECTORS]) {
    lines.push(`${type} strict_normalize(int at, ${type} x) { float two = dot(x, x); if (two <= 0.0) strict_note(at); return normalize(x) * strict_off(two); }`);
    lines.push(`float strict_dot(int at, ${type} x, ${type} y) { float both = dot(x, y); return both * strict_off(both); }`);
  }
  // The edges of smoothstep() may not run backwards. Nor may they be the same, but every card reckons (x - a) / (b - a), three.js relies on that, and only 0 / 0 has no answer
  lines.push('float strict_smoothstep(int at, float a, float b, float x) { if (a > b || (a == b && x == a)) strict_note(at); return smoothstep(a, b, x); }');
  for (const [type, letters] of VECTORS) {
    lines.push(`${type} strict_smoothstep(int at, float a, float b, ${type} x) { return ${type}(${parts(letters, (c) => `strict_smoothstep(at, a, b, x.${c})`)}); }`);
    lines.push(`${type} strict_smoothstep(int at, ${type} a, ${type} b, ${type} x) { return ${type}(${parts(letters, (c) => `strict_smoothstep(at, a.${c}, b.${c}, x.${c})`)}); }`);
  }
  const CHECKS = `\n${lines.join('\n')}\n`;
  const NAMES = [...new Set([...Object.keys(ONE), ...Object.keys(TWO), 'normalize', 'smoothstep', 'dot'])];
  const CALL = new RegExp(`(?<![\\w.])(${NAMES.join('|')})\\s*\\(`, 'g');

  const texts = new WeakMap(); // shader: its name, and the line of each check
  const programs = new Map(); // program: { name, vertex, fragment, only: where the uniform is }
  const proto = WebGL2RenderingContext.prototype;
  const own = {};
  const wrap = (name, make) => { own[name] = proto[name]; proto[name] = make(own[name]); };

  /** The same shader with checks in it. */
  function checked(source, vertex) {
    const places = [];
    const start = /precision\s+highp\s+int\s*;/.exec(source);
    if (!start || !/void\s+main\s*\(/.test(source)) return null;
    const from = start.index + start[0].length;
    const body = source.slice(from).replace(/void\s+main\s*\(\s*(void)?\s*\)/g, 'void strict_main()').replace(CALL, (call, name, at, all) => {
      const line = all.slice(all.lastIndexOf('\n', at) + 1, all.indexOf('\n', at)).trim();
      if (/^const\b/.test(all.slice(Math.max(all.lastIndexOf(';', at), all.lastIndexOf('{', at), all.lastIndexOf('}', at), all.lastIndexOf('\n', at)) + 1, at).trim())) return call; // it wants a constant
      places.push(`${name}() in: ${line}`);
      return `strict_${name}(${places.length}, `;
    });
    const outs = vertex ? [] : [...source.matchAll(/\bout\s+(?:highp\s+|mediump\s+|lowp\s+)?(float|vec[234])\s+(\w+)\s*;/g)];
    const odd = (v) => `(floatBitsToUint(${v}) & 0x7f800000u) == 0x7f800000u`;
    const end = vertex ? `
out highp float strict_corner;
void main() {
  strict_main();
  vec4 p = gl_Position;
  bool lost = ${['x', 'y', 'z', 'w'].map((c) => odd(`p.${c}`)).join(' || ')};
  strict_corner = float(strict_only < 0 ? strict_wrong > 0 || lost : strict_only == 1999 ? lost : strict_wrong == strict_only - 1000);
  if (lost) gl_Position = vec4(0.0, 0.0, 0.5, 1.0); // or nobody would see it
}` : `
in highp float strict_corner;
// strict_only 0: paints as always. -2: the same, but rounds badly. -1: only where any check has failed. Else only where this one has: 1000 more for those at the corners of the triangles
void main() {
  strict_main();
  if (strict_only == 0 || strict_only == -2) return;
  int wrong = strict_corner > 0.0 ? 1000 : strict_wrong;
  ${outs.map(([, type, name]) => [...(type === 'float' ? [''] : 'xyzw'.slice(0, Number(type.slice(3))))].map((c) => (c ? `${name}.${c}` : name))
    .map((v) => `if (wrong == 0) wrong = ${odd(v)} ? 2001 : abs(${v}) > 65504.0 ? 2002 : 0;`).join('\n  ')).join('\n  ')}
  if (wrong == 0 || (strict_only > 0 && strict_only != wrong && !(strict_only > 1000 && strict_only < 2000 && wrong == 1000))) discard;
}`;
    return { text: source.slice(0, from) + CHECKS + body + end, places };
  }

  wrap('shaderSource', (set) => function (shader, source) {
    const vertex = this.getShaderParameter(shader, this.SHADER_TYPE) === this.VERTEX_SHADER;
    const made = checked(source, vertex);
    texts.set(shader, { name: /#define SHADER_NAME (\S+)/.exec(source)?.[1] ?? /#define SHADER_TYPE (\S+)/.exec(source)?.[1] ?? '?', vertex, places: made?.places ?? null });
    set.call(this, shader, made?.text ?? source);
  });
  wrap('attachShader', (set) => function (program, shader) {
    set.call(this, program, shader);
    const text = texts.get(shader);
    if (!text) return;
    if (!programs.has(program)) programs.set(program, {});
    Object.assign(programs.get(program), text.vertex ? { corners: text.places } : { name: text.name, places: text.places });
  });
  let current = null;
  const masks = { color: [true, true, true, true], depth: true };
  wrap('useProgram', (set) => function (program) { current = program; set.call(this, program); });
  wrap('colorMask', (set) => function (...on) { masks.color = on; set.apply(this, on); });
  wrap('depthMask', (set) => function (on) { masks.depth = on; set.call(this, on); });

  const strict = (window.strict = { watching: false, rough: false, asked: [], suspects: new Map(), seen: new Set() });
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    wrap(name, (draw) => function (...args) {
      const about = strict.watching || strict.rough ? programs.get(current) : null;
      if (about?.places && about.corners) about.only ??= this.getUniformLocation(current, 'strict_only');
      if (strict.rough && about?.only) this.uniform1i(about.only, -2);
      draw.apply(this, args);
      if (strict.rough && about?.only) this.uniform1i(about.only, 0);
      if (!strict.watching || !about?.only) return;
      own.colorMask.call(this, false, false, false, false);
      own.depthMask.call(this, false);
      // Each question is asked twice. In the first picture of a new page Chromium's software renderer now and then says yes to one of several that are the same to the last bit
      const look = (only) => {
        this.uniform1i(about.only, only);
        const queries = [0, 1].map(() => {
          const query = this.createQuery();
          this.beginQuery(this.ANY_SAMPLES_PASSED, query);
          draw.apply(this, args);
          this.endQuery(this.ANY_SAMPLES_PASSED);
          return query;
        });
        strict.asked.push({ queries, about, only });
      };
      strict.seen.add(about.name);
      const places = strict.suspects.get(about);
      if (places) for (const only of places) look(only);
      else if (!strict.suspects.size) look(-1);
      this.uniform1i(about.only, 0);
      own.colorMask.apply(this, masks.color);
      own.depthMask.call(this, masks.depth);
    });
  }
  /** What the card has answered: [name of the shader, what went wrong]. */
  strict.answers = async (gl) => {
    const found = [];
    for (const { queries, about, only } of strict.asked.splice(0)) {
      let yes = 0;
      for (const query of queries) {
        while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) await new Promise((r) => setTimeout(r, 2));
        if (gl.getQueryParameter(query, gl.QUERY_RESULT)) yes++;
        gl.deleteQuery(query);
      }
      if (yes === queries.length) found.push({ about, only });
    }
    return found;
  };
  strict.what = ({ places, corners }, only) => (only === 2001 ? 'what it paints is no number, or infinite' : only === 2002 ? 'what it paints is too bright for a picture of half floats'
    : only > 1000 ? `at a corner, ${corners[only - 1001] ?? 'where it stands is no number'}` : places[only - 1]);
  strict.places = ({ places, corners }) => [...places.map((_, k) => k + 1), ...corners.map((_, k) => 1001 + k), 1999, 2001, 2002];
});

/** Paints with `paint` and tells what went wrong meanwhile, as a list of [shader, where]. If anything did it is called once more, to find out where. */
export async function faults(page, paint) {
  const once = async () => {
    await page.evaluate(() => { window.strict.watching = true; });
    await paint();
    return page.evaluate(async () => {
      const { strict } = window;
      strict.watching = false;
      const found = await strict.answers(window.pch.renderer.gl.getContext());
      const list = [...new Set(found.map(({ about, only }) => JSON.stringify([about.name, only < 0 ? '?' : strict.what(about, only)])))];
      const next = strict.suspects.size ? [] : [...new Set(found.map(({ about }) => about))];
      strict.suspects = new Map(next.map((about) => [about, strict.places(about)]));
      return { list: list.map((text) => JSON.parse(text)), again: next.length > 0 };
    });
  };
  const first = await once();
  if (!first.again) return [];
  const { list } = await once();
  return list.length ? list : first.list; // it may have gone by meanwhile
}
/** The names of all shaders that have been painted with while it was watching. */
export const watched = (page) => page.evaluate(() => [...window.strict.seen]);

/** From now on everything is painted with bad rounding, or not any more. */
export const roughly = (page, on = true) => page.evaluate((on) => { window.strict.rough = on; }, on);

/** Paints a triangle with a fault in it, for a test that wants to know whether the strict card still notices one. */
export const provoke = (page) => page.evaluate(() => {
  const { gl } = window.pch.renderer;
  const card = gl.getContext();
  const make = () => {
    const program = card.createProgram();
    for (const [type, text] of [[card.VERTEX_SHADER, 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.5, 1.0); }'],
      [card.FRAGMENT_SHADER, 'out vec4 colour;\nvoid main() {\n  colour = vec4(sqrt(0.5 - gl_FragCoord.x));\n}']]) {
      const shader = card.createShader(type);
      card.shaderSource(shader, `#version 300 es\n#define SHADER_NAME OnPurpose\nprecision highp float;\nprecision highp int;\n${text}`);
      card.compileShader(shader);
      card.attachShader(program, shader);
    }
    card.linkProgram(program);
    return program;
  };
  gl.setRenderTarget(null);
  card.disable(card.DEPTH_TEST);
  card.bindVertexArray(null);
  card.useProgram(window.strict.fault ??= make());
  card.drawArrays(card.TRIANGLES, 0, 3);
  gl.resetState();
  if (gl.capabilities.reversedDepthBuffer) gl.state.buffers.depth.setReversed(true); // or it stays off
});
