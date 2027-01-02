/** What the player's keys and buttons do besides steering and pedals, and what the game answers. */
import type { CameraMode } from '../cameras/CameraRig';
import type { Action } from '../config/controls';
import { remember } from '../core/remember';
import type { Landmark } from '../map/types';
import { lookingAround, placesOf } from '../ui/prompts';
import { approach } from '../ui/words';
import type { SignalKey } from '../vehicles/TurnSignals';
import type { VehicleCommand } from '../vehicles/Vehicle';
import type { Game } from './Game';

/** Keys that go to the vehicle. */
const COMMANDS = new Set<string>(['shiftUp', 'shiftDown', 'gearbox', 'stability', 'antiLock', 'engineBrake', 'trailer', 'driveMode', 'lockers', 'hillDescent', 'tirePressure', 'winch'] satisfies VehicleCommand[]);
/** Keys that go straight to a view. */
const VIEW_KEYS: Partial<Record<Action, CameraMode>> = { viewSeat: 'seat', viewHood: 'hood', viewChase: 'chase', viewOrbit: 'orbit' };
/** The view from all around is explained to whoever stays in it for so long, seconds, and not to somebody on the way to the next view. */
const LOOKS_AROUND = 1;
/** A landmark is behind the vehicle from so many metres on; and whoever has passed it by less than the second number goes back to the one before it. */
const PASSED = { ahead: -40, again: 200 };

export class Keys {
  /** For how many seconds the player has been in the view from all around, up to the moment when that is explained. */
  around = 0;

  constructor(private readonly game: Game) {
    game.input.events.on('press', (action) => this.press(action));
  }

  private press(a: Action): void {
    const { game } = this;
    const { ui } = game;
    if (game.state === 'loading' || ui.listening || ui.settingUp) return;
    if (a === 'help') ui.toggleHelp();
    else if (a === 'map') ui.toggleMap();
    else if (a === 'stats') game.figures.shown = !game.figures.shown;
    else if (a === 'sound') game.setSound(game.sound.silent);
    else if (a === 'pause') game.pause();
    if (game.state !== 'driving' || ui.blocking) return;
    if (a === 'camera' || a === 'fly' || VIEW_KEYS[a]) this.changeView(a);
    else if (a === 'autodrive') game.setAutodrive(!game.autodrive);
    else if (a === 'reset') game.reset();
    else if (a === 'nextLandmark') this.hop(1);
    else if (a === 'previousLandmark') this.hop(-1);
    else if (a === 'mirrors') this.switchMirrors();
    else if (a === 'instruments') this.switchInstruments();
    else if (a === 'headlights' || a === 'highBeams' || a === 'wipers') {
      ui.toast(game.outdoors.press(a));
      game.vehicle?.noises.push({ what: 'switch', strength: 1 });
    } else if (a === 'signalLeft' || a === 'signalRight' || a === 'hazards') this.signal(a);
    else if (a === 'cableIn' || a === 'cableOut') this.pull();
    else if (COMMANDS.has(a) && game.cameras?.mode !== 'fly') this.command(a as VehicleCommand);
  }

  private command(what: VehicleCommand): void {
    const { autodrive, ui, vehicle } = this.game;
    const gears = what === 'shiftUp' || what === 'shiftDown' || what === 'gearbox' || what === 'driveMode';
    const say = autodrive && gears ? 'Auto-drive changes gears by itself'
      : autodrive && what === 'engineBrake' && vehicle!.dash.truck ? 'Auto-drive works the engine brake by itself' : vehicle!.command(what);
    if (say) ui.toast(say);
  }

  /** The cable moves for as long as its key is held, and Input tells the vehicle. Here is only what to say when there is none. */
  private pull(): void {
    const { ui, vehicle } = this.game;
    const { offroad } = vehicle!.dash;
    if (!offroad) ui.toast('Only the 4x4s have that');
    else if (!offroad.winch.hooked) ui.toast('Hook on the winch first: {winch}');
  }

  private changeView(key: Action): void {
    const { game } = this;
    const cameras = game.cameras!;
    if (game.ui.leaveView() && cameras.mode === 'orbit') this.around = 0; // nobody has read that to the end
    if (cameras.mode === 'fly') { // back to the car, which may be far away by now
      const { position } = game.vehicle!.object;
      game.cover(game.origin.toMapX(position.x), game.origin.toMapZ(position.z));
    }
    if (key === 'camera') cameras.next();
    else if (key === 'fly') cameras.toggleFlying();
    else cameras.mode = VIEW_KEYS[key]!;
    game.hudAt = 0; // the display is arranged for the new view at once
    if (cameras.mode !== 'fly') remember('view', cameras.mode);
  }

  /** Once per frame while somebody drives. Without a word the view from all around would look like a still picture. It is explained once. */
  explain(dt: number): void {
    const { cameras, ui } = this.game;
    if (cameras?.mode !== 'orbit' || this.around > LOOKS_AROUND) return;
    this.around += dt;
    if (this.around > LOOKS_AROUND) ui.toast(lookingAround(), true);
  }

  private switchInstruments(): void {
    const { game } = this;
    if (game.cameras?.mode === 'fly') return;
    game.ui.toast(game.displaySwitch.press() ? 'Instruments on' : 'Instruments off');
    game.hudAt = 0;
  }

  private signal(key: SignalKey): void {
    const { game } = this;
    const says = game.signals.press(key);
    if (key === 'hazards' || !game.arrowsShow) game.ui.toast(says);
  }

  private switchMirrors(): void {
    const { ui, cameras, vehicle, mirrorSwitch } = this.game;
    const view = cameras?.mode;
    if (view === 'fly') return;
    if (!vehicle!.views.panels) {
      const keys = placesOf('lookLeft').length && placesOf('lookRight').length;
      ui.toast(view !== 'seat' ? 'In the car, look at the mirrors from the driver\'s seat'
        : `${keys ? 'Hold {lookLeft} or {lookRight}' : 'Drag to the side'} to see the mirrors on the doors`, true);
    } else if (!ui.mirrors.hasRoom) ui.toast('This window is too small for the mirrors');
    else ui.toast(mirrorSwitch.press() ? 'Mirrors on' : 'Mirrors off');
  }

  /** To the next landmark ahead of the car, or back to the last one it passed, facing the same way as before. */
  private hop(step: 1 | -1): void {
    const { game } = this;
    if (!game.modes.givesWay()) {
      game.ui.toast('Not now. Choose another place in the menu, and this drive is over.');
      return;
    }
    const { s, direction } = game.where();
    const list = direction > 0 ? game.landmarks : [...game.landmarks].reverse();
    const passed = (l: Landmark) => (s - approach(l, direction)) * direction; // metres
    let k = list.findIndex((l) => passed(l) < PASSED.ahead);
    if (k < 0) k = list.length;
    if (step < 0) k = Math.max(0, k - (k > 0 && passed(list[k - 1]!) < PASSED.again ? 2 : 1));
    const l = list[k];
    if (!l) {
      game.ui.toast('No more landmarks ahead');
      return;
    }
    game.setOut(approach(l, direction), direction);
    game.ui.toast(l.name);
  }
}
