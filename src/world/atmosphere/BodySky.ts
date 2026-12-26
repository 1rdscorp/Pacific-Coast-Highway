/**
 * The sky that belongs to one body, the sun or the moon, for the height at which that stands right now.
 *
 * Working out a table of the sky takes ten milliseconds, which would be a stutter. So while the picture slides from one finished table to the next, the one after that is
 * made, a few rows per frame. How far the picture has gone and how far the work has gone is the same number: the sky never stands still and never jumps, however fast
 * the clock runs.
 */
import * as THREE from 'three';
import { SKY_BLOCK_COUNT, SKY_COLUMNS, SKY_ROWS, SkyTable, type Air, type Rgb } from './skyModel';

/** From one table to the next the body moves by about this angle, radians: less near the horizon, where light changes fast. `at` are the sines of the heights that this goes by. */
const STEP = { low: 0.0026, high: 0.009, at: [0.2, 0.7] } as const;
/** When something else changes, the next table takes this many seconds. */
const HURRY = 0.8;

class Page {
  readonly table = new SkyTable();
  readonly texture = new THREE.DataTexture(this.table.data, SKY_COLUMNS, SKY_ROWS * SKY_BLOCK_COUNT, THREE.RGBAFormat, THREE.FloatType);

  build(sunUp: number, air: Air): void {
    this.table.build(sunUp, air);
    this.texture.needsUpdate = true;
  }
}

export class BodySky {
  /** Light from the whole sky on flat ground, compared with the light above the air. */
  readonly sky: Rgb = [0, 0, 0];
  /** The picture is between two tables, and has come so far from the older to the newer one, 0 to 1. */
  share = 1;
  private older = new Page();
  private newer = new Page();
  private making = new Page();
  private work: Generator<void> | null = null;
  private rows = 0;
  /** Rows that should have been made by now, and have not. */
  private due = 0;
  /** The tables belong to another time or another weather. */
  private stale = false;

  get textures(): readonly [older: THREE.Texture, newer: THREE.Texture] {
    return [this.older.texture, this.newer.texture];
  }

  /** Everything afresh and at once. */
  jump(up: number, air: Air): void {
    this.newer.build(up, air);
    this.work = null;
    this.share = 1;
    this.stale = false;
    this.blend();
  }

  /** The same for a body whose light nobody can see at the moment, as that of the moon by day: new tables are made in small steps, also while the clock stands still. */
  later(): void {
    this.work = null;
    this.stale = true;
  }

  /** Call once per frame. `up` is the sine of the height of the body, and `turn` tells how fast it moves, radians per second. */
  follow(up: number, air: Air, turn: number, dt: number): void {
    const { table } = this.newer;
    if (!this.work) {
      if (Math.abs(up - table.sunUp) < 1e-6 && air === table.air) {
        this.stale = false;
        this.share = Math.min(1, this.share + dt / HURRY);
        this.blend();
        return;
      }
      this.work = this.making.table.work(up, air);
      this.rows = this.due = 0;
    }
    const step = THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(up, ...STEP.at), ...STEP.at, STEP.low, STEP.high);
    this.due += (SKY_ROWS * dt) / Math.min(step / Math.max(turn, 1e-9), air === table.air && !this.stale ? Infinity : HURRY);
    this.blend();
  }

  /** Works out one more row, if one is due. False if there is nothing to do. */
  row(): boolean {
    if (!this.work || this.due < 1) return false;
    this.due--;
    this.rows++;
    this.share = Math.max(this.share, this.rows / (SKY_ROWS + 1));
    if (this.work.next().done) {
      [this.older, this.newer, this.making] = [this.newer, this.making, this.older];
      this.newer.texture.needsUpdate = true;
      this.work = null;
      this.share = 0;
      this.stale = false;
    }
    return true;
  }

  private blend(): void {
    const [a, b] = [this.older.table.sky, this.newer.table.sky];
    for (let k = 0; k < 3; k++) this.sky[k] = a[k]! + (b[k]! - a[k]!) * this.share;
  }

  /** One of the blocks of the tables just above the horizon; see SkyTable.read. */
  read(block: number, row: number, azimuth: number, out: Rgb): Rgb {
    this.older.table.read(block, row, azimuth, out);
    this.newer.table.read(block, row, azimuth, other);
    for (let k = 0; k < 3; k++) out[k] = out[k]! + (other[k]! - out[k]!) * this.share;
    return out;
  }

  dispose(): void {
    for (const { texture } of [this.older, this.newer, this.making]) texture.dispose();
  }
}

const other: Rgb = [0, 0, 0];
