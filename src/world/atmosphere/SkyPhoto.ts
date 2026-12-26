/**
 * The blurred photo of the sky, the hills and the ground that lights the scene and shows up in shiny things.
 *
 * It is a cube with a picture on each side, and every size of them down to the smallest is blurred more: rough things read the small ones. three.js makes it in one go
 * (PMREMGenerator), into a new picture each time, and then looks at every material of the scene again. While the light changes all the time that would be a
 * stutter each time. So this takes the same steps one by one, one side of one size per frame, and always into the same picture. Half of it may be a moment older than the
 * other half: the light has hardly changed meanwhile, or it takes more steps per frame (Atmosphere).
 *
 * The smallest size is the light on everything that does not shine: land, road, plants. There even a few hundredths at once would show, so it slides from one photo to the next.
 */
import * as THREE from 'three';
import { stages } from '../../render/stages';
import { SKY_GLSL, type SkyMap } from './SkyMap';

/** Width of its largest pictures, pixels: the least that three.js allows. */
const SIZE = 256;
const SIDES = 6;
/** The part of the generator that is private. three.js is pinned to one version; see docs/notes/three.md. */
interface Inside {
  _setSize(size: number): void;
  _allocateTarget(): THREE.WebGLCubeRenderTarget;
  _ggxMaterial: THREE.ShaderMaterial;
  _integrationMaterial: THREE.ShaderMaterial;
}
/** The smallest sizes are blurred in another way than the others, and the number of looks that it takes for each pixel of those: both as in PMREMGenerator. */
const SMALL_SIZES = 3;
const LOOKS = 256;
/** In so many frames the light has come from one photo to the next. While the weather changes these are a tenth apart, and on the side of the sun a fifth: each frame goes on by a small part of that. */
const SLIDE = 30;

export class SkyPhoto {
  /** Light coming off flat ground and off the hillsides. */
  readonly ground = new THREE.Color();
  readonly hill = new THREE.Color();
  /** All light is multiplied by this. */
  private readonly much = { value: 1 };
  private readonly stage = new THREE.Scene();
  private readonly material: THREE.ShaderMaterial;
  private readonly cube = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.LinearSRGBColorSpace });
  private readonly eye = new THREE.CubeCamera(0.1, 10, this.cube);
  private readonly box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5));
  private readonly room = new THREE.Scene();
  private maker: (THREE.PMREMGenerator & Inside) | null = null;
  private photo: THREE.WebGLCubeRenderTarget | null = null;
  /** The steps that are left of the photo that is being taken. */
  private steps: (() => void)[] = [];
  /** And the frames that are left until the light is that of the newest photo. */
  private sliding = 0;

  constructor(sky: SkyMap) {
    this.material = new THREE.ShaderMaterial({
      name: 'SkyPhoto', side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
      uniforms: { ...sky.uniforms, ground: { value: this.ground }, hill: { value: this.hill }, much: this.much },
      vertexShader: 'varying vec3 vDirection; void main() { vDirection = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }',
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        uniform vec3 ground, hill;
        uniform float much;
        varying vec3 vDirection;
        void main() {
          vec3 dir = normalize(vDirection);
          // a hillside stands on one side of the road; which one is not known here, so half of it on both
          vec3 around = mix(skyColour(dir), hill, 0.5 * (1.0 - smoothstep(0.3, 0.7, dir.y)));
          gl_FragColor = vec4(mix(around, ground, smoothstep(0.0, 0.1, -dir.y)) * much, 1.0);
        }`,
    });
    const walls = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), this.material);
    walls.frustumCulled = this.box.frustumCulled = false;
    this.stage.add(walls);
    this.room.add(this.box);
    stages.add(this.stage);
  }

  set scale(much: number) {
    this.much.value = much;
  }

  /** Where the photo will be, also before the first one has been taken. */
  place(gl: THREE.WebGLRenderer): THREE.Texture {
    if (!this.photo) {
      this.maker = new THREE.PMREMGenerator(gl) as THREE.PMREMGenerator & Inside; // kept, or its shaders would be compiled again for every photo
      this.maker._setSize(SIZE);
      this.photo = this.maker._allocateTarget();
    }
    return this.photo.texture;
  }

  /** Takes it in one go. */
  take(gl: THREE.WebGLRenderer): THREE.Texture {
    this.steps = [];
    this.sliding = 0;
    this.place(gl);
    this.eye.update(gl, this.stage);
    return this.maker!.fromCubemap(this.cube.texture, this.photo).texture;
  }

  /** Begins with a new one, which takes a number of frames. */
  begin(gl: THREE.WebGLRenderer): void {
    if (!this.photo || this.steps.length) return;
    for (let side = 0; side < SIDES; side++) {
      this.steps.push(() => {
        this.side(gl, this.stage, this.cube, side, 0);
        if (side === SIDES - 1) this.sliding = SLIDE; // the smallest size reads small ones of the cube, which are made at this moment
      });
    }
    for (let size = 0; size < this.last; size++) for (let side = 0; side < SIDES; side++) this.steps.push(() => this.blur(gl, size, side));
  }

  /** Call it in every frame. The next steps, so `many` of them. False if there is nothing to do. */
  step(gl: THREE.WebGLRenderer, many = 1): boolean {
    const next = this.steps.splice(0, many);
    for (const take of next) take();
    if (this.sliding) {
      for (let side = 0; side < SIDES; side++) this.blur(gl, this.last, side, 1 / this.sliding);
      this.sliding--;
    }
    return next.length > 0;
  }

  /** The number of the smallest size. */
  private get last(): number {
    return this.photo!.texture.mipmaps!.length - 1;
  }

  private side(gl: THREE.WebGLRenderer, scene: THREE.Scene, into: THREE.WebGLCubeRenderTarget, side: number, size: number): void {
    const before = gl.getRenderTarget();
    const { texture } = into;
    // three.js makes the smaller sizes at the end of a picture; they are needed once, after the last side
    const own = texture.mipmapsAutoUpdate;
    texture.mipmapsAutoUpdate = own && side === SIDES - 1;
    into.viewport.set(0, 0, into.width >> size, into.height >> size);
    gl.setRenderTarget(into, side, size);
    gl.render(scene, this.eye.children[side] as THREE.PerspectiveCamera);
    into.viewport.set(0, 0, into.width, into.height);
    texture.mipmapsAutoUpdate = own;
    gl.setRenderTarget(before);
  }

  /** What PMREMGenerator does for one size of all six sides, for one of them: such a `share` of it takes the place of what is there. */
  private blur(gl: THREE.WebGLRenderer, size: number, side: number, share = 1): void {
    const { last, maker } = this;
    const { _ggxMaterial: sharp, _integrationMaterial: soft } = maker!;
    const rough = THREE.PMREMGenerator.lodToRoughness(size, last);
    const material = size > last - SMALL_SIZES ? soft : sharp;
    material.uniforms.roughness!.value = rough;
    if (material === sharp) sharp.uniforms.lodBias!.value = rough > 0 ? Math.log2(SIZE) + 0.5 * Math.log2(6 / (LOOKS * rough ** 4)) + 0.5 : 0;
    material.uniforms.envMap!.value = this.cube.texture;
    this.box.material = material;
    const { autoClear } = gl;
    gl.autoClear = share === 1;
    Object.assign(material, { blending: share === 1 ? THREE.NoBlending : THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, blendAlpha: share });
    this.side(gl, this.room, this.photo!, side, size);
    material.blending = THREE.NoBlending;
    gl.autoClear = autoClear;
  }

  dispose(): void {
    stages.delete(this.stage);
    this.maker?.dispose();
    this.photo?.dispose();
    this.cube.dispose();
    this.material.dispose();
    this.box.geometry.dispose();
    (this.stage.children[0] as THREE.Mesh).geometry.dispose();
  }
}
