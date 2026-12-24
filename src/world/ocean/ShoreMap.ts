/**
 * Distance to the shore as a texture, for breaking waves and the colour of shallow water.
 * The map file has one byte per 8 m. Smoothing takes out its steps, which would show as jagged surf.
 * Red: metres from the shore, positive at sea. Green: how open the place is to the swell, 0 behind a headland to 1.
 */
import * as THREE from 'three';
import type { FloatingOrigin } from '../../core/origin';
import type { MapSection } from '../../map/MapSection';
import { Painter } from './Painter';
import { SWELL } from './seaSettings';
import { compass } from './waveSpectrum';

const fragmentShader = /* glsl */ `
uniform sampler2D bytes;
uniform vec2 size;
uniform vec2 upSwell; // cells towards where the swell comes from
float metres(ivec2 cell) {
  float v = texelFetch(bytes, clamp(cell, ivec2(0), ivec2(size) - 1), 0).r * 255.0 - 90.0;
  return sign(v) * v * v * 0.04;
}
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  float sum = 0.0, weight = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    float w = exp(-0.4 * float(x * x + y * y));
    sum += w * metres(cell + ivec2(x, y));
    weight += w;
  }
  float open = 0.0;
  for (int k = 1; k <= 8; k++) open += smoothstep(-24.0, 40.0, metres(cell + ivec2(upSwell * float(k * k) * 1.3)));
  gl_FragColor = vec4(sum / weight, open / 8.0, 0.0, 1.0);
}`;

export class ShoreMap {
  readonly uniforms = {
    shoreMap: { value: null as THREE.Texture | null },
    /** Local position to texture position: offset x, offset z, scale x, scale z. */
    shoreFrame: { value: new THREE.Vector4() },
  };
  private target: THREE.WebGLRenderTarget | null = null;

  constructor(private readonly section: MapSection) {}

  /** Uploads the map once. */
  paint(gl: THREE.WebGLRenderer): void {
    const { w, h } = this.section.manifest.shore;
    const bytes = new THREE.DataTexture(this.section.shore as Uint8Array<ArrayBuffer>, w, h, THREE.RedFormat, THREE.UnsignedByteType);
    bytes.needsUpdate = true;
    this.target = new THREE.WebGLRenderTarget(w, h, {
      format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    const [x, z] = compass(SWELL.towards);
    const painter = new Painter('ShoreMap', {
      bytes: { value: bytes }, size: { value: new THREE.Vector2(w, h) }, upSwell: { value: new THREE.Vector2(-x, -z) },
    }, fragmentShader);
    painter.paint(gl, this.target);
    painter.dispose();
    bytes.dispose();
    this.uniforms.shoreMap.value = this.target.texture;
  }

  anchor(origin: FloatingOrigin): void {
    const s = this.section.manifest.shore;
    this.uniforms.shoreFrame.value.set(origin.x - s.x0 + s.step / 2, origin.z - s.z0 + s.step / 2, 1 / (s.w * s.step), 1 / (s.h * s.step));
  }

  dispose(): void {
    this.target?.dispose();
  }
}
