// What the graphics card is asked to do and to hold, for the tests that count it. None of this depends on the computer.
//   const { page } = await open(url, { before: watchMemory });   then   await countOnly(page), await memory(page), await programs(page), await callsPerFrame(page),
//   (await garbage(page))('traffic')
//   await watchShaders(page);   and later   await lateShaders(page)   or, from the first picture on,   await open(url, { before: watchStart })

/** Hand this to open() as `before`: from then on the page keeps a list of everything that it puts on the graphics card. */
export const watchMemory = (page) => page.addInitScript(() => {
  /** Bytes for each pixel, by the number of the format. Cards keep three bytes as four. */
  const PIXEL = {
    0x8229: 1, 0x822b: 2, 0x8051: 4, 0x8058: 4, 0x8c41: 4, 0x8c43: 4, 0x822d: 2, 0x822f: 4, 0x881b: 8, 0x881a: 8, 0x822e: 4, 0x8230: 8, 0x8814: 16, 0x8c3a: 4, 0x8c3d: 4, 0x8231: 1,
    0x8232: 1, 0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x8cad: 8, 0x1903: 1, 0x8227: 2, 0x1907: 4, 0x1908: 4, 0x8d62: 2, 0x8056: 2, 0x8057: 2, 0x8f9b: 8, 0x8235: 4, 0x8236: 4,
  };
  const held = { textures: new Map(), renderbuffers: new Map(), buffers: new Map() };
  const unknown = new Set();
  const bound = { unit: 0, textures: new Map(), renderbuffer: null, buffers: new Map() };
  const pixel = (format) => PIXEL[format] ?? (unknown.add(format.toString(16)), 4);
  const proto = WebGL2RenderingContext.prototype;
  const wrap = (name, after) => {
    const own = proto[name];
    proto[name] = function (...args) {
      const result = own.apply(this, args);
      after(args, this);
      return result;
    };
  };
  const place = (target) => `${bound.unit} ${target >= 0x8515 && target <= 0x851a ? 0x8513 : target}`; // the six sides of a cube belong to one texture
  const texture = (target) => bound.textures.get(place(target));
  const keep = (target, key, bytes) => {
    const own = texture(target);
    if (!own) return;
    if (!held.textures.has(own)) held.textures.set(own, new Map());
    held.textures.get(own).set(key, bytes);
  };
  wrap('activeTexture', ([unit]) => { bound.unit = unit; });
  wrap('bindTexture', ([target, own]) => bound.textures.set(place(target), own));
  wrap('texStorage2D', ([target, levels, format, w, h]) => {
    let sum = 0;
    for (let k = 0; k < levels; k++) sum += Math.max(1, w >> k) * Math.max(1, h >> k) * pixel(format) * (target === 0x8513 ? 6 : 1);
    keep(target, 'all', sum);
  });
  wrap('texStorage3D', ([target, levels, format, w, h, d]) => {
    let sum = 0;
    for (let k = 0; k < levels; k++) sum += Math.max(1, w >> k) * Math.max(1, h >> k) * (target === 0x806f ? Math.max(1, d >> k) : d) * pixel(format);
    keep(target, 'all', sum);
  });
  wrap('texImage2D', (args) => {
    const [target, level, format] = args;
    const [w, h] = args.length > 6 ? [args[3], args[4]] : [args[5]?.width ?? 0, args[5]?.height ?? 0];
    const type = args.length > 6 ? args[7] : args[4];
    keep(target, `${target} ${level}`, w * h * pixel(format) * (type === 0x1406 && format < 0x2000 ? 4 : 1));
  });
  wrap('generateMipmap', ([target]) => {
    const own = held.textures.get(texture(target));
    if (own && !own.has('all')) own.set('smaller', [...own].reduce((sum, [key, bytes]) => sum + (key !== 'smaller' ? bytes : 0), 0) / 3);
  });
  wrap('deleteTexture', ([own]) => held.textures.delete(own));
  wrap('bindRenderbuffer', ([, own]) => { bound.renderbuffer = own; });
  wrap('renderbufferStorage', ([, format, w, h]) => held.renderbuffers.set(bound.renderbuffer, w * h * pixel(format)));
  wrap('renderbufferStorageMultisample', ([, samples, format, w, h]) => held.renderbuffers.set(bound.renderbuffer, w * h * pixel(format) * Math.max(1, samples)));
  wrap('deleteRenderbuffer', ([own]) => held.renderbuffers.delete(own));
  wrap('bindBuffer', ([target, own]) => bound.buffers.set(target, own));
  wrap('bufferData', ([target, data, , , length]) => {
    const own = bound.buffers.get(target);
    if (own) held.buffers.set(own, typeof data === 'number' ? data : length ? length * data.BYTES_PER_ELEMENT : data?.byteLength ?? 0);
  });
  wrap('deleteBuffer', ([own]) => held.buffers.delete(own));
  window.cardMemory = () => {
    const of = (list) => [...list.values()].reduce((sum, v) => sum + (typeof v === 'number' ? v : [...v.values()].reduce((a, b) => a + b, 0)), 0) / 2 ** 20;
    return { textures: of(held.textures), renderbuffers: of(held.renderbuffers), buffers: of(held.buffers), counts: [held.textures.size, held.buffers.size], unknown: [...unknown] };
  };
});

/** Megabytes that the page has on the graphics card: textures (with the pictures that it paints into), smoothed pictures, and the corners of triangles. */
export const memory = (page) => page.evaluate(() => window.cardMemory());

/**
 * From now on the game asks for everything as always, but each thing that it draws has no triangles. three.js counts what it was asked for, the script does all of its work, and no time
 * is lost with painting, which is slow without a graphics card. Hand in false to paint again.
 */
export const countOnly = (page, on = true) => page.evaluate((only) => {
  const card = window.pch.renderer.gl.getContext();
  const proto = WebGL2RenderingContext.prototype;
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const count = name.startsWith('drawArrays') ? 2 : 1;
    if (only) card[name] = (...args) => proto[name].apply(card, args.map((v, k) => (k === count ? 0 : v)));
    else delete card[name];
  }
  // many things with one call: that function belongs to an extension, of which the browser always hands out the same one
  const many = card.getExtension('WEBGL_multi_draw');
  if (!many) return;
  if (only) many.multiDrawElementsWEBGL = () => { window.multiDraws = (window.multiDraws ?? 0) + 1; };
  else delete many.multiDrawElementsWEBGL;
}, on);

/**
 * How often the page calls the graphics card for one frame, on average over so many, and what for: to hand numbers to shaders, to choose textures, to draw. That is a good part of the script's time,
 * and it does not depend on how busy the computer is.
 */
export const callsPerFrame = (page, frames = 60) => page.evaluate((frames) => {
  const card = window.pch.renderer.gl.getContext();
  const calls = new Map(), own = new Map();
  for (const [name, { value }] of Object.entries(Object.getOwnPropertyDescriptors(WebGL2RenderingContext.prototype))) {
    if (typeof value !== 'function' || name === 'constructor') continue;
    const before = Object.hasOwn(card, name) ? card[name] : null; // countOnly may be at work
    own.set(name, before);
    card[name] = (...args) => {
      calls.set(name, (calls.get(name) ?? 0) + 1);
      return (before ?? value).apply(card, args);
    };
  }
  const many = window.multiDraws ?? 0; // countOnly counts these, which are no function of the card itself
  for (let k = 0; k < frames; k++) window.pch.frame(1 / 60);
  if (window.multiDraws > many) calls.set('multiDrawElements', window.multiDraws - many);
  for (const [name, before] of own) if (before) card[name] = before; else delete card[name];
  return [...calls].map(([name, many]) => [name, many / frames]).sort((a, b) => b[1] - a[1]);
}, frames);

/**
 * What the game makes in so many frames and the browser cleans up again. Answers with a function that tells how many kilobytes for a frame come from a folder of src: from its code, and from what that calls
 * outside of the game, in the browser, in three.js and in the physics engine.
 */
export async function garbage(page, frames = 300) {
  const tools = await page.context().newCDPSession(page);
  await tools.send('HeapProfiler.enable');
  await tools.send('HeapProfiler.startSampling', { samplingInterval: 512, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  await page.evaluate((frames) => { for (let k = 0; k < frames; k++) window.pch.frame(1 / 60); }, frames);
  const { profile } = await tools.send('HeapProfiler.stopSampling');
  await tools.detach();
  const made = new Map();
  const add = ({ callFrame: { url }, selfSize, children }, caller) => {
    const folder = url.match(/^https?:\/\/[^/]+\/src\/(\w+)\//)?.[1] ?? caller;
    made.set(folder, (made.get(folder) ?? 0) + selfSize / frames / 1024);
    for (const child of children) add(child, folder);
  };
  add(profile.head, null);
  return (folder) => made.get(folder) ?? 0;
}

/** All shader programs: what they are called, what they were made for, and how many textures each reads. */
export const programs = (page) => page.evaluate(() => window.inPage.programs());
/** Many browsers let a shader read no more than 16 textures, and a card may need one of them for itself. */
export const TEXTURES = 15;

/**
 * Looks out from now on for shaders that are made in the middle of painting: the page stands still for each of them. `lateShaders` tells what they are called, since it was asked last.
 * Those of a bridge that comes near do not count, because they are asked for before it is shown (src/render/stages.ts).
 */
export const watchShaders = (page) => page.evaluate(`(${watch})(window.pch.renderer.gl)`);
function watch(gl) {
  const own = gl.render;
  window.lateShaders = [];
  gl.render = (...what) => {
    const known = new Set(gl.info.programs);
    own.apply(gl, what);
    window.lateShaders.push(...gl.info.programs.filter((p) => !known.has(p)).map(({ name, type }) => name || type));
  };
}
/** The same for a game that has not begun so far: hand this to open() as `before`. */
export const watchStart = (page) => page.addInitScript(`Object.defineProperty(window, 'pch', { configurable: true, set(game) {
  Object.defineProperty(window, 'pch', { value: game });
  (${watch})(game.renderer.gl);
} })`);
export const lateShaders = (page) => page.evaluate(() => window.lateShaders.splice(0));

/**
 * Hand this to open() as `before`: the browser makes shaders beside the page and tells when each is ready, as Chrome does where there is a graphics card. Without one it has all of them ready at
 * once and does not know the question. Here it answers yes a moment after a shader was asked for.
 */
export const makeBeside = (page) => page.addInitScript(() => {
  const [READY, MOMENT] = [0x91b1, 300];
  const asked = new WeakMap();
  const proto = WebGL2RenderingContext.prototype;
  const { getExtension, linkProgram, getProgramParameter } = proto;
  proto.getExtension = function (name) { return name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: READY } : getExtension.call(this, name); };
  proto.linkProgram = function (program) {
    asked.set(program, performance.now());
    return linkProgram.call(this, program);
  };
  proto.getProgramParameter = function (program, what) { return what === READY ? performance.now() - asked.get(program) > MOMENT : getProgramParameter.call(this, program, what); };
});
