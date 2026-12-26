/**
 * Sun, moon, sky, clouds and haze at every hour and in every weather. One model of the air (skyModel) sets the colour of all of them, so they always agree.
 *
 * There is one light in the sky that casts shadows. By day it is the sun and at night the moon. They swap at dusk, while neither gives any light of its own: nobody sees it,
 * and no shader has to be compiled again, as it would be if a light were added or taken away.
 */
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import type { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';
import { rainLoss, sensitivity, SHOWN } from '../../conditions/brightness';
import { Conditions } from '../../conditions/Conditions';
import { seen, starsTurn } from '../../conditions/sunPath';
import type { GraphicsPreset } from '../../config/graphics';
import { damp } from '../../core/math';
import { FloatingOrigin } from '../../core/origin';
import type { MapSection } from '../../map/MapSection';
import { LampShadows } from '../light/LampShadows';
import { AirMaker } from './AirMaker';
import { BodySky } from './BodySky';
import { Clouds } from './Clouds';
import { DECK } from './clouds.glsl';
import { FogBank } from './FogBank';
import { FogHides } from './FogHides';
import { FogMap } from './FogMap';
import { setBank, setRain } from './haze';
import { Hills } from './Hills';
import { colourHaze } from './horizon';
import { LandShade } from './LandShade';
import { belowLayers, luminance } from './layers';
import { MILKY_WAY, TO_GALAXY } from './milkyWay';
import { Overhead } from './overhead';
import { ShadeMap } from './ShadeMap';
import { SkyDome } from './SkyDome';
import { SkyMap, type SkyLights } from './SkyMap';
import { AIR_SCATTER, sunOnRoad, type HazeAmount, type Rgb } from './skyModel';
import { SkyPhoto } from './SkyPhoto';
import { Stars } from './Stars';
import { SunShadows } from './SunShadows';
import { LUX } from './units';

export { LUX };

/** Sunlight above the air, red, green, blue. White ground in full sun comes out at about 1. */
const SUNLIGHT: Rgb = [5.2, 5.2, 5.25];
/** Light of a full moon above the air, compared with the sun's. Its dust is a little brown. */
const MOONLIGHT: Rgb = [3.3e-6, 3.1e-6, 2.7e-6];
/** Light of the night sky itself, high up in the air and from stars too faint to be seen, candela per square metre. Averaged over the sky it is a fifth more than overhead. */
const AIRGLOW: Rgb = [2.0e-4, 2.2e-4, 3.0e-4];
const AIRGLOW_ALL = 1.2;
/**
 * Light over towns with so many people, candela per square metre at half the height of the sky, seen from so many kilometres away. It grows with the number of people (M. Walker,
 * 1977). And how close one can get at most.
 */
const TOWNS = { candela: 1e-4, people: 150_000, at: 25, nearest: 9, colour: [1, 0.8, 0.55] } as const;
/** While the sun is lower than this, as a sine, the moon is the light in the sky: 4 degrees below the horizon the sun shines on nothing any more, not even on the highest clouds. */
const SWAP = -0.07;
/** Seconds in which eyes get halfway used to another light, and how much of its colour they even out: with 1 they would see every light as white. */
const EYES = { half: 0.6, colour: 0.4 };
/** How much more sensitive eyes are when they begin to get used to the night, and when they have. */
const NIGHTFALL = [600, 15_000] as const;
/** Share of light thrown back by the ground (sea, road and grass mixed) and by the hillside next to the road. */
const GROUND: Rgb = [0.13, 0.125, 0.1];
const HILLSIDE: Rgb = [0.27, 0.23, 0.15];
/** Share of the light from above that comes off the hillside instead of the sky. Used on Low; see SkyPhoto for the others. */
const HILLSIDE_SHARE = 0.145;
/** Air between the ground and the high clouds, as metres of sea-level air. */
const AIR_BELOW_CLOUDS = 5200;
/**
 * How bright the sky can get at most, where a white wall in the sun is 1, by how much more sensitive eyes are than on a clear afternoon. By day there is no end to it, and the
 * sky around the sun is white. The lower the sun, the more one wants to see the colours of the glow, although it is much brighter than the land. Rain clouds hide all of that.
 */
const GLOW = { day: 100, evening: 0.75, dusk: 0.26, rain: 1.1, at: [1.6, 8, 400] } as const;
/**
 * While there is no direct light, shadow pictures are painted only after a jump and once in so many seconds. Nobody sees them, but what has come into the world meanwhile gets its
 * shader for them, and the next time that the sun comes out nothing has to be compiled.
 */
const IDLE_SHADOWS = 2;
/**
 * The pictures of clouds, sky, shade and fog take turns while nothing has jumped. In each frame one of them gets as many strips as there are frames in a round: every strip that is painted by
 * itself costs the script as much as a thing in the scene, however narrow it is.
 */
const TURNS = { clouds: 0, sky: 1, shade: 2, fog: 3, land: 3 } as const;
const ROUND = 4;
/** When the clock runs so many times faster than usual, the pictures of the shade get twice as many strips, and so on. */
const HURRY = 8;
/**
 * When the light changes by more than this share the sky does not wait for its turn, and gets one more of its parts for each time: or they show. While the weather changes it gets all of them in
 * every frame: where a deck of clouds opens or closes, the sky gets many times brighter or darker within a second, and so does what mirrors it.
 */
const SEAM = 0.0015;
/**
 * Work on tables of the sky, milliseconds in a sixtieth of a second. And the most steps, for browsers whose clock is too coarse to measure that. A frame that takes longer gets more of both, up to
 * so many times: where there are few frames the tables must not come later, or the sky would be far behind while the weather changes.
 */
const WORK = { ms: 0.7, steps: 12, most: 3 };
/**
 * The photo of the sky is taken again when the light has moved by this angle, radians, or another number that it depends on has changed by this share. If that happens again while it is
 * being taken, it takes one more step per frame for each time, up to so many more: or the light on a car would change in jerks when clouds cover the sun. While the weather is `coming` it takes
 * so many more in any case, because what lacquer and wet ground mirror changes faster than these numbers: where a deck of clouds opens there is a bright sky at once. Low does without that, as it
 * is meant for weak graphics cards.
 */
const PHOTO = { angle: 0.006, change: 0.03, hurry: 5, coming: 3 };
/** Shadows are painted while things that stand so much higher than the eye still get some light straight from the sun through the fog, metres. */
const AROUND = 30;
/** When the eye moves further than this in one frame, all that fog hides is looked for again, metres. */
const MOVED = 20;
/** And when it moves further than this, clouds and sky are painted afresh, all of them at once: their parts would show different places. */
const ELSEWHERE = 400;
/** Radians per second that sun and moon move on their way around us. */
const SKY_TURNS = (2 * Math.PI) / 86_400;

const { smoothstep } = THREE.MathUtils;
/** Smoothstep over doublings instead of steps. */
const share = (v: number, from: number, to: number): number => smoothstep(Math.log(v), Math.log(from), Math.log(to));

export class Atmosphere {
  /** Towards the sun, or towards the moon at night: a unit vector in local axes (x east, y up, z south). It may be below the horizon. */
  readonly sunDirection = new THREE.Vector3(0, 1, 0);
  /**
   * How many times more sensitive eyes are now than on a clear afternoon. Every light of the game is multiplied by it, those of lamps too, so that the numbers stay in a
   * range that a picture can hold. Whatever shines asks `units`.
   */
  eye = 1;
  /** 0 by day, and 1 when eyes have got used to the dark. */
  night = 0;
  /** Light of the player's own headlights that fog throws back at the driver, lux: Lamps.ts tells it once per frame. And how much of that eyes have got used to. */
  thrownBack = 0;
  usedTo = 0;
  /** What evens out a part of the colour of the light, as eyes do when they have got used to it: 1, 1, 1 for white light. */
  readonly balance = new THREE.Color(1, 1, 1);
  /** Whether the sun or the moon gives any light of its own. If not there are no shadows either. */
  shines = false;
  readonly sun = new SunLight(0xffffff, 1);
  /** Null on Low. */
  readonly shadows: SunShadows | null;
  /** Ambient light on Low. Medium and High use a photo of the sky instead (scene.environment), and so does every material that wears it by itself. */
  readonly ambient = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  /** That photo, and how bright it has to be. On Low only the vehicles wear it (render/VehicleSky.ts). */
  sky: THREE.Texture | null = null;
  skyBrightness = 1;
  /** Light on a surface facing the sun or the moon, and light from the whole sky on flat ground. Hills, clouds and fog take their share of the first one later (ShadeMap). */
  readonly sunlight = new THREE.Color();
  readonly skylight = new THREE.Color();
  readonly clouds: Clouds;
  /** The bank of fog, in the weathers that have one. */
  readonly bank: FogBank;
  readonly map: SkyMap;
  readonly dome: SkyDome;
  readonly stars: Stars;
  readonly photo: SkyPhoto;
  readonly shade: ShadeMap;
  /** That of the land close by, where there are no shadow pictures. */
  readonly landShade: LandShade | null;
  readonly fogMap: FogMap;
  readonly fogHides: FogHides;
  private readonly overhead: Overhead;
  private readonly air: AirMaker;
  private readonly sunSky = new BodySky();
  private readonly moonSky = new BodySky();
  private readonly lights: SkyLights = {
    sunAt: new THREE.Vector3(), moonAt: new THREE.Vector3(), sunPower: new THREE.Color(), moonPower: new THREE.Color(), byMoon: false, airglow: new THREE.Color(),
    town: new THREE.Vector4(), milkyWay: 0, toGalaxy: new THREE.Matrix3(), airDepth: new THREE.Vector3(), shade: new THREE.Color(), deck: new THREE.Color(), covered: 0,
    fog: new THREE.Color(), fogDepth: 0, mist: new THREE.Color(), glow: 1, eye: new THREE.Vector3(0, 50, 0),
  };
  private readonly hazeAmount: HazeAmount = { density: 0, height: 1 };
  /** Where the eye was in the last frame, on the map. */
  private readonly stood = new THREE.Vector3(Infinity, 0, 0);
  /** The count of jumps that all this knows of. */
  private jumps = -1;
  /** The pictures of sky and shade and the photo show another time or another weather. */
  private outdated = true;
  /** Whose turn it is. */
  private turn = 0;
  /** `skyBrightness` when the last part of the sky was painted, and frames since then. */
  private painted = 1;
  private since = 0;
  /** Seconds without direct light since the last shadow pictures. */
  private unlit = 0;
  /** What the last photo was taken of. */
  private readonly taken = { at: new THREE.Vector3(), look: [0, 0, 0, 0] };
  private readonly unshift: () => void;

  /** Without `hills` the land is level. The land close by throws its shade where that is what stands in for shadow pictures, if `section` is there to tell how high it is. */
  constructor(
    private readonly scene: THREE.Scene, private readonly preset: GraphicsPreset, private readonly conditions = new Conditions(), private readonly origin = new FloatingOrigin(),
    private readonly hills = new Hills(0, 0, 1, 2, 2, new Float32Array(4)), section: MapSection | null = null,
  ) {
    this.shadows = preset.shadows && new (preset.lamps.shadows ? LampShadows : SunShadows)(preset.shadows.mapSize, preset.shadows.distance);
    if (this.shadows) {
      this.sun.shadow = this.shadows as unknown as SunLightShadow;
      this.sun.castShadow = true;
    }
    this.unshift = origin.events.on('shift', ({ dx, dz }) => this.shadows?.shift(dx, dz));
    this.ambient.visible = preset.name === 'low';
    this.clouds = new Clouds(hills, this.sunDirection, preset.sky);
    this.map = new SkyMap(this.sunDirection, preset.sky, this.clouds);
    this.dome = new SkyDome(this.map);
    this.stars = new Stars(this.map, preset.sky.stars);
    this.photo = new SkyPhoto(this.map);
    const near = preset.shadows ? null : section;
    this.overhead = new Overhead(preset.sky.shade, !!near);
    this.shade = new ShadeMap(this.clouds, this.sunDirection, this.overhead, preset.sky.strips);
    this.landShade = near && new LandShade(near, this.sunDirection, this.overhead);
    this.bank = new FogBank(hills);
    this.fogHides = new FogHides(this.bank);
    this.fogMap = new FogMap(this.bank, this.clouds, this.sunDirection, this.overhead, preset.sky.strips);
    const { haze: density, hazeHeight: height } = conditions.now;
    this.air = new AirMaker({ density, height });
    scene.background = null;
    scene.fog = new THREE.FogExp2(0xffffff); // switches haze on in every material; haze.ts decides what it looks like
    scene.fog.color.getRGB = (into) => into; // three.js would work this colour out for every material that it puts on, and no shader reads it
    scene.add(this.sun, this.ambient, this.dome.mesh, this.stars.points);
    this.follow(0);
  }

  /** Loads what the night sky needs: the list of stars and the face of the moon, from this folder. */
  dress(folder: string): void {
    this.stars.load(`${folder}stars.bin`);
    this.dome.loadMoon(`${folder}moon.webp`);
  }

  /** An amount of light in the units of the game, as eyes see it now: from lux on a surface, or from candela per square meter of something that shines. */
  units(lux: number): number {
    return (lux / LUX) * this.eye;
  }

  get haze(): Readonly<HazeAmount> {
    return this.hazeAmount;
  }

  /** Called every frame. */
  update(camera: THREE.PerspectiveCamera, dt: number): void {
    const { x, y, z } = camera.position;
    this.overhead.origin = this.origin;
    this.lights.eye.set(this.origin.toMapX(x), y, this.origin.toMapZ(z));
    this.landShade?.follow(this.lights.eye);
    this.follow(dt);
  }

  /** Goes by the clock and the weather, for the place of the eye. */
  private follow(dt: number): void {
    const { conditions, lights } = this;
    const { now } = conditions;
    const { y: height } = lights.eye;
    const jumped = conditions.jumps !== this.jumps;
    const moved = lights.eye.distanceTo(this.stood);
    this.jumps = conditions.jumps;
    this.outdated ||= jumped || moved > ELSEWHERE;
    this.clouds.follow(now, lights.eye, dt);
    this.bank.follow(now, dt);
    if (jumped) for (const drifting of [this.clouds, this.bank]) drifting.jump(now.wind, conditions.clock);
    this.fogHides.follow(lights.eye, jumped || moved > MOVED);
    this.stood.copy(lights.eye);
    Object.assign(this.hazeAmount, { density: now.haze, height: now.hazeHeight });
    this.makeTables(dt, jumped);
    const eye = sensitivity(conditions.luxShown(height, lights.eye), conditions.hidden(height, lights.eye), this.thrownBack);
    const passed = jumped ? 1 : damp(EYES.half, dt);
    this.eye *= (eye / this.eye) ** passed;
    this.usedTo += (this.thrownBack - this.usedTo) * passed;
    this.night = share(this.eye, ...NIGHTFALL);

    lights.byMoon = conditions.sun.y < SWAP;
    seen(conditions.sun, lights.sunAt);
    seen(conditions.moon, lights.moonAt);
    lights.sunPower.setRGB(...SUNLIGHT).multiplyScalar(this.eye);
    lights.moonPower.setRGB(...MOONLIGHT).multiply(lights.sunPower).multiplyScalar(conditions.moonStrength * SHOWN.moon);
    lights.airglow.setRGB(...AIRGLOW).multiplyScalar(this.units(SHOWN.stars));
    this.sunDirection.copy(lights.byMoon ? lights.moonAt : lights.sunAt);
    this.shine(dt, passed);
    this.dome.setSun(lights.sunAt, this.sunAtEdge(-1, edges.low), this.sunAtEdge(1, edges.high), lights.glow);
    this.lightNight(dt);
    setRain(rainLoss(now.rain), DECK);
    colourHaze(this.hazeAmount, this.sunSky, this.moonSky, lights);
  }

  /** The tables for the heights of sun and moon, and for the haze in the air: all at once after a jump, and otherwise in small steps. */
  private makeTables(dt: number, jumped: boolean): void {
    const { conditions: { sun, moon, pace }, hazeAmount: haze, air, sunSky, moonSky } = this;
    if (jumped) {
      air.jump(haze);
      sunSky.jump(sun.y, air.current);
      if (sun.y > 0) moonSky.later(); // it is a millionth of what comes from the sun, and each table takes as long as a whole frame may
      else moonSky.jump(moon.y, air.current);
      return;
    }
    const began = performance.now();
    air.follow(haze);
    const turn = SKY_TURNS * Math.abs(pace);
    sunSky.follow(sun.y, air.current, turn, dt);
    moonSky.follow(moon.y, air.current, turn, dt);
    const much = Math.min(60 * dt, WORK.most);
    for (let k = 0; k < WORK.steps * much && performance.now() - began < WORK.ms * much; k++) {
      if (!sunSky.row() && !moonSky.row() && !air.step()) return;
    }
  }

  /** The light of sun or moon and of the sky, before and after clouds and fog have taken their share, and what lies in it. Eyes have come `passed` of the way to it, 0 to 1. */
  private shine(dt: number, passed: number): void {
    const { conditions: { now }, lights, sunDirection, sunlight, skylight, eye } = this;
    const { sunPower, moonPower, airglow } = lights;
    const up = Math.max(0, sunDirection.y);
    const direct = clear.setRGB(...sunOnRoad(this.hazeAmount, sunDirection.y, light)).multiply(lights.byMoon ? moonPower : sunPower).toArray() as Rgb;
    clear.setRGB(...this.sunSky.sky).multiply(sunPower).add(colour.setRGB(...this.moonSky.sky).multiply(moonPower)).add(colour.copy(airglow).multiplyScalar(AIRGLOW_ALL * Math.PI));
    const { bank } = this;
    const { x, y, z } = lights.eye;
    const below = belowLayers(direct, up, clear.toArray() as Rgb, now, bank.above(x, y, z));
    sunlight.setRGB(...below.above.sunlight);
    skylight.setRGB(...below.skylight);
    lights.covered = below.covered;
    lights.deck.setRGB(...below.deck);
    lights.fogDepth = below.fogDepth;
    lights.fog.setRGB(...below.fog);
    lights.mist.setRGB(...below.mist);
    // clouds are lit by the sky, and from below by the land in the sun
    lights.shade.setRGB(...direct).multiplyScalar(up).add(clear).multiply(colour.setRGB(...GROUND)).add(clear).multiplyScalar(1 / Math.PI);
    const { density, height } = this.hazeAmount;
    lights.airDepth.fromArray(AIR_SCATTER.map((loss) => loss * AIR_BELOW_CLOUDS + density * height));
    const { day, evening, dusk, rain, at } = GLOW;
    const most = eye < at[1] ? day * (evening / day) ** Math.sqrt(share(eye, at[0], at[1])) : evening * (dusk / evening) ** share(eye, at[1], at[2]);
    const inFog = most * (Math.max(rain, most) / most) ** (1 - Math.exp(-below.fogDepth)); // which hides the glow
    lights.glow = inFog ** (1 - below.covered) * rain ** below.covered;

    const overPi = (light: Rgb) => light.map((v) => v / Math.PI) as Rgb;
    setBank({
      loss: bank.loss, highest: bank.highest, lowest: bank.lowest, openTop: bank.average(0), skims: bank.skims(below.fogDepth), drift: bank.drift,
      pieces: this.preset.fog.pieces, wisps: this.preset.fog.wisps, sun: overPi(below.above.sunlight), up, sky: overPi(below.above.skylight),
    });
    this.shines = luminance(below.above.sunlight) > 0 && Math.exp(-bank.above(x, y + AROUND, z) / Math.max(up, 0.06)) > 0.01;
    if (this.shadows) {
      this.unlit = this.shines ? 0 : this.unlit + (this.outdated ? Infinity : dt);
      this.shadows.autoUpdate = this.shines;
      if (this.unlit > IDLE_SHADOWS) {
        this.shadows.needsUpdate = true;
        this.unlit = 0;
      }
    }
    this.sun.position.copy(sunDirection);
    this.sun.intensity = Math.max(...below.above.sunlight, 1e-9);
    this.sun.color.copy(sunlight).multiplyScalar(1 / this.sun.intensity);

    // while the hills keep the sun from this place, nothing around it throws sunlight back
    const lit = this.shines ? this.hills.reaches(lights.eye.x, Math.max(0, lights.eye.y - 3), lights.eye.z, sunDirection) : 0;
    const all = colour.setRGB(...below.sunlight).multiplyScalar(up * lit).add(skylight);
    const grey = luminance(all.toArray());
    const [r, g, b] = [all.r, all.g, all.b].map((v) => (grey / v) ** EYES.colour) as Rgb;
    this.balance.lerp(evened.setRGB(r, g, b), passed);
    const { ground, hill } = this.photo;
    ground.setRGB(...GROUND).multiply(all);
    hill.setRGB(...HILLSIDE).multiply(all);
    this.ambient.color.copy(skylight).lerp(hill, HILLSIDE_SHARE);
    this.ambient.groundColor.copy(ground);
    for (const thrownBack of [ground, hill]) thrownBack.multiplyScalar(1 / Math.PI);
    this.skyBrightness = Math.max(1e-9, luminance(below.skylight));
  }

  /** What a night sky has of its own: stars, the Milky Way, the moon, and the glow of the towns up the coast. */
  private lightNight(dt: number): void {
    const { conditions, lights, eye } = this;
    const { x, y, z } = lights.eye;
    const { towns } = conditions.place;
    if (towns) {
      const [east, south] = [towns.x - x, towns.z - z];
      const many = towns.people / TOWNS.people;
      const glow = many * this.units(TOWNS.candela * SHOWN.stars) * (TOWNS.at / Math.max(Math.hypot(east, south) / 1000, TOWNS.nearest)) ** 2.5;
      lights.town.set(glow * TOWNS.colour[0], glow * TOWNS.colour[1], glow * TOWNS.colour[2], Math.atan2(south, east));
    } else lights.town.set(0, 0, 0, 0);
    const turn = starsTurn(conditions.spot, conditions.clock);
    lights.milkyWay = this.night > 0 ? this.units(MILKY_WAY * SHOWN.milkyWay) : 0;
    lights.toGalaxy.set(...(TO_GALAXY.flatMap((row) => turn.map((to) => row[0] * to[0] + row[1] * to[1] + row[2] * to[2])) as NineNumbers));
    this.stars.follow(turn, (LUX / eye) * (conditions.lux(y) / conditions.luxShown(y)), dt);
    pole.set(turn[0]![2], turn[1]![2], turn[2]![2]);
    this.dome.setMoon(lights.moonAt, conditions.sun, pole, eye, colour.setRGB(...sunOnRoad(this.hazeAmount, lights.moonAt.y, light)));
  }

  /** Sunlight as it comes from the lower or the upper edge of the sun. */
  private sunAtEdge(edge: number, into: THREE.Color): THREE.Color {
    const height = Math.asin(THREE.MathUtils.clamp(this.lights.sunAt.y, -1, 1)) + edge * SkyDome.radius;
    return into.setRGB(...sunOnRoad(this.hazeAmount, Math.max(Math.sin(height), 0), light)).multiply(this.lights.sunPower);
  }

  /** Tells everything where the photo of the sky is going to be. Shaders depend on that, but not on what is in it. */
  reserve(gl: THREE.WebGLRenderer): void {
    this.sky = this.photo.place(gl);
    if (!this.ambient.visible) this.scene.environment = this.sky;
  }

  /** The renderer calls this before drawing a frame. */
  prepare(gl: THREE.WebGLRenderer): void {
    const { photo, taken, sunDirection, skylight, skyBrightness, lights } = this;
    this.shadows?.reserve(gl);
    this.turn = (this.turn + 1) % ROUND;
    const strips = (turn: number, many = ROUND): number => (this.outdated ? Infinity : turn === this.turn ? many : 0);
    this.clouds.paint(gl, strips(TURNS.clouds));
    this.since++;
    const changes = this.conditions.coming ? Infinity : Math.floor(Math.abs(Math.log(skyBrightness / this.painted)) / SEAM);
    const parts = strips(changes ? this.turn : TURNS.sky, this.since + changes);
    this.map.paint(gl, this.sunSky, this.moonSky, lights, parts);
    if (parts) {
      this.painted = skyBrightness;
      this.since = 0;
    }
    const hurry = ROUND * Math.max(1, Math.round(this.conditions.pace / HURRY));
    this.shade.paint(gl, lights.eye, strips(TURNS.shade, hurry));
    this.landShade?.paint(gl, strips(TURNS.land, hurry));
    this.fogMap.paint(gl, lights.eye, strips(TURNS.fog));
    // the photo is always equally bright, and the scene turns it up or down
    photo.scale = 1 / skyBrightness;
    const look = [skylight.r / skyBrightness, skylight.b / skyBrightness, luminance(photo.ground.toArray()) / skyBrightness, lights.covered + lights.fogDepth];
    const changed = Math.max(taken.at.angleTo(sunDirection) / PHOTO.angle, ...look.map((v, k) => Math.abs(v - taken.look[k]!) / (PHOTO.change * Math.max(1, v))));
    const least = this.conditions.coming && this.shadows ? PHOTO.coming : 0;
    let anew = this.outdated;
    if (anew) this.sky = photo.take(gl);
    else if (!photo.step(gl, 1 + Math.floor(Math.max(least, Math.min(changed, PHOTO.hurry)))) && changed > 1) {
      photo.begin(gl);
      anew = true;
    }
    this.outdated = false;
    if (anew) {
      taken.at.copy(sunDirection);
      taken.look = look;
    }
    if (this.ambient.visible) return;
    this.scene.environment = this.sky;
    this.scene.environmentIntensity = skyBrightness;
  }

  dispose(scene: THREE.Scene): void {
    this.unshift();
    scene.remove(this.sun, this.ambient, this.dome.mesh, this.stars.points);
    scene.environment = null;
    scene.fog = null;
    for (const part of [this.shade, ...(this.landShade ? [this.landShade] : []), this.fogMap, this.overhead, this.stars, this.dome, this.photo, this.map, this.clouds, this.sunSky, this.moonSky, this.sun]) part.dispose();
  }
}

type NineNumbers = [number, number, number, number, number, number, number, number, number];
const pole = new THREE.Vector3();
const light: Rgb = [0, 0, 0];
const clear = new THREE.Color();
const colour = new THREE.Color();
const evened = new THREE.Color();
const edges = { low: new THREE.Color(), high: new THREE.Color() };

// ---------------------------------------------------------------- tell three.js that nothing needs both: the photo of the sky and the ambient light
const chunks = THREE.ShaderChunk as Record<string, string>;
for (const name of ['lights_pars_begin', 'lights_fragment_begin']) {
  const before = chunks[name]!;
  chunks[name] = before.replace('#if ( NUM_HEMI_LIGHTS > 0 )', '#if ( NUM_HEMI_LIGHTS > 0 ) && ! defined( USE_ENVMAP )');
  if (chunks[name] === before) throw new Error(`three.js r${THREE.REVISION} changed how it adds up ambient light; Atmosphere.ts needs a look`);
}
