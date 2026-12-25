// Colours and finishes of everything inside the cab. All of it shares one material: see ../../shared/surfaces.mjs.
import { FINISH, Surfaces } from '../../shared/surfaces.mjs';

/**
 * Ordinary sRGB colours. Little light gets into a cab, so nothing in it is quite as dark here as it looks in the game. The greys are a
 * little warm, because the blue sky makes any other dark grey look navy. The file stores colours in 255 even steps of light, which are wide
 * apart in the dark: the first eight sit right on such steps, or they would get a tint.
 */
export const HEX = {
  // plastic, leather and rubber, from dark to light
  night: 0x1c1c1c, piano: 0x1c1c1c, soot: 0x2e2e2a, rubber: 0x3b3b38, charcoal: 0x40403d, black: 0x424240, graphite: 0x514f4b, carpet: 0x59564f,
  iron: 0x605d58, lead: 0x6c6963, slate: 0x74716a,
  // cloth and padding
  sand: 0x9a9182, weave: 0x6d675e, linen: 0xaaa498, oat: 0x938d81, curtain: 0x5f5b57,
  // metal, print and glass
  dim: 0x7f7e7b, steel: 0x929190, metal: 0xbab9b6, chalk: 0xe4e3dc, milk: 0xe9e4d6,
  yellow: 0xd8a512, red: 0xb3211b, thread: 0xb7a98f,
};

export const surfaces = new Surfaces({
  dash: { rows: 2, leather: HEX.soot, thread: HEX.thread },
  door: { rows: 2, leather: HEX.charcoal, thread: HEX.thread },
  seat: { rows: 1, leather: HEX.sand, thread: HEX.weave },
  wheel: { rows: 1, leather: HEX.charcoal, thread: HEX.thread },
}, { ...FINISH, matte: [0.96, 0, 1] }); // matte is the top of the dashboard: any shine there would dazzle the driver

/** Shapes of a finish and a colour from the list above. */
export const made = (finish, colour, ...shapes) => surfaces.of(finish, HEX[colour] ?? colour, ...shapes);
