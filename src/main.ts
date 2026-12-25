import { VIEWS } from './cameras/CameraRig';
import type { QualityName } from './config/graphics';
import { Game } from './game/Game';
import { suggestQuality } from './render/suggestQuality';
import { showError } from './ui/ErrorScreen';
import './ui/ui.css';
import { VEHICLES, type VehicleId } from './vehicles/catalog';

const query = new URLSearchParams(location.search);
const saved = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const chosen = [query.get('quality'), saved('pch.quality')].find((q): q is QualityName => q === 'low' || q === 'medium' || q === 'high');
const vehicle = [query.get('vehicle'), saved('pch.vehicle')].find((v): v is VehicleId => VEHICLES.some(({ id }) => id === v));
const view = [query.get('view'), saved('pch.view')].flatMap((v) => VIEWS.filter((known) => known === v))[0];
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const host = document.querySelector<HTMLElement>('#ui')!;
const status = document.body.dataset;

const fail = (e: unknown): void => {
  const started = status.state === 'loaded';
  status.state = 'failed';
  console.error(e);
  showError(host, e, started);
};

try {
  const game = new Game(canvas, host, import.meta.env.BASE_URL, chosen ?? suggestQuality(), vehicle, view);
  // for the automated tests and the browser console
  (window as unknown as { pch: Game }).pch = game;
  // The graphics driver was reset, or the computer slept, and everything on the card is gone. Browsers usually bring it back
  // within a second.
  let patience = 0;
  canvas.addEventListener('webglcontextlost', () => {
    game.graphicsLost();
    patience = window.setTimeout(() => fail(new Error('The graphics card stopped drawing')), 10000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(patience);
    if (status.state !== 'failed') game.graphicsRestored();
  });
  await game.load(query.get('map') ?? undefined);
  if (!query.has('manual')) {
    let last = performance.now();
    const loop = (now: number) => {
      if (status.state === 'failed') return;
      requestAnimationFrame(loop);
      try {
        const gap = Math.max(0, now - last);
        game.frame(Math.min(0.25, gap / 1000));
        game.pace(gap);
      } catch (e) {
        fail(e);
      }
      last = now;
    };
    requestAnimationFrame(loop);
  }
  if (status.state !== 'failed') status.state = 'loaded';
} catch (e) {
  fail(e);
}
