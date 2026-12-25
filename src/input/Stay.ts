/** For how long something has stayed near one place. */
export class Stay {
  seconds = 0;
  private at = 0;

  /** Once per frame, with where it is now. Further than `within` from where it was first seen it has gone to another place. */
  update(dt: number, now: number, within: number): void {
    if (Math.abs(now - this.at) > within) this.begin(now);
    else this.seconds += dt;
  }

  begin(at: number): void {
    this.at = at;
    this.seconds = 0;
  }
}
