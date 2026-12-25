// Pretends that gamepads and steering wheels are plugged in. There are none on the computer that runs the tests, and browsers have no way to
// simulate one, so the page gets a stand-in for navigator.getGamepads() that a test can change at any time.
//
//   await pads(page);                          before or after the page has loaded
//   await plug(page, 0, XBOX);                 plug one in
//   await move(page, 0, { b7: 1, a0: -0.5 });  the right trigger all the way down, the left stick half way to the left
//   await unplug(page, 0);
//
// Browsers count the axes of a wheel differently on Windows and on Linux, and the game goes by the name of the browser. The test browser usually runs
// on Linux. A test that wants Windows says pads(page, 'windows') before the page loads, or 'safari' for the browser of a Mac.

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
/** A Logitech G920 on Linux: gas a1, brake a2, direction pad a4 and a5. The gas pedal of the one that somebody has measured lies on its stop at -0.45. */
export const G920 = { id: 'Logitech G920 Driving Force Racing Wheel for Xbox One (Vendor: 046d Product: c262)', axes: [0, 1, 1, 1, 0, 0], buttons: 18, asleep: true };
/** A small wheel that browsers take for a gamepad. */
export const LIKE_A_GAMEPAD = { ...XBOX, id: 'Small Wheel (STANDARD GAMEPAD Vendor: 2222 Product: 3333)' };
/** A wheel that nobody knows. Its gas pedal is a1, its brake a2; both rest at -1. */
export const UNKNOWN_WHEEL = { id: 'Speedster Racing Wheel (Vendor: 1111 Product: 2222)', axes: [0, -1, -1], buttons: 12, asleep: true };
/** A gamepad that the browser does not know. Its direction pad is a9. */
export const UNKNOWN_PAD = { id: 'USB Gamepad (Vendor: 0079 Product: 0006)', axes: [0.004, 0.004, 0.004, 0, 0, 0.004, 0, 0, 0, 1.2857142686843872], buttons: 12 };
/** What lies beside the keyboard of somebody who also flies: a stick with a throttle that rests at the end of its way, on the axis that is the right stick of a gamepad. */
export const FLIGHT_STICK = { id: 'Flight Stick (Vendor: 1111 Product: 5555)', axes: [0.004, 0.004, 0.004, 1, 0.004, 0.004], buttons: 14 };
/** This wheel is known, but has nothing for the map, help and the menu. Gas a2, brake a5, direction pad b4 to b7, paddles b13 and b12. */
export const MOZA = { id: 'MOZA R5 Base (Vendor: 346e Product: 0004)', axes: [0, -1, -1, 0, 0, -1, -1], buttons: 32, asleep: true };
/** Of these the game knows the name and what has to be done first: a Logitech wheel without its maker's software, and a Thrustmaster without its driver. */
export const WITHOUT_G_HUB = { id: 'Driving Force (Vendor: 046d Product: c294)', axes: [0.004, 0.004, 0, 0, 0, 0, 0, 0, 0, 1.2857142686843872], buttons: 12 };
export const WITHOUT_DRIVER = { id: 'Thrustmaster FFB Wheel (Vendor: 044f Product: b65d)', axes: [0.004, 0, 0], buttons: 13 };

function install() {
  if (window.fakePads) return;
  window.fakePads = [null, null, null, null];
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [...window.fakePads] });
}
/** What browsers call themselves on other computers. */
const NAMES = {
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
};
const pretend = (name) => Object.defineProperty(navigator, 'userAgent', { configurable: true, value: name });

export async function pads(page, system = '') {
  if (system) await page.addInitScript(pretend, NAMES[system]);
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
