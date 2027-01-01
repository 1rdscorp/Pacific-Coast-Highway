/**
 * Road signs. The map says what stands where; every different face is painted once into a shared picture
 * (an atlas), and the panels and posts are GLB models drawn as instances: a few draw calls for all signs.
 */
import * as THREE from 'three';
import { loadJson, MANY } from '../../core/files';
import type { Breakable } from '../../physics/Breakable';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { BreakableSign, Copies, THICK, type SignCopies } from './BreakableSign';
import { drawSigns, dropSigns, type SignPart } from './drawSigns';
import { FaceAtlas } from './FaceAtlas';
import { platesOf, type SignFile } from './faces';
import { signLayout } from './layout';
import { splinters } from './splinters';

/** Everything is drawn in the first frames, so that no shader has to be prepared when the first sign breaks. */
const WARM_UP = 3;

export class Signs implements WorldPart {
  private readonly group = new THREE.Group();
  private readonly atlas: FaceAtlas;
  readonly reach = { value: 0 };
  private closed = false;
  private splinters: Copies | null = null;
  private warm = WARM_UP;
  /** The camera, local coordinates. */
  readonly eye = new THREE.Vector3();

  /** Every sign is added to `breakables` once it can be seen. */
  constructor(private readonly ctx: WorldContext, private readonly breakables: Breakable[]) {
    this.group.name = 'signs';
    ctx.root.add(this.group);
    this.reach.value = ctx.graphics.propDistance * 1.3;
    this.atlas = new FaceAtlas(`${ctx.assets}signs/`, ctx.graphics.name === 'low' ? 1024 : 2048, ctx.graphics.anisotropy);
    this.build().catch((e: unknown) => console.error('Signs could not be built:', e));
  }

  private async build(): Promise<void> {
    const { section, ground, models, assets } = this.ctx;
    const files = await loadJson<SignFile>(`${assets}signs/index.json`, MANY);
    const copies: SignCopies = {
      panels: new Copies(), diamonds: new Copies(), paddles: new Copies(), posts: new Copies(), rods: new Copies(), splinters: new Copies(),
    };
    const signs = section.features.signs.map((sign) => {
      const layout = signLayout(sign, platesOf(sign, files), (x, z) => ground.terrain(x, z)?.height);
      return new BreakableSign(layout, copies, (plate) => this.atlas.add(plate), this.reach.value);
    });
    const texture = await this.atlas.finish();
    const [panel, diamond, post, paddle] = await Promise.all(['sign-panel', 'sign-diamond', 'sign-post', 'postmile-paddle'].map((id) => models.parts(id)));
    if (this.closed) return;
    const draw = (parts: readonly SignPart[], of: Copies): void => drawSigns(this.ctx, this.group, parts, of, texture, this);
    draw(panel!, copies.panels);
    draw(diamond!, copies.diamonds);
    draw(paddle!.filter((p) => p.name !== 'post'), copies.paddles);
    draw(paddle!.filter((p) => p.name === 'post'), copies.rods);
    draw(post!, copies.posts);
    const wood = post![0]!.material.clone();
    wood.vertexColors = true;
    draw([{ geometry: splinters(THICK.sign), material: wood, name: 'splinters' }], copies.splinters);
    this.splinters = copies.splinters;
    this.breakables.push(...signs);
  }

  update(view: ViewInfo): void {
    this.eye.copy(view.camera.position);
    if (!this.splinters) return;
    if (this.warm > 0) this.warm--;
    for (const m of this.group.children) m.frustumCulled = this.warm === 0;
    for (const m of this.splinters.meshes) m.visible = this.warm > 0 || this.splinters.broken > 0;
  }

  dispose(): void {
    this.closed = true;
    this.ctx.root.remove(this.group);
    dropSigns(this.group);
    this.atlas.dispose();
  }
}
