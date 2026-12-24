/**
 * A first guess at the right picture quality, from the name of the graphics card. It only matters until the
 * player has chosen: their choice is remembered.
 */
import type { QualityName } from '../config/graphics';

/** Cards that are fast enough for High at 1080p, and ones that are not meant for games at all. */
const STRONG = /\bRTX\b|GTX (1080|16[67]0)|\bRX ?((5[67]|6[6-9]|7[6-9])\d{2}|90[67]0)|Arc.*\b[AB][57]\d0\b|Apple M\d+ (Pro|Max|Ultra)/i;
const MODEST = /Intel|Iris|UHD|Radeon(\(TM\)|™)? (Graphics|Vega)|Vega \d+ |Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Basic Render/i;

export function qualityFor(card: string): QualityName {
  if (STRONG.test(card)) return 'high';
  return MODEST.test(card) ? 'low' : 'medium';
}

export function suggestQuality(): QualityName {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) return 'low';
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const card = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return qualityFor(card);
}
