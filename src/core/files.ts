/**
 * Loads files over the network, trying again when the connection fails.
 *
 * Some web hosts refuse to serve raw binary (.bin map data, .glb models). `npm run build:share` therefore stores
 * each one as a JSON file that holds its bytes as base64 text (tools/share/pack.mjs), and sets VITE_BINARY=json so
 * they are read back here.
 */
const AS_JSON = import.meta.env.VITE_BINARY === 'json';
/** A download that sends nothing for this long has failed. */
const SILENCE_MS = 20000;
/** Pauses before the second attempt, the third and so on. */
const PAUSES_MS = [700, 2500, 6000, 12000, 20000];
/** The usual number of attempts: a hiccup passes, but a real problem shows within seconds. */
const FEW = 3;
/** For scenery, which nobody waits for: sits out a connection that is gone for half a minute. */
export const MANY = PAUSES_MS.length + 1;
/** For pictures loaded by an <img>, which cannot tell a missing file from a lost connection. */
export const SOME = 4;
/** For those who ask again by themselves: see WaitingLine.ts. */
export const ONCE = 1;

type Bytes = Uint8Array<ArrayBuffer>;

/** The server says that the file is not there, or that it does not hand it out, so asking again is pointless. */
class MissingFile extends Error {}
/** Such answers only mean "not now": it took too long, or somebody has asked for too much at a time. */
const NOT_NOW = [408, 425, 429];
/** The connection failed. The file may well arrive later. */
export class LostDownload extends Error {}

/**
 * Map data and models. `attempts` is for callers that have their own way of trying again. `heard` is told how much of
 * the file has arrived, 0 to 1, whenever some more has; `size` is the size of the file in bytes.
 */
export async function loadBytes(url: string, attempts = FEW, heard?: (share: number) => void, size = Infinity): Promise<Bytes> {
  const sent = AS_JSON ? size * 4 / 3 : size;
  const count = heard && ((bytes: number) => heard(Math.min(1, bytes / sent)));
  if (!AS_JSON) return persist(() => download(url, count), attempts);
  const text = new TextDecoder().decode(await persist(() => download(`${url}.json`, count), attempts));
  return fromBase64((JSON.parse(text) as { base64: string }).base64);
}

export async function loadJson<T>(url: string, attempts = FEW): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await loadFile(url, attempts))) as T;
}

/** Any file that every host serves as it is, such as pictures. */
export const loadFile = (url: string, attempts = FEW): Promise<Bytes> => persist(() => download(url), attempts);

/**
 * What has been packed with gzip, as `npm run build:share` does with the models. Anything else stays as it is, also if a host has packed it for the way and the browser has unpacked it already. Every browser
 * that can read the map can do this.
 */
export async function unpacked(file: Bytes): Promise<Bytes> {
  if (file[0] !== 0x1f || file[1] !== 0x8b) return file;
  return new Uint8Array(await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Repeats `get` until it works or the attempts run out. */
export async function persist<T>(get: () => Promise<T>, attempts: number): Promise<T> {
  for (let k = 1; ; k++) {
    try {
      return await get();
    } catch (e) {
      if (k >= attempts || e instanceof MissingFile) throw e;
      await new Promise((r) => setTimeout(r, PAUSES_MS[Math.min(k, PAUSES_MS.length) - 1]));
    }
  }
}

async function download(url: string, count?: (bytes: number) => void): Promise<Bytes> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(new Error('it stopped arriving')), SILENCE_MS);
  };
  heard();
  try {
    const r = await fetch(url, { signal: stop.signal });
    // some servers answer with their home page when a file does not exist
    const status = r.ok && r.headers.get('content-type')?.startsWith('text/html') ? 404 : r.status;
    if (status >= 400 && status < 500 && !NOT_NOW.includes(status)) throw new MissingFile(`Could not load ${url} (${status})`);
    if (status < 200 || status > 299) throw new LostDownload(`Could not load ${url} (${status})`);
    const pieces: Uint8Array[] = [];
    let length = 0;
    for (const reader = r.body!.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      heard();
      pieces.push(value);
      length += value.length;
      count?.(length);
    }
    const all = new Uint8Array(length);
    let at = 0;
    for (const p of pieces) {
      all.set(p, at);
      at += p.length;
    }
    return all;
  } catch (e) {
    if (e instanceof MissingFile || e instanceof LostDownload) throw e;
    throw new LostDownload(`Could not load ${url} (${e instanceof Error ? e.message : String(e)})`); // browsers word it differently
  } finally {
    clearTimeout(timer);
  }
}

function fromBase64(text: string): Bytes {
  const native = (Uint8Array as unknown as { fromBase64?: (t: string) => Bytes }).fromBase64;
  if (native) return native.call(Uint8Array, text);
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
