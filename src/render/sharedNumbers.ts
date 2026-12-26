/**
 * Numbers that nearly every shader reads: haze, fog and rain in the air, how wet things are, and the lamps that light the world. They lie in one block on the graphics card, a uniform buffer,
 * which is filled once per frame. As uniforms like any others three.js would hand them to a shader again with every material that it puts on: 190 lists with 120 kilobytes in each frame on Low,
 * more than anything else that the script does for a picture.
 *
 * It is the only such block in the game, so no shader has to be told where to find it: all of them look in the first place by themselves. Code that reads one of the lists begins with
 * SHARED_GLSL, and nobody names them among the uniforms of a material.
 */

/**
 * The lists, and how many rows of four numbers each has. What the numbers mean is told where they are filled: haze.ts, overhead.ts and wet.ts in world/atmosphere, lampShader.ts in world/light,
 * landNumbers.ts in world/terrain, wind.ts and giveWay.ts in world/plants.
 */
const ROWS = { hazeValues: 15, overheadFrame: 1, wetNow: 1, lampValues: 66, landValues: 11, windNow: 2, vehicleOutline: 11 };
type List = keyof typeof ROWS;
const LISTS = Object.entries(ROWS) as [List, number][];

const all = new Float32Array(4 * LISTS.reduce((sum, [, rows]) => sum + rows, 0));

/** Write into them at any time: the next frame has it. */
export const sharedNumbers = (() => {
  let from = 0;
  return Object.fromEntries(LISTS.map(([name, rows]) => [name, all.subarray(from, (from += 4 * rows))])) as Record<List, Float32Array>;
})();

export const SHARED_GLSL = /* glsl */ `
#ifndef SHARED_NUMBERS
#define SHARED_NUMBERS
layout(std140) uniform SharedNumbers {
${LISTS.map(([name, rows]) => `  highp vec4 ${name}${rows > 1 ? `[${rows}]` : ''};`).join('\n')}
};
#endif`;

export class SharedBlock {
  constructor(private readonly card: WebGL2RenderingContext) {
    this.restart();
  }

  /** Makes room for the numbers. Call it again when the graphics card has been lost and is back: it has forgotten everything. */
  restart(): void {
    const { card } = this;
    card.bindBufferBase(card.UNIFORM_BUFFER, 0, card.createBuffer());
    card.bufferData(card.UNIFORM_BUFFER, all, card.DYNAMIC_DRAW);
  }

  /** Call once per frame, before anything is painted. */
  send(): void {
    const { card } = this;
    card.bufferSubData(card.UNIFORM_BUFFER, 0, all);
  }
}
