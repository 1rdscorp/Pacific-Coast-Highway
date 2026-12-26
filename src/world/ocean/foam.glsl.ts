/** Shader code for foam that lies on the water: how much of it there is, the picture that remembers it (FoamMemory.ts), and the lace that it dissolves into. */
export const FOAM_GLSL = /* glsl */ `
uniform sampler2D foamScan;   // three scans of real foam, spread evenly between 0 and 1
uniform sampler2D foamMemory; // share of the water under foam, bubbles in the water, and how far the lace has been carried along, metres
uniform vec4 foamSpan;        // middle of that picture in local metres, one over its width, 1 while there is one

/** What the picture remembers of a place, or \`else_\` outside of it. \`grain\` is the size of the pixel on the water, metres. */
vec4 remembered(vec2 p, vec4 else_, float grain) {
  vec2 off = abs(p - foamSpan.xy) * foamSpan.z;
  float inside = foamSpan.w * (1.0 - smoothstep(0.4, 0.49, max(off.x, off.y)));
  if (inside <= 0.0) return else_;
  float size = float(textureSize(foamMemory, 0).x);
  return mix(else_, textureLod(foamMemory, p * foamSpan.z, log2(max(grain * foamSpan.z * size, 1.0))), inside);
}

/**
 * One of the scans at a place on the water, turned and repeating as onPattern() has it. \`dx\` and \`dy\` are the steps to the next pixels, metres, and
 * \`grain\` the size of the pixel: Low goes by that alone, which is quicker.
 */
vec3 scanAt(vec2 p, vec2 turn, vec2 dx, vec2 dy, float grain) {
  #ifdef SEA_SIMPLE
    return textureLod(foamScan, onPattern(p, turn), max(0.0, log2(max(length(turn) * grain, 1.0)) - 0.6)).rgb; // 512 pixels of it for 1024 m / length(turn)
  #else
    return textureGrad(foamScan, onPattern(p, turn), onPattern(dx, turn), onPattern(dy, turn)).rgb;
  #endif
}

/** The pattern of the lace at a place on the water: 0 to 1, spread evenly. Large holes, with a finer lace between them that one sees from nearby. */
float lacePattern(vec2 p, vec2 dx, vec2 dy, float grain) {
  vec3 broad = scanAt(p, vec2(38.0, 13.0), dx, dy, grain);
  #ifdef SEA_SIMPLE
    float fine = broad.r;
  #else
    float fine = scanAt(p, vec2(-101.0, 88.0), dx, dy, grain).r;
  #endif
  return clamp(0.5 + (0.62 * broad.g + 0.38 * fine - 0.5) * 1.35, 0.0, 1.0); // the sum of two is gathered round the middle
}

/** Lumps of boiling water, 0 to 1. */
float lumpy(vec2 p, vec2 dx, vec2 dy, float grain) { return scanAt(p, vec2(77.0, 41.0), dx, dy, grain).b; }

/** How much of a pixel foam covers. \`grain\` is the size of the pixel on the water, metres: from afar the holes of the lace melt into an even tint. */
float laced(float amount, float pattern, float grain) {
  float edge = mix(0.1, 0.75, smoothstep(0.15, 2.2, grain));
  return smoothstep(1.0 - amount - edge, 1.0 - amount + edge, pattern) * min(1.0, 6.0 * amount);
}`;
