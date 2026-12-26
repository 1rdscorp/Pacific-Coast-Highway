import * as THREE from 'three';
import { expect, it } from 'vitest';
import { oneList } from '../../src/render/oneList';
import { numberOf } from './numberOf';

const make = () => ({
  uniforms: {} as Record<string, THREE.IUniform>,
  vertexShader: 'uniform float uSize, uLow, elsewhere;\n  uniform vec2 uMorph; // from where on\nvoid main() { gl_Position = vec4(uSize + uMorph.x * uLow); }',
  fragmentShader: '#ifdef PHOTO\nuniform sampler2D uPhoto;\n#endif\nuniform vec3 uArea;\nuniform float uSize;\nuniform vec4 uKinds;\nvoid main() { gl_FragColor = uKinds * uArea.z / uSize; }',
});
const own = () => ({
  uSize: { value: 128 }, uLow: { value: -3 }, uMorph: { value: new THREE.Vector2(0.5, 7) }, uArea: { value: new THREE.Vector3(1, 2, 3) }, uKinds: { value: new THREE.Vector4(4, 5, 6, 7) },
  uPhoto: { value: null }, uUnused: { value: 9 },
});

it('puts the numbers of a material on one list, and the shader finds each under its name', () => {
  const shader = make();
  const numbers = own();
  Object.assign(shader.uniforms, numbers, { elsewhere: { value: 1 } });
  oneList(shader, numbers);
  const told = Object.fromEntries((['uSize', 'uLow', 'uMorph', 'uArea', 'uKinds'] as const).map((name) => [name, numberOf(shader, name)]));
  expect(told).toEqual({ uSize: [128], uLow: [-3], uMorph: [0.5, 7], uArea: [1, 2, 3], uKinds: [4, 5, 6, 7] });
  expect((shader.uniforms.ownNumbers!.value as Float32Array).length, 'eleven numbers in three rows').toBe(12);
  expect(Object.keys(shader.uniforms).sort()).toEqual(['elsewhere', 'ownNumbers', 'uPhoto', 'uUnused']);
  const [vertex, fragment] = [shader.vertexShader, shader.fragmentShader];
  expect(vertex.match(/uniform[^;]+;/g)).toEqual(['uniform highp vec4 ownNumbers[3];', 'uniform float elsewhere;']);
  expect(fragment.match(/uniform[^;]+;/g)).toEqual(['uniform highp vec4 ownNumbers[3];', 'uniform sampler2D uPhoto;']);
  expect(vertex.split('\nvoid')[0]!.split('\n').slice(0, 6), 'both halves of a shader have to say the same').toEqual(fragment.split('\n').slice(0, 6));
});

it('is the same for all materials that share a shader, and leaves one without numbers alone', () => {
  const [one, other] = [make(), make()];
  oneList(one, own());
  oneList(other, { ...own(), uSize: { value: 256 } });
  expect(other.vertexShader).toBe(one.vertexShader);
  expect(numberOf(other, 'uSize')).toEqual([256]);
  const plain = { uniforms: {}, vertexShader: 'void main() {}', fragmentShader: 'void main() {}' };
  oneList(plain, own());
  expect(plain).toEqual({ uniforms: {}, vertexShader: 'void main() {}', fragmentShader: 'void main() {}' });
});
