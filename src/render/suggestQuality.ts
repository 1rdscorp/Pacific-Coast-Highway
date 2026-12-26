/**
 * A first guess at the right picture quality, from the name of the graphics card. It only matters until the
 * player has chosen: their choice is remembered.
 *
 * High is made for a GeForce RTX 4070 SUPER at 1920 x 1080. It is suggested to cards that are clearly more than half as fast as that, because the game can
 * draw a smaller picture for them (FramePacer.ts). Medium is for the cards of ordinary gaming laptops, and for all that nobody knows.
 */
import type { QualityName } from '../config/graphics';

const STRONG = /RTX (2080|[34]0[789]0|[34]060 Ti|[5-9]0[6-9]0)|\bRX ?(6[7-9]\d0|7[7-9]\d0|90[67]0)|Arc.*\bB(5[89]|[67]\d)0\b|Apple M(([3-9]|\d\d) Max|\d+ Ultra)/i;
/** In a laptop these are as fast as the next smaller ones elsewhere. */
const HELD_BACK = /RTX \d0[5-7]0 Laptop/i;
/** What AMD writes between its name and the number. */
const AMD = String.raw`Radeon( ?\(TM\)|™)?`;
/** Graphics inside a processor, or no card at all. */
const INSIDE = new RegExp(String.raw`Intel|Iris|UHD|${AMD} ((R\d )?Graphics|\d{3}M\b)|Vega (\d|1\d|20)\b|Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Basic Render`, 'i');
/** The maker of most of these also makes cards for games. */
const FOR_GAMES = /Arc.*\b[AB][57]\d0\b/i;
/** Small cards and old ones, none much faster than a GTX 1650. A bare number behind GeForce or Radeon, as in 940MX and 530, means a small card for laptops. The last line has cards for work. */
const SMALL = new RegExp([
  String.raw`GeForce (MX|GT |\d)|GTX ([4-8]\d0|9([56][05]|70M)|10[35]0|1650)`,
  String.raw`${AMD} (HD |R[57] |R9 M|(Pro )?\d{3}X?\b)|\bRX ?(4[67]0|5[456]0X?|640|6[45]00)\b`,
  String.raw`Quadro (K\d|M[1-4]?\d00M?\b|P([4-6][02]0|1000|2000)\b)|NVS \d|\bT\d{3,4}\b|FirePro|\bWX [2-4]\d\d0`,
].join('|'), 'i');

export function qualityFor(card: string): QualityName {
  if (STRONG.test(card) && !HELD_BACK.test(card)) return 'high';
  return SMALL.test(card) || (INSIDE.test(card) && !FOR_GAMES.test(card)) ? 'low' : 'medium';
}

export function suggestQuality(): QualityName {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) return 'low';
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const card = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return qualityFor(card);
}
