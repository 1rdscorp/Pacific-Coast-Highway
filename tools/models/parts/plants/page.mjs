// The pages with pictures of leaves and flowers that tools/plants/build.py makes, and the models that wear them.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import { Picture } from './picture.mjs';

const PAGES = fileURLToPath(new URL('../../../plants/pages/', import.meta.url));
const known = JSON.parse(readFileSync(`${PAGES}pages.json`, 'utf8'));

/** One page and what is on it. `cell(name)` is { box, wide, long }: the place on the page in pixels, and how large the thing is in life, metres. */
export function openPage(name) {
  if (!known[name]) throw new Error(`pages.json has no page called ${name}: run tools/plants/build.py ${name}`);
  const { size: [width, height], cells } = known[name];
  const picture = Picture.from(PAGES, name);
  if (picture.width !== width || picture.height !== height) throw new Error(`${name}.png does not fit pages.json: run tools/plants/build.py again`);
  const cell = (key) => {
    const { at: [x, y, w, h], metres: [wide, long] } = cells[key];
    return { box: { x, y, w, h }, wide, long };
  };
  /** All cells whose names begin like this: leaves0, leaves1... */
  const all = (start) => Object.keys(cells).filter((k) => k.startsWith(start)).map(cell);
  return { picture, cell, all };
}

/**
 * Writes the levels of detail of a plant, closest first. Leaves and petals wear the same picture, but each a material of its own: the game tints leaves towards the colour of
 * the land and lets petals be.
 */
export function writePlant(m, picture, shapes, { quality = 82 } = {}) {
  m.doc.createExtension(EXTTextureWebP).setRequired(true);
  const image = m.doc.createTexture('leaves').setImage(picture.webp(quality)).setMimeType('image/webp');
  const wear = (name) => {
    const material = m.material(name, 0xffffff, { roughness: 0.9, doubleSided: true, vertexColors: 'small', compact: true }).setBaseColorTexture(image).setAlphaMode('MASK').setAlphaCutoff(0.5);
    material.getBaseColorTextureInfo().setWrapS(33071).setWrapT(33071); // clamp to the edge
    return material;
  };
  shapes.forEach((s, k) => {
    const parts = [[s.geometry(), wear('leaves')]];
    if (s.petal.includes(1)) parts.push([s.geometry(1), wear('petals')]);
    m.mesh(`lod${k}`, parts.filter(([g]) => g.index.count));
  });
}
