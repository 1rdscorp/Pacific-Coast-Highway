/**
 * The view from the driver's seat, small and alive, so that its settings can be tried while they are changed. It is a copy of what the game draws
 * behind the menu. One can look around in it as on the road, with the mouse, the stick and the keys, but not with what walks over the menu around it.
 */
import type { Input } from '../../input/Input';
import { Pressed } from '../../input/Pressed';
import { el } from '../dom';
import { worksMenu } from '../prompts';

/** Sharper than this nobody can see it at this size, pixels. */
const WIDEST = 1280;

export class SeatPicture {
  readonly node = el('canvas', { class: 'seat-picture', role: 'img', 'aria-label': "The view from the driver's seat as it is now" });
  private readonly pen = this.node.getContext('2d', { alpha: false });
  /** What is held, read once more, because the game itself does not look around while a menu is open. */
  private readonly pressed: Pressed;

  constructor(private readonly view: HTMLCanvasElement, private readonly input: Input) {
    const { node } = this;
    const { look } = input;
    const pressed = (this.pressed = new Pressed(input.controls, input.devices, (board, code) => worksMenu({ board, code })));
    node.addEventListener('pointerdown', (e) => {
      look.held = true;
      node.setPointerCapture(e.pointerId);
    });
    node.addEventListener('pointermove', (e) => {
      if (!e.buttons) look.held = false;
      if (!look.held) return;
      look.dx += e.movementX;
      look.dy += e.movementY;
    });
    for (const n of ['pointerup', 'pointercancel']) node.addEventListener(n, () => { look.held = false; });
    window.addEventListener('keydown', (e) => pressed.press(e.code, false), { capture: true });
    window.addEventListener('keyup', (e) => pressed.release(e.code), { capture: true });
    window.addEventListener('blur', () => pressed.held.clear());
  }

  /** Once per frame while it can be seen, after the devices have been read and before the camera moves. */
  update(): void {
    const { look, away } = this.input;
    this.pressed.away = away; // behind another window nobody looks around
    [look.x, look.y] = this.pressed.looks();
  }

  /** The width of the game's own picture compared with its height. */
  get shape(): number {
    return this.view.clientWidth / this.view.clientHeight;
  }

  /** Call right after the game has drawn a frame: the browser throws its picture away as soon as it is on the screen. */
  paint(): void {
    const { node, view, pen } = this;
    if (!pen || !node.clientWidth || !view.width) return;
    const width = Math.min(WIDEST, Math.round(node.clientWidth * devicePixelRatio));
    const height = Math.round((width * view.height) / view.width);
    if (node.width !== width || node.height !== height) Object.assign(node, { width, height });
    pen.drawImage(view, 0, 0, width, height);
  }
}
