/**
 * Where the player wants to look: what Input has gathered since the last frame, with the dials of the controls screen counted in. All
 * cameras read this, so mouse, stick and keys mean the same in every view.
 */
import type { Input } from '../input/Input';

/** Radians for every pixel that the mouse is dragged, with its dial at 1. */
const DRAG_SPEED = 0.0045;

export class Wish {
  /** Dragged with the mouse since the last frame: the view turns so far to the left, and down, radians. */
  left = 0;
  down = 0;
  /** The mouse button is held. */
  held = false;
  /** Notches that the mouse wheel was turned towards the player. */
  wheel = 0;
  /** Stick or keys, -1 to 1: to the right, and up. */
  x = 0;
  y = 0;
  /** How quickly they turn the view, compared with what is usual. */
  quick = 1;
  /** Straight back, for as long as it is held. */
  back = false;
  /** Closer (1) or further away (-1), for as long as it is held. */
  zoom = 0;

  read({ look, controls }: Input): this {
    const drag = DRAG_SPEED * controls.dial('mouseLook');
    this.left = -look.dx * drag;
    this.down = look.dy * drag * (controls.dial('invertLook') ? -1 : 1);
    this.held = look.held;
    this.wheel = look.wheel;
    this.x = look.x;
    this.y = look.y;
    this.quick = controls.dial('stickLook');
    this.back = look.back;
    this.zoom = look.zoom;
    return this;
  }
}
