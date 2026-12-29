// Reads a trace of Electron, which comes as Perfetto's packets (https://perfetto.dev/docs/reference/trace-packet-proto), and hands back what took how long, on which thread. Only what freezes.mjs needs.
const text = new TextDecoder();

/** The fields of a message: [number, value], numbers as Number, the rest as bytes. */
function* fields(bytes) {
  let at = 0;
  const number = () => { let v = 0, k = 1; for (;;) { const b = bytes[at++]; v += (b & 127) * k; if (b < 128) return v; k *= 128; } };
  while (at < bytes.length) {
    const key = number(), kind = key % 8, field = Math.floor(key / 8);
    if (kind === 0) yield [field, number()];
    else if (kind === 2) { const length = number(); yield [field, bytes.subarray(at, (at += length))]; }
    else if (kind === 1) at += 8;
    else if (kind === 5) at += 4;
    else throw new Error(`kind ${kind}`);
  }
}
const all = (bytes) => { const o = new Map(); for (const [f, v] of fields(bytes)) o.has(f) ? o.get(f).push(v) : o.set(f, [v]); return o; };
const signed = (v) => v; // times only go forward here

/** [{ name, ms, at, thread }], `at` in milliseconds of the trace's own clock. */
export function readTrace(bytes) {
  const tracks = new Map(), sequences = new Map(), begun = new Map(), events = [];
  for (const [field, packet] of fields(bytes)) {
    if (field !== 1) continue;
    const p = all(packet);
    const id = p.get(10)?.[0] ?? 0; // trusted_packet_sequence_id
    if (!sequences.has(id) || (p.get(13)?.[0] ?? 0) & 1) sequences.set(id, { names: new Map(), track: 0, clock: 0, unit: 1, clocks: new Map(), usual: 6 });
    const s = sequences.get(id);
    for (const snapshot of p.get(6) ?? []) for (const c of all(snapshot).get(1) ?? []) { // ClockSnapshot
      const m = all(c);
      const [clock, time, incremental, unit] = [1, 2, 3, 4].map((k) => m.get(k)?.[0]);
      s.clocks.set(clock, { time: time * (unit ?? 1), unit: unit ?? 1, incremental: !!incremental });
    }
    for (const defaults of p.get(59) ?? []) { // TracePacketDefaults
      const d = all(defaults);
      if (d.has(58)) s.usual = d.get(58)[0];
      if (d.has(11)) s.track = all(d.get(11)[0]).get(11)?.[0] ?? s.track;
    }
    for (const interned of p.get(12) ?? []) for (const name of all(interned).get(2) ?? []) { const n = all(name); s.names.set(n.get(1)[0], text.decode(n.get(2)?.[0])); }
    for (const descriptor of p.get(60) ?? []) {
      const d = all(descriptor), thread = d.has(4) && all(d.get(4)[0]);
      tracks.set(d.get(1)?.[0], thread ? text.decode(thread.get(5)?.[0] ?? new Uint8Array()) || `thread ${thread.get(2)?.[0]}` : text.decode(d.get(2)?.[0] ?? new Uint8Array()));
    }
    if (!p.has(8) && !p.has(11)) continue;
    const clock = s.clocks.get(p.get(58)?.[0] ?? s.usual);
    let time = signed(p.get(8)?.[0] ?? 0);
    if (clock?.incremental) time = clock.time += time * clock.unit;
    else if (clock) time *= clock.unit;
    for (const track of p.get(11) ?? []) {
      const e = all(track), kind = e.get(9)?.[0], on = e.get(11)?.[0] ?? s.track;
      const name = e.has(23) ? text.decode(e.get(23)[0]) : s.names.get(e.get(10)?.[0]) ?? '?';
      if (!begun.has(on)) begun.set(on, []);
      if (kind === 1) begun.get(on).push({ name, time });
      else if (kind === 2) { const b = begun.get(on).pop(); if (b) events.push({ name: b.name, ms: (time - b.time) / 1e6, at: b.time / 1e6, on }); }
      else if (kind === 3) events.push({ name, ms: 0, at: time / 1e6, on });
    }
  }
  return events.map((e) => ({ ...e, thread: tracks.get(e.on) ?? '?' }));
}
