/** Colours of the route map, shared by the picture and the worker that paints its land and sea. */
export type Rgb = [number, number, number];

/** Land runs from pale coastal grass to dry upland. */
export const LOW_LAND: Rgb = [218, 225, 203];
export const HIGH_LAND: Rgb = [200, 201, 172];
/** What slopes away from and towards the light lean to. */
export const SHADE: Rgb = [84, 106, 99];
export const SUNLIT: Rgb = [255, 254, 244];
/** Sea runs from the shallows to deep water. */
export const SHALLOW: Rgb = [184, 212, 217];
export const DEEP: Rgb = [139, 178, 192];
export const COASTLINE: Rgb = [74, 112, 124];

/** The same as in base.css; a canvas cannot read those. */
export const INK = '#14191b';
export const PAPER = '#fcfdfb';
export const ASPHALT = '#20282b';
export const CENTRELINE = '#fccc2d';
export const GREEN = '#006747';

export const css = ([r, g, b]: Rgb): string => `rgb(${r} ${g} ${b})`;
