/** What follows from the shape of the coast, all in one: it takes about a second, so a worker does it once at the start. */
import { findSprayPlaces } from './sprayPlaces';
import { followSwell, packCoast, type CoastRequest } from './swellPaths';

/** `every` = 2 for a quarter of the memory. */
export interface CoastJob extends CoastRequest { every: 1 | 2 }

export interface CoastReply {
  /** The two channels of coastMap (CoastMap.ts). */
  picture: Uint16Array;
  /** See sprayPlaces.ts. */
  places: Float32Array;
}

export const studyCoast = (job: CoastJob): CoastReply => ({
  picture: packCoast(followSwell(job), job.shoreFrame.w, job.shoreFrame.h, job.every),
  places: findSprayPlaces(job.surf, job.towards),
});
