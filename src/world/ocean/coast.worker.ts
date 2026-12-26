/** Studies the coast away from the main thread. */
import { studyCoast, type CoastJob } from './studyCoast';

self.onmessage = ({ data }: MessageEvent<CoastJob>) => {
  const reply = studyCoast(data);
  (self as unknown as Worker).postMessage(reply, [reply.picture.buffer, reply.places.buffer]);
};
