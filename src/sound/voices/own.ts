/** What the voices ask about the player's own vehicle, and how a sound that it makes gets louder and quieter between the driver's seat and the open. */
import { OWN, STORED } from '../../config/sound';
import { LOUDEST } from '../../config/voices';
import { MPS_TO_MPH, smoothstep } from '../../core/math';
import { blend, gainOf, lost, overGround, shot, type Ear } from '../hearing';
import type { Heard } from '../types';

export const mph = ({ vehicle }: Heard): number => Math.abs(vehicle.speed) * MPS_TO_MPH;
export const kindOf = ({ vehicle }: Heard): 'car' | 'truck' => (vehicle.dash.truck ? 'truck' : 'car');

/** dB that the own vehicle steps back by for whoever follows it on the move (OWN in config/sound.ts). */
export const back = (heard: Heard): number => (heard.view === 'fly' ? 0 : OWN[kindOf(heard)].back * smoothstep(OWN.moves[0], OWN.moves[1], mph(heard)));
/** How loud something at the own vehicle is outside, dBA, that has `level` at 7.5 metres. */
export const outsideAt = (heard: Heard, level: number): number => level - lost(heard.away, heard.view) - back(heard);
/** How loud it is at the ear, dBA: `inside` for the driver, `outside` at 7.5 metres in the open. */
export const own = (heard: Heard, inside: number, outside: number): number => blend(inside, outsideAt(heard, outside), heard.enclosed);

export const powerOf = (dB: number): number => 10 ** (dB / 10);
export const levelOf = (power: number): number => 10 * Math.log10(Math.max(power, 1e-12));

const MOST = gainOf(LOUDEST - STORED);
/** The gain for something short that has so many dBA at the ear, but never more than loudspeakers and ears can take. */
export const suddenly = (ear: Ear, dBA: number): number => Math.min(ear.once(dBA), MOST);

/**
 * How loud something short at the own vehicle is, dBA, that has this `level` at the ear while everything else together is `total`. Whoever sits in the vehicle or follows it has to hear it, so for them it
 * stays between `least` and `most` (SHOTS in config/sound.ts). The free camera hears it as far away as it is.
 */
export const briefly = ({ view, away }: Heard, how: { level: number; least: number; most: number }, total: number): number => (
  view === 'fly' ? Math.min(how.level - overGround(away), total + how.most) : shot(how, total));
