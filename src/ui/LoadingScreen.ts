/** The first thing on screen: the title, what is happening, and a road whose centreline is painted as the game loads. */
export class LoadingScreen {
  private readonly step: HTMLElement;
  private readonly road: HTMLElement;

  /** `root` is the loading screen already written in index.html. */
  constructor(private readonly root: HTMLElement) {
    this.step = root.querySelector('.loading-step')!;
    this.road = root.querySelector('.loading-road')!;
  }

  progress(fraction: number, what: string): void {
    this.step.textContent = what;
    this.road.style.setProperty('--done', String(fraction));
    this.road.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
  }

  remove(): void {
    this.root.remove();
  }
}
