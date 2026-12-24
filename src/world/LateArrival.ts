/** Something large that is only downloaded when the camera comes near, and asked for again if the connection was lost. */
import { LostDownload } from '../core/files';

/** Pause before asking again, milliseconds. */
const ASK_AGAIN = 8000;

export class LateArrival {
  private state: 'wanted' | 'loading' | 'done' = 'wanted';
  private from = 0;

  /** `fetch` downloads it and puts it in place. `name` is for the browser console. */
  constructor(private readonly name: string, private readonly fetch: () => Promise<void>) {}

  /** On its way at this moment. */
  get loading(): boolean {
    return this.state === 'loading';
  }

  /** Call whenever it is close enough to be seen. */
  ask(): void {
    if (this.state !== 'wanted' || performance.now() < this.from) return;
    this.state = 'loading';
    this.fetch().then(() => {
      this.state = 'done';
    }, (e: unknown) => {
      console.error(`${this.name} could not be shown:`, e);
      this.state = e instanceof LostDownload ? 'wanted' : 'done'; // a missing or broken file will not get better
      this.from = performance.now() + ASK_AGAIN;
    });
  }
}
