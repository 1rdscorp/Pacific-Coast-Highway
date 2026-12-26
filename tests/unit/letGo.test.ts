/** What is taken off the graphics card when the card has lost everything (src/render/letGo.ts). */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { letGo } from '../../src/render/letGo';

it('takes shapes, looks, and the pictures on them off the card, wherever they are, and leaves the things as they are', () => {
  const gone: string[] = [];
  const watch = <T extends { addEventListener(type: 'dispose', heard: () => void): void }>(name: string, what: T): T => {
    what.addEventListener('dispose', () => gone.push(name));
    return what;
  };
  const paint = watch('paint', new THREE.MeshStandardMaterial({ map: watch('picture', new THREE.Texture()) }));
  const own = watch('own looks', new THREE.ShaderMaterial({ uniforms: { one: { value: watch('its picture', new THREE.Texture()) }, more: { value: [watch('and one of several', new THREE.Texture())] }, size: { value: 3 } } }));
  const shade = watch('shade', new THREE.MeshDepthMaterial());
  const body = Object.assign(new THREE.Mesh(watch('body', new THREE.BoxGeometry()), [paint, own]), { customDepthMaterial: shade, visible: false });
  const many = watch('copies', new THREE.InstancedMesh(watch('wheel', new THREE.BoxGeometry()), new THREE.MeshBasicMaterial(), 4));
  const scene = new THREE.Scene().add(new THREE.PointLight(), new THREE.Group().add(body.add(many)));
  letGo(scene);
  expect(gone.sort()).toEqual(['and one of several', 'body', 'copies', 'its picture', 'own looks', 'paint', 'picture', 'shade', 'wheel']);
  expect([body.material, many.parent, paint.map instanceof THREE.Texture]).toEqual([[paint, own], body, true]);
});
