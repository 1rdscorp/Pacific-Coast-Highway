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
  /**
   * Both on a computer whose graphics card has two thirds of its time left, if the browser tells that (render/FramePacer.ts). Without MSAA thin lines on the car are dotted.
   */
  spare: { renderScale: number; msaa: 0 | 2 | 4 };
  /** How far the camera sees, meters. */
  viewDistance: number;
  terrain: {
    /** Detail reaches further with a bigger number (tile swaps at detail x tile size). */
    detail: number;
    /** 1 draws every vertex, 2 every other one, except on the ground close by, where the tires stand. */
    vertexStep: 1 | 2;
    /** Blends close-up ground textures (rock, grass, sand...) over the aerial photo. */
    materials: 'photo' | 'full';
    /** Close-up texture size in pixels. */
    textureSize: 512 | 1024;
  };
  /**
   * Steep rock with ledges and joints of real triangles, up to so many meters from the camera, and with small ones up to the first number; null leaves it as smooth as
   * the map knows it. The finest tiles of the land must still be whole there: `coarse` stays below 85 x `terrain.detail`.
   */
  crags: { fine: number; coarse: number } | null;
  /**
   * Loose rocks: which share of them there is, the large ones first; in how many different shapes, up to 6 (those on trails always in all of them); up to how many meters each is drawn for every meter of half
   * its width; and up to where all of them are drawn at least and at most. They come out of the ground over the last 25 meters and more, so with a small `least` stones pop up in front of the car.
   */
  rocks: { share: number; shapes: number; perSize: number; least: number; most: number };
  /**
   * Trails: up to how many meters ruts, ledges and holes are drawn, each as the tires feel it, with five rows of triangles for every meter; over the last two fifths of that they flatten out. And up to how
   * many meters the smooth ground of the trail goes on from there. That has to stay below 256 x `terrain.detail`, where the land ends that leaves room for it. Neither costs much. What makes a trail dearer
   * than the highway is that the ground fills the picture there (docs/GRAPHICS.md), and `anisotropy` most of all.
   */
  trails: { relief: number; smooth: number };
  /** How many looks at a picture on the ground one pixel may take at a flat angle, so that gravel and asphalt stay sharp into the distance. */
  anisotropy: number;
  /** Distance to which the road itself is drawn as a separate surface, meters. */
  roadDistance: number;
  /**
   * How a wet road mirrors what stands beside it, or null for the sky alone: in how many steps each line of sight is followed over the picture, and how many looks are
   * taken at what the film of water draws out.
   */
  wetRoad: { steps: number; looks: number } | null;
  /** Distance to which signs, guardrails and buildings are drawn, meters. */
  propDistance: number;
  /** The picture of the whole sky, with its clouds, that the sky itself, the sea and wet roads show. */
  sky: {
    /** Its width in pixels, and in how many parts it is renewed, one for each frame. */
    size: number; parts: number;
    /** In how many steps clouds are followed through from front to back, and in how many strips their picture is painted, one for each frame. */
    steps: number; strips: number;
    /** Whether clouds close overhead get finer shapes and shreds at their edges. */
    shreds: boolean;
    /** Width in pixels of the picture that tells where hills and clouds keep the sun away, for 20 miles around. */
    shade: number;
    /** Magnitude of the faintest stars. On a dark night eyes see down to 6. */
    stars: number;
  };
  /**
   * The bank of fog: into how many pieces a line of sight through it is cut, and how much of small wisps there is, 0 to 1. And the light of lamps in fog is painted for a picture
   * that is so many times smaller than the page.
   */
  fog: { pieces: number; wisps: number; glow: number };
  /** Sun shadows, or null: then only the land itself throws its shade (world/atmosphere/LandShade.ts). mapSize is per cascade. */
  shadows: { mapSize: number; distance: number } | null;
  /**
   * The light of headlights: up to how many meters the two of a vehicle count one by one, and not as one lamp of double strength between them; and whether
   * what stands in the beam of the player's vehicle throws a shadow. That takes `shadows`.
   */
  lamps: { both: number; shadows: boolean };
  /**
   * The glow around lamps and whatever else is very bright: the picture is made smaller by this factor to begin with, and then by half so many times; and whether that is
   * also done by day, for the sun and what shines in it.
   */
  glare: { first: 2 | 4; levels: number; byDay: boolean };
  /**
   * The vehicles of traffic: up to how many meters a car is drawn with its finest model, and up to how many with the middle one; larger vehicles as much further as they are larger. Up to how many meters
   * there is a soft shade on the road below them. And how many of them, the nearest ones, light the road with their headlights, and raise spray behind their wheels in the rain.
   */
  traffic: { near: number; middle: number; shade: number; beams: number; spray: number };
  /** 0 = none, 1 = everything. */
  plantDensity: number;
  plantDistance: number;
  ocean: 'simple' | 'full';
  /** Rings and spokes of the net of triangles that carries the waves. */
  seaNet: [rings: number, spokes: number];
  /** The picture that remembers the foam on the water around the camera: its width in pixels and in meters. 1024 must be a multiple of the meters. Null: foam goes by the clock alone. */
  foam: { pixels: number; metres: number } | null;
  /** At how many places at once waves throw up water, the nearest ones. */
  seaSpray: number;
  /** Most puffs of dust, tire smoke and brake smoke in the air at once. */
  dust: number;
  /** Most puffs of spray in the air at once, behind the tires on a wet road. */
  wheelSpray: number;
  /** Pieces of water that each tire throws aside in a puddle, every sixtieth of a second. They stay in the air for about half a second. */
  puddleSpray: number;
  /**
   * Falling rain: most single drops at once, and the width of the space around the camera in which they are, meters; and further away most bundles of 15 thin streaks. Still
   * further away rain is a gray haze.
   */
  rain: { drops: number; reach: number; bundles: number };
  /** Most drops that burst at once, on the ground around the camera and on the vehicle. */
  splashes: { ground: number; vehicle: number };
  /**
   * Water on the windshield, as the driver sees it: width of its picture in pixels, most drops that hit in one frame, and most that run at once. And whether drops also stand on the
   * outside of the vehicle.
   */
  glass: { pixels: number; drops: number; runners: number; beads: boolean };
  /**
   * The mirrors of the car and of the truck: width of their pictures in pixels (the one inside the car has twice as many), samples per pixel,
   * how many of them are painted anew in one frame (in the open 4x4 never more than one), and how far they show the road and what stands beside it, meters (the wide-angle ones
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
    name: 'low',
    label: 'Low (laptops)',
    maxPixelRatio: 1,
    renderScale: 0.8,
    msaa: 0,
    spare: { renderScale: 1, msaa: 4 },
    viewDistance: 40000,
    terrain: { detail: 1.3, vertexStep: 2, materials: 'photo', textureSize: 512 },
    crags: null,
    rocks: { share: 0.12, shapes: 2, perSize: 75, least: 60, most: 110 },
    trails: { relief: 60, smooth: 300 },
    anisotropy: 2,
    roadDistance: 1200,
    wetRoad: null,
    propDistance: 500,
    sky: { size: 384, parts: 12, steps: 16, strips: 64, shreds: false, shade: 256, stars: 5 },
    fog: { pieces: 3, wisps: 0, glow: 5 },
    shadows: null,
    lamps: { both: 0, shadows: false },
    glare: { first: 4, levels: 5, byDay: false },
    traffic: { near: 25, middle: 110, shade: 140, beams: 2, spray: 2 },
    plantDensity: 0.3,
    plantDistance: 120,
    ocean: 'simple',
    seaNet: [44, 160],
    foam: null,
    seaSpray: 10,
    dust: 200,
    wheelSpray: 160,
    puddleSpray: 4,
    rain: { drops: 2600, reach: 15, bundles: 220 },
    splashes: { ground: 300, vehicle: 60 },
    glass: { pixels: 512, drops: 40, runners: 50, beads: false },
    mirrors: { pixels: 128, samples: 2, perFrame: 1, distance: 250 },
    dashboard: 2.5,
    stream: { near: 1200, mid: 4200 },
  },
  medium: {
    name: 'medium',
    label: 'Medium (gaming laptops)',
    maxPixelRatio: 1.25,
    renderScale: 0.85,
    msaa: 2,
    spare: { renderScale: 1, msaa: 4 },
    viewDistance: 60000,
    terrain: { detail: 1.8, vertexStep: 1, materials: 'full', textureSize: 512 },
    crags: { fine: 22, coarse: 100 },
    rocks: { share: 0.6, shapes: 4, perSize: 130, least: 70, most: 200 },
    trails: { relief: 100, smooth: 415 },
    anisotropy: 4,
    roadDistance: 2200,
    wetRoad: { steps: 16, looks: 4 },
    propDistance: 900,
    sky: { size: 768, parts: 3, steps: 24, strips: 32, shreds: true, shade: 512, stars: 6 },
    fog: { pieces: 6, wisps: 1, glow: 4 },
    shadows: { mapSize: 1024, distance: 160 },
    lamps: { both: 25, shadows: false },
    glare: { first: 2, levels: 6, byDay: true },
    traffic: { near: 40, middle: 150, shade: 160, beams: 4, spray: 4 },
    plantDensity: 0.65,
    plantDistance: 220,
    ocean: 'full',
    seaNet: [150, 448],
    foam: { pixels: 512, metres: 512 },
    seaSpray: 24,
    dust: 300,
    wheelSpray: 320,
    puddleSpray: 7,
    rain: { drops: 5500, reach: 19, bundles: 500 },
    splashes: { ground: 1200, vehicle: 160 },
    glass: { pixels: 1024, drops: 80, runners: 110, beads: false },
    mirrors: { pixels: 192, samples: 4, perFrame: 1, distance: 500 },
    dashboard: 3.5,
    stream: { near: 1500, mid: 5000 },
  },
  high: {
    name: 'high',
    label: 'High (gaming PCs)',
    maxPixelRatio: 2,
    renderScale: 1,
    msaa: 4,
    spare: { renderScale: 1, msaa: 4 },
    viewDistance: 80000,
    terrain: { detail: 2.2, vertexStep: 1, materials: 'full', textureSize: 1024 },
    crags: { fine: 48, coarse: 185 },
    rocks: { share: 1, shapes: 6, perSize: 200, least: 80, most: 340 },
    trails: { relief: 140, smooth: 500 },
    anisotropy: 16,
    roadDistance: 3000,
    wetRoad: { steps: 24, looks: 6 },
    propDistance: 1500,
    sky: { size: 1024, parts: 2, steps: 40, strips: 16, shreds: true, shade: 512, stars: 6 },
    fog: { pieces: 8, wisps: 1, glow: 4 },
    shadows: { mapSize: 2048, distance: 240 },
    lamps: { both: 30, shadows: true },
    glare: { first: 2, levels: 7, byDay: true },
    traffic: { near: 50, middle: 180, shade: 180, beams: 6, spray: 6 },
    plantDensity: 1,
    plantDistance: 380,
    ocean: 'full',
    seaNet: [260, 640],
    foam: { pixels: 768, metres: 1024 },
    seaSpray: 40,
    dust: 400,
    wheelSpray: 560,
    puddleSpray: 10,
    rain: { drops: 9000, reach: 22, bundles: 900 },
    splashes: { ground: 2600, vehicle: 320 },
    glass: { pixels: 1536, drops: 140, runners: 170, beads: true },
    mirrors: { pixels: 256, samples: 4, perFrame: 2, distance: 1000 },
    dashboard: 5,
    stream: { near: 1900, mid: 6200 },
  },
};
