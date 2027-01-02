/**
 * What the player has chosen, kept in the browser for the next visit. A private window or a sandboxed frame keeps nothing: there a choice lasts until the page
 * is reloaded.
 */
export type Choice = 'quality' | 'vehicle' | 'view' | 'time' | 'weather' | 'pace' | 'traffic' | 'volume' | 'sound' | 'mode' | 'records' | 'trails' | 'switches';

const place = (choice: Choice): string => `pch.${choice}`;

export function remember(choice: Choice, value: string): void {
  try {
    localStorage.setItem(place(choice), value);
  } catch { /* there is no such place here */ }
}

/** What was chosen the last time, or null. Anything can stand there: older versions of the game and other hands have written to it. */
export function recall(choice: Choice): string | null {
  try {
    return localStorage.getItem(place(choice));
  } catch {
    return null;
  }
}
