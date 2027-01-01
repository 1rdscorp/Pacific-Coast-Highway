/** Where the player's ears are, and what is around them: once per frame it writes down for the sound (sound/Sound.ts) what there is to hear. */
import { Vector3 } from 'three';
import { ENCLOSED, LEANING, OPEN_TOP } from '../config/sound';
import { damp, lerp } from '../core/math';
import type { Crash } from '../physics/Crashes';
import type { OtherBlow } from '../physics/OtherBlows';
import type { Heard } from '../sound/types';
import type { TrafficVehicle } from '../traffic/types';
import type { Game } from './Game';

/** A camera that flies faster than this has been put somewhere else, m/s. */
const JUMPS = 150;
/** Its speed is that of about so many seconds, or uneven frames would make the pitch tremble. */
const CALM = 0.1;

const NOBODY: readonly TrafficVehicle[] = [];
const NOTHING: readonly Crash[] = [];
const NOBODY_HIT: readonly OtherBlow[] = [];
const NOWHERE = { force: 0, speed: 0, what: 'other' } as const;

export class Listener {
  private heard: Heard | null = null;
  private readonly before = new Vector3(NaN);

  /** Null while there is nothing to hear yet. */
  update(dt: number, { cameras, camera, origin, section, conditions, vehicle, traffic, crashes, otherBlows, ui }: Game): Heard | null {
    if (!cameras || !section || !vehicle) return null;
    this.heard ??= {
      view: 'chase', enclosed: 0, aboard: 0, away: 0, section, conditions, vehicle, traffic: NOBODY, crashes: NOTHING, otherBlows: NOBODY_HIT, scraping: NOWHERE,
      ear: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rightX: 1, rightZ: 0 }, body: { x: 0, y: 0, z: 0, aheadX: 0, aheadY: 0, aheadZ: 1, vx: 0, vy: 0, vz: 0 },
    };
    const { heard } = this;
    const { ear, body } = heard;
    heard.section = section;
    heard.vehicle = vehicle;
    heard.traffic = traffic?.vehicles ?? NOBODY;
    heard.crashes = crashes?.blows ?? NOTHING;
    heard.otherBlows = otherBlows?.blows ?? NOBODY_HIT;
    heard.scraping = crashes?.scraping ?? NOWHERE;

    const { position, quaternion } = vehicle.object;
    ahead.set(0, 0, 1).applyQuaternion(quaternion);
    body.x = origin.toMapX(position.x);
    body.y = position.y;
    body.z = origin.toMapZ(position.z);
    body.aheadX = ahead.x;
    body.aheadY = ahead.y;
    body.aheadZ = ahead.z;
    body.vx = ahead.x * vehicle.speed;
    body.vy = ahead.y * vehicle.speed;
    body.vz = ahead.z * vehicle.speed;

    const view = ui.choosing ? 'chase' : cameras.mode; // on the start screen the vehicle is seen from outside, whatever the view on the road is
    const wish = vehicle.open ? OPEN_TOP[view] : view === 'seat' && cameras.leaning ? LEANING.enclosed : ENCLOSED[view];
    // another view is there at once, but a head that is put out of the window takes a moment
    heard.enclosed = view === heard.view ? lerp(heard.enclosed, wish, damp(LEANING.seconds, dt)) : wish;
    heard.aboard = vehicle.open ? ENCLOSED[view] : heard.enclosed;
    heard.view = view;
    this.follow(dt, view === 'fly', origin.toMapX(camera.position.x), camera.position.y, origin.toMapZ(camera.position.z));
    const { elements: e } = camera.matrixWorld;
    const across = Math.hypot(e[0]!, e[2]!) || 1;
    ear.rightX = e[0]! / across;
    ear.rightZ = e[2]! / across;
    heard.away = camera.position.distanceTo(position);
    return heard;
  }

  /** The ears move with the vehicle, whose speed is known better than that of a camera on springs. Only the free camera has one of its own. */
  private follow(dt: number, flies: boolean, x: number, y: number, z: number): void {
    const { ear, body } = this.heard!;
    const { before } = this;
    moved.set(x, y, z).sub(before);
    before.set(x, y, z);
    ear.x = x;
    ear.y = y;
    ear.z = z;
    if (!flies) {
      ear.vx = body.vx;
      ear.vy = body.vy;
      ear.vz = body.vz;
    } else if (dt > 0 && moved.length() < JUMPS * dt) {
      const share = damp(CALM, dt);
      ear.vx = lerp(ear.vx, moved.x / dt, share);
      ear.vy = lerp(ear.vy, moved.y / dt, share);
      ear.vz = lerp(ear.vz, moved.z / dt, share);
    }
  }
}

const ahead = new Vector3();
const moved = new Vector3();
