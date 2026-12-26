/**
 * Lets the sea and the wet road look at the land already painted this frame: its colour shows through shallow water and is
 * mirrored in the road, and its distance tells where rocks stand, so foam can gather round them.
 *
 * A graphics card may not read the very picture it is painting. With smoothed edges (MSAA) painting goes to
 * a separate multi-sample buffer, and three.js copies that into plain textures at the end of every render
 * call. So an extra, empty render call halfway through the frame brings those textures up to date.
 * Without MSAA there is only one picture, and it has to be copied. One copy per frame serves all who ask.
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
  /** So many pictures have been taken so far. Whoever makes something of one sees by this whether there is another. */
  taken = 0;
  private readonly nothing = new THREE.Scene();
  private copy: THREE.WebGLRenderTarget | null = null;
  /** The picture that has been copied in this frame. */
  private seen: THREE.WebGLRenderTarget | null = null;

  /** Call before a new frame is painted. */
  begin(): void {
    this.seen = null;
  }

  /** Call from the onBeforeRender of an object that is drawn after all solid things. False if there is nothing to look at. */
  capture(gl: THREE.WebGLRenderer, camera: THREE.Camera): boolean {
    const target = gl.getRenderTarget() as THREE.WebGLRenderTarget | null;
    if (!target?.depthTexture) return false;
    if (this.seen === target) return true;
    this.seen = target;
    this.taken++;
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

  /** Call also when the picture itself is thrown away. */
  dispose(): void {
    // whoever still had them in a shader would bring them back to the graphics card, and nobody would take them off it again
    this.uniforms.landColour.value = this.uniforms.landDepth.value = null;
    this.copy?.depthTexture?.dispose();
    this.copy?.dispose();
    this.copy = null;
  }
}
