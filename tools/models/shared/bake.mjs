// Daylight inside a cabin. The game lights every surface as if it stood in the open. In a cabin most of the sky is hidden by the roof,
// the doors and the dashboard, and without that a seat looks as if it lay on the road. So when a model is finished, rays are sent out
// from every corner of the surfaces inside to see how much light finds its way in through the windows. The share is stored in the fourth
// number of the vertex colors, where the game looks for it (src/vehicles/cabinLight.ts); the colors themselves stay as they are.
import { THREE } from '../lib.mjs';

/** Materials of the cabin. Everything else that is not see-through only stands in the way of the light. */
const INSIDE = /^interior(_|$)/;
/** What has a light of its own although it hangs in the cabin. The game knows the same names (src/vehicles/prepareModel.ts). */
export const SPECIAL = /^(gauge(_.*)?|display|screen|plate|reflector|(tail|brake|head|reverse|marker)light|indicator_(left|right)|mirror(_inside|(_left|_right)?(_wide|_hood)?))$/;
/** Parts that the game moves, and the driver, who is not there for himself. They stop no light, because they do not stay where they are; those that turn get the average over a whole turn. */
const MOVES = /^((wheel|caliper|needle|axle|spring|shock|arm|link)_|steering_wheel|driver$)/;
const TURNS = /^(steering_wheel|needle_)/;
/** If a model has two cabins, the game shows `cabin` from close by and `cabin_far`, a plain one, from further away. Neither is in the way of the other's light. */
const NEAR = 'cabin';
const FAR = 'cabin_far';

/** Triangles in a tree of boxes, to find out quickly whether anything stands in the way of a ray. */
class Blockers {
  /** `shapes` are geometries. Both sides of their triangles count. */
  constructor(shapes) {
    const corners = [];
    for (const g of shapes) {
      const { array } = g.attributes.position;
      const index = g.index?.array ?? [...Array(array.length / 3).keys()];
      for (const i of index) corners.push(array[i * 3], array[i * 3 + 1], array[i * 3 + 2]);
    }
    this.corners = Float64Array.from(corners);
    const count = corners.length / 9;
    this.order = Uint32Array.from({ length: count }, (_, k) => k);
    this.middles = Float64Array.from({ length: count * 3 }, (_, k) => {
      const [t, axis] = [Math.floor(k / 3), k % 3];
      return (corners[t * 9 + axis] + corners[t * 9 + 3 + axis] + corners[t * 9 + 6 + axis]) / 3;
    });
    /** For each box: its six sides, then where its triangles begin and how many there are, or the numbers of the two boxes in it (count 0). */
    this.boxes = [];
    this.split(0, count);
    this.boxes = Float64Array.from(this.boxes.flat());
    this.stack = new Int32Array(256);
  }

  /** Makes the box for `count` triangles from `from` on, and divides it where that leaves the least to look through. Returns its number. */
  split(from, count) {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, from, count];
    for (let k = from; k < from + count; k++) grow(box, this.corners, this.order[k] * 9, 3);
    const number = this.boxes.push(box) - 1;
    if (count <= 4) return number;
    const inner = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = from; k < from + count; k++) grow(inner, this.middles, this.order[k] * 3, 1);
    let best = { cost: Infinity };
    for (let axis = 0; axis < 3; axis++) {
      const size = inner[3 + axis] - inner[axis];
      if (size < 1e-9) continue;
      const sort = (t) => Math.min(BINS - 1, Math.floor(((this.middles[t * 3 + axis] - inner[axis]) / size) * BINS));
      const bins = Array.from({ length: BINS }, () => ({ count: 0, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }));
      for (let k = from; k < from + count; k++) {
        const bin = bins[sort(this.order[k])];
        bin.count++;
        grow(bin.box, this.corners, this.order[k] * 9, 3);
      }
      // cost of a cut after each bin: area of both sides times what is in them
      const side = (list) => {
        const all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        let sum = 0;
        return list.map((bin) => {
          if (bin.count) for (const at of [0, 3]) grow(all, bin.box, at, 1);
          sum += bin.count;
          const [w, h, d] = [0, 1, 2].map((q) => Math.max(0, all[3 + q] - all[q]));
          return { sum, cost: sum * (w * h + h * d + d * w) };
        });
      };
      const [left, right] = [side(bins), side([...bins].reverse()).reverse()];
      for (let k = 1; k < BINS; k++) {
        const cost = left[k - 1].cost + right[k].cost;
        if (left[k - 1].sum && right[k].sum && cost < best.cost) best = { cost, axis, sort, before: k, count: left[k - 1].sum };
      }
    }
    if (best.cost === Infinity) return number; // all in one place
    const part = this.order.slice(from, from + count);
    let [first, second] = [from, from + best.count];
    for (const t of part) this.order[best.sort(t) < best.before ? first++ : second++] = t;
    [box[6], box[7]] = [-this.split(from, best.count) - 1, -this.split(from + best.count, count - best.count) - 1];
    return number;
  }

  /** Where a ray enters a box, or Infinity if it passes it by or gets there only after `far`. */
  enter(b, ox, oy, oz, ix, iy, iz, far) {
    const { boxes } = this;
    const x0 = (boxes[b] - ox) * ix, x1 = (boxes[b + 3] - ox) * ix;
    const y0 = (boxes[b + 1] - oy) * iy, y1 = (boxes[b + 4] - oy) * iy;
    const z0 = (boxes[b + 2] - oz) * iz, z1 = (boxes[b + 5] - oz) * iz;
    const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
    return near > Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), far) ? Infinity : near || 0; // a ray along a side of the box makes it NaN
  }

  /** Whether a ray from o in the direction d (one long) meets a triangle, given by where its corners begin, within `far` metres. */
  meets(t, ox, oy, oz, dx, dy, dz, far) {
    const { corners } = this;
    const ax = corners[t], ay = corners[t + 1], az = corners[t + 2];
    const ux = corners[t + 3] - ax, uy = corners[t + 4] - ay, uz = corners[t + 5] - az;
    const vx = corners[t + 6] - ax, vy = corners[t + 7] - ay, vz = corners[t + 8] - az;
    const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx;
    const det = ux * px + uy * py + uz * pz;
    if (Math.abs(det) < 1e-14) return false;
    const sx = ox - ax, sy = oy - ay, sz = oz - az;
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) return false;
    const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux;
    const v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < 0 || u + v > 1) return false;
    const at = (vx * qx + vy * qy + vz * qz) / det;
    return at > 0 && at < far;
  }

  /** The number of a triangle that a ray from o in the direction d (one long) meets within `far` metres, or -1. Looks at the triangle `guess` first. */
  hit(ox, oy, oz, dx, dy, dz, far, guess = -1) {
    if (guess >= 0 && this.meets(guess * 9, ox, oy, oz, dx, dy, dz, far)) return guess;
    const { boxes, order, stack } = this;
    const [ix, iy, iz] = [1 / dx, 1 / dy, 1 / dz];
    if (this.enter(0, ox, oy, oz, ix, iy, iz, far) === Infinity) return -1;
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const b = stack[--top] * 8;
      const [start, count] = [boxes[b + 6], boxes[b + 7]];
      if (count < 0) { // the nearer of the two boxes in it is looked at first
        const [p, q] = [-start - 1, -count - 1];
        const [toP, toQ] = [this.enter(p * 8, ox, oy, oz, ix, iy, iz, far), this.enter(q * 8, ox, oy, oz, ix, iy, iz, far)];
        const [first, second] = toP <= toQ ? [p, q] : [q, p];
        if (Math.max(toP, toQ) < Infinity) stack[top++] = second;
        if (Math.min(toP, toQ) < Infinity) stack[top++] = first;
        continue;
      }
      for (let k = start; k < start + count; k++) if (this.meets(order[k] * 9, ox, oy, oz, dx, dy, dz, far)) return order[k];
    }
    return -1;
  }
}

/** A box is cut at the best of so many places along each axis. */
const BINS = 12;
/** Widens a box, [three lower sides, three upper sides], so that `count` points in a list from `at` on fit in. */
function grow(box, points, at, count) {
  for (let c = 0; c < count * 3; c++) {
    const v = points[at + c];
    const axis = c % 3;
    if (v < box[axis]) box[axis] = v;
    if (v > box[3 + axis]) box[3 + axis] = v;
  }
}

/** Places count as the same if they are in the same of so many steps to a metre and face the same way, more or less: small parts have many corners. */
const SAME = 400;

/** Evenly spread directions over the half ball around +z, more of them near its middle, as light falls on a dull surface. */
function directions(count) {
  return Array.from({ length: count }, (_, k) => {
    const r = Math.sqrt((k + 0.5) / count);
    const a = k * Math.PI * (3 - Math.sqrt(5));
    return new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r));
  });
}

/** How bright it is outside in a direction, compared with straight up: the ground gives back about a third of what the sky sends. */
const outside = (d) => 0.35 + 0.65 * THREE.MathUtils.smoothstep(d.y, -0.15, 0.25);

/** Whether any light gets to a place is seen from one direction in so many. */
const GLIMPSE = 8;
/** A side of a sheet with less than this share of the daylight may be the one that nobody sees. */
const DIM = 0.1;

/**
 * Tells how much of the light that a surface at p, facing n, would get in the open reaches it among these blockers: 0 to 1. Its `none` tells quickly whether there
 * is next to nothing, as inside a solid part or on the side on which something lies.
 */
function daylight(blockers, { rays, reach, bounce, darkest, off }) {
  const fan = directions(rays);
  const known = new Map();
  /** What stood in the way in each direction at the last place. Most likely it does so again. */
  const last = new Int32Array(rays).fill(-1);
  const [turn, up, d] = [new THREE.Quaternion(), new THREE.Vector3(0, 0, 1), new THREE.Vector3()];
  const none = (p, n) => {
    turn.setFromUnitVectors(up, n);
    for (let k = 0; k < rays; k += GLIMPSE) {
      d.copy(fan[k]).applyQuaternion(turn);
      if (blockers.hit(p.x + n.x * off, p.y + n.y * off, p.z + n.z * off, d.x, d.y, d.z, reach) < 0) return false;
    }
    return true;
  };
  return Object.assign((p, n) => {
    const key = [...p.toArray().map((v) => Math.round(v * SAME)), ...n.toArray().map((v) => Math.round(v * 8))].join();
    let share = known.get(key);
    if (share !== undefined) return share;
    turn.setFromUnitVectors(up, n);
    const x = p.x + n.x * off, y = p.y + n.y * off, z = p.z + n.z * off;
    let [open, all] = [0, 0];
    for (let k = 0; k < rays; k++) {
      d.copy(fan[k]).applyQuaternion(turn);
      const bright = outside(d);
      all += bright;
      const wall = blockers.hit(x, y, z, d.x, d.y, d.z, reach, last[k]);
      if (wall < 0) open += bright;
      else last[k] = wall;
    }
    const direct = open / all;
    share = darkest + (1 - darkest) * (direct / (1 - bounce * (1 - direct)));
    known.set(key, share);
    return share;
  }, { none });
}

/** The triangles of one material on one part of the model, with everything that belongs to their corners. */
class Piece {
  /** `axis` is for a part that turns: { at, along } in the frame of the model. */
  constructor(node, primitive, axis) {
    this.primitive = primitive;
    this.axis = axis;
    this.place = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    this.bothSides = !!primitive.getMaterial().getDoubleSided();
    this.normals = new THREE.Matrix3().getNormalMatrix(this.place);
    const at = primitive.getAttribute('POSITION');
    const read = (accessor) => Array.from({ length: accessor.getCount() }, (_, k) => accessor.getElement(k, []));
    this.attributes = new Map(primitive.listSemantics().map((name) => [name, read(primitive.getAttribute(name))]));
    if (!this.attributes.has('COLOR_0')) this.attributes.set('COLOR_0', Array.from({ length: at.getCount() }, () => [1, 1, 1]));
    this.index = [...(primitive.getIndices()?.getArray() ?? Array(at.getCount()).keys())];
    this.shares = [];
    this.keys = [];
    this.lean();
  }

  /**
   * Finds out for every corner where the surface lies that it belongs to. A corner on the rim often touches another surface, and rays that
   * start there may slip out between the two. So the light is measured a little further in.
   */
  lean() {
    const at = this.attributes.get('POSITION');
    const sums = at.map(() => new THREE.Vector3());
    const count = at.map(() => 0);
    const [middle, p] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let t = 0; t < this.index.length; t += 3) {
      const corners = this.index.slice(t, t + 3);
      middle.set(0, 0, 0);
      for (const k of corners) middle.add(p.fromArray(at[k]));
      middle.multiplyScalar(1 / 3);
      for (const k of corners) {
        sums[k].add(p.fromArray(at[k]).negate().add(middle));
        count[k]++;
      }
    }
    this.inward = sums.map((sum, k) => {
      const far = sum.multiplyScalar(1 / Math.max(1, count[k])).length();
      return sum.multiplyScalar(far > 0 ? Math.min(INWARD, far / 3) / far : 0);
    });
  }

  /** Where a corner is in the frame of the model. */
  corner(k) {
    return new THREE.Vector3(...this.attributes.get('POSITION')[k]).applyMatrix4(this.place);
  }

  /** So far on the way between two corners: where the light is measured, and the way the surface faces there, in the frame of the model. */
  between(a, b, share) {
    const mix = (name) => new THREE.Vector3(...this.attributes.get(name)[a]).lerp(new THREE.Vector3(...this.attributes.get(name)[b]), share);
    const place = mix('POSITION').add(this.inward[a].clone().lerp(this.inward[b], share));
    return [place.applyMatrix4(this.place), mix('NORMAL').applyMatrix3(this.normals).normalize()];
  }

  /** Light at such a place. */
  measure(light, a, b = a, share = 0) {
    return this.look(light, ...this.between(a, b, share));
  }

  /** The edges of the triangles that are longer than `long` metres and whose middle gets another light than their corners. */
  * spots(light, step, long) {
    for (let t = 0; t < this.index.length; t += 3) {
      const corners = this.index.slice(t, t + 3);
      const sides = corners.map((a, k) => [a, corners[(k + 1) % 3]]);
      if (!sides.some(([a, b]) => this.corner(a).distanceTo(this.corner(b)) > long)) continue;
      const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
      for (const k of corners) {
        const [at, faces] = this.between(k, k, 0);
        p.addScaledVector(at, 1 / 3);
        n.add(faces);
      }
      const usual = corners.reduce((sum, k) => sum + this.share(light, k), 0) / 3;
      if (Math.abs(this.look(light, p, n.normalize()) - usual) > step) for (const side of sides) yield this.edge(...side);
    }
  }

  /** A sheet that is painted from both sides may have been made either way round. The side that nobody sees is in the dark, as the inside of a solid part is. */
  look(light, p, n) {
    const front = this.lookFrom(light, p, n);
    const back = n.clone().negate();
    if (!this.bothSides || (front > DIM && light.none(p, back))) return front;
    return Math.max(front, this.lookFrom(light, p, back));
  }

  /** On a part that turns it is the average over a whole turn. */
  lookFrom(light, p, n) {
    if (!this.axis) return light(p, n);
    const { at, along } = this.axis;
    let sum = 0;
    for (let k = 0; k < TURN_STEPS; k++) {
      const turn = new THREE.Quaternion().setFromAxisAngle(along, (2 * Math.PI * k) / TURN_STEPS);
      sum += light(p.clone().sub(at).applyQuaternion(turn).add(at), n.clone().applyQuaternion(turn));
    }
    return sum / TURN_STEPS;
  }

  share(light, k) {
    return (this.shares[k] ??= this.measure(light, k));
  }

  /** One name for all corners in the same place, whichever piece they belong to. */
  key(k) {
    return (this.keys[k] ??= nameOf(this.corner(k)));
  }

  edge(a, b) {
    return edgeOf(this.key(a), this.key(b));
  }

  /** The three edges of every triangle, as pairs of corners. */
  * edges() {
    for (let t = 0; t < this.index.length; t += 3) for (let k = 0; k < 3; k++) yield [this.index[t + k], this.index[t + ((k + 1) % 3)]];
  }

  /** Puts a new corner into the middle of every edge in `cut`, and divides the triangles there. */
  divide(cut) {
    const made = new Map();
    const middle = (a, b) => {
      const name = a < b ? `${a} ${b}` : `${b} ${a}`;
      if (!made.has(name)) {
        for (const [what, list] of this.attributes) {
          const mixed = list[a].map((v, i) => (v + list[b][i]) / 2);
          list.push(what === 'NORMAL' ? new THREE.Vector3(...mixed).normalize().toArray() : mixed);
        }
        made.set(name, this.attributes.get('POSITION').length - 1);
      }
      return made.get(name);
    };
    const index = [];
    for (let t = 0; t < this.index.length; t += 3) {
      const corners = this.index.slice(t, t + 3);
      const middles = corners.map((a, k) => (cut.has(this.edge(a, corners[(k + 1) % 3])) ? middle(a, corners[(k + 1) % 3]) : null));
      const count = middles.filter((m) => m !== null).length;
      if (!count) index.push(...corners);
      else if (count === 3) {
        const [m, n, o] = middles;
        index.push(corners[0], m, o, m, corners[1], n, o, n, corners[2], m, n, o);
      } else {
        // turned so that the first edge is cut, and with two cuts the second one as well
        const first = count === 1 ? middles.findIndex((m) => m !== null) : (middles.findIndex((m) => m === null) + 1) % 3;
        const [a, b, c] = [0, 1, 2].map((k) => corners[(first + k) % 3]);
        const [m, n] = [0, 1].map((k) => middles[(first + k) % 3]);
        if (count === 1) index.push(a, m, c, m, b, c);
        else index.push(m, b, n, a, m, n, a, n, c);
      }
    }
    this.index = index;
    this.lean();
  }

  /** Back into the model, with the light as the fourth number of the colors. */
  store(doc, light) {
    const { primitive } = this;
    const buffer = doc.getRoot().listBuffers()[0];
    const colors = this.attributes.get('COLOR_0');
    colors.forEach((c, k) => { c[3] = this.share(light, k); });
    for (const [name, list] of this.attributes) {
      const old = primitive.getAttribute(name);
      const type = name === 'COLOR_0' ? 'VEC4' : old.getType();
      const small = name === 'COLOR_0' && !(old?.getArray() instanceof Uint16Array);
      const Kind = name === 'COLOR_0' ? (small ? Uint8Array : Uint16Array) : old.getArray().constructor;
      const accessor = doc.createAccessor().setType(type).setBuffer(buffer).setNormalized(name === 'COLOR_0' || old.getNormalized())
        .setArray(new Kind(list.length * list[0].length));
      list.forEach((values, k) => accessor.setElement(k, values));
      primitive.setAttribute(name, accessor);
      forget(old);
    }
    const Kind = this.attributes.get('POSITION').length > 65535 ? Uint32Array : Uint16Array;
    const old = primitive.getIndices();
    primitive.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(Kind.from(this.index)));
    forget(old);
  }
}

/** Takes numbers out of the file that nothing uses any more. The file itself always counts as one user. */
function forget(accessor) {
  if (accessor && accessor.listParents().length < 2) accessor.dispose();
}

/** A part that turns is looked at in so many positions. */
const TURN_STEPS = 6;
/** The light at a corner on the rim of a surface is measured this far inside it at most, metres. */
const INWARD = 0.012;

const nameOf = (p) => [p.x, p.y, p.z].map((v) => Math.round(v * 1e4)).join();
const edgeOf = (p, q) => (p < q ? `${p} ${q}` : `${q} ${p}`);

/** A name as the game reads it (src/assets/fromBlender.ts): without the number that Blender gives to the second thing of a name, whatever is written large. */
export const nameIn = (thing) => (thing?.getName() ?? '').trim().replace(/\.\d{3,}$/, '').replace(/[\s.-]+/g, '_').toLowerCase();
/** The first node with such a name on the way from this one up, or null. */
const belongsTo = (names, node) => (!node || names.test(nameIn(node)) ? node : belongsTo(names, node.getParentNode()));
/** A part that turns does so about its own z axis, unless somebody knows better. */
const ownAxis = (node) => {
  const place = new THREE.Matrix4().fromArray(node.getWorldMatrix());
  return { at: new THREE.Vector3().setFromMatrixPosition(place), along: new THREE.Vector3(0, 0, 1).transformDirection(place) };
};
/** Whether a node has this name, or hangs under one that has. */
const under = (name, node) => !!belongsTo(new RegExp(`^${name}$`), node);

/** Windows let the light in: an Alpha below 1 or some Transmission makes one. What is see-through only in places, because its picture says so, is none. */
const isWindow = (material) => !!material && ((material.getAlphaMode() !== 'MASK' && material.getAlpha() < 1)
  || material.getExtension('KHR_materials_transmission')?.getTransmissionFactor() > 0);
/** Whether something is part of the cabin: it says so itself, or it hangs under one, is solid and is not something special. */
const isInside = (node, material) => INSIDE.test(nameIn(material))
  || ((under(NEAR, node) || under(FAR, node)) && !isWindow(material) && !SPECIAL.test(nameIn(material)));
/** Tells whether there is anything in a model that shadeCabin() can light. */
export const hasCabin = (doc) => doc.getRoot().listNodes().some((node) => node.getMesh()?.listPrimitives().some((p) => isInside(node, p.getMaterial())));

/**
 * Works out the light on everything inside a model, and tells how many triangles were added for it. A model without a cabin stays as it is. A plain
 * cabin for the view from further away does too, unless `far` is given: settings like the others, for that one alone.
 */
export function shadeCabin(doc, { far = null, ...settings } = {}) {
  const two = doc.getRoot().listNodes().some((node) => nameIn(node) === NEAR);
  giveOwnMeshes(doc);
  const added = shade(doc, (node) => !two || !under(FAR, node), FAR, settings);
  return far ? added + shade(doc, (node) => under(FAR, node), NEAR, { ...settings, ...far }) : added;
}

/**
 * The same for the nodes that `wanted` tells, as if what hangs under the node called `absent` were not there.
 *
 * `rays` are sent from every corner, up to `reach` metres. `bounce` is the share of light that the cabin itself throws back, which fills
 * the corners. `darkest` is what is left where no light from outside gets to at all. Edges longer than `shortest` get a new corner in the
 * middle where the light there differs by more than `step` from what the two ends would make of it. `axisOf` tells about which line a node that turns does so.
 */
function shade(doc, wanted, absent, { rays = 160, reach = 4, bounce = 0.35, darkest = 0.05, off = 0.004, shortest = 0.035, step = 0.04, rounds = 4, axisOf = ownAxis } = {}) {
  const inside = [];
  const others = [];
  const walls = [];
  for (const node of doc.getRoot().listNodes()) {
    if (under(absent, node)) continue;
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const material = primitive.getMaterial();
      const shape = solid(node, primitive);
      const turner = belongsTo(TURNS, node);
      if (isInside(node, material) && wanted(node)) inside.push(new Piece(node, primitive, turner && axisOf(turner)));
      else others.push(shape);
      if (!isWindow(material) && !belongsTo(MOVES, node)) walls.push(shape);
    }
  }
  if (!inside.length) return 0;
  const light = daylight(new Blockers(walls), { rays, reach, bounce, darkest, off });
  const before = inside.reduce((sum, { index }) => sum + index.length, 0);
  const fixed = meetings(inside, others);
  for (let round = 0; round < rounds; round++) {
    const cut = new Set();
    for (const piece of inside) {
      for (const [a, b] of piece.edges()) {
        const edge = piece.edge(a, b);
        if (cut.has(edge) || fixed.has(edge)) continue;
        const long = piece.corner(a).distanceTo(piece.corner(b));
        if (long < shortest * 2) continue;
        const [from, to] = [piece.share(light, a), piece.share(light, b)];
        const places = long > 0.2 ? [0.25, 0.5, 0.75] : [0.5];
        if (places.some((t) => Math.abs(piece.measure(light, a, b, t) - (from + (to - from) * t)) > step)) cut.add(edge);
      }
      // a spot of shade may lie in the middle of a large triangle without touching its edges
      for (const edge of piece.spots(light, step, shortest * 4)) if (!fixed.has(edge)) cut.add(edge);
    }
    if (!cut.size) break;
    for (const piece of inside) piece.divide(cut);
  }
  for (const piece of inside) piece.store(doc, light);
  return (inside.reduce((sum, { index }) => sum + index.length, 0) - before) / 3;
}

/** Linked copies of a seat share one mesh. Each of them gets one of its own, because the light on them is not the same. */
function giveOwnMeshes(doc) {
  const taken = new Set();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh?.listPrimitives().some((p) => isInside(node, p.getMaterial()))) continue;
    if (taken.has(mesh)) {
      const own = mesh.clone();
      for (const p of mesh.listPrimitives()) own.swap(p, p.clone());
      node.setMesh(own);
    }
    taken.add(mesh);
  }
}

/** The edges where the cabin meets surfaces that stay as they are. A new corner on one side of such an edge only could open a crack. */
function meetings(inside, others) {
  const corners = new Set();
  for (const piece of inside) for (const k of piece.index) corners.add(piece.key(k));
  const edges = new Set();
  for (const { attributes: { position }, index } of others) {
    const names = Array.from({ length: position.count }, (_, k) => nameOf(new THREE.Vector3().fromBufferAttribute(position, k)));
    const count = index ? index.count : position.count;
    for (let t = 0; t < count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((i) => names[index ? index.getX(t + i) : t + i]);
      for (const [p, q] of [[a, b], [b, c], [c, a]]) if (corners.has(p) && corners.has(q)) edges.add(edgeOf(p, q));
    }
  }
  return edges;
}

/** The triangles of a primitive as a geometry in the frame of the model. */
function solid(node, primitive) {
  const g = new THREE.BufferGeometry();
  const at = primitive.getAttribute('POSITION');
  const p = [];
  // by the corner, because a file may store them as whole numbers of small steps
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: at.getCount() * 3 }, (_, k) => at.getElement(Math.floor(k / 3), p)[k % 3]), 3));
  if (primitive.getIndices()) g.setIndex([...primitive.getIndices().getArray()]);
  return g.applyMatrix4(new THREE.Matrix4().fromArray(node.getWorldMatrix()));
}

/**
 * What lies deep in the open, such as the floor of a tub without a roof, belongs to the outside of a model and has no fourth number. So the shade that `walls`, geometries, throw on it goes into
 * the colors of the `shapes` themselves. The sun lights such places as well, so only the share `strength` of the darkness is painted. An edge longer than `shortest` gets a corner in its middle
 * where the light there differs by more than `step` from what its ends would make of it, and one longer than `longest` in any case: a spot of shade may lie between its ends.
 */
export function shadedByHand(shapes, walls, { rays = 96, reach = 2, strength = 0.75, shortest = 0.09, longest = 0.5, step = 0.05, rounds = 6 } = {}) {
  const light = daylight(new Blockers(walls), { rays, reach, bounce: 0.35, darkest: 0.05, off: 0.006 });
  const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
  const at = ({ position, normal }) => light(p.set(...position), n.set(...normal).normalize());
  return shapes.map((shape) => {
    const loose = shape.index ? shape.toNonIndexed() : shape;
    const names = Object.keys(loose.attributes);
    const corner = (k) => Object.fromEntries(names.map((name) => [name, Array.from({ length: loose.attributes[name].itemSize }, (_, c) => loose.attributes[name].getComponent(k, c))]));
    const middle = (a, b) => Object.fromEntries(names.map((name) => [name, a[name].map((v, k) => (v + b[name][k]) / 2)]));
    const known = new Map(); // what was found out about an edge holds for the triangle on its other side too, or a crack would open
    const divided = (a, b) => {
      const key = [a, b].map(({ position }) => position.map((v) => v.toFixed(6)).join()).sort().join(' ');
      if (!known.has(key)) {
        const long = Math.hypot(...a.position.map((v, k) => v - b.position[k]));
        known.set(key, long > longest || (long > shortest && Math.abs(at(middle(a, b)) - (at(a) + at(b)) / 2) > step));
      }
      return known.get(key) ? middle(a, b) : null;
    };
    let triangles = Array.from({ length: loose.attributes.position.count / 3 }, (_, k) => [0, 1, 2].map((i) => corner(3 * k + i)));
    for (let round = 0, before = 0; round < rounds && triangles.length > before; round++) {
      before = triangles.length;
      triangles = triangles.flatMap(([a, b, c]) => {
        const [ab, bc, ca] = [divided(a, b), divided(b, c), divided(c, a)];
        const count = [ab, bc, ca].filter((m) => m).length;
        if (!count) return [[a, b, c]];
        if (count === 3) return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
        // turned until its first edge is divided and, if two are, the third one as well
        const [q, r, s, qr, sq] = count === 1 ? (ab ? [a, b, c, ab] : bc ? [b, c, a, bc] : [c, a, b, ca]) : (!bc ? [a, b, c, ab, ca] : !ca ? [b, c, a, bc, ab] : [c, a, b, ca, bc]);
        return sq ? [[q, qr, sq], [qr, r, s], [qr, s, sq]] : [[q, qr, s], [qr, r, s]];
      });
    }
    const g = new THREE.BufferGeometry();
    const lists = Object.fromEntries(names.map((name) => [name, []]));
    for (const q of triangles.flat()) {
      const share = 1 - strength * (1 - at(q));
      for (const name of names) lists[name].push(...(name === 'color' ? q.color.map((v) => v * share) : q[name]));
    }
    for (const name of names) g.setAttribute(name, new THREE.Float32BufferAttribute(lists[name], loose.attributes[name].itemSize));
    return g;
  });
}
