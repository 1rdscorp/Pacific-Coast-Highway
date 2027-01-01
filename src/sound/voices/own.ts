/** What the voices ask about the player's own vehicle, and how a sound that it makes gets louder and quieter between the driver's seat and the open. */
import { OWN, STORED, type INSIDE } from '../../config/sound';
import type { Three } from '../../config/trailSounds';
import { LOUDEST } from '../../config/voices';
import { lerp, MPS_TO_MPH, smoothstep } from '../../core/math';
import { airLets, blend, gainOf, lost, overGround, shot, type Ear } from '../hearing';
import type { Heard } from '../types';

export const mph = ({ vehicle }: Heard): number => Math.abs(vehicle.speed) * MPS_TO_MPH;
export const kindOf = ({ vehicle }: Heard): 'car' | 'truck' => (vehicle.dash.truck ? 'truck' : 'car');
/** Its line in the tables that have one for each vehicle: INSIDE, OVER_ROAD and OWN in config/sound.ts, TIRES.tread and WIND in config/voices.ts. */
export const lineOf = ({ vehicle }: Heard): keyof typeof INSIDE => (vehicle.engineName === 'sedan' ? 'car' : vehicle.engineName);

/** dB that the own vehicle steps back by for whoever follows it on the move (OWN in config/sound.ts). */
export const back = (heard: Heard): number => (heard.view === 'fly' ? 0 : OWN[lineOf(heard)].back * smoothstep(OWN.moves[0], OWN.moves[1], mph(heard)));
/** How loud something at the own vehicle is outside, dBA, that has `level` at 7.5 metres. */
export const outsideAt = (heard: Heard, level: number): number => level - lost(heard.away, heard.view) - back(heard);
/** How loud it is at the ear, dBA: `inside` for the driver, `outside` at 7.5 metres in the open. */
export const own = (heard: Heard, inside: number, outside: number): number => blend(inside, outsideAt(heard, outside), heard.aboard);
/** The same for a level that differs between a car with a closed cabin and one without a roof. */
export const ownOf = (heard: Heard, [closed, open, outside]: Three): number => own(heard, heard.vehicle.open ? open : closed, outside);
/** Above this frequency, hertz, little of such a sound arrives: `inside` is what the cabin lets through. */
export const passes = ({ enclosed, away }: Heard, inside: number): number => lerp(airLets(away), inside, enclosed);
/** Of what the driver hears of the vehicle, the share of its pressure that reaches him without a cabin in between, and sounds as it does in the open: 0 in a closed car, also with the head out of the window. */
export const bare = ({ enclosed, aboard }: Heard): number => Math.sqrt(Math.max(0, aboard ** 2 - enclosed ** 2));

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
