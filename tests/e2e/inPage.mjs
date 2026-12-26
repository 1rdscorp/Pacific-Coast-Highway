// What many tests do in the page. open() of harness.mjs puts these functions into every page, and there they are called `inPage`:
//   await inPage.arrive();                  waits until the vehicle stands on the road and all around it is there
//   await inPage.arrive({ aim });           the same for a camera that the test leads itself: `aim` points it before every frame
//   await inPage.unpainted(async () => {})  does something while nothing is painted
//   inPage.pixels();                        the picture that was painted last
//   inPage.programs();                      all shader programs, and how many textures each of them reads

/** This goes to the browser as text, so it can use nothing from outside. It looks for the game when it is asked for something, and not before. */
export function inPage() {
  /** So many frames in a row have to be calm, and longer than this no place takes, minutes. */
  const [CALM, LONG] = [25, 7];
  const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

  /** Painting is slow without a graphics card. Afterwards the game paints as it did before. */
  const unpainted = async (work) => {
    const { renderer } = window.pch;
    const own = Object.hasOwn(renderer, 'render') ? renderer.render : null;
    renderer.render = () => {};
    try { return await work(); } finally {
      if (own) renderer.render = own;
      else delete renderer.render;
    }
  };

  /** Runs frames until the land is there, with everything that stands on it, and nothing covers the view. `all` waits for what is far away as well. */
  const arrive = ({ aim = null, all = false } = {}) => unpainted(async () => {
    const g = window.pch;
    const since = performance.now();
    for (let calm = 0; calm < CALM;) {
      if (performance.now() - since > LONG * 60000) throw new Error(`The land has not arrived after ${LONG} minutes. This computer may be busy with something else.`);
      aim?.();
      g.frame(1 / 60);
      const { x, z } = g.camera.position;
      const here = aim || g.state === 'driving';
      const land = g.world.isReady(g.origin.toMapX(x), g.origin.toMapZ(z)) && (all ? g.world.finished : g.world.built && !g.world.settling);
      calm = here && land && !g.ui.blocking ? calm + 1 : 0;
      await wait(3);
    }
  });

  /** Red, green, blue and alpha of every pixel, the lowest row first. The browser forgets the picture when it has shown it: ask in the same breath in which it was painted. */
  const pixels = () => {
    const card = window.pch.renderer.gl.getContext();
    const [width, height] = [card.drawingBufferWidth, card.drawingBufferHeight];
    const px = new Uint8Array(width * height * 4);
    card.readPixels(0, 0, width, height, card.RGBA, card.UNSIGNED_BYTE, px);
    return px;
  };

  /** `key` tells what a program was made for. */
  const programs = () => {
    const { gl } = window.pch.renderer;
    const card = gl.getContext();
    const SAMPLERS = new Set([
      card.SAMPLER_2D, card.SAMPLER_3D, card.SAMPLER_CUBE, card.SAMPLER_2D_SHADOW, card.SAMPLER_2D_ARRAY, card.SAMPLER_2D_ARRAY_SHADOW, card.SAMPLER_CUBE_SHADOW, card.INT_SAMPLER_2D,
      card.UNSIGNED_INT_SAMPLER_2D, card.UNSIGNED_INT_SAMPLER_2D_ARRAY,
    ]);
    return gl.info.programs.map(({ name, type, program, id, cacheKey: key }) => {
      let textures = 0;
      for (let k = card.getProgramParameter(program, card.ACTIVE_UNIFORMS) - 1; k >= 0; k--) {
        const uniform = card.getActiveUniform(program, k);
        if (SAMPLERS.has(uniform.type)) textures += uniform.size;
      }
      return { id, name: name || type, key, textures };
    });
  };

  window.inPage = { wait, unpainted, arrive, pixels, programs };
}
