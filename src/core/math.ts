export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent smoothing factor: fraction to move this frame for a given half-life. */
export const damp = (halfLife: number, dt: number): number => 1 - Math.pow(0.5, dt / Math.max(halfLife, 1e-6));
export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
export const MPS_TO_MPH = 2.2369362920544;
export const M_TO_FT = 3.280839895;
export const METRES_PER_MILE = 1609.344;

/** The same as Math.hypot(a, b) to the last bit, where that is asked thousands of times in a frame: browsers make an object for each number that goes in or comes out there, and take longer. */
export function hypot(a: number, b: number): number {
  const most = Math.max(Math.abs(a), Math.abs(b));
  if (!most) return 0;
  const p = a / most, q = b / most;
  return Math.sqrt(p * p + q * q) * most;
}

/** Small, fast, repeatable random numbers (Mulberry32 by Tommy Ettinger, public domain). For those that belong to a place or a thing see dice.ts. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
