// Small toolkit for generating placeholder GLB models in Node (no browser, no Blender).
// Conventions, the same as a Blender export with "+Y Up": metres, +Y up, front faces +Z, the model's left is +X.
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshGPUInstancing, KHRMaterialsClearcoat, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export { THREE, mergeGeometries };

export class Model {
  constructor(name) {
    this.doc = new Document();
    this.buffer = this.doc.createBuffer();
    this.scene = this.doc.createScene(name);
    this.materials = new Map();
    this.triangles = 0;
  }

  /**
   * Creates (once) a PBR material. `hex` is an ordinary sRGB colour such as 0x8a8f94. `lacquer` adds a clear coat, as on cars:
   * { strength, roughness }. `vertexColors: 'small'` stores the colours of the points as bytes.
   */
  material(name, hex, { metallic = 0, roughness = 0.8, emissive = null, emissiveStrength = 1, opacity = 1, doubleSided = false, vertexColors = false, lacquer = null } = {}) {
    if (this.materials.has(name)) return this.materials.get(name);
    const c = new THREE.Color(hex);
    const m = this.doc.createMaterial(name).setBaseColorFactor([c.r, c.g, c.b, opacity]).setMetallicFactor(metallic).setRoughnessFactor(roughness).setDoubleSided(doubleSided);
    if (opacity < 1) m.setAlphaMode('BLEND');
    if (emissive !== null) {
      const e = new THREE.Color(emissive);
      m.setEmissiveFactor([e.r, e.g, e.b].map((v) => Math.min(1, v * emissiveStrength)));
    }
    if (lacquer) {
      const coat = this.doc.createExtension(KHRMaterialsClearcoat).createClearcoat();
      m.setExtension('KHR_materials_clearcoat', coat.setClearcoatFactor(lacquer.strength).setClearcoatRoughnessFactor(lacquer.roughness));
      // the shine comes from the coat alone; what lies under it would add a second, milky one
      m.setExtension('KHR_materials_specular', this.doc.createExtension(KHRMaterialsSpecular).createSpecular().setSpecularFactor(0));
    }
    m.userVertexColors = vertexColors;
    this.materials.set(name, m);
    return m;
  }

  /** An empty node to hang others on, for example a wheel pivot or a camera point. */
  node(name, { parent = null, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } = {}) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));
    const n = this.doc.createNode(name).setTranslation(position).setRotation([q.x, q.y, q.z, q.w]).setScale(scale);
    (parent ?? this.scene).addChild(n);
    return n;
  }

  /**
   * A node with a mesh. `parts` is [[geometry or geometries, material], ...]; everything with the same
   * material becomes one draw call.
   */
  mesh(name, parts, options = {}) {
    const n = this.node(name, options);
    const byMaterial = new Map();
    for (const [geometry, material] of parts) {
      const list = byMaterial.get(material) ?? [];
      list.push(...(Array.isArray(geometry) ? geometry : [geometry]));
      byMaterial.set(material, list);
    }
    const mesh = this.doc.createMesh(name);
    for (const [material, list] of byMaterial) mesh.addPrimitive(this.primitive(joined(list, material.userVertexColors), material));
    n.setMesh(mesh);
    return n;
  }

  /**
   * Many copies of one mesh in a single draw call (the EXT_mesh_gpu_instancing extension, which Blender
   * can open too). `copies` is [{ position: [x,y,z], yaw, scale: [x,y,z] }, ...].
   */
  instances(name, parts, copies, options = {}) {
    const n = this.mesh(name, parts, options);
    const ext = this.doc.createExtension(EXTMeshGPUInstancing).setRequired(true);
    const acc = (type, array) => this.doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(this.buffer);
    n.setExtension('EXT_mesh_gpu_instancing', ext.createInstancedMesh()
      .setAttribute('TRANSLATION', acc('VEC3', copies.flatMap((c) => c.position)))
      .setAttribute('ROTATION', acc('VEC4', copies.flatMap((c) => c.rotation ?? [0, Math.sin((c.yaw ?? 0) / 2), 0, Math.cos((c.yaw ?? 0) / 2)])))
      .setAttribute('SCALE', acc('VEC3', copies.flatMap((c) => c.scale ?? [1, 1, 1]))));
    this.copies = (this.copies ?? 0) + copies.length;
    return n;
  }

  primitive(g, material) {
    const acc = (type, array) => this.doc.createAccessor().setType(type).setArray(array).setBuffer(this.buffer);
    const p = this.doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', acc('VEC3', new Float32Array(g.attributes.position.array)))
      .setAttribute('NORMAL', acc('VEC3', new Float32Array(g.attributes.normal.array)));
    if (g.attributes.uv?.array.some((v) => v !== 0)) p.setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.attributes.uv.array)));
    if (g.attributes.uv1) p.setAttribute('TEXCOORD_1', acc('VEC2', new Float32Array(g.attributes.uv1.array))); // where a second picture goes
    // colours may carry a fourth number: how opaque the surface is there, for materials that let light through
    if (g.attributes.color) {
      const { array, itemSize } = g.attributes.color;
      const small = material.userVertexColors === 'small';
      const colors = small ? Uint8Array.from(array, (v) => Math.round(v * 255)) : new Float32Array(array);
      p.setAttribute('COLOR_0', acc(itemSize === 4 ? 'VEC4' : 'VEC3', colors).setNormalized(small));
    }
    const count = g.attributes.position.count;
    const index = g.index ? g.index.array : Uint32Array.from({ length: count }, (_, i) => i);
    p.setIndices(acc('SCALAR', count > 65535 ? new Uint32Array(index) : new Uint16Array(index)));
    this.triangles += index.length / 3;
    return p;
  }

  async write(path) {
    await new NodeIO().registerExtensions([EXTMeshGPUInstancing, KHRMaterialsClearcoat, KHRMaterialsSpecular]).write(path, this.doc);
  }
}

function joined(list, keepColor) {
  const clean = list.map((g) => {
    let q = g.index ? g : indexed(g);
    q = q.clone();
    for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'uv1', ...(keepColor ? ['color'] : [])].includes(k)) q.deleteAttribute(k);
    if (!q.attributes.normal) q.computeVertexNormals();
    if (!q.attributes.uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
    q.morphAttributes = {};
    q.clearGroups();
    return q;
  });
  return clean.length === 1 ? clean[0] : mergeGeometries(clean);
}

function indexed(g) {
  const q = g.clone();
  q.setIndex([...Array(g.attributes.position.count).keys()]);
  return q;
}

/** Moves, turns (radians, XYZ) and scales a geometry; returns it for chaining. */
export function put(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const sc = Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), sc));
  return g;
}

export const box = (w, h, d, x = 0, y = 0, z = 0) => put(new THREE.BoxGeometry(w, h, d), x, y, z);
export const cylinder = (r0, r1, h, seg = 16, x = 0, y = 0, z = 0) => put(new THREE.CylinderGeometry(r1, r0, h, seg), x, y, z);

/** A closed 2D outline [[x, y], ...] pushed `depth` metres along +z, centred on z = 0. */
export function extrude(outline, depth, { holes = [], bevel = 0 } = {}) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 12 });
  return put(g, 0, 0, -depth / 2 + bevel);
}

/**
 * Sweeps a 2D outline along a 3D path. `outline` points are [right, up]; `frames` are
 * { p: [x,y,z], right: [x,y,z], up: [x,y,z] }. Edges are flat-shaded across the outline.
 */
export function sweep(outline, frames, { closed = true, caps = true } = {}) {
  const pos = [];
  const uv = [];
  const n = outline.length;
  const at = (f, [a, b]) => [0, 1, 2].map((k) => f.p[k] + f.right[k] * a + f.up[k] * b);
  let along = 0;
  for (let i = 0; i < frames.length - 1; i++) {
    const f = frames[i];
    const g = frames[i + 1];
    const step = Math.hypot(...[0, 1, 2].map((k) => g.p[k] - f.p[k]));
    let around = 0;
    for (let j = 0; j < (closed ? n : n - 1); j++) {
      const a = outline[j];
      const b = outline[(j + 1) % n];
      const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [p00, p01, p10, p11] = [at(f, a), at(f, b), at(g, a), at(g, b)];
      pos.push(...p00, ...p10, ...p01, ...p01, ...p10, ...p11);
      uv.push(along, around, along + step, around, along, around + w, along, around + w, along + step, around, along + step, around + w);
      around += w;
    }
    along += step;
  }
  if (caps && closed) {
    const faces = THREE.ShapeUtils.triangulateShape(outline.map(([x, y]) => new THREE.Vector2(x, y)), []);
    for (const [f, flip] of [[frames[0], false], [frames[frames.length - 1], true]]) {
      for (const t of faces) for (const k of flip ? t : [t[2], t[1], t[0]]) {
        pos.push(...at(f, outline[k]));
        uv.push(...outline[k]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();
  return g;
}

/**
 * Skins a row of cross-sections into a closed solid. Each section is a loop of 3D points; all have the
 * same count. The loops may run either way: a solid that comes out inside-out is turned round.
 */
export function loft(sections, { caps = true } = {}) {
  const pos = [];
  const uv = [];
  const n = sections[0].length;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let along = 0;
  for (let i = 0; i < sections.length - 1; i++) {
    const A = sections[i];
    const B = sections[i + 1];
    const step = dist(A[0], B[0]);
    let around = 0;
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      const w = dist(A[j], A[k]);
      pos.push(...A[j], ...A[k], ...B[j], ...A[k], ...B[k], ...B[j]);
      uv.push(along, around, along, around + w, along + step, around, along, around + w, along + step, around + w, along + step, around);
      around += w;
    }
    along += step;
  }
  if (caps) {
    for (const [S, first] of [[sections[0], true], [sections[sections.length - 1], false]]) {
      const c = [0, 1, 2].map((q) => S.reduce((t, p) => t + p[q], 0) / n);
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        pos.push(...c, ...(first ? S[k] : S[j]), ...(first ? S[j] : S[k]));
        uv.push(c[0], c[1], S[k][0], S[k][1], S[j][0], S[j][1]);
      }
    }
    if (signedVolume(pos) < 0) {
      for (let t = 0; t < pos.length; t += 9) for (let k = 0; k < 3; k++) [pos[t + 3 + k], pos[t + 6 + k]] = [pos[t + 6 + k], pos[t + 3 + k]];
      for (let t = 0; t < uv.length; t += 6) for (let k = 0; k < 2; k++) [uv[t + 2 + k], uv[t + 4 + k]] = [uv[t + 4 + k], uv[t + 2 + k]];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();
  return g;
}

/** Positive when the triangles of a closed surface face outwards. */
export function signedVolume(pos) {
  let v = 0;
  const [ox, oy, oz] = pos; // measured from a point on the solid, to keep the numbers small
  for (let t = 0; t < pos.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => pos[t + k] - [ox, oy, oz][k % 3]);
    v += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return v / 6;
}
