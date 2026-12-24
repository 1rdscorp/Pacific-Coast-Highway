/**
 * A fixed number of equal records for instanced drawing, written round and round: once it is full, the newest replaces
 * the oldest. Marks and dust both live in one, so a long drive never needs more memory. Only records that changed are
 * sent to the graphics card.
 */
import * as THREE from 'three';

export class RecordRing {
  /** Records made so far, the replaced ones included. A record is known by its number in this count. */
  made = 0;
  readonly data: Float32Array;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  /** First and last record that the graphics card does not have yet. */
  private from = Infinity;
  private to = -1;

  constructor(readonly capacity: number, readonly stride: number) {
    this.data = new Float32Array(capacity * stride);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, stride);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.buffer.onUpload(() => this.forgetChanges());
  }

  /** Number of records there are to draw. */
  get count(): number {
    return Math.min(this.made, this.capacity);
  }

  /** Makes room for a new record and returns its number. */
  add(): number {
    return this.made++;
  }

  /** Where the values of a record start in `data`. */
  at(record: number): number {
    return (record % this.capacity) * this.stride;
  }

  /** Writes four neighbouring values. Follow up with `changed`. */
  put(o: number, a: number, b: number, c: number, d: number): void {
    const { data } = this;
    data[o] = a;
    data[o + 1] = b;
    data[o + 2] = c;
    data[o + 3] = d;
  }

  /** False once a newer record has taken its place. */
  has(record: number): boolean {
    return record >= 0 && record < this.made && record >= this.made - this.capacity;
  }

  changed(record: number): void {
    this.from = Math.min(this.from, record);
    this.to = Math.max(this.to, record);
  }

  /** Call once after a round of changes. While it is not being drawn they pile up and go out together later. */
  send(): void {
    if (this.to < 0) return;
    const { buffer, capacity, stride } = this;
    buffer.clearUpdateRanges(); // without any range three.js sends everything
    const count = this.to - this.from + 1;
    if (count < capacity) {
      const first = this.from % capacity;
      const before = Math.min(count, capacity - first);
      buffer.addUpdateRange(first * stride, before * stride);
      if (before < count) buffer.addUpdateRange(0, (count - before) * stride);
    }
    buffer.needsUpdate = true;
  }

  /** Throws all records away. */
  clear(): void {
    this.made = 0;
    this.forgetChanges();
  }

  private forgetChanges(): void {
    this.from = Infinity;
    this.to = -1;
  }

  /** Slides all positions along when the origin of local coordinates has jumped. `places` says where in a record they start. */
  shift(dx: number, dz: number, places: readonly number[]): void {
    if (!this.made) return;
    const { data, stride } = this;
    for (let k = 0; k < this.count * stride; k += stride) {
      for (const p of places) {
        data[k + p]! += dx;
        data[k + p + 2]! += dz;
      }
    }
    this.changed(this.made - this.count);
    this.changed(this.made - 1);
    this.send();
  }

  /** Four neighbouring values of every record, for the vertex shader. */
  attribute(offset: number): THREE.InterleavedBufferAttribute {
    return new THREE.InterleavedBufferAttribute(this.buffer, 4, offset);
  }
}
