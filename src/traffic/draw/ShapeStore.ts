/**
 * All shapes that one TrafficBatch can draw, one behind the other in a single list of corners. New ones are added at the end while the game runs, and only they are sent to the graphics card then. It does
 * not belong to the scenery, which is built anew for every picture quality: the graphics card forgets it with the scenery, and gets it back with the next one.
 */
import * as THREE from 'three';
import type { Corners } from './trafficShape';

/** Where a shape lies in the list of corners of all triangles. */
interface Shape { start: number; count: number }
type List = keyof Corners;
/** The lists of the corners, and what each number of them is to a shader. */
const LISTS = [['position', false], ['normal', true], ['color', true], ['finish', true], ['hub', false]] as const satisfies readonly (readonly [List, boolean])[];

/** One corner three times: something to draw while there is nothing else, so that shader and buffers are ready. */
const NOTHING: Corners = {
  position: new Int16Array(4), normal: new Int8Array(4), color: new Uint8Array(4), finish: new Uint8Array(4), hub: new Int16Array(4), index: new Uint32Array(3),
};

export class ShapeStore {
  readonly geometry = new THREE.BufferGeometry();
  readonly shapes: Shape[] = [];
  private corners = 0;
  private numbers = 0;

  /** There is room for so many corners and numbers of corners. With more than that everything moves to a larger place once. */
  constructor(corners: number, numbers: number) {
    this.room(corners, numbers);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity); // where things are only the page knows
    this.add(NOTHING);
  }

  /** Returns the number of the shape. */
  add(shape: Corners): number {
    const { geometry, corners, numbers } = this;
    const more = shape.position.length / 4;
    const [has, holds] = [geometry.getAttribute('position').count, geometry.getIndex()!.count];
    if (corners + more > has || numbers + shape.index.length > holds) this.room(Math.max(has * 1.5, corners + more), Math.max(holds * 1.5, numbers + shape.index.length));
    for (const [name] of LISTS) write(geometry.getAttribute(name) as THREE.BufferAttribute, shape[name], 4 * corners);
    const index = geometry.getIndex()!;
    const to = index.array as Uint32Array;
    for (let k = 0; k < shape.index.length; k++) to[numbers + k] = shape.index[k]! + corners;
    changed(index, numbers, shape.index.length);
    this.shapes.push({ start: numbers, count: shape.index.length });
    this.corners += more;
    this.numbers += shape.index.length;
    return this.shapes.length - 1;
  }

  /** Returns the number of a shape that is only the first `count` numbers of another one. */
  begin(whole: number, count: number): number {
    this.shapes.push({ start: this.shapes[whole]!.start, count });
    return this.shapes.length - 1;
  }

  /** Makes lists of this size and takes along what is there. */
  private room(corners: number, numbers: number): void {
    const { geometry } = this;
    [corners, numbers] = [Math.ceil(corners), Math.ceil(numbers)];
    geometry.dispose(); // three.js takes no more than the lists that a shape has at this moment off the graphics card
    for (const [name, share] of LISTS) {
      const kind = NOTHING[name].constructor as new (size: number) => Int16Array;
      const list = new kind(4 * corners);
      const before = geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
      if (before) list.set(before.array as Int16Array);
      geometry.setAttribute(name, new THREE.BufferAttribute(list, 4, share));
    }
    const index = new Uint32Array(numbers);
    const before = geometry.getIndex();
    if (before) index.set(before.array as Uint32Array);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
  }

  /** Megabytes on the graphics card. */
  get size(): number {
    const { geometry } = this;
    return [...Object.values(geometry.attributes), geometry.getIndex()!].reduce((sum, { array }) => sum + (array as Uint8Array).byteLength, 0) / 2 ** 20;
  }

  /** Takes it off the graphics card. It comes back when it is drawn again. */
  dispose(): void {
    this.geometry.dispose();
  }
}

function write(list: THREE.BufferAttribute, numbers: Corners[List], from: number): void {
  (list.array as Int16Array).set(numbers, from);
  changed(list, from, numbers.length);
}

function changed(list: THREE.BufferAttribute, from: number, count: number): void {
  list.addUpdateRange(from, count);
  list.needsUpdate = true;
}
