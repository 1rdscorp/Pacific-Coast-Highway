/**
 * Which models a word after `npm run models --` means: the one that is called exactly that, or else all whose names contain it. So "traffic" makes all vehicles of the traffic, "traffic-suv" does not
 * make the large SUV as well, and "sedan" makes only the car that the player drives.
 */
export function chosen(ids, word) {
  return ids.includes(word) ? [word] : ids.filter((id) => id.includes(word));
}
