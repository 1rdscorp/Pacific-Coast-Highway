/**
 * From the driver's eyes. Looking ahead, the road and the gauges are both in the picture. The head turns with the mouse, or with stick and
 * keys, which bring the mirror on the door into view when they are pressed all the way. Looking back, the driver leans over: in a car
 * between the seats to see out of the rear window, in a truck out of the side window to see along the trailer. What the head does by
 * itself is in Head.ts.
 */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math';
import type { Vehicle } from '../vehicles/Vehicle';
import { Glance } from './Glance';
import { Head } from './Head';
import { MouseLook } from './MouseLook';
import { Sights, type Way } from './Sights';
import { Spring } from './Spring';
import type { Wish } from './Wish';

/** Looking ahead the view tips down so far, radians, or further if the gauges would not be in the picture; so much room stays below them. */
const TIP = 0.08;
const UNDER_GAUGES = 0.03;
/** And so much above the horizon, radians. */
const OVER_HORIZON = 0.09;
/** At a full glance to the side the mirror is so far from the middle of the picture, as a share of the way to its edge. So the road stays in it for longer. */
const ASIDE = 0.25;
/** A glance to the side turns the head by this much at least, radians, and down by this share of the way to the mirror. */
const LEAST_GLANCE = 0.4;
const DOWN_TO_MIRROR = 0.7;
/** The most that stick and keys turn the head up and down, and the mouse to either side, up and down, radians. */
const NOD = { up: 0.4, down: 0.5 };
const DRAG = { aside: 2, up: 0.6, down: 0.75 };
/** The view never points further up or down than this, radians. */
const STEEPEST = { up: 0.55, down: 0.9 };
/** The eyes are this far ahead of the joint that the head turns about, metres. */
const EYES_AHEAD = 0.07;
/** How promptly the driver turns round to look back, 1/s, see Spring.ts. */
const PROMPT = 9;
/** By this share of the turn he has leaned over all the way. So he is outside before he looks back along a truck. */
const LEANED = 0.6;
/** Looking back, mouse and stick turn the view by no more than this, radians. */
const ROUND = 0.7;

export class SeatCamera {
  private readonly mouse = new MouseLook(DRAG.aside, -DRAG.up, DRAG.down);
  private readonly glance = new Glance();
  private readonly head = new Head();
  private readonly back = new Spring();
  private vehicle: Vehicle | null = null;
  private sights!: Sights;

  /** Whether the driver has his head out of the window, or is on his way there. */
  get leaning(): boolean {
    const { vehicle } = this;
    return !!vehicle && Math.abs(vehicle.views.back.at.x) > vehicle.bodies[0]!.width / 2 && this.back.value > 0.1;
  }

  /** `movement` is how much the head may move by itself, 0 to 1. */
  update(camera: THREE.PerspectiveCamera, dt: number, vehicle: Vehicle, wish: Wish, movement: number, jump: boolean): void {
    if (vehicle !== this.vehicle) {
      this.vehicle = vehicle;
      this.sights = new Sights(vehicle);
    }
    const { mouse, glance, head, sights } = this;
    const { object: cabin, views } = vehicle;
    if (jump) mouse.reset();
    mouse.update(dt, wish, vehicle.speed);
    glance.update(dt, wish, jump);
    head.update(dt, vehicle, views.driver, movement, jump);
    const back = this.back.to(Number(wish.back), PROMPT, dt, jump);

    const high = (camera.fov * Math.PI) / 360; // from the middle of the picture to its upper edge
    const wide = Math.atan(Math.tan(high) * camera.aspect);
    const inPicture = Math.atan(ASIDE * Math.tan(wide));
    const full = (way: Way) => Math.max(LEAST_GLANCE, Math.abs(way.left) - inPicture);
    const aside = mouse.yaw + glance.yaw(full(sights.left), full(sights.right));
    const tip = clamp(Math.max(TIP, (sights.gauges ?? 0) + UNDER_GAUGES - high), 0, Math.max(0, high - OVER_HORIZON));
    const mirror = (glance.yaw(1) > 0 ? sights.left : sights.right).down * DOWN_TO_MIRROR;
    const ahead = aside + head.bend * (1 - Math.min(1, Math.abs(aside) * 2));
    const yaw = lerp(ahead, views.back.turn + clamp(aside, -ROUND, ROUND), back);
    const down = lerp(lerp(tip, mirror, glance.share), views.back.down, back) + mouse.pitch + glance.pitch(NOD.down, NOD.up);

    const turned = ahead * (1 - back);
    eyes.copy(views.driver);
    eyes.x += EYES_AHEAD * Math.sin(turned);
    eyes.z += EYES_AHEAD * (Math.cos(turned) - 1);
    eyes.lerp(views.back.at, smoothstep(0, LEANED, back)).add(head.shift);
    camera.position.copy(eyes).applyQuaternion(cabin.quaternion).add(cabin.position);
    // cameras look along their -z, vehicles drive along +z: hence the half turn
    look.setFromEuler(angles.set(-clamp(down, -STEEPEST.up, STEEPEST.down), Math.PI + yaw, 0, 'YXZ'));
    camera.quaternion.copy(cabin.quaternion).multiply(head.steady).multiply(look);
  }
}

const eyes = new THREE.Vector3();
const angles = new THREE.Euler();
const look = new THREE.Quaternion();
