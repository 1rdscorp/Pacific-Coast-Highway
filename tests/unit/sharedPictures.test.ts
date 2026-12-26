import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SharedPictures } from '../../src/render/sharedPictures';
import { Overhead } from '../../src/world/atmosphere/overhead';

/** A graphics card that only writes down what it is told, and three.js as far as SharedPictures has to do with it. */
function pretend() {
  const told: [unknown, unknown, number][] = [];
  const places = new Map<number, [kind: string, texture: string]>();
  let used: unknown = 'the one before';
  const card = {
    TEXTURE0: 33984, TEXTURE_2D: 'flat', TEXTURE_2D_ARRAY: 'layers', CURRENT_PROGRAM: 'current',
    getParameter: () => used,
    useProgram: (program: unknown) => { used = program; },
    uniform1i: (where: unknown, place: number) => { told.push([used, where, place]); },
  };
  const known = new Map<unknown, { __webglTexture?: string }>();
  const programs: { ready: boolean; program: string; map: Record<string, { addr: string; setValue(): void }>; isReady(): boolean; getUniforms(): unknown }[] = [];
  const upload = (what: unknown) => { known.get(what)!.__webglTexture = `on the card: ${(what as THREE.Texture).name}`; };
  let active = -1;
  const gl = {
    getContext: () => card, info: { programs },
    properties: { get: (what: unknown) => { if (!known.has(what)) known.set(what, {}); return known.get(what); } },
    state: {
      bindTexture: (kind: string, texture: string, place: number) => { places.set(place - card.TEXTURE0, [kind, texture]); active = place - card.TEXTURE0; },
      activeTexture: (place: number) => { active = place - card.TEXTURE0; },
    },
    initTexture: (what: THREE.Texture) => { if (!what.isRenderTargetTexture) upload(what); }, // three.js does nothing for a picture that is painted
    initRenderTarget: (target: THREE.WebGLRenderTarget) => upload(target.texture),
  };
  let by3 = 0; // how often three.js hands out one of the pictures by itself
  const program = (name: string, reads: string[], ready = true) => {
    const p = { ready, program: name, map: Object.fromEntries(reads.map((r) => [r, { addr: `${r} of ${name}`, setValue: () => { by3++; } }])), isReady: () => p.ready, getUniforms: () => ({ map: p.map }) };
    programs.push(p);
    return p;
  };
  return { gl: gl as unknown as THREE.WebGLRenderer, told, places, program, get used() { return used; }, get active() { return active; }, get by3() { return by3; } };
}

describe('the pictures that nearly every shader reads', () => {
  const overhead = Object.assign(new Overhead(4).target.texture, { name: 'overhead' });
  const lampPattern = Object.assign(new THREE.DataTexture(new Uint8Array(4), 1, 1), { name: 'beam' });

  it('stay in places that three.js never hands out and that every browser has, and every shader is told once where they are', () => {
    const it = pretend();
    const land = it.program('land', ['overhead', 'lampPattern', 'map']);
    const sky = it.program('sky', ['overhead']);
    it.program('film', ['image']);
    const pictures = new SharedPictures(it.gl);
    for (let frame = 0; frame < 3; frame++) pictures.put({ overhead, lampPattern });
    const at = Object.fromEntries([...it.places].map(([place, [kind, texture]]) => [texture, { place, kind }]));
    expect(at['on the card: overhead']!.kind).toBe('layers');
    expect(at['on the card: beam']!.kind).toBe('flat');
    const places = Object.values(at).map(({ place }) => place);
    expect(new Set(places).size).toBe(2);
    for (const place of places) expect(place >= 16 && place < 32, `place ${place}`).toBe(true); // three.js has the first 16, and more than 32 are not promised
    expect(it.told).toEqual([
      ['land', 'overhead of land', at['on the card: overhead']!.place], ['land', 'lampPattern of land', at['on the card: beam']!.place], ['sky', 'overhead of sky', at['on the card: overhead']!.place],
    ]);
    expect(it.used).toBe('the one before'); // three.js believes so
    expect(it.active).toBe(0); // or the next picture that is uploaded would take the place of one of these
    for (const p of [land, sky]) for (const uniform of Object.values(p.map)) uniform.setValue();
    expect(it.by3, 'only the photo is still looked after by three.js').toBe(1);
  });

  it('are looked after by three.js until a shader is ready, and nobody waits for it', () => {
    const it = pretend();
    const late = it.program('late', ['overhead'], false);
    const pictures = new SharedPictures(it.gl);
    pictures.put({ overhead, lampPattern });
    expect(it.told).toEqual([]);
    late.map.overhead!.setValue();
    expect(it.by3).toBe(1);
    late.ready = true;
    pictures.put({ overhead, lampPattern });
    expect(it.told.length).toBe(1);
  });

  it('may be missing while there is no world', () => {
    const it = pretend();
    new SharedPictures(it.gl).put({ overhead: null, lampPattern });
    expect(it.places.size).toBe(1);
  });
});
