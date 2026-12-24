/** Writes numbers and colours the way shader code wants them. */
export const f = (v: number): string => v.toFixed(5);
export const rgb = (v: readonly number[]): string => `vec3(${v.map(f).join(', ')})`;
