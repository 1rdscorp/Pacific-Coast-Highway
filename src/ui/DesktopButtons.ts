/** Two more buttons in the menu of the Windows version: a window that fills the screen has no corner in which one could close it (windows/main.cjs). In a browser there are none. */
import { el } from './dom';

/** The window, as windows/preload.cjs lays it into the page. */
export interface DesktopWindow { full(on: boolean): void; quit(): void; hear(listener: (full: boolean) => void): void }
const desktopWindow = (): DesktopWindow | null => (globalThis as { pchDesktop?: { window?: DesktopWindow } }).pchDesktop?.window ?? null;

export function desktopButtons(desktop: DesktopWindow | null = desktopWindow()): HTMLElement | null {
  if (!desktop) return null;
  let full = true;
  const screen = el('button', { class: 'button outline small', type: 'button', title: 'F11', onclick: () => desktop.full(!full) });
  const show = () => { screen.textContent = full ? 'Show in a window' : 'Full screen'; };
  show();
  desktop.hear((now) => { full = now; show(); });
  return el('div', { class: 'more desktop' }, screen, el('button', { class: 'button outline small', type: 'button', onclick: () => desktop.quit() }, 'Quit'));
}
