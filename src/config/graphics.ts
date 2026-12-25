/** Low, Medium and High picture settings. Everything that trades looks for speed lives here. */

export type QualityName = 'low' | 'medium' | 'high';

export interface GraphicsPreset {
  name: QualityName;
  label: string;
  /** Sharpness: device pixels are capped at this ratio, then scaled by renderScale. */
  maxPixelRatio: number;
  renderScale: number;
  /** Smooths jagged edges: 0, 2 or 4 samples per pixel. */
  msaa: 0 | 2 | 4;
  /** How far the camera sees, meters. */
  viewDistance: number;
  terrain: {
    /** Detail reaches further with a bigger number (tile swaps at detail x tile size). */
    detail: number;
    /** 1 draws every vertex, 2 every other one. */
    vertexStep: 1 | 2;
    /** Blends close-up ground textures (rock, grass, sand...) over the aerial photo. */
    materials: 'photo' | 'full';
    /** Close-up texture size in pixels. */
    textureSize: 512 | 1024;
  };
  anisotropy: number;
  /** Distance to which the road itself is drawn as a separate surface, meters. */
  roadDistance: number;
  /** Distance to which signs, guardrails and buildings are drawn, meters. */
  propDistance: number;
  /** Sun shadows, or null for none. mapSize is per cascade. */
  shadows: { mapSize: number; distance: number } | null;
  /** 0 = none, 1 = everything. */
  plantDensity: number;
  plantDistance: number;
  ocean: 'simple' | 'full';
  /** Most puffs of dust, tire smoke and brake smoke in the air at once. */
  dust: number;
  /**
   * The mirrors of the car and of the truck: width of their pictures in pixels (the one inside the car has twice as many), samples per pixel,
   * how many of them are painted anew in one frame, and how far they show the road and what stands beside it, meters (the wide-angle ones
   * half as far). The land itself they show however far away it is.
   */
  mirrors: { pixels: number; samples: 0 | 2 | 4; perFrame: 1 | 2 | 4; distance: number };
  /** The pictures on the screens of the dashboard: pixels for every millimeter. */
  dashboard: number;
  /** Map download radius, meters. */
  stream: { near: number; mid: number };
}

export const GRAPHICS: Record<QualityName, GraphicsPreset> = {
  low: {
    name: 'low', label: 'Low (laptops)',
    maxPixelRatio: 1, renderScale: 0.85, msaa: 0, viewDistance: 40000,
    terrain: { detail: 1.4, vertexStep: 2, materials: 'photo', textureSize: 512 },
    anisotropy: 2, roadDistance: 1200, propDistance: 500, shadows: null,
    plantDensity: 0.3, plantDistance: 120, ocean: 'simple', dust: 200, mirrors: { pixels: 128, samples: 2, perFrame: 1, distance: 250 }, dashboard: 2.5, stream: { near: 1200, mid: 4200 },
  },
  medium: {
    name: 'medium', label: 'Medium',
    maxPixelRatio: 1.25, renderScale: 0.85, msaa: 2, viewDistance: 60000,
    terrain: { detail: 1.8, vertexStep: 1, materials: 'full', textureSize: 512 },
    anisotropy: 4, roadDistance: 2200, propDistance: 900, shadows: { mapSize: 1024, distance: 160 },
    plantDensity: 0.65, plantDistance: 220, ocean: 'full', dust: 300, mirrors: { pixels: 192, samples: 4, perFrame: 1, distance: 500 }, dashboard: 3.5, stream: { near: 1500, mid: 5000 },
  },
  high: {
    name: 'high', label: 'High (gaming PCs)',
    maxPixelRatio: 2, renderScale: 1, msaa: 4, viewDistance: 80000,
    terrain: { detail: 2.2, vertexStep: 1, materials: 'full', textureSize: 1024 },
    anisotropy: 16, roadDistance: 3000, propDistance: 1500, shadows: { mapSize: 2048, distance: 240 },
    plantDensity: 1, plantDistance: 380, ocean: 'full', dust: 400, mirrors: { pixels: 256, samples: 4, perFrame: 2, distance: 1000 }, dashboard: 5, stream: { near: 1900, mid: 6200 },
  },
};
