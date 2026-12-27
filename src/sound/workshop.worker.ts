/** Makes sounds away from the page's own thread. */
import { work } from './workshop';

self.onmessage = ({ data }: MessageEvent<readonly string[]>) => {
  for (const name of data) {
    const worked = work(name);
    (self as unknown as Worker).postMessage(worked, worked.channels.map(({ buffer }) => buffer));
  }
};
