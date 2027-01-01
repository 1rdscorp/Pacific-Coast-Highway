/**
 * Short sounds that the browser works out by itself, because nothing free sounds like them or a formula does it as well: the rumble strip, the buzzer of the truck, a steel rail that rings, a
 * cricket, and gears and valves of the 4x4s. What they are made of stands in config/voices.ts and config/trailSounds.ts. No Web Audio here, so tests can look at them.
 */
import { STORED } from '../config/sound';
import { DESCENT, LOW_RANGE } from '../config/trailSounds';
import { BUZZER, CRICKET, JOINTS, RAIL, STRIP } from '../config/voices';
import { random } from '../core/math';
import { loudnessAt } from './noise';

type Samples = Float32Array<ArrayBuffer>;

/** The ear takes so long to notice how loud something is, seconds. */
const NOTICES = 0.125;
/** None of them gets longer than this, seconds, or has more strokes, dents or chirps, whatever the settings say: all others would have to wait for it. */
const LONGEST = 40;
const MOST = 2000;
const empty = (seconds: number, rate: number): Samples => new Float32Array(Math.round(Math.min(seconds, LONGEST) * rate));

/** Makes it as loud as every other sound is stored, in its loudest eighth of a second. `hertz` is where most of it lies. */
function even(samples: Samples, rate: number, hertz: number): Samples {
  const n = Math.min(samples.length, Math.round(NOTICES * rate));
  let sum = 0;
  let most = 0;
  for (let k = 0; k < samples.length; k++) {
    sum += samples[k]! ** 2 - (k >= n ? samples[k - n]! ** 2 : 0);
    most = Math.max(most, sum / n);
  }
  const gain = 10 ** (STORED / 20) / (Math.sqrt(most) * loudnessAt(hertz));
  return samples.map((v) => v * gain);
}

/** Something struck once: notes that die away, each [hertz, strength, seconds until a third is left]. */
function strike(tones: readonly (readonly [number, number, number])[], seconds: number, rate: number): Samples {
  const out = empty(seconds, rate);
  for (const [hertz, strength, fades] of tones) for (let k = 0; k < out.length; k++) out[k]! += strength * Math.exp(-k / (fades * rate)) * Math.sin((2 * Math.PI * hertz * k) / rate);
  return out;
}

/** What small loudspeakers can give of a tyre that hits something. */
export const tyreKnock = (rate: number): Samples => even(strike(JOINTS.tones, JOINTS.seconds, rate), rate, JOINTS.tones[2]![0]);

/** Dents in the road, one after the other, as a tyre hits them at STRIP.speed: a thump each, and no two alike. Whoever drives faster plays it faster. */
export function rumbleStrip(rate: number): Samples {
  const { every, speed, tones } = STRIP;
  const dents = Math.min(STRIP.dents, MOST);
  const step = (every / speed) * rate;
  const out = empty((step * dents) / rate, rate);
  const any = random(5);
  for (let dent = 0; dent < dents; dent++) {
    const hard = 0.8 + 0.4 * any();
    const from = Math.round(dent * step);
    for (const [hertz, strength, fades] of tones) {
      const turn = any() * 0.6;
      const long = Math.round(fades * 7 * rate);
      // what is left of the last thump goes on into the next one, and at the end into the first
      for (let k = 0; k < long; k++) out[(from + k) % out.length]! += hard * strength * Math.exp(-k / (fades * rate)) * Math.sin((2 * Math.PI * hertz * k) / rate + turn);
    }
  }
  return even(out, rate, 100);
}

/** A reed that beats against its magnet: a row of short strokes, with the ring of its case. */
export function buzzer(rate: number): Samples {
  const { strokes, cases, seconds } = BUZZER;
  const count = Math.min(Math.round(strokes * seconds), MOST);
  const out = empty(seconds, rate);
  const any = random(9);
  for (let n = 0; n < count; n++) {
    const from = Math.round(((n + 0.02 * any()) / count) * out.length);
    for (const [hertz, strength, fades] of cases) {
      for (let k = 0; k < fades * 6 * rate; k++) out[(from + k) % out.length]! += strength * Math.exp(-k / (fades * rate)) * Math.sin((2 * Math.PI * hertz * k) / rate);
    }
  }
  return even(out, rate, cases[0]![0]);
}

/** A guardrail after a blow: a long beam of steel, whose notes have nothing to do with each other. */
export function rail(rate: number): Samples {
  const { tones, seconds, rises } = RAIL;
  const out = empty(seconds, rate);
  const any = random(3);
  for (const [hertz, strength, fades] of tones) {
    const turn = any() * 2 * Math.PI;
    for (let k = 0; k < out.length; k++) out[k]! += strength * (1 - Math.exp(-k / (rises * rate))) * Math.exp(-k / (fades * rate)) * Math.sin((2 * Math.PI * hertz * k) / rate + turn);
  }
  return even(out, rate, tones[1]![0]);
}

/** One field cricket: chirps of a few pulses, some longer and some shorter apart. */
export function cricket(rate: number): Samples {
  const { hertz, pulses, apart, overtone } = CRICKET;
  const chirps = Math.min(CRICKET.chirps, MOST);
  const any = random(21);
  const begins: number[] = [];
  let at = 0;
  for (let n = 0; n < chirps; n++) {
    begins.push(at);
    at += apart[0] + (apart[1] - apart[0]) * any();
  }
  const out = empty(at, rate);
  for (const begin of begins) {
    const strong = 0.75 + 0.5 * any();
    for (const [after, long, strength] of pulses) {
      const from = Math.round((begin + after) * rate);
      const n = Math.round(long * rate);
      for (let k = 0; k < n; k++) {
        const wave = (2 * Math.PI * hertz * k) / rate;
        out[from + k]! += strong * strength * Math.sin((Math.PI * k) / n) ** 1.3 * (Math.sin(wave) + overtone * Math.sin(2 * wave)); // a wing that closes: it swells, and dies away
      }
    }
  }
  return even(out, rate, hertz);
}

/** Gears that mesh: one note with its overtones, a little stronger and weaker in every turn of the shaft. Whoever drives faster plays it faster. */
export function gearWhine(rate: number): Samples {
  const { made, tones, beats, depth } = LOW_RANGE;
  const out = empty(2, rate); // whole waves and whole turns fit into it, so it closes
  for (let k = 0; k < out.length; k++) {
    const t = k / rate;
    let wave = 0;
    for (let n = 0; n < tones.length; n++) wave += tones[n]! * Math.sin(2 * Math.PI * made * (n + 1) * t + n * n);
    out[k] = wave * (1 + depth * Math.sin(2 * Math.PI * beats * t) + (depth / 2) * Math.sin(2 * Math.PI * 2 * beats * t + 1));
  }
  return even(out, rate, made);
}

/** The valves of the brakes, which open and close one after the other while hill descent control holds the vehicle back, and the pump that runs with them. */
export function descentValves(rate: number): Samples {
  const { ticks, seconds, tones, hum: [hertz, strong] } = DESCENT;
  const out = empty(seconds, rate);
  const any = random(43);
  const count = Math.min(Math.round(ticks * seconds), MOST);
  for (let n = 0; n < count; n++) {
    const from = Math.round(((n + 0.35 * any()) / count) * out.length);
    const hard = 0.55 + 0.45 * any();
    for (const [tone, strength, fades] of tones) {
      for (let k = 0; k < fades * 7 * rate; k++) out[(from + k) % out.length]! += hard * strength * Math.exp(-k / (fades * rate)) * Math.sin((2 * Math.PI * tone * k) / rate);
    }
  }
  for (let k = 0; k < out.length; k++) out[k]! += strong * (Math.sin((2 * Math.PI * hertz * k) / rate) + 0.6 * Math.sin((4 * Math.PI * hertz * k) / rate + 1));
  return even(out, rate, tones[1]![0]);
}

export const MADE: Record<string, (rate: number) => Samples> = {
  'tire-knock': tyreKnock, 'rumble-strip': rumbleStrip, buzzer, rail, cricket, 'gear-whine': gearWhine, 'descent-valves': descentValves,
};
