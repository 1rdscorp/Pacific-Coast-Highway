/** Fills textures by running a small shader over every pixel, on the graphics card. */
import * as THREE from 'three';
import { stages } from '../../render/stages';

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export class Painter {
  private readonly scene = new THREE.Scene();
  readonly material: THREE.ShaderMaterial;

  /** `fragmentShader` gets `vUv`, 0 to 1 across the texture. */
  constructor(name: string, uniforms: Record<string, THREE.IUniform>, fragmentShader: string, defines: Record<string, number | string> = {}) {
    this.material = new THREE.ShaderMaterial({
      name, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv;\n${fragmentShader}`,
    });
    const page = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    page.frustumCulled = false;
    this.scene.add(page);
    stages.add(this.scene);
  }

  /** `layer` is which one of a texture that has many. */
  paint(gl: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, layer = 0): void {
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target, layer);
    gl.render(this.scene, camera);
    gl.setRenderTarget(before);
  }

  dispose(): void {
    stages.delete(this.scene);
    this.material.dispose();
    (this.scene.children[0] as THREE.Mesh).geometry.dispose();
  }
}

/** A texture that is painted only once, when somebody needs it for the first time. Its painter is there from the start, so that its shader can be made ahead with all the others. */
export class PaintedOnce {
  private target: THREE.WebGLRenderTarget | null = null;

  constructor(private readonly painter: Painter, private readonly paint: (gl: THREE.WebGLRenderer, painter: Painter) => THREE.WebGLRenderTarget) {}

  texture(gl: THREE.WebGLRenderer): THREE.Texture {
    if (!this.target) {
      this.target = this.paint(gl, this.painter);
      this.painter.dispose();
    }
    return this.target.texture;
  }

  dispose(): void {
    this.painter.dispose();
    this.target?.dispose();
  }
}
