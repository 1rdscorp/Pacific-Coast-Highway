/** Default keys. The controls screen that lets players change them arrives in Stage 4. */
export type Action =
  | 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'shiftUp' | 'shiftDown' | 'gearbox' | 'stability'
  | 'engineBrake' | 'trailer' | 'mirrors'
  | 'camera' | 'fly' | 'autodrive' | 'reset' | 'map' | 'help' | 'pause' | 'nextLandmark' | 'previousLandmark' | 'stats'
  | 'flyUp' | 'flyDown' | 'flyFast';

/** KeyboardEvent.code values, so the layout of the keyboard does not matter. */
export const DEFAULT_KEYS: Record<Action, string[]> = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  shiftUp: ['KeyE'], // E and Q also move the free camera up and down
  shiftDown: ['KeyQ'],
  gearbox: ['KeyT'],
  stability: ['KeyX'],
  engineBrake: ['KeyV'],
  trailer: ['KeyG'],
  mirrors: ['KeyZ'],
  camera: ['KeyC'],
  fly: ['KeyF'],
  autodrive: ['KeyP'],
  reset: ['KeyR'],
  map: ['KeyM'],
  help: ['KeyH'],
  pause: ['Escape'],
  nextLandmark: ['KeyN'],
  previousLandmark: ['KeyB'],
  stats: ['F3', 'Backquote'],
  flyUp: ['KeyE'],
  flyDown: ['KeyQ'],
  flyFast: ['ShiftLeft', 'ShiftRight'],
};
