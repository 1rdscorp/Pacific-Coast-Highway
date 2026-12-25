// Pretends that gamepads and steering wheels are plugged in. There are none on the computer that runs the tests, and browsers have no way to
// simulate one, so the page gets a stand-in for navigator.getGamepads() that a test can change at any time.
//
//   await pads(page);                          before or after the page has loaded
//   await plug(page, 0, XBOX);                 plug one in
//   await move(page, 0, { b7: 1, a0: -0.5 });  the right trigger all the way down, the left stick half way to the left
//   await unplug(page, 0);
//
// Browsers count the axes of a wheel differently on Windows and on Linux, and the game goes by the name of the browser. The test browser usually runs
// on Linux. A test that wants Windows says pads(page, 'windows') before the page loads.

const stick = { axes: [0, 0, 0, 0], buttons: 17 };
export const XBOX = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', ...stick };
export const DUALSENSE = { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', mapping: 'standard', ...stick, buttons: 18 };
/**
 * A Logitech G29 as Chrome shows it on Linux: steering a0 (-1 to 1 for 900 degrees), clutch a1, gas a2, brake a3, direction pad a4 and a5. Its pedals rest at 1 and go to -1.
 * It says 0 everywhere until something on it is moved for the first time. Buttons: b0 cross, b1 square, b2 circle, b3 triangle, b4 right paddle, b5 left paddle, b6 R2, b7 L2,
 * b8 share, b9 options, b10 R3, b11 L3.
 */
export const G29 = { id: 'Logitech G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)', axes: [0, 1, 1, 1, 0, 0], buttons: 25, asleep: true };
/** The same on Windows: gas a2, brake a5, clutch a1, and the direction pad a9, which reads 1.2857 while nobody touches it, and -1, -0.4286, 0.1429 and 0.7143 for up, right, down and left. */
export const G29_WINDOWS = { ...G29, id: 'G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)', axes: [0, 1, 1, 0, 0, 1, 0, 0, 0, 1.2857142686843872] };
/** A wheel that nobody knows. Its gas pedal is a1, its brake a2; both rest at -1. */
export const UNKNOWN_WHEEL = { id: 'Speedster Racing Wheel (Vendor: 1111 Product: 2222)', axes: [0, -1, -1], buttons: 12, asleep: true };

function install() {
  if (window.fakePads) return;
  window.fakePads = [null, null, null, null];
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [...window.fakePads] });
}
const pretendWindows = () => Object.defineProperty(navigator, 'userAgent', { configurable: true, value: navigator.userAgent.replace(/\([^)]*\)/, '(Windows NT 10.0; Win64; x64)') });

export async function pads(page, system = '') {
  if (system === 'windows') await page.addInitScript(pretendWindows);
  await page.addInitScript(install);
  await page.evaluate(install);
}

export async function plug(page, index, { id, mapping = '', axes, buttons, asleep = false }) {
  await page.evaluate(([index, id, mapping, axes, count, asleep]) => {
    const pad = {
      id, index, mapping, connected: true, timestamp: performance.now(), axes: asleep ? axes.map(() => 0) : [...axes], rests: asleep ? axes : null,
      buttons: Array.from({ length: count }, () => ({ pressed: false, touched: false, value: 0 })),
      shaken: [], vibrationActuator: { effects: ['dual-rumble'], playEffect(type, how) { pad.shaken.push({ type, ...how }); return Promise.resolve('complete'); }, reset() { pad.shaken.push(null); return Promise.resolve('complete'); } },
    };
    window.fakePads[index] = pad;
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
  }, [index, id, mapping, axes, buttons, asleep]);
}

/** In the page: sets axes ("a0": -1 to 1, or whatever a direction pad reads) and buttons ("b7": 0 to 1). The others stay as they are. */
export function set(index, parts) {
  const pad = window.fakePads[index];
  pad.timestamp = performance.now();
  if (pad.rests) { // its first word: now it tells where everything is
    pad.axes.splice(0, Infinity, ...pad.rests);
    pad.rests = null;
  }
  for (const [name, value] of Object.entries(parts)) {
    const k = Number(name.slice(1));
    if (name[0] === 'a') pad.axes[k] = value;
    else pad.buttons[k] = { value, touched: value > 0, pressed: value > 0.5 };
  }
}
export const move = (page, index, parts) => page.evaluate(`(${set})(${index}, ${JSON.stringify(parts)})`);

export async function unplug(page, index) {
  await page.evaluate((index) => {
    const pad = window.fakePads[index];
    window.fakePads[index] = null;
    window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: { ...pad, connected: false } }));
  }, index);
}
