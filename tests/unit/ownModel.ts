/** Reads a model the way the game does, for the tests that a model of your own has to pass too. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Node, Root } from '@gltf-transform/core';
import { plainName } from '../../src/assets/fromBlender';

/** Whether the model of a vehicle is still the one that came with the game. */
export function isPlaceholder(id: string): boolean {
  const models = `${__dirname}/../../public/models`;
  const { made, file } = (JSON.parse(readFileSync(`${models}/models.json`, 'utf8')) as { models: Record<string, { made: string; file: string }> }).models[id]!;
  return made === createHash('sha256').update(readFileSync(`${models}/${file}`)).digest('hex').slice(0, 16);
}

/** Tells which numbers in the settings a model does not fit. Each comes with its size in the model, that in the settings, and how far these may be apart, metres. */
export const misfits = (numbers: readonly (readonly [name: string, model: number, settings: number, apart: number])[]): string[] => (
  numbers.filter(([, model, settings, apart]) => Math.abs(model - settings) > apart).map(([name, model, settings]) => `${name}: ${Number(model.toFixed(3))} in the model, ${settings} in the settings`));

/** The object that the game takes for the one of this name, if there is one. */
export const findObject = (root: Root, name: string): Node | undefined => (
  root.listNodes().find((n) => n.getName() === name) ?? root.listNodes().find((n) => plainName(n.getName()) === name));

export function objectCalled(root: Root, name: string): Node {
  const found = findObject(root, name);
  if (!found) throw new Error(`The model has no object called ${name}. docs/MODELS.md tells what it is for.`);
  return found;
}

/** Every object but the wheels, what moves with them, and the driver: what they are called is up to you. */
export function bodywork(root: Root): Node[] {
  const list: Node[] = [];
  const visit = (node: Node): void => {
    if (/^((wheel|caliper|axle|spring|shock|arm|link)_|driver$)/.test(plainName(node.getName()))) return;
    list.push(node);
    node.listChildren().forEach(visit);
  };
  root.listScenes()[0]!.listChildren().forEach(visit);
  return list;
}
