// Plays a drive in the page faster than real time and brings back what one would hear. listen.mjs and sound.mjs use it.

/** Whatever `measure` makes of it in the page, as text: the sound itself is far too large to be handed around needlessly. `wish` and what it gives are described in tools/sounds/listen.ts. */
export const hear = (page, wish, { wave = false, picture = false } = {}) => page.evaluate(async ({ wish, wave, picture }) => {
  const { listen } = await import('/tools/sounds/listen.ts');
  const { clicks, course, peak, programme, standsOut } = await import('/tools/sounds/levels.ts');
  const heard = await listen(window.pch, wish);
  const { rate, whole, voices, log } = heard;
  const about = (channels) => ({ lufs: programme(channels, rate), peak: peak(channels), course: course(channels, rate), clicks: clicks(channels[0], rate) });
  const result = {
    seconds: whole[0].length / rate, whole: about(whole), voices: Object.fromEntries(Object.entries(voices).map(([name, channels]) => [name, about(channels)])),
    log: log.filter((_, k) => k % 6 === 0),
  };
  for (const [name, values] of Object.entries(standsOut(voices, rate))) result.voices[name].clear = values;
  if (picture) result.picture = (await import('/tools/sounds/picture.ts')).picture(heard).split(',')[1];
  if (wave) {
    const samples = new Int16Array(whole[0].length * 2);
    whole.forEach((channel, side) => channel.forEach((v, i) => { samples[i * 2 + side] = Math.max(-1, Math.min(1, v)) * 32767; }));
    const bytes = new Uint8Array(samples.buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    result.wave = btoa(text);
  }
  return result;
}, { wish, wave, picture });

/** The bytes of a WAV file with these samples: 16 bits, two channels. */
export function wavFile(samples, rate = 48000) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + samples.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}
