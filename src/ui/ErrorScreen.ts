/** A full page for when the game cannot start or go on: what happened and what to do about it. */
import { el } from './dom';

interface Advice { title: string; steps: string[] }

function advise(message: string, started: boolean): Advice {
  if (/stopped drawing/.test(message)) {
    return {
      title: 'The graphics card stopped',
      steps: [
        'This can happen after the computer sleeps, after a driver update, or when graphics memory runs out.',
        'Try again. If it keeps happening, choose a lower picture quality or close other tabs.',
      ],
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

/** Replaces the whole interface with the explanation. `started` is true when the game was already running. */
export function showError(host: HTMLElement, error: unknown, started = false): void {
  const message = error instanceof Error ? error.message : String(error);
  const { title, steps } = advise(message, started);
  host.replaceChildren(
    el('div', { class: 'fog low' }),
    el('main', { class: 'failure', role: 'alert' },
      el('p', { class: 'road-closed', 'aria-hidden': 'true' }, 'ROAD CLOSED'),
      el('h1', {}, title),
      steps.length > 1 ? el('ol', {}, ...steps.map((step) => el('li', {}, step))) : el('p', { class: 'failure-step' }, steps[0]!),
      el('button', { class: 'button primary', type: 'button', onclick: () => location.reload() }, 'Try again'),
      el('p', { class: 'failure-detail' }, `Details: ${message}`),
    ),
  );
}
