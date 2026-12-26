/**
 * Paints a picture strip by strip, some of it at a time, and begins again at the bottom when it has come to the top. For pictures that change so slowly that nobody sees where one strip
 * meets the one before.
 */
import type * as THREE from 'three';
import type { Painter } from '../ocean/Painter';

export class Strips {
  private next = 0;

  /** The picture is cut into so many strips. */
  constructor(readonly count: number) {}

  /** So many are missing until it is complete. */
  get left(): number {
    return this.count - this.next;
  }

  /**
   * Paints so many of them, or all at once. Gives back the share of the picture that has been painted since the last beginning: 1 when it is complete. `layer` is which one of a
   * texture that has many.
   */
  paint(gl: THREE.WebGLRenderer, painter: Painter, target: THREE.WebGLRenderTarget, many: number, layer = 0): number {
    const { count } = this;
    const line = (strip: number) => Math.round((strip * target.height) / count);
    let left = Math.min(count, many);
    let done = 0;
    while (left > 0) {
      const together = Math.min(left, count - this.next); // strips side by side are painted in one go
      target.scissorTest = true;
      target.scissor.set(0, line(this.next), target.width, line(this.next + together) - line(this.next));
      painter.paint(gl, target, layer);
      done = (this.next + together) / count;
      this.next = (this.next + together) % count;
      left -= together;
    }
    target.scissorTest = false;
    return done;
  }

  /** The whole picture at once, and the next strip is the first one again. */
  all(gl: THREE.WebGLRenderer, painter: Painter, target: THREE.WebGLRenderTarget, layer = 0): void {
    painter.paint(gl, target, layer);
    this.next = 0;
  }
}
