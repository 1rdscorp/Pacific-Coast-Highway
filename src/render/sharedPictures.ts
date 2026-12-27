/**
 * The pictures that most shaders read: the land from above with shade, clouds and fog (world/atmosphere/overhead.ts), the beam of a headlight (world/light/lampShader.ts), a table that belongs to
 * three.js, and the photo of the sky.
 *
 * three.js hands out the places for the textures of a shader in the order in which they are declared, and remembers what is in each. So these come ahead of all others. Like that they are in the
 * same places for every material, and stay there from one to the next. Anywhere else they would be moved for half of all materials, two calls for each picture.
 *
 * The first two are the same for the whole game. They even have places of their own (`SharedPictures`).
 */
import * as THREE from 'three';
import { type Program, programsOf } from './stages';

export const SHARED_PICTURES = /* glsl */ `
#ifndef SHARED_PICTURES
#define SHARED_PICTURES
uniform highp sampler2DArray overhead[1];
uniform sampler2D lampPattern[1];
#ifdef STANDARD
  uniform sampler2D dfgLUT;
#endif
#ifdef USE_ENVMAP
  uniform samplerCube envMap;
#endif
#endif
`;

const chunks = THREE.ShaderChunk as Record<string, string>;
/** Takes a line out of the shader code of three.js, because it is in the text above. */
function leaveOut(chunk: string, line: string): void {
  const before = chunks[chunk]!;
  chunks[chunk] = before.replace(line, '');
  if (chunks[chunk] === before) throw new Error(`three.js r${THREE.REVISION} changed its chunk ${chunk}; sharedPictures.ts needs a look`);
}
leaveOut('lights_physical_pars_fragment', 'uniform sampler2D dfgLUT;');
leaveOut('envmap_common_pars_fragment', 'uniform samplerCube envMap;');
chunks.common = SHARED_PICTURES + chunks.common; // every shader of three.js begins with it, before it declares any texture

/**
 * Where the pictures of the whole game are: the two above, and the page that tells where all vehicles of traffic are (traffic/draw/trafficPage.ts), which is new in every frame. Every browser has 32 places for all kinds of shaders together. No shader of three.js can read more than 16 textures, and it hands out places from the
 * first one on, so it never gets here.
 */
const PLACES = { overhead: 28, lampPattern: 29, trafficPage: 30 };
type Name = keyof typeof PLACES;
const NAMES = Object.keys(PLACES) as Name[];
/** What three.js knows about a uniform of a shader: where it is, and how to set it. */
interface Uniform { addr: WebGLUniformLocation; setValue(): void }

/**
 * Keeps the pictures of the whole game in their places, and tells every shader once where they are. After that three.js has nothing to do for them any more, where it would otherwise look after
 * them for every material that it puts on. A shader that has not been told yet gets them from three.js, like any other texture.
 */
export class SharedPictures {
  private readonly told = new WeakSet<Program>();

  constructor(private readonly gl: THREE.WebGLRenderer) {}

  /** Call once per frame, before anything is painted. */
  put(pictures: Readonly<Partial<Record<Name, THREE.Texture | null>>>): void {
    const { gl, told } = this;
    const card = gl.getContext() as WebGL2RenderingContext;
    for (const name of NAMES) {
      const picture = pictures[name];
      if (!picture) continue;
      const kind = (picture as Partial<THREE.DataArrayTexture>).isDataArrayTexture ? card.TEXTURE_2D_ARRAY : card.TEXTURE_2D;
      gl.state.bindTexture(kind, this.onCard(picture), card.TEXTURE0 + PLACES[name]);
    }
    gl.state.activeTexture(card.TEXTURE0); // what is uploaded next goes there, and not on top of these
    for (const program of programsOf(gl)) {
      if (told.has(program) || !program.isReady()) continue;
      told.add(program);
      this.tell(card, program);
    }
  }

  private onCard(picture: THREE.Texture): WebGLTexture {
    const { gl } = this;
    const known = gl.properties.get(picture) as { __webglTexture?: WebGLTexture; __version?: number };
    const isNew = (picture as Partial<THREE.DataTexture>).isDataTexture && known.__version !== picture.version;
    if (!known.__webglTexture || isNew) {
      if (picture.renderTarget) gl.initRenderTarget(picture.renderTarget as THREE.WebGLRenderTarget);
      else gl.initTexture(picture);
    }
    return known.__webglTexture!;
  }

  private tell(card: WebGL2RenderingContext, program: Program): void {
    const { map } = program.getUniforms() as { map: Partial<Record<Name, Uniform>> };
    const names = NAMES.filter((name) => map[name]);
    if (!names.length) return;
    const before = card.getParameter(card.CURRENT_PROGRAM) as WebGLProgram | null; // three.js believes that it is still in use
    card.useProgram(program.program);
    for (const name of names) {
      const uniform = map[name]!;
      card.uniform1i(uniform.addr, PLACES[name]);
      uniform.setValue = () => {};
    }
    card.useProgram(before);
  }
}
