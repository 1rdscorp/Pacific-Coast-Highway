/**
 * What is painted in which picture. three.js puts everything into layer 0, which the main view and the mirrors of the truck both
 * show. What only one of them should show goes into one of these layers instead: `mesh.layers.set(ONLY_MAIN_VIEW)`. A group does not
 * pass its layer on to what is in it.
 */
export const ONLY_MAIN_VIEW = 1;
export const ONLY_MIRRORS = 2;
/** The first of four layers, one for each mirror. The parts of the truck itself are in those of the mirrors that can show them. */
export const ONE_MIRROR = 3;
