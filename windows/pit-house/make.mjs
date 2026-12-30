// Writes the profile for MOZA Pit House:  node windows/pit-house/make.mjs
// An .mzpreset is a ZIP archive with preset.json and metadata.json. The names of the fields are those of files that Pit House 1.4 exports; what each value means: docs/WINDOWS.md.
import { writeFileSync } from 'node:fs';
import { deflateRawSync, crc32 } from 'node:zlib';

const same = (name, count, value) => Object.fromEntries(Array.from({ length: count }, (_, k) => [`${name}${k + 1}`, value]));
const preset = {
  carModels: [],
  deviceParams: {
    absVibrationAmp: 50, absVibrationFreq: 15, absVibrationSwitch: false, // the game does all of that itself
    constForceExtraMode: 0,
    engineVibrationAmp: 50, engineVibrationFreq: 100, engineVibrationSwitch: false,
    equalizerAmp100: 100, ...same('equalizerGain', 6, 100), // nothing of the road is taken away
    forceFeedbackMaping: '\u0000\u0000\u0014\u0014((<<PP\u0000d', // a straight line
    gameForceFeedbackFilter: 50,
    gameForceFeedbackReversal: false,
    gameForceFeedbackStrength: 100,
    gearShiftVibrationAmp: 0, gearShiftVibrationFreq: 50, gearShiftVibrationSwitch: false,
    initialSpeedDependentDamping: 65,
    maximumGameSteeringAngle: 450, maximumSteeringAngle: 450, // to each side: 900 degrees in all
    maximumSteeringSpeed: 130,
    maximumTorque: 100,
    mechanicalDamper: 10, mechanicalFriction: 5, mechanicalSpringStrength: 0, // the game brings it back to the middle; a spring of the base would lie over the road
    naturalInertiaV2: 130,
    roadEqLevel: 1, roadEqualizerVersion: 3, ...same('roadGainV3_', 9, 100),
    safeDrivingEnabled: true, safeDrivingMode: 2,
    setGameDampingValue: 100, setGameFrictionValue: 100, setGameInertiaValue: 100, setGameSpringValue: 100,
    softLimitGameForceStrength: 20, softLimitStiffness: 100, softLimitStrength: 100,
    speedDependentDamping: 10,
    version: 2,
  },
  deviceType: 'Motor', devices: ['R5'], gameId: -1, games: {}, id: '6b0f0c1e-7d0b-4c55-9f0e-2a51d3c0a5e1', isOfficial: false, lastModified: '2026-12-30T05:30:00', name: 'Pacific Coast Highway', notes: {}, tags: ['R5'], version: 5,
};
const metadata = { app_version: '1.4.1.13', exported_at: '2026-12-30T05:30:00', exported_by: 'Pacific Coast Highway', format_version: '1.0', preset_version: 5 };

/** A ZIP archive of these files, always the same for the same text. */
function zip(files) {
  const [parts, list] = [[], []];
  let at = 0;
  for (const [name, text] of files) {
    const [data, called] = [Buffer.from(text), Buffer.from(name)];
    const packed = deflateRawSync(data);
    const facts = Buffer.alloc(26);
    for (const [k, v, wide] of [[0, 20], [4, 8], [8, 0x5d9e], [10, crc32(data), 4], [14, packed.length, 4], [18, data.length, 4], [22, called.length]]) wide ? facts.writeUInt32LE(v, k) : facts.writeUInt16LE(v, k);
    const head = Buffer.concat([Buffer.from('PK\x03\x04'), facts, called, packed]);
    const more = Buffer.alloc(14);
    more.writeUInt32LE(at, 10);
    list.push(Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), facts, more, called]));
    parts.push(head);
    at += head.length;
  }
  const all = Buffer.concat(list), end = Buffer.alloc(18);
  for (const [k, v, wide] of [[4, files.length], [6, files.length], [8, all.length, 4], [12, at, 4]]) wide ? end.writeUInt32LE(v, k) : end.writeUInt16LE(v, k);
  return Buffer.concat([...parts, all, Buffer.from('PK\x05\x06'), end]);
}
const out = new URL('Pacific-Coast-Highway-R5.mzpreset', import.meta.url);
writeFileSync(out, zip([['preset.json', JSON.stringify(preset, null, 4)], ['metadata.json', JSON.stringify(metadata, null, 4)]]));
