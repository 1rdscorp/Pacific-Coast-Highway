// How panels, joints and paint are finished on all shells of the truck.

/** Joints between panels: see seam(). They are wider than on a car, and the sheet is thicker. */
export const GAP = { gap: 0.0055, lip: 0.013, shade: 0.34, roll: 0.2 };
/** How far the thinned-out skins may be off, metres, and their normals, radians, by zone or material: little where something is reflected. */
export const LIMITS = { off: 0.0014, line: 0.001, bend: { paint: 0.024, gap: 0.6, glass: 0.03, gloss: 0.05, metal: 0.05, undefined: 1, others: 0.2 } };
/** Paint in the open, in hollows that get little light from the sky, and deep in the gaps. */
export const TINT = { open: [1, 1, 1], hollow: [0.42, 0.42, 0.44], gap: [0.60, 0.60, 0.62] };
