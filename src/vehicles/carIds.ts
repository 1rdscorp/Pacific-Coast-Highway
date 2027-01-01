/**
 * The cars that one can drive. One name each, which is the same everywhere: under it stand the numbers in config/physics.ts, the model in models.json and the script that makes that, and the game knows the vehicle
 * by it. Only the choice of the player, and what is saved of it, calls the sedan 'car'.
 */
export const CAR_IDS = ['sedan', 'supercar', 'suv', 'open4x4'] as const;
export type CarId = (typeof CAR_IDS)[number];
