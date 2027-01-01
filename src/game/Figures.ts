/** How the game is doing, in figures: on the screen for whoever asks for them (F3), and in a few words for the log of the Windows version. */
import type { Game } from './Game';

/** They change so often, seconds, or nobody could read them. */
const EVERY = 0.5;
/** The time of the last frame counts so much in the smoothed one. */
const SHARE = 0.05;

export class Figures {
  /** The player wants to see them. */
  shown = false;
  /** What the scripts took in one frame, milliseconds: the last one, and smoothed. */
  scriptMs = 0;
  private frameMs = 16;
  private wait = 0;

  /** Once per frame, with the milliseconds that it has taken. */
  took(ms: number): void {
    this.scriptMs = ms;
    this.frameMs += (ms - this.frameMs) * SHARE;
  }

  /** Once per frame, `dt` seconds after the last one. */
  show(dt: number, game: Game): void {
    const { ui, section, vehicle, world, renderer, pacer } = game;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = EVERY;
    if (!this.shown || !section || !vehicle) return ui.stats(null);
    const { render } = renderer.gl.info;
    const { packs, loading } = section.stats;
    const { ms, parts } = renderer.clock;
    const { s, d, byway } = game.whereabouts.here;
    ui.stats([
      `${(1 / Math.max(dt, 1e-3)).toFixed(0)} fps  ${this.frameMs.toFixed(1)} ms CPU  ${ms === null ? '?' : ms.toFixed(1)} ms GPU  ${Math.round(pacer.scale * 100)}% size`,
      ...(ms === null ? [] : [`GPU: ${[...parts].map(([name, took]) => `${name} ${took.toFixed(1)}`).join('  ')}`]),
      `${render.calls} draws  ${(render.triangles / 1e6).toFixed(2)} M triangles  ${world?.terrain.drawnTiles ?? 0} tiles drawn  ${packs} map packs  ${loading} loading`,
      // for whoever looks for a place for a delivery, a lesson or a trail: docs/MODES.md
      `s ${s.toFixed(1)} m along ${byway?.name ?? 'the route'}, d ${d.toFixed(1)} m beside its middle`,
      ...vehicle.details(),
    ].join('\n'));
  }
  /** All of it in one line. */
  condition(game: Game): string {
    const { renderer, pacer, conditions, vehicle, section, world, cameras, ui } = game;
    const { memory, programs } = renderer.gl.info;
    const { ms } = renderer.clock;
    const here = vehicle && section ? game.whereabouts.here : null;
    const place = here ? `${here.byway ? `${here.byway.id} ` : ''}${Math.round(here.s)}` : '?';
    const doing = [ui.blocking && 'menu', game.autodrive && 'auto-drive', game.lost && 'card lost', renderer.waiting && 'waits for shaders', world && !world.built && 'world not ready'];
    return [game.state, game.quality, `script ${this.frameMs.toFixed(1)} ms`, `card ${ms?.toFixed(1) ?? '?'} ms`, `${renderer.canvas.width}x${renderer.canvas.height}`, `size ${Math.round(pacer.scale * 100)}%`,
      `${programs?.length} shaders`, `${memory.textures} pictures`, `${memory.geometries} shapes`, `place ${place}`, cameras?.mode, conditions.weather, `${conditions.clock.toFixed(1)} h`,
      game.input.force.motor, ...doing].filter(Boolean).join(', ');
  }
}
