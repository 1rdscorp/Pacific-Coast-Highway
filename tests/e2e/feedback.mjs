// The motor of a steering wheel, as the page sees it: with a pretended MOZA R5, and a pretended wire to the Windows program (windows/preload.cjs).
//   node tests/e2e/feedback.mjs [folder for pictures] [low|medium|high]
import { mkdirSync } from 'node:fs';
import { MOZA, move, pads, plug } from './fakePads.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [pictures, quality = 'low'] = process.argv.slice(2);
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const wire = (page) => page.addInitScript(() => {
  window.told = [];
  window.asked = [];
  window.pchDesktop = { wheel: { tell: (line) => window.told.push(line), hear: (listener) => { window.says = listener; } },
    window: { full: (on) => window.asked.push(on), quit: () => window.asked.push('quit'), hear: (listener) => { window.fills = listener; } } };
});
const query = `manual&quality=${quality}&vehicle=car&traffic=none&weather=clear`;
const { browser, page, problems } = await open(server.url, { query, ui: true, before: async (p) => { await pads(p, 'windows'); await wire(p); } });
const frames = (n) => page.evaluate((n) => window.inPage.unpainted(() => { for (let k = 0; k < n; k++) window.pch.frame(1 / 60); }), n);
const told = () => page.evaluate(() => window.told.splice(0).filter((line) => line !== 'look'));
const news = () => page.locator('.wheel-news').innerText().then((text) => text.replace(/\s+/g, ' '));
const says = async (news) => { await page.evaluate((news) => window.says(news), news); await frames(2); };
const picture = async (name) => { if (pictures) await page.screenshot({ path: `${pictures}/${name}.png` }); };
const motor = () => page.locator('.motor').innerText();

await frames(3);
const buttons = () => page.locator('.desktop .button').allTextContents();
check('in the Windows version the menu has buttons for a window and for the end', (await buttons()).join() === 'Show in a window,Quit', await buttons());
await page.locator('.desktop .button').first().click();
await page.evaluate(() => window.fills(false));
check('the first one changes with the window', (await buttons()).join() === 'Full screen,Quit', await buttons());
await page.locator('.desktop .button').first().click();
await page.getByRole('button', { name: 'Quit', exact: true }).click();
check('and they ask for the right things', JSON.stringify(await page.evaluate(() => window.asked)) === '[false,true,"quit"]', await page.evaluate(() => window.asked));
for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 600], [640, 400]]) {
  await page.setViewportSize({ width, height });
  await frames(2);
  const hidden = await page.evaluate(() => {
    const plate = document.querySelector('.setup').getBoundingClientRect();
    return [...document.querySelectorAll('.setup .more .button, .setup .sound, .setup .quality label')].filter((b) => { const r = b.getBoundingClientRect(); return !r.width || r.right > plate.right + 1 || r.bottom > plate.bottom + 1 || b.scrollWidth > b.clientWidth + 1; }).map((b) => b.textContent);
  });
  check(`they have room in a window of ${width} by ${height}`, !hidden.length, hidden);
  await picture(`menu-${width}`);
}
await page.setViewportSize({ width: 1280, height: 720 });
await frames(2);
check('without a wheel it is only asked what there is', await page.evaluate(() => window.told.includes('look')) && (await told()).length === 0);
await frames(30);
check('and the menu says that there is none', /No steering wheel/.test(await news()), await news());
for (const line of ['seen 045e 028e 0 Some Pad', 'seen 346e 0014 1 MOZA R5 Base', 'looked']) await says(line);
await frames(30);
check('a wheel that only Windows sees so far: the menu says what to do', /MOZA R5 Base found\. Press any button on it/.test(await news()), await news());
await plug(page, 0, { ...MOZA, id: 'MOZA R5 Base (Vendor: 346e Product: 0014)' });
await move(page, 0, { b3: 1 });
await frames(2);
await move(page, 0, { b3: 0 });
await frames(2);
check('the wheel is asked for by its numbers', (await told()).join() === 'open 346e 0014 0');
await says('open MOZA R5 Base');
const hint = (await page.locator('.toast').allTextContents()).join();
check('in the menu, which says it anyway, no message tells what the wheel can do', !/push back/.test(hint), hint);

await frames(30);
check('the menu says that the feedback is off, with a button for it', /MOZA R5: feedback is off.*Switch it on/.test(await news()), await news());
await picture('menu-wheel');
await page.setViewportSize({ width: 1024, height: 600 });
await frames(30);
await picture('menu-wheel-small');
await page.setViewportSize({ width: 1280, height: 720 });
await told();
await page.getByRole('button', { name: 'Switch it on' }).click();
await frames(30);
check('that button does it', (await told()).join() === 'slack,try' && /Hands off/.test(await news()), await news());
await says('tried busy');
await frames(30);
check('and if that has not worked the menu says why', /Let go of the wheel.*Try again/.test(await news()), await news());
await page.getByRole('button', { name: 'Change controls' }).click();
await page.getByText('Wheel and pedals', { exact: true }).first().click();
await frames(2);
const before = await motor();
await picture('new');
check('the page says so too, and has a button for it', /Let go of the wheel/.test(before) && /Switch the feedback on/.test(before), before);
await told();
await page.getByRole('button', { name: 'Switch the feedback on' }).click();
await frames(2);
check('the button tries out which way the motor works', (await told()).join() === 'slack,try' && /Hands off/.test(await motor()), await motor());
await says('tried 0');
check('if the wheel does not move the page says what may help', /did not move/.test(await motor()), await motor());
await page.getByRole('button', { name: 'Switch the feedback on' }).click();
await says('tried -1 1');
await picture('ready');
check('and then it pushes back', /pushes back/.test(await motor()), await motor());
check('and there is a slider for how stiff it is', await page.getByText('How heavy your wheel is to turn').isVisible());
check('and there is a button for a wheel that runs to one side', await page.getByRole('button', { name: 'Reverse it' }).isVisible());
check('that is remembered', await page.evaluate(() => JSON.stringify(localStorage).includes('motor')));
await page.keyboard.press('Escape');
await frames(30);
await told();
await page.getByRole('button', { name: 'Feel it' }).click();
check('a button in the menu shakes the wheel', (await told()).join() === 'shake');
check('then the menu says that it is on', /MOZA R5: feedback is on, 80%/.test(await news()), await news());

await page.locator('.go .button').first().click();
await page.evaluate(() => window.inPage.arrive());
await told();
await move(page, 0, { a2: 0 }); // the gas pedal, half way
await frames(20);
await move(page, 0, { a2: 1 });
await frames(300);
await told();
await move(page, 0, { a0: 0.03 }); // hands do not jump
await frames(3);
await move(page, 0, { a0: 0.12 });
await frames(40);
const lines = await told();
const last = lines.at(-1)?.split(' ') ?? [];
check('in a bend to the right it is pushed to the left, once per frame, by a motor that works the other way round', lines.length >= 38 && last[0] === 'force' && last[1] === '-1' && lines.slice(-30).reduce((sum, line) => sum + Number(line.split(' ').at(-1)), 0) / 30 < -0.02, lines.at(-1));
check('with the place where the wheel of the car is at its end', Number(last[7]) === 0.98 && Number(last[8]) === 1, last);
check('with the place of the wheel', Math.abs(Number(last[6]) - 0.12) < 0.02, last);
// how far the force jumps from one frame to the next, at so many metres to the right of the middle of the road, m/s
const shakes = async (aside, speed) => {
  await page.evaluate(([aside, speed]) => {
    const { section: { road }, vehicle } = window.pch;
    const s = 10870;
    const p = road.offset(s, aside);
    vehicle.place(p.x, road.height(s, aside), p.z, road.at(s).heading, speed);
  }, [aside, speed]);
  await move(page, 0, { a0: 0 });
  await frames(12);
  await told();
  await frames(24);
  const forces = (await told()).filter((line) => line.startsWith('force')).map((line) => Number(line.split(' ').at(-1)));
  return { least: Math.min(...forces), most: Math.max(...forces), shakes: Math.max(...forces.slice(1).map((v, k) => Math.abs(v - forces[k]))) };
};
const [lane, line, idling] = [await shakes(1.85, 18), await shakes(0.8, 18), await shakes(1.85, 0)];
check('in the lane smooth asphalt is hardly felt', lane.shakes < 0.04, lane);
check('on the double yellow line the wheel rumbles', line.shakes > 0.15 && line.shakes > 8 * lane.shakes, line);
check('and an idling engine is not felt', Math.max(Math.abs(idling.least), Math.abs(idling.most)) < 0.03 && idling.shakes < 0.005, idling);

const cursor = () => page.evaluate(() => getComputedStyle(document.querySelector('#view')).cursor);
await page.mouse.move(500, 300);
await page.mouse.move(520, 310);
await frames(2);
const seen = await cursor();
await frames(150);
check('the mouse pointer goes away while nobody uses the mouse', seen !== 'none' && await cursor() === 'none', [seen, await cursor()]);
await page.mouse.move(560, 330);
await frames(2);
check('and is back when it moves', await cursor() !== 'none', await cursor());
await frames(150);
await page.keyboard.press('Escape');
await frames(3);
check('in the menu it goes slack', (await told()).at(-1) === 'slack');
check('and the pointer is there', await cursor() !== 'none', await cursor());
await page.locator('.journey > .button').click();
await move(page, 0, { a0: 0.05 });
await frames(20);
check('and pushes again on the road', (await told()).at(-1)?.startsWith('force'));
const stiffness = async () => (await told()).at(-1).split(' ').slice(3, 6).map(Number);
await frames(2);
const normal = await stiffness();
await page.evaluate(() => window.pch.input.controls.turn('wheelStiffness', 2));
await frames(4);
const stiff = await stiffness();
check('a stiffer wheel takes more to turn', stiff[1] > 1.6 * normal[1] && stiff[2] > 1.4 * normal[2], [normal, stiff]);
await page.keyboard.press('KeyP');
await frames(5);
check('while auto-drive steers it is slack', (await told()).at(-1) === 'slack');
checkConsole(problems);

const plain = await open(server.url, { query, ui: true, before: (p) => pads(p, 'windows'), browser });
await plug(plain.page, 0, MOZA);
await move(plain.page, 0, { b3: 1 });
await plain.page.evaluate(() => { for (let k = 0; k < 4; k++) window.pch.frame(1 / 60); });
await plain.page.getByRole('button', { name: 'Change controls' }).click();
await plain.page.getByText('Wheel and pedals', { exact: true }).first().click();
await plain.page.evaluate(() => { for (let k = 0; k < 4; k++) window.pch.frame(1 / 60); });
check('a browser has none of those buttons, and no line about the wheel', await plain.page.locator('.desktop').count() === 0 && await plain.page.locator('.wheel-news').isHidden());
const words = await plain.page.locator('.limits').allInnerTexts().then((all) => all.join(' '));
check('in a browser the page says that the Windows version can do that, and has no button and no slider for it', /browsers cannot/.test(words) && !(await plain.page.locator('.motor').isVisible()) && !(await plain.page.getByText('How strong everything is that you feel').isVisible()), words);
await browser.close();
finish(server);
