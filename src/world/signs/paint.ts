/** Drawing helpers for the sign faces made in code. Units are inches from the top-left corner. */
export const COLOURS = { white: '#ffffff', black: '#000000', green: '#006747', brown: '#562411' };

type G = CanvasRenderingContext2D;
const CAP = 0.7; // Overpass capitals are 0.70 of the font size

function font(g: G, cap: number): void {
  g.font = `700 ${cap / CAP}px Overpass, "Arial Narrow", Arial, sans-serif`;
}

/** Text whose CAPITALS are `cap` inches tall, sitting on `baseline`, squeezed if wider than `max`. */
export function text(g: G, value: string, x: number, baseline: number, cap: number, max = Infinity, align: CanvasTextAlign = 'center'): void {
  font(g, cap);
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  const w = g.measureText(value).width;
  g.save();
  g.translate(x, baseline);
  if (w > max) g.scale(max / w, 1);
  g.fillText(value, 0, 0);
  g.restore();
}

export function textWidth(g: G, value: string, cap: number): number {
  font(g, cap);
  return g.measureText(value).width;
}

/** Border line set in from the edge, as on every highway sign. */
export function border(g: G, w: number, h: number, inset: number, line: number, radius: number, colour: string): void {
  g.strokeStyle = colour;
  g.lineWidth = line;
  g.beginPath();
  g.roundRect(inset + line / 2, inset + line / 2, w - 2 * inset - line, h - 2 * inset - line, radius);
  g.stroke();
}
