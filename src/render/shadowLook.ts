/**
 * How shaders of the game look into a shadow picture (`sampler2DShadow`), where they are not simply one of the materials of three.js.
 *
 * Not with textureLod(): on Windows browsers hand shaders on to Direct3D, and there it becomes a command that needs to know the next pixel. Shaders for corners have no next pixel, so they cannot be
 * made at all, and the graphics process ends when it paints with one. In a loop Direct3D writes out every round of it, which takes many seconds. With textureGrad() and a step of zero it becomes the
 * right command (SampleCmpLevelZero). Both do the same everywhere else. tests/unit/shadowLook.test.ts keeps watch over that.
 */
export const shadowLook = (map: string, at: string): string => `textureGrad(${map}, ${at}, vec2(0.0), vec2(0.0))`;
