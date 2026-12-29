import { VIEWS } from './cameras/CameraRig';
import { Conditions } from './conditions/Conditions';
import { PACES, WEATHERS, type PaceName, type WeatherName } from './config/conditions';
import type { QualityName } from './config/graphics';
import { LEVELS, type TrafficLevel } from './config/traffic';
import { recall, type Choice } from './core/remember';
import { Game } from './game/Game';
import { Health } from './game/Health';
import { suggestQuality } from './render/suggestQuality';
import { Sound } from './sound/Sound';
import { showError } from './ui/ErrorScreen';
import './ui/ui.css';
import { VEHICLES, type VehicleId } from './vehicles/catalog';

const query = new URLSearchParams(location.search);
/** What the address of the page asks for, and what the player has chosen the last time. The first one that makes sense counts. */
const wanted = (choice: Choice): (string | null)[] => [query.get(choice), recall(choice)];
const chosen = wanted('quality').find((q): q is QualityName => q === 'low' || q === 'medium' || q === 'high');
const vehicle = wanted('vehicle').find((v): v is VehicleId => VEHICLES.some(({ id }) => id === v));
const view = wanted('view').flatMap((v) => VIEWS.filter((known) => known === v))[0];
const weather = wanted('weather').find((w): w is WeatherName => !!w && Object.hasOwn(WEATHERS, w));
const clock = wanted('time').filter((t) => t !== null && t !== '').map(Number).find((t) => t >= 0 && t < 24);
const pace = wanted('pace').find((p): p is PaceName => !!p && Object.hasOwn(PACES, p));
/** Scripts that drive the game by themselves meet nobody unless they ask for it. */
const traffic = wanted('traffic').find((t): t is TrafficLevel => !!t && Object.hasOwn(LEVELS, t)) ?? (query.has('manual') ? 'none' : 'normal');
/** They also work in silence, unless they ask for sound. */
const sound = new Sound(query.has('manual') && !query.has('sound'));
sound.muted = wanted('sound').find((s) => s === 'on' || s === 'off') === 'off';
sound.volume = wanted('volume').filter((v) => v !== null && v !== '').map(Number).find((v) => v >= 0 && v <= 1) ?? sound.volume;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const host = document.querySelector<HTMLElement>('#ui')!;
const status = document.body.dataset;

/** `quality` is that of the picture which was too much for the graphics card, if that was the reason. */
const fail = (e: unknown, quality?: QualityName): void => {
  const started = status.state === 'loaded';
  status.state = 'failed';
  console.error(e);
  showError(host, e, { started, quality });
};

try {
  const conditions = new Conditions(weather, clock);
  if (pace) conditions.pace = PACES[pace];
  const game = new Game(canvas, host, import.meta.env.BASE_URL, chosen ?? suggestQuality(), vehicle, view, conditions, traffic, sound);
  // for the automated tests and the browser console
  (window as unknown as { pch: Game }).pch = game;
  const health = new Health(() => game.condition);
  health.tell(`draws with ${game.renderer.card}`);
  // The graphics driver was reset, or the computer slept, and everything on the card is gone. Browsers usually bring it back
  // within a second.
  let patience = 0;
  canvas.addEventListener('webglcontextlost', () => {
    health.tell('the graphics card has stopped');
    game.graphicsLost();
    patience = window.setTimeout(() => fail(new Error('The graphics card stopped drawing'), game.quality), 10000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(patience);
    health.tell('the graphics card is back');
    if (status.state !== 'failed') game.graphicsRestored();
  });
  const manual = query.has('manual');
  game.renderer.patient = !manual;
  if (manual) game.trafficSeed = 1;
  await game.load(query.get('map') ?? undefined);
  if (!manual) {
    let last = performance.now();
    const loop = (now: number) => {
      if (status.state === 'failed') return;
      requestAnimationFrame(loop);
      try {
        const gap = Math.max(0, now - last);
        game.frame(Math.min(0.25, gap / 1000));
        game.pace(gap);
        health.frame(gap);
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
