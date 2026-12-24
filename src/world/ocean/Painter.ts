/** Fills textures by running a small shader over every pixel, on the graphics card. */
import * as THREE from 'three';

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export class Painter {
  private readonly scene = new THREE.Scene();
  readonly material: THREE.ShaderMaterial;

  /** `fragmentShader` gets `vUv`, 0 to 1 across the texture. */
  constructor(name: string, uniforms: Record<string, THREE.IUniform>, fragmentShader: string, defines: Record<string, number> = {}) {
    this.material = new THREE.ShaderMaterial({
      name, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv;\n${fragmentShader}`,
    });
    const page = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    page.frustumCulled = false;
    this.scene.add(page);
  }

  paint(gl: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget): void {
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    gl.render(this.scene, camera);
    gl.setRenderTarget(before);
  }

  dispose(): void {
    this.material.dispose();
    (this.scene.children[0] as THREE.Mesh).geometry.dispose();
  }
}
