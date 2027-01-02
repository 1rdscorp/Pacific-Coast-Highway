/** The route map: where the signs of the trails go in windows of every shape. */
import { beforeAll, expect, it } from 'vitest';
import type { Byway } from '../../src/map/Byway';
import { placeSigns, type Box } from '../../src/ui/map/labels';
import { fitView, screenX, screenY } from '../../src/ui/map/picture';
import { RouteOutline } from '../../src/ui/map/RouteOutline';
import { loadByways, loadRoad } from './helpers';

let route: RouteOutline;
let smaller: { byway: Byway; line: RouteOutline }[];
beforeAll(async () => {
  route = new RouteOutline(await loadRoad());
  smaller = (await loadByways()).map((byway) => ({ byway, line: new RouteOutline(byway) }));
});

/** How large the land on the map is in these windows, how large the text, and where the scale and the button Close lie on it: read off the page. On a phone the signs do without their names. */
const WINDOWS: Record<string, { width: number; height: number; unit: number; bare?: boolean; taken: Box[] }> = {
  '1366 x 768': { width: 1320, height: 558, unit: 16.4, taken: [{ left: 1137, top: 499, right: 1302, bottom: 540 }, { left: 1192, top: 18, right: 1302, bottom: 63 }] },
  '390 x 844, a phone': { width: 390, height: 454, unit: 15, bare: true, taken: [{ left: 231, top: 13, right: 374, bottom: 51 }] },
  '844 x 390, the same on its side': { width: 802, height: 227, unit: 15, bare: true, taken: [{ left: 675, top: 173, right: 786, bottom: 211 }, { left: 684, top: 17, right: 786, bottom: 58 }] },
};

it.each(Object.keys(WINDOWS))('the signs of the trails hide no road, nor each other, and are whole in a window of %s', (name) => {
  const { width, height, unit, bare, taken } = WINDOWS[name]!;
  const view = fitView(width, height, route, Infinity);
  const trails = smaller.filter(({ byway }) => byway.level).map(({ byway, line }) => ({ line, width: unit * (bare ? 1.7 : 1.9 + byway.short.length * 0.52) }));
  const signs = placeSigns(trails, [route, ...smaller.map(({ line }) => line)], taken, view, unit * 1.7, unit * 0.55);
  expect(signs).toHaveLength(3);
  const boxes = signs.map(({ left, y }, k): Box => ({ left, top: y - unit * 0.85, right: left + trails[k]!.width, bottom: y + unit * 0.85 }));
  boxes.forEach((box, k) => {
    expect(Math.min(box.left, box.top, width - box.right, height - box.bottom), 'inside the window').toBeGreaterThanOrEqual(0);
    for (const other of [...taken, ...boxes.slice(k + 1)]) expect(box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top, 'clear of everything else').toBe(true);
    for (const line of [route, ...smaller.map((one) => one.line)]) {
      for (let p = 0; p < line.count; p++) {
        const [x, y] = [screenX(view, line.x[p]!), screenY(view, line.z[p]!)];
        expect(x > box.left && x < box.right && y > box.top && y < box.bottom, `${trails[k]!.line.road === line.road ? 'its own trail' : 'a road'} at ${line.s[p]} m`).toBe(false);
      }
    }
    const { nodeX, nodeY } = signs[k]!;
    expect(Math.hypot(nodeX - box.left, nodeY - signs[k]!.y), 'not far from its trail').toBeLessThan(unit * 3);
  });
});
