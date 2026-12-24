/**
 * Lets the sea look at the land already painted this frame: its colour shows through shallow water, and
 * its distance tells where rocks stand, so foam can gather round them.
 *
 * A graphics card may not read the very picture it is painting. With smoothed edges (MSAA) painting goes to
 * a separate multi-sample buffer, and three.js copies that into plain textures at the end of every render
 * call. So an extra, empty render call halfway through the frame brings those textures up to date.
 * Without MSAA there is only one picture, and it has to be copied.
 */
import * as THREE from 'three';

export class LandView {
  /** Pass these to a shader that wants to read the land. */
  readonly uniforms = {
    landColour: { value: null as THREE.Texture | null },
    landDepth: { value: null as THREE.Texture | null },
    /** 1 / size of the picture in pixels. */
    landPixel: { value: new THREE.Vector2(1, 1) },
  };
  private readonly nothing = new THREE.Scene();
  private copy: THREE.WebGLRenderTarget | null = null;

  /** Call from the onBeforeRender of an object that is drawn after all solid things. False if there is nothing to look at. */
  capture(gl: THREE.WebGLRenderer, camera: THREE.Camera): boolean {
    const target = gl.getRenderTarget() as THREE.WebGLRenderTarget | null;
    if (!target?.depthTexture) return false;
    let source = target;
    if (target.samples > 0) {
      const clear = gl.autoClear;
      gl.autoClear = false;
      gl.render(this.nothing, camera);
      gl.autoClear = clear;
    } else {
      source = this.copyOf(gl, target);
    }
    this.uniforms.landColour.value = source.texture;
    this.uniforms.landDepth.value = source.depthTexture;
    this.uniforms.landPixel.value.set(1 / target.width, 1 / target.height);
    return true;
  }

  private copyOf(gl: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget): THREE.WebGLRenderTarget {
    const { width, height } = target;
    if (this.copy?.width !== width || this.copy.height !== height) {
      this.dispose();
      this.copy = new THREE.WebGLRenderTarget(width, height, {
        type: target.texture.type, depthTexture: new THREE.DepthTexture(width, height, THREE.FloatType),
      });
      gl.initRenderTarget(this.copy);
    }
    gl.copyTextureToTexture(target.texture, this.copy.texture);
    gl.copyTextureToTexture(target.depthTexture!, this.copy.depthTexture!);
    gl.setRenderTarget(target); // copying leaves nothing bound
    return this.copy;
  }

  dispose(): void {
    this.copy?.depthTexture?.dispose();
    this.copy?.dispose();
    this.copy = null;
  }
}
