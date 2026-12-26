// Makes one model from its entry in a file of tools/models/parts: draws it, and works out the light in its cabin if the entry asks for that. A small house may well
// be called a cabin, too, so the names of objects are not enough.
import { Model } from './lib.mjs';
import { shadeCabin } from './shared/bake.mjs';

export async function make({ id, build, light }) {
  const model = new Model(id);
  await build(model);
  if (light) model.triangles += shadeCabin(model.doc, light);
  return model;
}
