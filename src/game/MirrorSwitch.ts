/**
 * Decides when the truck's mirrors are on the screen. They come by themselves where they help: always in the view from the hood, and in
 * the others while backing up or fetching the trailer. The player can switch them on or off everywhere. Only while the driver has his
 * head out of the window there are none, because then they would cover what he looks at.
 */
import type { CameraMode } from '../cameras/CameraRig';
import type { Vehicle } from '../vehicles/Vehicle';
import { Afterglow } from '../ui/steady';
import { Switch } from './Switch';

/** Backing up a trailer means pulling ahead now and then. They stay for so many seconds after that. */
const STAYS = 6;
/** Nearer to the trailer than this the driver is looking for it, metres. */
const NEAR_TRAILER = 45;

export class MirrorSwitch extends Switch {
  private readonly backing = new Afterglow(STAYS);

  constructor() {
    super(false);
  }

  /** Call at every frame. `leaning`: the driver looks out of the window. */
  update(dt: number, vehicle: Vehicle, view: CameraMode, leaning = false): boolean {
    if (!vehicle.views.panels || view === 'fly') return false;
    const backing = this.backing.update(needsToSeeBack(vehicle), dt);
    this.useful = view === 'hood' || backing;
    return !leaning && this.on;
  }
}

function needsToSeeBack({ dash, bodies }: Vehicle): boolean {
  if (dash.selector === 'R') return true;
  const [tractor, trailer] = bodies;
  return !!dash.truck && dash.truck.trailer !== 'on' && !!trailer && tractor!.object.position.distanceTo(trailer.object.position) < NEAR_TRAILER;
}
