/** What the drivers have to know about the world, once per frame. */
import type { Signal } from '../vehicles/Vehicle';

export interface Surroundings {
  /** Hour of the day, and how far one sees, metres. */
  hour: number;
  sight: number;
  /** 0 on a dry road to 1 on a wet one. */
  wet: number;
  /** It is night; fog or rain take the view, so that high beams would only blind; and headlights are needed for one reason or another. */
  dark: boolean;
  murky: boolean;
  lamps: boolean;
  /** Hour or weather have jumped just now instead of changing bit by bit: for the drivers they have been like this for long. */
  fresh: boolean;
  /** Where the player's vehicle is on the road, which way it goes, and how fast, m/s; whether its high beams are on, and its turn signals. */
  player: { s: number; d: number; way: 1 | -1; speed: number; dazzles: boolean; signal: Signal };
  /** The camera, which could see somebody come or go: MAP coordinates. */
  eye: { x: number; y: number; z: number };
}
