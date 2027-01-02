// Works the menus, the choice of a vehicle, the time of day, the weather, the map and the pause screen with real keys and clicks, and checks what the
// game was told. Then lets the dashboards of the car and the truck follow made-up readings.
//   node tests/e2e/interface.mjs [folder for pictures]
import { mkdirSync } from 'node:fs';
import { move, pads, plug, unplug, XBOX } from './fakePads.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, { query: 'manual&quality=low', ui: true });

const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
const picture = async (name) => {
  if (!pictures) return;
  await page.evaluate(() => { const { renderer, scene, camera } = window.pch; renderer.render(scene, camera); });
  await page.screenshot({ path: `${pictures}/${name}.png` });
};
/** Runs frames without drawing them, which is slow without a graphics card. */
const frames = (count = 1) => page.evaluate(async (n) => {
  const g = window.pch;
  g.renderer.render = () => {};
  for (let k = 0; k < n; k++) { g.frame(0.11); await new Promise((r) => setTimeout(r)); }
  delete g.renderer.render;
}, count);
/** Runs frames until the land has arrived and the fog lifts. The last one is drawn: the console tells if something is wrong with that. */
const clear = () => page.evaluate(async () => {
  const g = window.pch;
  g.renderer.render = () => {};
  for (let t = performance.now(); g.ui.fog.up; await new Promise((r) => setTimeout(r, 15))) {
    if (performance.now() - t > 180000) throw new Error('The land has not arrived after three minutes. This computer may be busy with something else.');
    g.frame(0.11);
  }
  delete g.renderer.render;
  g.frame(0.11);
});
/** In the page: a colour as red, green and blue from 0 to 255, however the browser writes it. */
const readColours = () => {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  window.rgb = (colour) => { pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3); };
};
await page.addInitScript(readColours); // for when the page is loaded again
await page.evaluate(readColours);
/** What the interface asked the game to do since the last call. */
const orders = () => page.evaluate(() => window.orders.splice(0));
const now = () => page.evaluate(() => {
  const { ui, state } = window.pch;
  const a = document.activeElement;
  const focus = `${a.tagName}${a.type === 'radio' ? `:${a.value}` : ''} ${(a.textContent || '').slice(0, 24)}`.trim();
  return { screen: ui.screen, panel: ui.panel, blocking: ui.blocking, fog: ui.fog.up, state, focus, s: Math.round(window.pch.where().s) };
});
const landmark = (id) => page.evaluate((q) => window.pch.landmarks.find((l) => l.id === q), id);
/** Whatever sticks out of the window or lies on something else. `names` are selectors. */
const crowded = (...names) => page.evaluate((names) => {
  const boxes = names.flatMap((q) => [...document.querySelectorAll(q)]).filter((n) => n.checkVisibility({ visibilityProperty: true }))
    .map((n) => ({ what: n.className || n.title || n.textContent, r: n.getBoundingClientRect() }));
  const apart = (p, q) => p.right <= q.left + 0.5 || q.right <= p.left + 0.5 || p.bottom <= q.top + 0.5 || q.bottom <= p.top + 0.5;
  return [
    ...boxes.filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map((b) => `${b.what} outside`),
    ...boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => !apart(a.r, b.r)).map((b) => `${a.what} on ${b.what}`)),
  ];
}, names);
/** Text that is wider than its box by more than anybody could see. */
const cutOff = (where) => page.evaluate((where) => {
  const written = [...document.querySelectorAll(`${where} :is(b, span, dt, dd, p, li, label, button)`)].filter((n) => n.checkVisibility() && !n.closest('.visually-hidden'));
  return written.filter((n) => n.scrollWidth > n.clientWidth * 1.03 + 1 && getComputedStyle(n).display !== 'inline').map((n) => n.textContent);
}, where);
/** How many of the sample plates in the help can be seen, and what of them lies beyond their edge: nobody sees that, because a plate has the same size whatever is on it. */
const samplePlates = () => page.evaluate(() => {
  const plates = [...document.querySelectorAll('.help :is(.dials, .truck, .offroad)')].filter((n) => n.checkVisibility({ visibilityProperty: true }));
  const beyond = plates.flatMap((plate) => {
    const edge = plate.getBoundingClientRect();
    return [...plate.querySelectorAll('*')].map((n) => ({ what: `${n.tagName} ${n.textContent}`, r: n.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.bottom > edge.bottom + 0.5 || r.top < edge.top - 0.5 || r.right > edge.right + 0.5 || r.left < edge.left - 0.5))
      .map(({ what, r }) => `${plate.className}: ${what}, down to ${(r.bottom - edge.bottom).toFixed(1)} px below the edge`);
  });
  return { plates: plates.length, beyond };
});
/** The sizes of window that the interface was drawn for. */
const WINDOWS = [[1920, 1080], [1024, 640], [480, 800], [1280, 720]];
/** Some people make the text of their browser larger, up to twice as large. */
const LARGE = [[1280, 720, 24], [1280, 720, 32], [1024, 768, 32], [390, 844, 32]];
const largeText = (size) => (size === 16 ? '' : ` with text of ${(size / 16) * 100} percent`);
const devtools = await page.context().newCDPSession(page); // stays open, because the browser forgets the size when it is closed
const textSize = async (size) => {
  await devtools.send('Page.setFontSizes', { fontSizes: { standard: size, fixed: Math.round(size * 0.8) } });
  await page.waitForTimeout(100);
  const is = await page.evaluate(() => {
    const word = document.body.appendChild(document.createElement('i'));
    word.style.fontSize = 'medium'; // whatever the browser is set to
    const { fontSize } = getComputedStyle(word);
    word.remove();
    return fontSize;
  });
  if (is !== `${size}px`) check(`the text of the browser is ${size} pixels large`, false, is);
};
/** The list of keys on the menu shows as many as there is room for: how many of how many, what for, those of which one sees only a part, and whether what is below it still lies on the plate. */
const keysShown = () => page.evaluate(() => {
  const list = document.querySelector('.setup .keys');
  const box = list.getBoundingClientRect();
  const rows = [...list.children].map((row) => row.getBoundingClientRect());
  const seen = rows.filter((r) => r.left < box.right - 1 && r.top < box.bottom - 1);
  const plate = list.parentElement;
  const over = plate.lastElementChild.getBoundingClientRect().bottom > plate.getBoundingClientRect().bottom + 1;
  const names = [...list.children].filter((_, k) => seen.includes(rows[k])).map((row) => row.firstElementChild.textContent.replace(/,.*/, ''));
  return { seen: seen.length, all: rows.length, names, cut: seen.filter((r) => r.bottom > box.bottom + 1 || r.right > box.right + 1).length, over };
});
/** By how many pixels the menu is higher and wider than the window. */
const tooLarge = () => page.evaluate(() => { const { root } = window.pch.ui.built.start; return [root.scrollHeight - root.clientHeight, root.scrollWidth - root.clientWidth]; });
/** What a browser leaves of the screens of usual laptops. */
const LAPTOPS = [[1280, 650], [1366, 650], [1536, 730], [1440, 789], [1536, 864]];
/** The whole of a screen of 2560 by 1440 where Windows makes everything larger, by 150 and by 125 percent, and what a browser leaves of the most usual screen, with and without its bars. */
const DESKS = [[1707, 960], [2048, 1152], [1920, 950], [1920, 1040]];
/** More of them for the menu. 1366 by 590 is what a page inside another one leaves on a laptop. */
const MENU_WINDOWS = [...WINDOWS, ...LAPTOPS, ...DESKS, [1366, 590], [2560, 1440], [700, 420], [1280, 720, 24]];
/** The keys that nobody can do without. All of them have to be there on every laptop, and the others as soon as there is room. On a trail the switches of a 4x4 come first. */
const needed = (vehicle, height) => (vehicle === 'trail' ? ['Accelerate', 'Brake', 'Steer', 'Reverse', 'Drive: 2H', 'Lockers', 'Hill descent control', ...(height >= 720 ? ['Tire pressure', 'Winch'] : []),
  ...(height >= 900 ? ['Back on the trail'] : [])]
  : ['Accelerate', 'Brake', 'Steer', 'Reverse', ...(vehicle === 'truck' ? ['Engine brake'] : vehicle === '4x4' ? ['Drive: 2H'] : []), 'Change view', 'Back on the road', 'Auto-drive',
    ...(height >= 720 ? ['Turn signals'] : []), ...(height >= 900 ? ['Horn'] : [])]);
/**
 * Checks the start screen or the pause menu in each of them. A narrow one shows a single column, which scrolls. A very low one and one with large text may
 * scroll as well, but the plates on the right are never longer than the sign on the left, the way to drive stays in sight, and nothing lies above the
 * upper end, where nobody can scroll to.
 */
const menuFits = async (what, name, vehicle) => {
  for (const [width, height, text = 16] of MENU_WINDOWS) {
    await page.setViewportSize({ width, height });
    await textSize(text);
    await frames(1);
    await picture(`${name}-${width}-${height}-${text}`);
    const [narrow, low] = [width <= 680, height < 500 || text > 16];
    const [scrolls, slides] = await tooLarge();
    const ends = await page.evaluate(() => ['.journey', '.setup', '.go .button'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().bottom)));
    const seen = {
      scrolls, slides, crowded: await crowded('.journey', '.conditions', '.setup', '.start footer'), cutOff: await cutOff('.start'), keys: await keysShown(),
      longer: ends[1] - ends[0], drive: ends[2] > 0 && ends[2] <= height,
      above: await page.evaluate(() => { const start = document.querySelector('.start'); return Math.max(0, ...['.journey', '.beside'].map((q) => Math.round(-start.scrollTop - document.querySelector(q).getBoundingClientRect().top))); }),
    };
    const { keys } = seen;
    const lacks = height < 650 || text > 16 ? [] : needed(vehicle, height).filter((key) => !keys.names.includes(key));
    const wholeKeys = keys.cut === 0 && !keys.over && lacks.length === 0 && (narrow ? keys.seen === keys.all : keys.seen >= (low ? 3 : 7));
    const fits = narrow ? scrolls > 0 : low ? seen.longer === 0 && seen.drive : scrolls === 0 && seen.crowded.length === 0;
    check(`${what} fits a window of ${width} by ${height}${largeText(text)}${narrow ? ', where it scrolls' : low ? ', where it may scroll' : ''}`, fits && slides === 0 && wholeKeys && seen.cutOff.length === 0 && seen.above === 0, { ...seen, lacks });
  }
  await textSize(16);
  await page.setViewportSize({ width: 1280, height: 720 });
};
/** The same with a gamepad in hand, whose buttons have names for screen readers that nobody sees: the menu cannot be slid to the side. */
const staysWithPad = async (what) => {
  await pads(page);
  await plug(page, 0, XBOX);
  await frames(1);
  for (const b13 of [1, 0]) { await move(page, 0, { b13 }); await frames(1); }
  const seen = [];
  for (const [width, height] of [[1366, 768], [1280, 580], [960, 540]]) {
    await page.setViewportSize({ width, height });
    await frames(1);
    seen.push([width, height, (await tooLarge())[1]]);
  }
  const using = await page.evaluate(() => window.pch.input.using);
  await page.setViewportSize({ width: 1280, height: 720 });
  await unplug(page, 0);
  await frames(1);
  check(`${what} cannot be slid to the side with a gamepad in hand`, using === 'pad' && seen.every(([, , slides]) => slides === 0), { using, seen });
};
await page.evaluate(() => {
  window.orders = [];
  const { callbacks } = window.pch.ui;
  for (const name of ['start', 'resume', 'jump', 'setQuality', 'setVehicle', 'setTime', 'setPace', 'setWeather', 'setTraffic']) {
    const real = callbacks[name];
    callbacks[name] = (...args) => { window.orders.push([name, ...args]); return real(...args); };
  }
});

// ---------------------------------------------------------------- start screen
const noted = [];
for (const [width, height] of [...WINDOWS, [700, 420]]) {
  await page.setViewportSize({ width, height });
  for (const text of ['Downloading the land ahead: 56%', 'The map is not downloading. Check your internet connection.']) {
    await page.evaluate((text) => { document.querySelector('.fog-note').textContent = text; }, text);
    const seen = await page.locator('.fog-note').evaluate((n) => n.checkVisibility());
    noted.push(...(await crowded('.fog-note', '.journey', '.setup')).filter((what) => what.includes('fog-note')).map((what) => [width, what]), ...(seen === width > 960 ? [] : [[width, seen]]));
  }
}
check('what the land is waiting for stands between the two signs, and nowhere if there is no room for it', noted.length === 0, noted);
await clear();
await picture('start');
let u = await now();
check('the Drive button has the focus', u.focus.startsWith('BUTTON Drive'), u.focus);
check('driving is off behind the start screen', u.blocking && u.screen === 'start');
check('the driving display is hidden behind it', await page.locator('.display').isHidden());
check('the map credit is on it', await page.getByRole('link', { name: 'OpenStreetMap contributors' }).first().isVisible());
await menuFits('the start screen', 'start', 'car');
/** The same with a 4x4, and with the trails in the mode that is called Off-Road. Afterward all is as it was. */
const menuFitsOffroad = async (what, name) => {
  const pick = (group, value) => page.evaluate(([group, value]) => document.querySelector(`input[name=${group}][value=${value}]`).click(), [group, value]);
  const [vehicle] = await page.evaluate(() => [document.querySelector('input[name=vehicle]:checked').value]);
  await pick('vehicle', 'open4x4');
  await menuFits(`${what} with a 4x4`, `${name}-4x4`, '4x4');
  await pick('mode', 'offroad');
  await menuFits(`${what} in Off-Road`, `${name}-offroad`, 'trail');
  const trails = await page.evaluate(() => [...document.querySelectorAll('.trails .task')].filter((n) => n.checkVisibility()).map((n) => [n.querySelector('b').textContent, n.querySelector('.difficulty').getAttribute('aria-label'), n.querySelector('.task-blurb').textContent.split(',')[0]].join()).join('|'));
  check(`${what} in Off-Road shows three trails and how difficult they are, with a sign and in words`, trails === 'Fog Meadow Trail,Easy,Easy|Steelhead Crossing Trail,Medium,Medium|Condor Ladder Trail,Difficult,Difficult', trails);
  const cards = await page.evaluate(() => [...document.querySelectorAll('.vehicles input')].filter((n) => n.parentElement.checkVisibility()).map((n) => n.value).join());
  check('and only the two 4x4s', cards === 'suv,open4x4', cards);
  await pick('mode', 'free');
  await pick('vehicle', vehicle);
  await page.waitForFunction(() => !document.querySelector('.vehicles .coming'));
  await orders();
};
await menuFitsOffroad('the start screen', 'start');
await staysWithPad('the start screen');
await page.locator('.go .button').first().focus();
await press('Escape');
check('Escape does nothing before the first drive', (await now()).screen === 'start');
await page.keyboard.down('KeyW');
await frames(2);
check('W gives no throttle behind the menu', await page.evaluate(() => window.pch.input.drive.throttle === 0));
await page.keyboard.up('KeyW');

// ---------------------------------------------------------------- time of day and weather
/** What the menu says about them, what it is really like outside, and what the browser remembers. */
const outside = () => page.evaluate(() => {
  const { conditions: c, vehicle, ui, world } = window.pch;
  const text = (q) => document.querySelector(q).textContent;
  const chosen = (name) => document.querySelector(`input[name=${name}]:checked`)?.value;
  return {
    says: `${text('.now b')}, ${text('.now span')}`, aloud: document.querySelector('.day input').getAttribute('aria-valuetext'), weather: chosen('weather'),
    pace: chosen('pace'), clock: c.clock, sight: Math.round(c.sight(60)), wet: c.wet, runs: c.pace, lamps: vehicle.outside.headlights,
    night: ui.host.classList.contains('night'), dark: world.ctx.atmosphere.night, kept: ['time', 'weather', 'pace'].map((name) => localStorage.getItem(`pch.${name}`)),
  };
});
const slider = page.getByRole('slider', { name: 'Time of day' });
let o = await outside();
check('the first visit begins at five in the afternoon, in clear weather and in real time', o.says === '5:00 PM, Afternoon, real time'
  && o.aloud === '5:00 PM, afternoon' && o.weather === 'clear' && o.pace === 'real' && Math.abs(o.clock - 17) < 0.01 && o.kept.join('') === '', o);
const read = await page.locator('.conditions').ariaSnapshot();
check('screen readers get a name for everything in it', read === `- region "Time, weather and traffic":
  - paragraph: 5:00 PM Afternoon, real time
  - group "Clock":
    - text: Clock
    - radio "The clock stands still"
    - radio "The clock runs in real time while you drive" [checked]
    - radio "While you drive, an hour goes by in two minutes"
  - slider "Time of day": "1020"
  - group "Weather":
    - text: Weather
    - radio "Clear" [checked]
    - text: Clear
    - radio "Fog"
    - text: Fog
    - radio "Rain"
    - text: Rain
  - group "Traffic":
    - text: Traffic
    - radio "No traffic" [checked]
    - text: No traffic
    - radio "Light"
    - text: Light
    - radio "Normal"
    - text: Normal
    - radio "Busy"
    - text: Busy
    - radio "Full"
    - text: Full`, read);
const tabs = [];
for (let k = 0; k < 10; k++) { await press('Tab'); tabs.push((await now()).focus.replace(/ .*/, '')); }
check('the Tab key goes from Drive to the map, the clock, the time, the weather, the traffic, and on to the controls, the sound and the picture',
  tabs.join() === 'BUTTON,INPUT:real,INPUT,INPUT:clear,INPUT:none,BUTTON,BUTTON,INPUT,INPUT,INPUT:low', tabs);
await slider.focus();
await orders();
await press('ArrowRight', 'ArrowRight', 'ArrowLeft');
o = await outside();
let told = (await orders()).map(([name, hours]) => `${name} ${hours.toFixed(2)}`).join();
check('arrow keys move the time by five minutes', o.says.startsWith('5:05 PM') && Math.abs(o.clock - 17 - 1 / 12) < 1e-6
  && told === 'setTime 17.08,setTime 17.17,setTime 17.08', { ...o, told });

/** The place of an hour on the band. */
const band = await page.locator('.sky').boundingBox();
const placeOf = (hours) => [band.x + (band.width * hours) / 24, band.y + band.height / 2];
await page.mouse.move(...placeOf(12));
await page.mouse.down();
const dragged = [];
const HOURS = [12, 15, 19.7, 20.75, 22.75];
for (const hours of HOURS) {
  await page.mouse.move(...placeOf(hours), { steps: 3 });
  await frames(2);
  dragged.push(await outside());
}
await picture('dragging');
await page.mouse.up();
const off = dragged.map((d, k) => Math.abs(d.clock - HOURS[k]) * 60); // minutes
check('dragged with the mouse, it follows to a few minutes', off.every((minutes) => minutes < 12), off);
check('and says what part of the day that is', dragged.map((d) => d.says.split(', ')[1]).join() === 'Noon,Afternoon,Sunset,Dusk,Night', dragged.map((d) => d.says));
check('the light in the picture changes meanwhile, and the lamps of the car come on',
  dragged[0].dark === 0 && dragged[4].dark === 1 && dragged.map((d) => d.lamps).join() === 'off,off,off,low,low', dragged);
check('the signs dim when it is dark outside', dragged.map((d) => d.night).join() === 'false,false,false,true,true', dragged);
/** How bright the plates are, 0 to 255, and the contrast of the words on them and on the sign, as the standard for web pages counts it. */
const plates = async () => {
  await page.waitForTimeout(700); // they dim bit by bit
  return page.evaluate(() => {
    const { rgb } = window;
    const linear = (v) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const light = (colour) => rgb(colour).reduce((sum, v, k) => sum + linear(v) * [0.2126, 0.7152, 0.0722][k], 0.05);
    const contrast = (a, b) => Math.max(light(a), light(b)) / Math.min(light(a), light(b));
    const [plate, sign, name] = ['.conditions', '.journey', '.place b'].map((q) => getComputedStyle(document.querySelector(q)));
    return { white: rgb(plate.backgroundColor)[0], onPlate: contrast(plate.color, plate.backgroundColor), onSign: contrast(name.color, sign.backgroundColor) };
  });
};
const signs = [await plates()];
await page.locator('.marks').getByText('Sunrise').click();
await frames(2);
o = await outside();
check('a click on Sunrise goes there', o.says.startsWith('5:50 AM, Sunrise') && Math.abs(o.clock - 5.83) < 0.1, o);
signs.push(await plates());
await page.locator('.marks').getByText('Noon').click();
await frames(2);
signs.push(await plates());
check('the plates are dim at night, less so at sunrise and white at noon', signs[0].white < 215 && signs[1].white > 218 && signs[1].white < 245 && signs[2].white > 250, signs);
check('and one can read them just as well at all times', signs.every(({ onPlate, onSign }) => onPlate > 7 && onSign > 4.5), signs);
await page.locator('.marks').getByText('Sunrise').click();

await orders();
await page.locator('.weathers label', { hasText: 'Fog' }).click();
await frames(2);
const fog = await outside();
await press('ArrowRight');
await frames(2);
const rain = await outside();
check('fog and rain are there at once, on the road too', fog.weather === 'fog' && fog.sight < 300 && fog.wet < 0.3 && rain.weather === 'rain' && rain.wet === 1
  && rain.lamps === 'low' && JSON.stringify(await orders()) === '[["setWeather","fog"],["setWeather","rain"]]', { fog, rain });
await page.getByRole('radio', { name: 'an hour goes by in two minutes' }).click();
o = await outside();
const pace = await page.locator('.toast.shown').textContent();
check('the switch for the clock says what it does',
  o.runs === 30 && o.says.endsWith(', running fast') && pace === 'While you drive, an hour goes by in two minutes', { ...o, pace });
check('all of it is remembered', Math.abs(Number(o.kept[0]) - 5.833) < 0.01 && o.kept.slice(1).join() === 'rain,fast', o.kept);
const hidden = [];
for (const [width, height] of [[960, 540], [1024, 768], [1100, 700], [1280, 580]]) {
  await page.setViewportSize({ width, height });
  await frames(1);
  await page.evaluate(() => window.pch.ui.toast('While you drive, an hour goes by in two minutes'));
  await page.waitForTimeout(300); // it moves a little as it comes up
  const over = await crowded('.toast', '.now', '.paces', '.day', '.weathers', '.traffic', '.journey h1', '.vehicles', '.place', '.headings', '.setup .keys', '.quality');
  hidden.push(...over.filter((what) => /^toast (?!outside)/.test(what) || / on toast/.test(what)).map((what) => `${width} by ${height}: ${what}`));
  await picture(`message-${width}`);
}
await page.setViewportSize({ width: 1280, height: 720 });
await frames(1);
check('a message in the menu hides none of what one chooses there, in small windows either', hidden.length === 0, hidden);
await picture('rain');
await page.getByRole('radio', { name: 'Clear' }).click();
await page.getByRole('radio', { name: 'The clock runs in real time' }).click();
await slider.fill(String(17 * 60));
await frames(2);
o = await outside();
check('and back', o.says === '5:00 PM, Afternoon, real time' && o.weather === 'clear' && o.wet === 0 && !o.night, o);

/** What the menu says about the traffic, and what the game and the browser know of it. */
const others = () => page.evaluate(() => {
  const [chosen, line] = ['.traffic input:checked', '.traffic p'].map((q) => document.querySelector(q));
  return {
    chosen: chosen.value, says: line.textContent, reads: line.checkVisibility(), aloud: chosen.title, message: document.querySelector('.toast.shown')?.textContent, level: window.pch.traffic.level,
    kept: localStorage.getItem('pch.traffic'),
  };
});
await orders();
await page.locator('.traffic label', { hasText: 'Normal' }).click();
const average = await others();
await press('ArrowRight');
const saturday = await others();
check('the traffic is chosen with a click or the arrow keys, remembered, and the menu says what it is like', average.says === 'TrafficLike an average day' && average.level === 'normal'
  && saturday.chosen === 'busy' && saturday.says === 'TrafficLike a summer Saturday' && saturday.level === 'busy' && saturday.kept === 'busy'
  && JSON.stringify(await orders()) === '[["setTraffic","normal"],["setTraffic","busy"]]', { average, saturday });
await page.locator('.traffic label', { hasText: 'No traffic' }).click();
const nobody = await others();
await page.setViewportSize({ width: 1920, height: 1080 });
await page.evaluate(() => window.pch.ui.toasts.hide());
await page.locator('.traffic label', { hasText: 'Full' }).click();
const holiday = await others();
await page.setViewportSize({ width: 1280, height: 720 });
await page.locator('.traffic label', { hasText: 'No traffic' }).click();
check('where there is no room for that line, a message says it instead, and screen readers hear it everywhere',
  !average.reads && average.message === 'Traffic like an average day' && nobody.message === 'The road to yourself' && saturday.aloud === 'Like a summer Saturday'
    && holiday.reads && holiday.says === 'TrafficLike a holiday weekend' && holiday.aloud === 'Like a holiday weekend' && !holiday.message, { average, nobody, saturday, holiday });
await page.locator('.go .button').first().focus();
await orders();

await press('Shift+Tab');
check('Shift+Tab reaches the direction', (await now()).focus === 'INPUT:south', (await now()).focus);
const south = await page.locator('.place-miles').allTextContents();
await press('ArrowRight');
const north = await page.locator('.place-miles').allTextContents();
check('the direction changes the miles ahead', south.join() !== north.join());
await press('ArrowLeft', 'Shift+Tab', 'ArrowDown', 'ArrowDown', 'ArrowDown');
check('arrow keys pick a landmark', (await now()).focus === 'INPUT:bixby', (await now()).focus);

// ---------------------------------------------------------------- choosing a vehicle
// The models of the vehicles pass a gate, so the test decides how long one is on its way.
await page.evaluate(() => {
  const { garage: { models: garage } } = window.pch;
  const get = garage.get.bind(garage);
  let gate = Promise.resolve();
  window.closeGate = () => { gate = new Promise((open) => { window.openGate = open; }); };
  garage.get = async (id) => { await gate; return get(id); };
});
const closeGate = () => page.evaluate(() => window.closeGate());
const openGate = () => page.evaluate(() => window.openGate());
/** What the menu says about the vehicles, and what is really there. */
const garage = () => page.evaluate(() => {
  const g = window.pch;
  const text = (q) => document.querySelector(q).textContent;
  return {
    chosen: document.querySelector('input[name=vehicle]:checked').value,
    loading: [...document.querySelectorAll('.vehicles .coming')].map((label) => label.textContent).join(),
    drive: text('.go .button'), resume: text('.journey > .button'), keys: [...document.querySelectorAll('.setup dt')].map((dt) => dt.textContent),
    there: [g.vehicle.name, g.vehicle.load].join(' ').trim(),
    parked: g.scene.children.map((o) => o.name).filter((name) => ['sedan', 'supercar', 'tractor', 'trailer'].includes(name)).join(),
  };
});
await press('Shift+Tab');
check('the vehicles come first, before the landmarks', (await now()).focus === 'INPUT:car', (await now()).focus);
let v = await garage();
check('the keys on the start screen are those of the car', v.keys.includes('Stability control') && !v.keys.includes('Engine brake'), v);
await closeGate();
await press('ArrowRight');
v = await garage();
check('the supercar stands beside the car, and has its keys', v.chosen === 'supercar' && v.loading === 'SupercarLoading' && v.keys.includes('Stability control') && !v.keys.includes('Engine brake'), v);
await press('ArrowRight');
v = await garage();
check('then come the 4x4s, whose drive is one of the first keys', v.chosen === 'suv' && v.loading === 'SUVLoading' && v.keys[4] === 'Drive: 2H, 4H, 4L' && v.keys.includes('Winch') && v.keys.includes('Stability control') && !v.keys.includes('Engine brake'), v);
await press('ArrowRight', 'ArrowRight');
v = await garage();
check('choosing the truck takes effect at once', JSON.stringify(await orders()) === '[["setVehicle","supercar"],["setVehicle","suv"],["setVehicle","open4x4"],["setVehicle","truck-empty"]]' && v.chosen === 'truck-empty', v);
check('its card says that it is loading while the car is still there', v.loading === 'Truck, emptyLoading' && v.parked === 'sedan', v);
check('and the keys are those of the truck', ['Engine brake', 'Uncouple the trailer', 'Mirrors'].every((k) => v.keys.includes(k)) && !v.keys.includes('Stability control'), v);
const laptops = [];
for (const [width, height] of [...LAPTOPS, [1280, 720]]) {
  await page.setViewportSize({ width, height });
  const { names } = await keysShown();
  laptops.push(...needed('truck', height).filter((key) => !names.includes(key)).map((key) => `${width} by ${height}: ${key}`));
}
check('on every laptop there is room for all that a beginner needs with the truck', laptops.length === 0, laptops);
await press('Enter');
await frames(3);
v = await garage();
check('Drive waits for it', v.drive === 'Waiting for the truck' && (await now()).screen === 'start' && (await orders()).length === 0, v);
await picture('waiting');
await press('KeyM');
await press('KeyM');
check('opening the map takes that back', (await garage()).drive === 'Drive');
await press('Enter', 'ArrowRight');
v = await garage();
check('the other truck can be chosen while waiting', v.loading === 'Truck, fullLoading' && v.drive === 'Waiting for the truck', v);
await page.locator('.place', { hasText: 'Hurricane Point' }).click();
await orders();
await openGate();
await page.waitForFunction(() => window.pch.ui.screen === 'driving');
told = await orders();
v = await garage();
check('when it is there the drive begins by itself, from the landmark chosen last', JSON.stringify(told) === '[["start",{"landmark":"hurricane-point","direction":1}]]', told);
check('in the full truck, and nothing else is left standing', v.there === 'Harraven Homeward full' && v.parked === 'tractor,trailer' && v.loading === '' && v.drive === 'Drive', v);
check('the choice is remembered', await page.evaluate(() => localStorage.getItem('pch.vehicle') === 'truck-full'));
await clear();
await frames(2);
await picture('truck');

// ---------------------------------------------------------------- the truck's own keys
const quickly = (seconds) => page.evaluate(async (seconds) => {
  const g = window.pch;
  g.renderer.render = () => {}; // drawing is slow without a graphics card, and not needed here
  for (let k = 0; k < seconds * 30; k++) { g.frame(1 / 30); if (k % 30 === 29) await new Promise((r) => setTimeout(r)); }
  delete g.renderer.render;
}, seconds);
const row = (name) => page.locator(`.display .truck .${name} b`).textContent();
const psi = await page.evaluate(() => { const { air } = window.pch.vehicle.dash.truck; return Math.min(air.front, air.rear); });
check('the truck has its own gauges, and they show its readings', await page.locator('.display .truck').isVisible() && Math.abs(await row('air') - psi) <= 0.61, { shown: await row('air'), psi });
const engineBrake = [];
for (let k = 0; k < 4; k++) {
  await press('KeyV');
  await quickly(0.1);
  engineBrake.push(`${await row('engine')} ${await page.locator('.display .steps .on').count()}`);
}
check('V goes through the steps of the engine brake', engineBrake.join() === 'On 1,On 2,On 3,Off 0', engineBrake);
await press('KeyX');
await quickly(0.1);
check('X lights the lamp for anti-lock brakes and traction control', await page.locator('.lamps').getByTitle('Anti-lock and traction control off').isVisible());
await press('KeyX', 'KeyG');
await quickly(0.2);
const letGo = [await row('coupling')];
await quickly(4);
letGo.push(await row('coupling'));
check('G lets the trailer go, and the gauge says when to wait', letGo.join() === 'Wait,Off', letGo);

// ---------------------------------------------------------------- changing the vehicle in the pause menu
await press('Escape');
await frames(1);
await menuFits('the pause menu', 'paused', 'truck');
await staysWithPad('the pause menu of the truck');
await menuFitsOffroad('the pause menu', 'paused');
await page.locator('.journey > .button').focus();
const stood = (await now()).s;
await closeGate();
await press('Shift+Tab', 'ArrowRight');
v = await garage();
check('the car can be chosen there', v.chosen === 'car' && v.loading === 'CarLoading' && v.parked === 'tractor,trailer', v);
await press('Enter');
await frames(2);
const waiting = [(await garage()).resume];
for (const key of ['ArrowRight', 'ArrowLeft']) {
  await press(key);
  waiting.push((await garage()).resume);
}
check('Enter goes on with the drive, but waits for the vehicle that is chosen', waiting.join() === 'Waiting for the car,Waiting for the supercar,Waiting for the car' && (await now()).screen === 'paused', waiting);
await openGate();
await page.waitForFunction(() => window.pch.ui.screen === 'driving');
await clear();
await frames(2);
v = await garage();
u = await now();
const same = u.state === 'driving' && Math.abs(u.s - stood) < 12;
check('and then the drive goes on with it, where the truck was', v.there === 'Dovemont Whimbrel' && v.parked === 'sedan' && same, { ...v, ...u, stood });
check('the gauges of the truck are gone', await page.locator('.display .truck').isHidden());
await orders();
await press('Escape', 'Shift+Tab');
await closeGate();
await press('ArrowRight', 'ArrowLeft', 'Escape');
v = await garage();
u = await now();
check('whoever takes the car after all has nothing to wait for', v.chosen === 'car' && v.loading === '' && u.screen === 'driving' && u.state === 'driving', { ...v, ...u });
await openGate();
await page.waitForTimeout(300);
v = await garage();
check('and the supercar that arrives too late is sent away', v.parked === 'sedan', v);
// the connection is gone: every attempt to download the truck is cut off
const LOST = '**/models/vehicles/{tractor,trailer}.glb';
await page.route(LOST, (route) => route.abort());
await page.evaluate(() => {
  window.pch.garage.models.cache.clear();
  const { setTimeout } = window;
  window.setTimeout = (run, ms, ...more) => setTimeout(run, ms / 100, ...more); // the game waits longer and longer between its attempts
  window.patience = () => { window.setTimeout = setTimeout; };
});
await press('Escape', 'Shift+Tab', 'ArrowLeft', 'Escape'); // from the first card to the last one
await page.waitForFunction(() => !document.querySelector('.vehicles .coming'));
v = await garage();
const apology = await page.locator('.toast').textContent();
check('a vehicle that cannot be loaded leaves the car, the menu and a message',
  v.chosen === 'car' && v.keys.includes('Stability control') && (await now()).screen === 'paused' && apology === 'The truck could not be loaded. Check your internet connection.', { ...v, apology });
await page.evaluate(() => window.patience());
await page.unroute(LOST);
await orders();

await page.locator('.place', { hasText: 'Bixby Creek Bridge' }).click();
await press('Enter');
told = await orders();
check('Enter drives from there', JSON.stringify(told) === '[["start",{"landmark":"bixby","direction":1}]]', told);
const bixby = await landmark('bixby');
await clear();
await frames(2);
u = await now();
check('the car stands before Bixby and driving is on', !u.blocking && u.state === 'driving' && Math.abs(u.s - bixby.start) < 4, u);
check('the view has the keyboard', u.focus.startsWith('CANVAS'), u.focus);
await picture('driving');

// ---------------------------------------------------------------- instruments
const LAMPS = {
  lowBeams: 'Headlights on', highBeams: 'High beams on', parkingBrake: 'Parking brake on', abs: 'Anti-lock brakes working', stability: 'Stability or traction control working',
  stabilityOff: 'Stability control off', antiLockOff: 'Anti-lock and traction control off', lowAir: 'Air for the brakes is low', hotBrakes: 'Brakes are hot and hold less',
};
/** Those of the turn signals have places of their own. */
const ARROWS = ['leftArrow', 'rightArrow'];
/** What can be lit at once in the car, in a 4x4, and in the truck. */
const LIT = {
  car: ['lowBeams', 'parkingBrake', 'abs', 'stability', 'stabilityOff'], '4x4': ['lowBeams', 'parkingBrake', 'abs', 'stability', 'stabilityOff'], truck: ['highBeams', 'parkingBrake', 'abs', 'stability', 'antiLockOff', 'lowAir', 'hotBrakes'],
};
/** The dashboard of a truck that rolls along with nothing amiss. */
const ROLLING = { air: { front: 121, rear: 112, applied: 0 }, lowAir: 60, mostAir: 150, drum: 203, fades: 500, half: 800, engineBrake: 0, engineBrakeSteps: 3, retarding: false, trailer: 'on' };
/** A 4x4 that hangs on a slope with everything switched on, and the longest words on its plate. */
const CRAWLING = {
  shape: 'open', drive: '4L', shifting: false, rearLocked: true, frontLocked: true, locking: false, descent: { on: true, holds: true, mph: 3 }, tires: { set: 'trail', psi: 22, changing: false }, swayBar: false,
  winch: { hooked: true, feet: 62, turns: 'in', load: 0.5 }, pitch: 0.36, roll: 0.42, marks: { pitch: [0.44, 0.61], roll: [0.44, 0.56] },
};
/** Readings for the display. `lit` names the lamps, `truck` and `offroad` hold what only a truck or a 4x4 has. */
const readings = (selector, gear, rpm, lit = [], truck, offroad) => ({
  selector, gear, rpm, redline: 6500, maxRpm: 7000, lamps: Object.fromEntries([...Object.keys(LAMPS), ...ARROWS].map((name) => [name, lit.includes(name)])), truck, offroad,
});
/** Lets the display follow made-up readings for a while and tells what it then shows. Boxes are [left, top, right, bottom]. */
const gauges = (mph, selector, gear, rpm, { lit, seconds = 1, truck, offroad } = {}) => page.evaluate(([mph, dash, seconds]) => {
  for (let k = 0; k < seconds * 60; k++) window.pch.ui.gauges(1 / 60, mph, dash);
  const display = document.querySelector('.display');
  const box = (node) => { const r = node.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map((v) => Math.round(v * 10) / 10); };
  const at = (q) => display.querySelector(`.dials ${q}`);
  const size = (q) => parseFloat(getComputedStyle(at(q)).fontSize);
  const stretch = (node) => new DOMMatrix(getComputedStyle(node).transform).a;
  const truck = display.querySelector('.truck');
  return {
    speed: at('.mph').textContent, selector: at('.selector').textContent, gear: at('.number').textContent,
    gearIsLarger: size('.number') > size('.selector'), shift: getComputedStyle(at('.gear')).backgroundColor !== 'rgba(0, 0, 0, 0)',
    revs: stretch(at('.revs span i')), redRevs: stretch(at('.revs .red i')),
    plate: box(display.querySelector('.dials')), limit: box(display.querySelector('.limit')), unit: box(at('.unit')), number: box(at('.gear')),
    arrows: [...display.querySelectorAll('.dials .signal')].map((arrow) => ({ lit: window.rgb(getComputedStyle(arrow).fill).join() === '111,224,172', box: box(arrow) })),
    figures: Math.round(at('.number').getBoundingClientRect().right - at('.selector').getBoundingClientRect().left),
    lamps: [...display.querySelectorAll('.lamps li:not(:empty)')].map((li) => ({
      says: li.querySelector('.visually-hidden').textContent, title: li.firstChild.title, box: box(li), blinks: getComputedStyle(li.querySelector('svg')).animationName !== 'none',
    })),
    truck: !truck.checkVisibility() ? null : {
      plate: box(truck),
      ...Object.fromEntries([...truck.children].map((row) => {
        const reading = row.querySelector('b');
        const look = { says: reading.textContent, colour: window.rgb(getComputedStyle(reading).color).join(), name: box(row.firstChild), reading: box(reading) };
        if (reading.scrollWidth > reading.clientWidth) look.cutOff = true;
        const bars = [...row.querySelectorAll('.bar')];
        if (bars.length) Object.assign(look, { full: bars.map((bar) => Math.round(stretch(bar.firstChild) * 1000) / 1000), colour: window.rgb(getComputedStyle(bars[0].firstChild).backgroundColor).join() });
        return [row.className, { ...look, steps: row.querySelectorAll('.on').length }];
      })),
    },
  };
}, [mph, readings(selector, gear, rpm, lit, truck, offroad), seconds]);

await page.keyboard.down('KeyW');
let g = await page.evaluate(async () => {
  const g = window.pch;
  g.renderer.render = () => {}; // drawing is slow without a graphics card, and not needed here
  const seen = new Set();
  for (let k = 0; k < 150; k++) { g.frame(1 / 60); seen.add(document.querySelector('.revs i').style.transform); }
  delete g.renderer.render;
  const { speed, dash } = g.vehicle;
  const shown = document.querySelector('.dials').textContent;
  return { seen: seen.size, mph: speed * 2.23694, shown, expected: `mph${dash.selector}${dash.gear || ''}` };
});
await page.keyboard.up('KeyW');
check('the rev counter follows the engine more often than ten times a second', g.seen > 35, g);
check('speed, selector and gear are those of the car', g.mph > 5 && Math.abs(parseInt(g.shown, 10) - g.mph) <= 0.61 && g.shown.endsWith(g.expected), g);

const looks = [];
for (const [mph, selector, gear] of [[0, 'P', 0], [4, 'R', 0], [0, 'N', 0], [9, 'D', 1], [10, 'D', 2], [99, 'M', 7], [100, 'M', 8], [111, 'M', 1], [62, 'D', 10], [62, 'M', 10]]) {
  looks.push(await gauges(mph, selector, gear, 2000));
}
check('nothing on the plate jumps when figures and letters change', new Set(looks.map((l) => String([l.plate, l.limit, l.unit, l.number]))).size === 1, looks);
const gears = looks.map((l) => `${l.selector}${l.gear}`).join();
check('the gear is small beside a large D and large beside a small M', gears === 'P,R,N,D1,D2,M7,M8,M1,D10,M10' && !looks[3].gearIsLarger && looks[5].gearIsLarger, looks);
check('there is room for the tenth gear of a truck', looks.slice(-2).every((l) => l.gear === '10' && l.figures < l.number[2] - l.number[0]), looks.slice(-2));
g = await gauges(50, 'D', 4, 6750);
check('the rev counter runs into the red zone', g.revs === 1 && Math.abs(g.redRevs - 0.5) < 0.02 && !g.shift, g);
g = await gauges(50, 'M', 4, 3250);
check('half way to the red line it is half full', Math.abs(g.revs - 0.5) < 0.01 && g.redRevs === 0 && !g.shift, g);
const lights = [];
for (const rpm of [5700, 5900, 5700, 5500, 5700]) lights.push((await gauges(50, 'M', 4, rpm)).shift);
check('shifting by hand, the gear lights up near the red line without flickering', lights.join() === 'false,true,true,false,false', lights);

const lamps = async (...lit) => (await gauges(50, 'D', 5, 2000, { lit })).lamps;
check('no lamp is lit without a reason', (await lamps()).length === 0);
for (const [name, says] of Object.entries(LAMPS)) {
  const list = await lamps(name);
  check(`${name} has a lamp that says so${name === 'stability' ? ' and blinks' : ''}`, list.length === 1 && list[0].says === says && list[0].title === says && list[0].blinks === (name === 'stability'), list);
}
await lamps();
g = await gauges(50, 'D', 5, 2000, { lit: LIT.truck });
check('all seven lamps of the truck fit beside the plates', g.lamps.length === 7 && g.lamps.every(({ box }) => box[0] > g.limit[2] && box[1] >= g.limit[1] - 0.2 && box[3] <= g.limit[3] + 0.2), g);
await picture('lamps');
const places = (list) => Object.fromEntries(list.map((l) => [l.says, String(l.box)]));
const all = places(g.lamps);
const fewer = places(await lamps('stability', 'antiLockOff', 'hotBrakes'));
check('a lamp that goes out does not move the others', Object.keys(fewer).length === 3 && Object.entries(fewer).every(([k, box]) => all[k] === box), { all, fewer });
await lamps();
const blinks = [];
for (const lit of [['parkingBrake'], ['parkingBrake', 'leftArrow'], ['parkingBrake'], ['parkingBrake', 'rightArrow'], ['parkingBrake', ...ARROWS]]) blinks.push(await gauges(50, 'D', 5, 2000, { lit, seconds: 0.1 }));
check('the arrows of the turn signals blink one by one or together', blinks.map(({ arrows }) => arrows.map(({ lit }) => Number(lit)).join('')).join() === '00,10,00,01,11', blinks.map(({ arrows }) => arrows));
check('each at its end of the rev counter, inside the plate, and no other lamp moves for them',
  new Set(blinks.map(({ arrows, lamps: list }) => String([...arrows.map(({ box }) => box), ...list.map(({ box }) => box)]))).size === 1
    && blinks[0].arrows[0].box[0] >= blinks[0].plate[0] && blinks[0].arrows[1].box[2] <= blinks[0].plate[2] && blinks[0].arrows[0].box[2] < blinks[0].arrows[1].box[0], blinks);
await lamps();
g = await gauges(50, 'D', 5, 2000, { lit: ['parkingBrake', 'abs'], seconds: 1 / 60 });
const flash = [g.lamps.length];
for (const seconds of [0.5, 0.5]) flash.push((await gauges(50, 'D', 5, 2000, { seconds })).lamps.map((l) => l.says).join());
check('ABS that works for one frame can be seen, the parking brake goes out at once', flash.join('/') === '2/Anti-lock brakes working/', flash);

// ---------------------------------------------------------------- the truck's gauges
const WHITE = '252,253,251';
const YELLOW = '252,204,45';
const RED = '255,95,76';
const GREEN = '111,224,172';
const near = (list, ...wanted) => list.length === wanted.length && list.every((v, i) => Math.abs(v - wanted[i]) < 0.002);
/** What the gauges show with these readings instead of the usual ones, after so many seconds. */
const truck = async (other = {}, seconds = 1) => (await gauges(50, 'D', 5, 1500, { seconds, truck: { ...ROLLING, ...other } })).truck;
check('a car has none of them', (await gauges(50, 'D', 5, 1500)).truck === null);
let t = await truck();
check('both air tanks have a bar, and the figure is that of the emptier one', near(t.air.full, 121 / 150, 112 / 150) && t.air.says === '112' && t.air.colour === WHITE, t.air);
check('at rest the brakes get no air and are cool', near(t.braking.full, 0) && t.braking.says === '0' && t.heat.says === '200' && t.heat.colour === WHITE, t);
check('the engine brake is off and the trailer on', t.engine.says === 'Off' && t.engine.steps === 0 && t.coupling.says === 'On', t);
await picture('gauges');
/** The help page that can be seen: its tab and its headings. */
const helpPage = () => page.evaluate(() => {
  const open = [...document.querySelectorAll('.page')].filter((n) => n.checkVisibility({ visibilityProperty: true }));
  return { pages: open.length, tab: document.querySelector('.tabs [aria-selected=true]').textContent, parts: [...open[0].querySelectorAll('h3')].map((n) => n.textContent).join() };
});
await press('KeyH');
check('the first H in the truck opens the page about the truck', (await now()).panel === 'help' && (await helpPage()).tab === 'Truck', await helpPage());
await page.getByRole('tab', { name: 'Controls' }).click();
await press('Escape', 'KeyH');
check('the next one opens the page that was open last', (await helpPage()).tab === 'Controls', await helpPage());
await press('Escape');
t = await truck({ air: { front: 119, rear: 110, applied: 24.4 }, drum: 560 });
check('the pedal fills its bar on the same scale as the tanks', near(t.braking.full, 24.4 / 150) && t.braking.says === '24', t.braking);
check('brakes that hold less turn yellow', t.heat.says === '560' && t.heat.colour === YELLOW && t.heat.full[0] > 0.5 && t.heat.full[0] < 0.65, t.heat);
t = await truck({ air: { front: 52, rear: 71, applied: 0 }, drum: 1190, trailer: 'busy' });
check('brakes that have lost half turn red', t.heat.says === '1190' && t.heat.colour === RED && t.heat.full[0] === 1 && !t.heat.cutOff, t.heat);
check('low air turns red', t.air.says === '52' && t.air.colour === RED, t.air);
check('while the legs move the driver is told to wait', t.coupling.says === 'Wait' && t.coupling.colour === YELLOW, t.coupling);
await picture('gauges-trouble');
const engine = [];
for (const [engineBrake, retarding, seconds] of [[2, false, 1], [2, true, 0.1], [2, false, 0.6], [2, false, 0.6], [0, true, 0.1], [0, false, 1]]) {
  const { says, steps, colour, cutOff } = (await truck({ engineBrake, retarding }, seconds)).engine;
  engine.push(`${says} ${steps}${colour === GREEN ? ' green' : ''}${cutOff ? ' cut off' : ''}`);
}
check('the engine brake shows its step, turns green while it holds, and does not blink at a change of gear',
  engine.join() === 'On 2,Holding 2 green,Holding 2 green,On 2,Holding 1 green,Off 0', engine);
t = await truck({ trailer: 'off' });
check('without the trailer it says so', t.coupling.says === 'Off', t.coupling);

const shapes = [];
const wild = { air: { front: 9, rear: 8, applied: 7 }, drum: 1230, engineBrake: 3, retarding: true, trailer: 'off' };
for (const other of [{}, wild, { air: { front: 131, rear: 128, applied: 108 }, drum: 90, trailer: 'busy' }]) {
  const { plate, limit, truck: t } = await gauges(50, 'D', 5, 1500, { truck: { ...ROLLING, ...other } });
  shapes.push(String([plate, limit, t.plate, ...['air', 'braking', 'heat', 'engine', 'coupling'].flatMap((name) => [t[name].name, t[name].reading])]));
}
check('nothing on their plate jumps when the readings change', new Set(shapes).size === 1, shapes);
const touched = await page.evaluate((dash) => {
  const watcher = new MutationObserver(() => {});
  const { ui } = window.pch;
  for (let k = 0; k < 60; k++) ui.gauges(1 / 60, 50, dash);
  watcher.observe(document.querySelector('.display'), { subtree: true, childList: true, characterData: true, attributes: true });
  for (let k = 0; k < 600; k++) { // air and heat tremble a little, as they always do
    const { air, drum } = dash.truck;
    ui.gauges(1 / 60, 50, { ...dash, truck: { ...dash.truck, drum: drum + 0.4 * Math.sin(k), air: { ...air, front: air.front + 0.05 * Math.cos(k) } } });
  }
  return watcher.takeRecords().length;
}, readings('D', 5, 1500, [], ROLLING));
check('readings that tremble leave the page alone', touched === 0, touched);

// ---------------------------------------------------------------- the gauges of a 4x4
/** Each row of its plate, and how the two small pictures stand. */
const four = async (other = {}, seconds = 0.1) => {
  await gauges(3, 'D', 1, 1500, { seconds, offroad: { ...CRAWLING, ...other } });
  return page.evaluate(() => {
    const plate = document.querySelector('.display .offroad');
    if (!plate.checkVisibility()) return null;
    const colour = (node) => window.rgb(getComputedStyle(node).color).join();
    const row = (name) => [...plate.querySelectorAll(`.switches .${name} b`)].filter((n) => n.checkVisibility());
    const tilt = (name) => { const p = plate.querySelector(`.tilt.${name}`); const { a, b } = new DOMMatrix(getComputedStyle(p.querySelector('i')).transform); return { says: p.querySelector('b').textContent, colour: colour(p.querySelector('b')), turned: Math.round((Math.atan2(b, a) * 180) / Math.PI) }; };
    return {
      on: [...row('drive'), ...row('lockers')].filter((n) => n.classList.contains('on')).map((n) => n.textContent).join(), lockers: row('lockers').map((n) => n.textContent).join(),
      ...Object.fromEntries(['descent', 'tires', 'winch'].map((name) => { const [b] = row(name); return [name, `${b.textContent}${{ '252,204,45': ' yellow', '111,224,172': ' green' }[colour(b)] ?? ''}`]; })), pitch: tilt('pitch'), roll: tilt('roll'),
    };
  });
};
let f = await four();
check('the plate of a 4x4 says what is switched on', f.on === '4L,Rear,Front' && f.descent === '3 mph green' && f.tires === '22 psi' && f.winch === '62 ft yellow', f);
check('its pictures lean as it does: the nose up to the right, and over to the right', f.pitch.says === '21°' && f.pitch.turned === -21 && f.roll.says === '24°' && f.roll.turned === 24 && f.pitch.colour === WHITE, f);
f = await four({ roll: -0.5, pitch: -0.65 });
check('yellow from the first mark on, red from the second', f.roll.says === '29°' && f.roll.turned === -29 && f.roll.colour === YELLOW && f.pitch.turned === 37 && f.pitch.colour === RED, f);
/** The plate, its column of pictures, and every word and picture in that: nothing may hang out of it. */
const hangs = () => page.evaluate(() => {
  const inside = document.querySelector('.display .offroad').getBoundingClientRect();
  const next = document.querySelector('.display .offroad .switches').getBoundingClientRect().left;
  return [...document.querySelectorAll('.display .tilt :is(b, svg path)')].map((n) => n.getBoundingClientRect()).filter((r) => r.right > next || r.left < inside.left || r.bottom > inside.bottom || r.top < inside.top).length;
});
for (const [roll, says, turned] of [[-1.6, '92°', -92], [2.41, '138°', 138], [Math.PI, '180°', 180]]) {
  f = await four({ roll, pitch: 0.2 });
  const upright = await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.display .tilt.pitch i')).transform).d > 0);
  check(`rolled over by ${says} its picture lies there like that, in red, and nothing hangs out of the plate`, f.roll.says === says && (f.roll.turned - turned) % 360 === 0 && f.roll.colour === RED && upright === Math.abs(turned) < 100 && (await hangs()) === 0, { ...f, upright });
}
f = await four({ shape: 'suv', drive: '2H', rearLocked: false, frontLocked: null, descent: { on: false, holds: false, mph: 0 }, tires: { set: 'sand', psi: 18.2, changing: true }, winch: { hooked: false, feet: 0, turns: null, load: 0 } });
check('the SUV has no locker in front, and while air goes out its figure is yellow', f.on === '2H' && f.lockers === 'Rear' && f.descent === 'Off' && f.tires === '18 psi yellow' && f.winch === 'Off', f);
check('a car has none of it', (await gauges(50, 'D', 5, 1500)) && await page.evaluate(() => !document.querySelector('.display .offroad').checkVisibility()));
await four();
const rocks = await page.evaluate((dash) => {
  const { ui } = window.pch;
  for (let k = 0; k < 60; k++) ui.gauges(1 / 60, 3, dash);
  const watcher = new MutationObserver(() => {});
  watcher.observe(document.querySelector('.display .offroad'), { subtree: true, childList: true, characterData: true, attributes: true });
  for (let k = 0; k < 600; k++) ui.gauges(1 / 60, 3, { ...dash, offroad: { ...dash.offroad, pitch: dash.offroad.pitch + 0.001 * Math.sin(k), roll: dash.offroad.roll + 0.001 * Math.cos(k), tires: { ...dash.offroad.tires, psi: 22 + 0.1 * Math.sin(k) } } });
  return watcher.takeRecords().length;
}, readings('D', 1, 1500, [], undefined, CRAWLING));
check('and one that only trembles leaves the page alone', rocks === 0, rocks);
await picture('offroad');
await pads(page);
await plug(page, 0, XBOX);
await frames(1);
for (const b13 of [1, 0]) { await move(page, 0, { b13 }); await frames(1); }
await page.evaluate(() => Object.defineProperty(window.pch.ui.input, 'asks', { configurable: true, get: () => true })); // as while the left bumper is held: tests/unit/pairs.test.ts
await four();
const held = await page.evaluate(() => [...document.querySelectorAll('.display .offroad .switches p')].map((row) => [row.querySelector('.name').checkVisibility(), row.querySelector('.by kbd').checkVisibility(), row.querySelector('.by .visually-hidden').textContent].join(' ')).join());
check('while the left bumper is held, each row shows its button instead of its name',
  held === 'false true direction pad up,false true direction pad right,false true direction pad down,false true direction pad left,false true A button', held);
await picture('offroad-held');
await page.evaluate(() => { delete window.pch.ui.input.asks; });
await press('KeyA'); // the keys are in hand again, or the game would pause when the gamepad goes
await frames(1);
await unplug(page, 0);
await frames(1);

/** The colours of the speed and of the speed limit sign. */
const fast = (tooFast) => page.evaluate((tooFast) => {
  const { ui } = window.pch;
  ui.hud({ ...ui.last, tooFast });
  const [speed, limit] = ['.dials .mph', '.limit'].map((q) => document.querySelector(q));
  for (const node of [speed, limit]) for (const change of node.getAnimations()) change.finish();
  return [getComputedStyle(speed).color, getComputedStyle(limit).backgroundColor].map((colour) => window.rgb(colour).join());
}, tooFast);
const paint = [await fast(false), await fast(true), await fast(false)];
check('faster than allowed, the speed and the sign with the limit turn yellow together',
  paint[1].every((c) => c === YELLOW) && paint[0].every((c) => c !== YELLOW) && String(paint[2]) === String(paint[0]), paint);

/** A run on a trail, with the longest words that there can be on the sign at the top. */
const RUN = { next: 'Steelhead Crossing Trail', metres: 320, left: null, score: 100, hint: null, goal: { x: 0, z: 0 }, trail: { difficulty: 'medium', runs: true, at: 2, of: 7, seconds: 766, best: 702 } };
const plateSizes = [];
for (const [width, height, text = 16] of [...WINDOWS, [1080, 720], [760, 560], [681, 600], [400, 800], [320, 568], ...LARGE, [640, 360]]) {
  await page.setViewportSize({ width, height });
  await textSize(text);
  await frames(1); // the picture follows the window
  for (const [vehicle, own, task = null] of [['car', {}], ['truck', { truck: { ...ROLLING, engineBrake: 3, retarding: true, drum: 1230 } }], ['4x4', { offroad: CRAWLING }], ['4x4', { offroad: CRAWLING }, RUN]]) {
    await gauges(104, 'M', 8, 6700, { lit: LIT[vehicle], ...own });
    const said = await page.evaluate((task) => {
      const { ui } = window.pch;
      ui.hud(task ? { ...ui.last, autodrive: false, task, limitMph: null, place: task.next, postmile: NaN, hint: 'You have missed the checkpoint. It is 450 ft behind you.' }
        : { ...ui.last, autodrive: true, task: null, limitMph: 45, postmile: 60.3, place: 'Near Garrapata State Park', hint: 'Kingpin 28 in back, 11 in to the right. Slower!' });
      ui.toast('Manual shifting: {shiftUp} up, {shiftDown} down');
      for (const change of document.querySelector('.toast').getAnimations()) change.finish();
      return document.querySelector('.hint').textContent;
    }, task);
    const signs = ['.next', '.tools', '.hint', '.auto', '.truck', '.offroad', '.dials', '.limit', '.lamps li', '.paddle', '.spot'];
    const full = await crowded('.toast', ...signs.map((q) => `.display ${q}`));
    const cut = await cutOff('.display');
    check(`${vehicle}${task ? ' on a trail' : ''}: everything has its own place in a window of ${width} by ${height}${largeText(text)}`, said.length > 20 && full.length === 0 && cut.length === 0, { full, cut });
    if (vehicle === '4x4') plateSizes.push(await page.evaluate(() => ['.dials', '.offroad'].map((q) => Math.round(document.querySelector(`.display ${q}`).getBoundingClientRect().width)).join()));
    await picture(`${vehicle}${task ? '-trail' : ''}-${width}-${text}`);
  }
}
check('on a trail, where no speed limit stands, the plates are as large as elsewhere', plateSizes.length > 20 && plateSizes.every((size, k) => k % 2 === 0 || size === plateSizes[k - 1]), plateSizes);
await page.evaluate(() => { const { ui } = window.pch; ui.hud({ ...ui.last, task: null, limitMph: 45, postmile: 60.3 }); });
await textSize(16);
await page.setViewportSize({ width: 1280, height: 720 });
await frames(1);

const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
/** How often the browser works out a layout while 60 frames are shown: the engine revs up, and `faster` lets the speed rise too. */
const layouts = async (faster, truck) => {
  const count = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value;
  await gauges(50, 'D', 5, 1000, { truck });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const before = await count();
  await page.evaluate(async ([faster, dash]) => {
    const { truck } = dash;
    for (let k = 0; k < 60; k++) { // the bars of the truck move by less than would change a figure
      const own = truck && { truck: { ...truck, drum: truck.drum + k / 40, air: { ...truck.air, front: truck.air.front - k / 5 } } };
      window.pch.ui.gauges(1 / 60, 50 + k * faster, { ...dash, rpm: 1000 + 90 * k, ...own });
      await new Promise(requestAnimationFrame);
    }
  }, [faster, readings('D', 5, 1000, [], truck)]);
  return (await count()) - before;
};
const work = { still: await layouts(0), truck: await layouts(0, { ...ROLLING, air: { front: 130, rear: 110, applied: 0 } }), rising: await layouts(1) };
check('moving bars give the browser no layout work', work.still <= 1 && work.truck <= 1 && work.rising > 40, work);

// ---------------------------------------------------------------- the line that says what to do
/** Passes hints from the vehicle to the display, as fast as they come, and tells what the box did. */
const hinted = (...hints) => page.evaluate((hints) => {
  const g = window.pch;
  const line = document.querySelector('.hint');
  const boxes = [];
  for (const hint of hints) {
    Object.defineProperty(g.vehicle, 'hint', { configurable: true, get: () => hint });
    for (let k = 0; k < 3; k++) { g.hudAt = 0; g.report(0.1); }
    const { left, width, height } = line.getBoundingClientRect();
    boxes.push({ says: line.textContent, shown: line.checkVisibility(), box: [left, width, height].map(Math.round).join(), width, centred: getComputedStyle(line).textAlign === 'center' });
  }
  delete g.vehicle.hint;
  return boxes;
}, hints);
const backing = (from, to) => Array.from({ length: from - to + 1 }, (_, k) => `Kingpin ${from - k} ft back, ${(k * 7) % 12} in to the left`);
let h = await hinted(...backing(31, 4));
const [first, last] = [h[0].says, h.at(-1).says];
check('the hint of the vehicle counts down', h.every(({ shown }) => shown) && first === 'Kingpin 31 ft back, 0 in to the left' && last === 'Kingpin 4 ft back, 9 in to the left', h);
check('and its box stays where it is', new Set(h.map(({ box }) => box)).size === 1, h);
await picture('hint');
h = await hinted('Kingpin 9 ft back, 7 in to the left', 'Kingpin 8 ft back, 7 in to the left. Slower!', 'Kingpin 7 ft back, straight behind you', 'Turn around', null);
check('for more words it grows once', h[1].width > h[0].width && h[2].box === h[1].box, h);
check('another hint gets a box of its own, and none hides it', h[3].width < h[2].width && h[3].centred && !h[4].shown, h);
const readable = await page.evaluate(() => {
  const { ui } = window.pch;
  const seen = [];
  for (let k = 0; k < 30; k++) { ui.hud({ ...ui.last, hint: `Kingpin ${60 - k} ft back` }); seen.push(document.querySelector('.hint').textContent); }
  ui.hud({ ...ui.last, hint: null });
  return new Set(seen).size;
});
check('its figures change about three times a second and not ten', readable >= 9 && readable <= 11, readable);

await press('KeyF');
await frames(2);
check('the instruments are away while the camera flies', await page.locator('.display .dials').isHidden() && await page.locator('.limit').isHidden());
await press('KeyF');
await clear();
await frames(2);
check('and back with the car', await page.locator('.display .dials').isVisible());

// ---------------------------------------------------------------- pause
await page.keyboard.down('KeyW');
await frames(1);
check('W gives throttle', await page.evaluate(() => window.pch.input.drive.throttle === 1));
await press('Escape');
await frames(1);
u = await now();
check('Escape pauses and offers Resume', u.screen === 'paused' && u.focus.startsWith('BUTTON Resume'), u);
await page.mouse.click(700, 300);
u = await now();
check('a click into the picture beside the menu leaves the keyboard with the menu', u.screen === 'paused' && u.focus.startsWith('BUTTON Resume'), u);
await picture('paused');
await page.keyboard.up('KeyW');
await page.keyboard.down('Space');
check('Space on a button leaves the handbrake alone', await page.evaluate(() => !window.pch.input.isHeld('handbrake')));
await page.keyboard.up('Space');
await frames(1);
told = await orders();
check('Space on Resume resumes', told.length === 1 && told[0][0] === 'resume' && (await now()).screen === 'driving', told);
check('no key is stuck afterwards', await page.evaluate(() => {
  window.pch.input.update();
  const d = window.pch.input.drive;
  return d.throttle === 0 && !d.handbrake;
}));
await press('Escape', 'Escape');
check('Escape twice goes back to driving', (await now()).screen === 'driving');
// ---------------------------------------------------------------- another weather in the middle of a drive
/** The weather of this moment, whether the chosen one is still on its way, what the menu and the last message say about that, and what is on at the vehicle. */
const sky = () => page.evaluate(() => {
  const { conditions: { weather, coming, now, wet, clock }, vehicle } = window.pch;
  const [note, message] = ['.soon', '.toast.shown'].map((q) => document.querySelector(q)).map((n) => (n?.checkVisibility() ? n.textContent : null));
  return { weather, coming, rain: +now.rain.toFixed(3), fog: +now.fog.toFixed(5), wet: +wet.toFixed(3), clock, ...vehicle.outside, note, message };
});
const choose = (name) => page.locator('.conditions').getByRole('radio', { name }).click(); // on the other sign there is a Fog Meadow
await press('Escape');
let w = [await sky()];
check('in the pause menu nothing is said about the weather as long as it is the one outside', w[0].note === '' && !w[0].coming, w);
const lies = () => page.locator('.weathers label').first().evaluate((n) => n.getBoundingClientRect().top);
const place = await lies();
await choose('Rain');
await choose('an hour goes by in two minutes');
await page.getByRole('radio', { name: 'Rain' }).focus();
await frames(36); // four seconds
w.push(await sky());
check('another one is only announced there, and no card moves for that',
  w[1].weather === 'rain' && w[1].note === 'Moves in as you drive on' && w[1].coming && w[1].rain === 0 && w[1].wet === 0 && w[1].headlights === 'off' && await lies() === place, w);
await picture('announced');
await choose('Clear');
await frames(1);
w = [await sky()];
await choose('Rain');
await frames(1);
w.push(await sky());
check('whoever changes his mind before driving on has chosen nothing', w[0].note === '' && !w[0].coming && w[1].coming, w);
await orders();
await press('Enter');
told = await orders();
w = [await sky()];
check('Enter goes on with the drive, and a message says that the rain is on its way',
  JSON.stringify(told) === '[["resume"]]' && (await now()).screen === 'driving' && w[0].message === 'Rain is moving in' && w[0].rain === 0, { w, told });
await frames(36);
w.push(await sky());
check('after four seconds the first drops fall, the wipers move and the headlights are on', w[1].rain > 1 && w[1].rain < 3 && w[1].wipers === 1 && w[1].headlights === 'low' && w[1].wet < 0.1, w[1]);
const minutes = (w[1].clock - w[0].clock) * 60;
await press('Escape');
await frames(1);
w = [await sky()];
await frames(18);
w.push(await sky());
check('the menu stops the weather half way, and says that it is still coming', w[1].note === 'Moves in as you drive on' && w[1].rain === w[0].rain && w[1].coming, w);
check('the clock stands still while the menu is open. On the road it runs as fast as it was told: two minutes in four seconds', w[1].clock === w[0].clock && Math.abs(minutes - 2) < 0.05, { w, minutes });
await press('Escape');
await frames(1);
w = [await sky()];
await frames(210);
w.push(await sky());
check('nobody is told the same twice, and in the end it rains as it always does', w[0].message === null && !w[1].coming && w[1].rain === 6 && w[1].wet > 0.2, w);
await press('Escape');
await choose('Clear');
await choose('The clock runs in real time');
await press('Escape');
const clears = (await sky()).message;
await frames(90); // ten seconds
w = [await sky()];
await press('Escape');
await choose('Fog');
await press('Escape');
await frames(2);
w.push(await sky());
check('half way back to clear weather the player takes fog: the rain goes on ending, and the fog begins',
  clears === 'Clearing up' && w[0].rain > 1.5 && w[0].rain < 4 && w[1].message === 'Fog is rolling in' && Math.abs(w[1].rain - w[0].rain) < 0.2 && w[1].fog > 0 && w[1].fog < 0.001, { clears, w });
await press('Escape');
await page.locator('.place', { hasText: 'Hurricane Point' }).click();
await press('Enter');
await frames(2);
w = [await sky()];
check('a new drive begins with the chosen weather at once', !w[0].coming && w[0].fog === 0.015 && w[0].rain === 0 && w[0].wet === 0.15 && w[0].message === null, w);
await clear();
await press('Escape');
await choose('Clear');
await page.locator('.place', { hasText: 'Bixby Creek Bridge' }).click();
await press('Enter');
await clear();
await frames(1);
w = [await sky()];
check('and so does the next one', !w[0].coming && w[0].fog === 0 && w[0].wet === 0 && w[0].headlights === 'off', w);
await orders();

// ---------------------------------------------------------------- route map
await press('KeyM');
check('M opens the map', (await now()).panel === 'map');
await press('KeyM');
check('M closes it', (await now()).panel === null);
await press('KeyM');
const from = (await now()).s;
for (let k = 0; k < 10; k++) await press('ArrowRight');
await picture('map');
await press('Enter');
told = await orders();
check('ten arrow presses and Enter jump a mile', told[0]?.[0] === 'jump' && Math.abs(told[0][1] - from - 1609) < 170, told);
await clear();
await press('KeyM');
await page.waitForFunction(() => window.pch.ui.built.map.view); // drawn
const spot = await page.evaluate(() => {
  const { map } = window.pch.ui.built;
  const { view } = map;
  const q = window.pch.section.road.at(20000);
  const r = map.canvas.getBoundingClientRect();
  return { x: r.left + (q.x - view.x0) * view.scale, y: r.top + (q.z - view.z0) * view.scale };
});
await page.mouse.click(spot.x, spot.y);
told = await orders();
check('a click on the road jumps there', told[0]?.[0] === 'jump' && Math.abs(told[0][1] - 20000) < 30, told);
await frames(3);
await press('KeyM');
await page.waitForTimeout(100);
await page.mouse.click(300, 250);
told = await orders();
check('a click on the open sea does nothing', told.length === 0 && (await now()).panel === 'map', told);
await page.getByRole('button', { name: 'Rocky Creek Bridge' }).click();
told = await orders();
check('a name on the map drives there', told[0]?.[0] === 'start' && told[0][1].landmark === 'rocky-creek', told);
await clear();
await press('KeyM');
await page.waitForTimeout(100);
const trailSigns = await page.evaluate(() => {
  const land = document.querySelector('.map-land').getBoundingClientRect();
  return [...document.querySelectorAll('.map-trails button')].map((n) => { const r = n.getBoundingClientRect(); return { says: n.textContent, level: n.querySelector('.difficulty').getAttribute('aria-label'), inside: r.left > land.left && r.right < land.right && r.top > land.top && r.bottom < land.bottom }; });
});
check('the map shows the trails by their names and how difficult they are', trailSigns.map(({ says, level, inside }) => [says, level, inside]).join('|') === 'Fog Meadow,Easy,true|Steelhead,Medium,true|Condor Ladder,Difficult,true', trailSigns);
for (const [width, height] of [[1707, 960], [1024, 600], [390, 844], [844, 390]]) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(150);
  const near = await page.evaluate(() => document.querySelectorAll('.map-trails .visually-hidden').length);
  const lies = await crowded('.map-trails button', '.map-names button', '.map-scale', '.map > .button');
  check(`in a window of ${width} by ${height} the signs of the trails are whole and lie on nothing else${width < 1000 ? ', without their names' : ''}`, lies.length === 0 && near === (width < 1000 ? 3 : 0), { near, lies });
}
await page.setViewportSize({ width: 1280, height: 720 });
await page.waitForTimeout(150);
await page.locator('.map-trails button', { hasText: 'Fog Meadow' }).hover();
const reads = await page.locator('.map-readout').textContent();
check('and tells more about the one under the mouse', /Click to drive there.*Fog Meadow Trail.*Easy trail, 1\.5 mi, up to \d+ ft above the sea/.test(reads), reads);
await page.locator('.map-trails button', { hasText: 'Fog Meadow' }).click();
told = await orders();
check('a click goes there', told[0]?.[0] === 'start' && told[0][1].landmark === 'fog-meadow', told);
await clear();

// ---------------------------------------------------------------- controls panel and quality
await press('Escape', 'Tab');
const before = (await now()).focus;
await press('KeyH');
u = await now();
check('H opens the controls over the menu', u.panel === 'help' && u.focus.startsWith('BUTTON Close'), u);
const help = [await helpPage()];
const samples = [];
for (const [width, height, text = 16] of [...WINDOWS, [320, 568], ...LARGE]) {
  await page.setViewportSize({ width, height });
  await textSize(text);
  const seen = [];
  for (let k = 0; k < 7; k++) {
    await picture(`help-${k}-${width}-${text}`);
    if ([2, 3, 4, 5].includes(k) && width === 1280 && text === 16) help.push(await helpPage());
    const { sideways, down } = await page.evaluate(() => {
      const sheet = document.querySelector('.pages');
      return { sideways: sheet.scrollWidth - sheet.clientWidth, down: sheet.scrollHeight - sheet.clientHeight };
    });
    seen.push({ sideways, down, outside: await crowded('.help'), cutOff: await cutOff('.help') });
    const { plates, beyond } = await samplePlates();
    if (plates) samples.push({ window: `${width} by ${height}${largeText(text)}`, plates, beyond });
    await press('ArrowRight');
  }
  if (width === 1280 && text === 16) help.push(await helpPage());
  await press(...Array(7).fill('ArrowLeft'));
  const narrow = width <= 680 || text > 16;
  const fits = seen.every((q) => q.sideways === 0 && (narrow || q.down === 0) && q.outside.length === 0 && q.cutOff.length === 0);
  check(`the help pages fit a window of ${width} by ${height}${largeText(text)}${narrow ? ', where they scroll' : ''}`, fits, seen);
}
check('the samples of the car\'s and of the truck\'s gauges are there in all of them, and on another page those of a 4x4, with every row',
  samples.map((q) => q.plates).join('') === '21'.repeat(WINDOWS.length + 1 + LARGE.length) && samples.every((q) => !q.beyond.length), samples);
await textSize(16);
await page.setViewportSize({ width: 1280, height: 720 });
await page.getByRole('tab', { name: 'Dashboard' }).click();
const tab = await page.getByRole('tab', { name: 'Dashboard' }).evaluate((n) => { const { color, backgroundColor } = getComputedStyle(n); return `${window.rgb(color)} on ${window.rgb(backgroundColor)}`; });
check('the name of the chosen page can be read while the mouse is on it', tab === `${WHITE} on 20,25,27`, tab);
help.splice(1, 0, await helpPage());
check('it has seven pages, for arrow keys and for the mouse', help.map((p) => `${p.pages} ${p.tab}`).join() === '1 Controls,1 Dashboard,1 Truck,1 Off-Road,1 Modes,1 Weather,1 Traffic', help);
const offroad = help.splice(3, 1)[0];
check('one of them is about the 4x4s: their keys, the trails, what helps where, water, the winch, the plate, and what to do when stuck',
  offroad.parts === 'Keys,The trails,Before you turn off,Rocks and ledges,Steep hills,Water,The winch,How it stands,Stuck', offroad);
check('they explain the gauges, also those in the cabin, bends, going downhill, coupling and backing up',
  /In the driver's seat.*Truck gauges/.test(help[1].parts) && help[2].parts === 'Taking bends,Going downhill,Uncoupling the trailer,Backing up,Coupling the trailer', help);
check('and how to drive on wet roads, in fog and in the dark', help[4].parts === 'Time and weather,Wet roads,Deep puddles,The truck in the rain,Fog and darkness,Lights and wipers', help[4]);
check('and the deliveries and the driving school', help[3].parts === 'Free Drive,Off-Road,Delivery,Points,Driving School,Backing a trailer,Starting again', help[3]);
const about = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.help [data-page=Traffic] section')].map((n) => [n.firstChild.textContent, n.textContent])));
check('and how to get along with the others: what helps after a crash, and that auto-drive does not overtake',
  help[5].parts === 'How much traffic,Keeping your distance,After a crash,Auto-drive,Signals and horn,Letting others by' && /Press R\. .*back in your lane.*wrecks/.test(about['After a crash'])
    && /P switches it on.*does not overtake.*press R/.test(about['Auto-drive']) && /Hazard lights8Horn/.test(about['Signals and horn']), { about, help: help[5] });
await press('Escape', 'KeyH');
check('the page that was open is still open the next time', (await helpPage()).tab === 'Dashboard' && (await now()).focus.startsWith('BUTTON Close'), await helpPage());
await press('Escape');
u = await now();
check('Escape closes them and gives the focus back', u.panel === null && u.screen === 'paused' && u.focus === before, u);

/** What a message says about the sound, whether the switch in the menu is on, how loud the game is, and what the browser remembers. */
const loud = async () => {
  await frames(2);
  return page.evaluate(() => {
    const said = document.querySelector('.toast.shown')?.textContent ?? '';
    window.pch.ui.toasts.hide();
    return [said, document.querySelector('#sound-on').checked, window.pch.sound.volume, ...['sound', 'volume'].map((name) => localStorage.getItem(`pch.${name}`))].join();
  });
};
await loud();
const sounds = [];
for (const key of ['KeyH', 'Digit0', 'Digit0', 'Escape', 'KeyM', 'Digit0', 'Digit0', 'Escape', 'Digit0', 'Digit0']) { await press(key); if (key === 'Digit0') sounds.push(await loud()); }
check('0 turns the sound off and on in the help and on the map as well, and a message says so. In the menu the switch shows it',
  sounds.join('; ') === 'Sound off,false,0.8,off,; Sound on,true,0.8,on,; Sound off,false,0.8,off,; Sound on,true,0.8,on,; ,false,0.8,off,; ,true,0.8,on,', sounds);
await page.getByRole('slider', { name: 'Volume' }).focus();
const faint = [];
for (const key of ['Home', 'Digit0', 'Digit0', 'Home', 'ArrowRight', 'Home']) { await press(key); faint.push(await loud()); }
await page.locator('#sound-on').click();
faint.push(await loud());
check('at volume 0 the switch is off, and whoever turns the sound on hears something again', faint.join('; ')
  === ',false,0,on,0.00; ,true,0.8,on,0.80; ,false,0.8,off,0.80; ,false,0,off,0.00; ,true,0.05,on,0.05; ,false,0,on,0.00; ,true,0.8,on,0.80', faint);
await choose('Rain');
await press('Escape');
await frames(60); // while the scenery is made anew the rain is on its way
const under = await sky();
await press('Escape');
await orders();
await page.locator('input[name=quality]:checked').focus();
await press('ArrowRight', 'ArrowRight', 'ArrowLeft');
await page.waitForTimeout(700);
told = await orders();
check('running through the qualities rebuilds once', JSON.stringify(told) === '[["setQuality","medium"]]', told);
check('the choice is remembered', await page.evaluate(() => localStorage.getItem('pch.quality') === 'medium'));
await press('ArrowLeft');
await page.waitForTimeout(700);

// ---------------------------------------------------------------- trouble with the map
await press('Escape');
await clear();
w = [await sky()];
await frames(230);
w.push(await sky());
check('with another picture quality the weather goes on coming from where it was', under.coming && under.rain > 2 && under.rain < 4 && w[0].rain >= under.rain && !w[1].coming && w[1].rain === 6, { under, w });
await press('Escape');
await choose('Clear');
await press('Escape');
await page.evaluate(() => { window.pch.conditions.begin(); });
await page.evaluate(() => Object.defineProperty(window.pch.section, 'stats', { configurable: true, get: () => ({ packs: 1, loading: 0, failed: 1, tiles: 1 }) }));
await page.waitForTimeout(2100);
await frames(2);
check('a failed map download is explained', /internet/.test(await page.locator('.hint').textContent()));
await page.evaluate(() => { delete window.pch.section.stats; });
await page.waitForTimeout(2100);
await frames(2);
check('and the warning goes away', await page.locator('.hint').isHidden());

// ---------------------------------------------------------------- jumping while auto-drive is on
const jumps = await page.evaluate(async () => {
  const g = window.pch;
  g.renderer.render = () => {}; // drawing is slow without a graphics card, and not needed here
  const arrive = async () => {
    for (let t = performance.now(); (g.state !== 'driving' || g.ui.blocking) && performance.now() - t < 40000;) { g.frame(1 / 30); await new Promise((r) => setTimeout(r, 5)); }
  };
  const drive = () => {
    let widest = 0;
    for (let k = 0; k < 240; k++) { g.frame(1 / 30); widest = Math.max(widest, Math.abs(Math.abs(g.where().d) - 1.8)); }
    return { widest: +widest.toFixed(2), way: g.where().direction, s: Math.round(g.where().s), mph: Math.round(g.vehicle.speed * 2.237) };
  };
  g.start('point-sur', -1);
  await arrive();
  g.setAutodrive(true);
  const north = drive();
  g.start('bixby', 1);
  await arrive();
  const south = drive();
  g.start('hurricane-point', -1);
  await arrive();
  g.input.events.emit('press', 'nextLandmark');
  await arrive();
  const hopped = drive();
  g.setAutodrive(false);
  delete g.renderer.render;
  return { north, south, hopped, bixby: g.landmarks.find((l) => l.id === 'bixby').s };
});
check('auto-drive keeps its lane after starting again the other way', jumps.north.way === -1 && jumps.south.way === 1 && jumps.south.widest < 0.5 && jumps.south.mph > 20, jumps);
check('N goes to the next landmark ahead, northbound too', jumps.hopped.way === -1 && jumps.hopped.widest < 0.5 && jumps.hopped.s > jumps.bixby && jumps.hopped.s < 14398, jumps);

// ---------------------------------------------------------------- far from the road
const far = await page.evaluate(async () => {
  const g = window.pch;
  const { road } = g.section;
  // the flats below the lighthouse, about 600 m from the highway
  const side = [500, 550, 600, 650, 700].map((d) => ({ d, ...road.offset(21700, d) })).find((q) => g.world.ctx.ground.terrain(q.x, q.z)?.height > 3);
  const drop = () => {
    const y = g.world.ctx.ground.terrain(side.x, side.z).height + 0.5;
    g.origin.focus(side.x, side.z);
    g.vehicle.place(side.x, y, side.z, road.at(21700).heading);
  };
  g.renderer.render = () => {}; // drawing is slow without a graphics card, and not needed here
  for (let t = performance.now(); g.state !== 'driving' && performance.now() - t < 40000;) { g.frame(1 / 30); await new Promise((r) => setTimeout(r, 5)); }
  drop();
  let solid = false;
  for (let t = performance.now(), k = 0; performance.now() - t < 40000 && !(solid && !g.ui.fog.up && k > 60); k++) {
    if (!solid) { solid = g.colliders.update(side.x, side.z); drop(); }
    g.frame(1 / 30);
    await new Promise((r) => setTimeout(r, 5));
  }
  delete g.renderer.render;
  const p = g.vehicle.object.position;
  const near = road.nearest(g.origin.toMapX(p.x), g.origin.toMapZ(p.z));
  return { away: near.distance, s: near.s, where: g.where().s, blocking: g.ui.blocking };
});
check('driving goes on far from the road', far.away > 420 && !far.blocking && Math.abs(far.where - far.s) < 1, far);
await press('KeyR');
await frames(3);
await clear();
u = await now();
check('R goes to the nearest road from there', Math.abs(u.s - far.s) < 30 && u.state === 'driving', { ...u, far });

// ---------------------------------------------------------------- the next visit
await press('Escape');
await choose('Fog');
await page.getByRole('radio', { name: 'The clock stands still' }).click();
await slider.fill(String(22.5 * 60));
await page.reload({ waitUntil: 'domcontentloaded' });
const dimmed = await page.evaluate(() => [document.querySelector('#ui').classList.contains('night'), window.rgb(getComputedStyle(document.querySelector('.loading')).color).join()]);
await page.waitForFunction(() => document.body.dataset.state === 'loaded');
await frames(1);
o = await outside();
check('the next visit begins with the time, the clock and the weather that were chosen',
  o.says === '10:30 PM, Night, clock stopped' && o.weather === 'fog' && o.sight < 300 && o.runs === 0 && o.night, o);
check('and at night already the first page is a dark one', dimmed.join('; ') === 'true; 205,210,204', dimmed);

checkConsole(problems, /vehicles\/(tractor|trailer)\.glb|ERR_FAILED/); // these downloads were cut off by the test
await browser.close();
finish(server);
