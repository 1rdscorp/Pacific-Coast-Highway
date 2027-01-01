// The smaller roads that leave the highway, as a player finds them: on the start screen, on the display, on the map, and under the wheels.
//   node tests/e2e/byways.mjs [folder for pictures] [low|medium|high]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [pictures, quality = 'low'] = process.argv.slice(2);
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, { query: `manual&quality=${quality}&vehicle=car&traffic=none&weather=clear`, ui: true });
const frames = (n, pause = 0) => page.evaluate(([n, pause]) => window.inPage.unpainted(async () => { for (let k = 0; k < n; k++) { window.pch.frame(1 / 60); if (pause && k % pause === 0) await window.inPage.wait(1); } }), [n, pause]);
const picture = async (name) => { if (pictures) { await page.evaluate(() => { for (let k = 0; k < 3; k++) window.pch.frame(1 / 60); }); await page.screenshot({ path: `${pictures}/${name}.png` }); } };
const where = () => page.evaluate(() => {
  const g = window.pch;
  const [x, z] = [g.origin.toMapX(g.vehicle.object.position.x), g.origin.toMapZ(g.vehicle.object.position.z)];
  const { byway, s, d, beyond } = g.section.roadAt(x, z);
  return { id: byway?.id ?? 'highway', s, d, beyond, long: (byway ?? g.section.road).length, speed: g.vehicle.speed, wheels: g.vehicle.wheelsDown, autodrive: g.autodrive, spot: document.querySelector('.spot').innerText.replace(/\s+/g, ' '), limit: document.querySelector('.display').innerText, said: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join() };
});
const begin = async (name, south = true) => {
  await page.locator('.side-roads label', { hasText: name }).click();
  await page.locator('.headings label').nth(south ? 0 : 1).click();
  await page.locator('.go .button').first().click();
  await page.evaluate(() => window.inPage.arrive());
  await frames(20);
  return where();
};
const menu = async () => { await page.keyboard.press('Escape'); await frames(3); };

await frames(3);
check('the start screen offers three smaller roads and three trails', (await page.locator('.side-roads label').allTextContents()).join() === 'Lighthouse road,Old Coast Road,Palo Colorado,Fog Meadow,Steelhead,Condor Ladder');
let at = await begin('Lighthouse road');
check('one of them is where the drive begins, on its asphalt', at.id === 'point-sur' && at.s < 30 && Math.abs(at.d) < 0.3 && at.wheels === 4, at);
check('the display has its name and its speed limit, and no postmile', /Point Sur Light Station Road/.test(at.spot) && /\b15\b/.test(at.limit) && await page.locator('.display .paddle').isHidden(), at);
await picture('light-station-road');

// from the last bend before the lighthouse on, by itself
await page.evaluate(() => { const g = window.pch; g.goTo(1780, 1, false, undefined, g.section.byways[0]); return window.inPage.arrive(); });
await page.keyboard.press('KeyP');
await frames(300, 10);
at = await where();
check('auto-drive drives there as well, in the middle', at.autodrive && at.id === 'point-sur' && at.speed > 3 && Math.abs(at.d) < 0.6, at);
for (let k = 0; k < 40 && !/end of this road/.test(at.said); k++) { await frames(120, 10); at = await where(); }
await frames(120, 10); // it says so while it still rolls the last bit
at = await where();
await frames(300, 10);
const later = await where();
check('and stays in front of the lighthouse', later.autodrive && later.id === 'point-sur' && later.long - later.s < 30 && Math.abs(later.speed) < 0.05 && Math.abs(later.s - at.s) < 0.05, [at, later]);
await picture('lighthouse');

// into the ditch and back
const jumped = await page.evaluate(async () => {
  const g = window.pch, b = g.section.byways.find((q) => q.id === 'old-coast-road');
  g.goTo(5000, -1, false, undefined, b);
  await window.inPage.arrive();
  const p = b.offset(5000, 9);
  g.vehicle.place(p.x, g.world.ctx.ground.height(p.x, p.z) + 0.4, p.z, b.at(5000).heading, 0);
  return true;
});
await frames(90, 10);
await page.keyboard.press('KeyR');
await page.evaluate(() => window.inPage.arrive());
at = await where();
check('the key for getting back on the road leads to the road that one has left', jumped && at.id === 'old-coast-road' && Math.abs(at.s - 5000) < 25 && Math.abs(at.d) < 0.4, at);
const facing = await page.evaluate(() => { const g = window.pch, b = g.section.byways.find((q) => q.id === 'old-coast-road'); const p = b.at(5000); const e = g.vehicle.object.matrixWorld.elements; return e[8] * p.tx + e[10] * p.tz; });
check('and in the direction in which one was going', facing < -0.9, facing);

// auto-drive is still on, and would drive away from where the next ones begin
await page.keyboard.press('KeyP');
await frames(3);
await menu();
at = await begin('Old Coast Road', false);
check('northbound the Old Coast Road begins at its other end', at.id === 'old-coast-road' && at.long - at.s < 30, at);
// out of the highway into a smaller road by hand
await page.evaluate(() => { const g = window.pch; g.goTo(9880, 1); return window.inPage.arrive(); });
const turned = await page.evaluate(() => {
  const g = window.pch, b = g.section.byways.find((q) => q.id === 'palo-colorado');
  const p = b.offset(4, 0);
  g.vehicle.place(p.x, b.height(4, 0), p.z, b.at(4).heading, 6);
  return b.name;
});
await page.keyboard.down('KeyW');
await frames(150, 10);
await page.keyboard.up('KeyW');
at = await where();
check('whoever turns into one is told its name and how long it is', at.said.includes(turned) && /3\.0 miles, a dead end with room to turn around/.test(at.said), at);

await page.keyboard.press('KeyM');
await frames(5);
await page.waitForTimeout(3000);
await frames(3);
const map = () => page.locator('.map-readout').innerText().then((text) => text.replace(/\s+/g, ' '));
check('the map says on which one the car is', /You are here Palo Colorado Road/.test(await map()), await map());
await picture('map');
const spot = await page.evaluate(() => {
  const { view, land } = window.pch.ui.built.map;
  const p = window.pch.section.byways.find((q) => q.id === 'old-coast-road').at(6000);
  const box = land.getBoundingClientRect();
  return [box.left + (p.x - view.x0) * view.scale, box.top + (p.z - view.z0) * view.scale];
});
await page.mouse.move(...spot);
await frames(2);
check('and what is where one points', /Old Coast Road 7\.\d mi of dirt road/.test(await map()), await map());
await page.mouse.click(...spot);
await page.evaluate(() => window.inPage.arrive());
at = await where();
check('a click on it starts there', at.id === 'old-coast-road', at);
checkConsole(problems);
await browser.close();
finish(server);
