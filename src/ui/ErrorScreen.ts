/** A full page for when the game cannot start or go on: what happened and what to do about it. */
import type { QualityName } from '../config/graphics';
import { recall, remember } from '../core/remember';
import { el } from './dom';

/** With `lower` the player may also start again with the lowest picture quality. */
interface Advice { title: string; steps: string[]; lower?: boolean }
/** Whether the game had been running, and the quality of the picture if that was too much for the graphics card. */
export interface Doing { started: boolean; quality?: QualityName | undefined }

function advise(message: string, { started, quality }: Doing): Advice {
  if (/stopped drawing/.test(message)) {
    // too much for this card may stop it before there is a menu in which one could choose less
    const lower = quality !== 'low';
    return {
      title: 'The graphics card stopped',
      steps: [
        'This can happen after the computer sleeps, after a driver update, or when graphics memory runs out.',
        lower ? 'Try again. If it stops once more, start on Low, the easiest picture quality to draw.' : 'Try again. If it keeps happening, close other tabs and programs.',
      ],
      lower,
    };
  }
  if (/webgl/i.test(message)) {
    return {
      title: 'This browser cannot draw the game',
      steps: [
        'Update your browser. Current versions of Chrome, Edge, Firefox and Safari all work.',
        'Turn on graphics acceleration in the browser’s system settings, then restart the browser.',
        'If it still fails, update your graphics driver.',
      ],
    };
  }
  // browsers word a lost connection differently: "Failed to fetch", "NetworkError when…", "Load failed"
  if (/could not load|failed to fetch|networkerror|load failed/i.test(message)) {
    return {
      title: 'Part of the game did not download',
      steps: [
        'Check your internet connection, then try again.',
        ...(/\(404\)/.test(message) ? ['If you run the game yourself, check that the file named below is in the game’s folder.'] : []),
      ],
    };
  }
  return {
    title: started ? 'The game has stopped' : 'The game could not start',
    steps: ['Try again. If it stops at the same place, update your browser or use another one.'],
  };
}

/** Loads the page again, for a start on Low. The address of the page may ask for another quality, and it comes before what was remembered. */
function startOnLow(): void {
  remember('quality', 'low');
  try {
    const address = new URL(location.href);
    if (recall('quality') === 'low') address.searchParams.delete('quality');
    else address.searchParams.set('quality', 'low'); // this browser remembers nothing
    history.replaceState(null, '', address);
  } catch { /* a page inside another one may have no address of its own */ }
  location.reload();
}

/** Replaces the whole interface with the explanation. */
export function showError(host: HTMLElement, error: unknown, doing: Doing): void {
  const message = error instanceof Error ? error.message : String(error);
  const { title, steps, lower } = advise(message, doing);
  host.replaceChildren(
    el('div', { class: 'fog low' }),
    el('main', { class: 'failure', role: 'alert' },
      el('p', { class: 'road-closed', 'aria-hidden': 'true' }, 'ROAD CLOSED'),
      el('h1', {}, title),
      steps.length > 1 ? el('ol', {}, ...steps.map((step) => el('li', {}, step))) : el('p', { class: 'failure-step' }, steps[0]!),
      el('div', { class: 'failure-ways' },
        el('button', { class: 'button primary', type: 'button', onclick: () => location.reload() }, 'Try again'),
        lower ? el('button', { class: 'button outline', type: 'button', onclick: startOnLow }, 'Try again on Low') : null,
      ),
      el('p', { class: 'failure-detail' }, `Details: ${message}`),
    ),
  );
}
