/**
 * What browsers say about the make of a gamepad or wheel. Each of them writes it its own way:
 *   Chrome, Edge   "G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)", "Xbox 360 Controller (XInput STANDARD GAMEPAD)"
 *   Firefox        "046d-c24f-G29 Driving Force Racing Wheel", and "xinput" for everything that Windows calls an Xbox gamepad
 *   Safari         "46d-c24f-G29 Driving Force Racing Wheel" without leading zeros, "Xbox Wireless Controller Extended Gamepad"
 */

/** Maker and model, "046d-c24f", or null if the browser does not tell. */
export function makeOf(id: string): string | null {
  const m = /Vendor:\s*([0-9a-f]{1,4})\s+Product:\s*([0-9a-f]{1,4})/i.exec(id) ?? /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(id);
  return m ? `${m[1]!.padStart(4, '0')}-${m[2]!.padStart(4, '0')}`.toLowerCase() : null;
}

/** The name alone, for things that this game does not know. */
export function nameOf(id: string): string {
  const name = id.replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '').replace(/\((?:[^()]*(?:STANDARD|Vendor:)[^()]*)\)/g, '').replace(/ Extended Gamepad$/, '');
  return name.replace(/\s+/g, ' ').trim() || 'Unknown controller';
}

/** It calls itself a steering wheel or a set of pedals. "MOZA R5 Base" is one as well. */
export const soundsLikeWheel = (id: string): boolean => /\b(wheel|wheelbase|racing|pedals?|driving force)\b|\bR\d{1,2}\b.*\bbase\b/i.test(id);
export const soundsLikePedals = (id: string): boolean => /\bpedals?\b/i.test(id) && !/\bwheel/i.test(id);

/**
 * How this browser numbers the axes of a wheel. 'usage': by what the axis is, with gaps, as Chrome and Edge on Windows and macOS and Firefox on
 * Windows do. 'linux': the same order without gaps, and the direction pad as two axes at the end. 'other': in the order in which the wheel
 * itself lists them, which nobody has written down.
 */
export function numbering(browser: string): 'usage' | 'linux' | 'other' {
  if (/Linux|X11|CrOS/.test(browser) && !/Android/.test(browser)) return 'linux';
  const chrome = /Chrome\//.test(browser);
  return chrome || (/Firefox\//.test(browser) && /Windows/.test(browser)) ? 'usage' : 'other';
}
