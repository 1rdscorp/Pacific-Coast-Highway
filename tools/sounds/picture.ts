/** Draws what has been recorded: a spectrogram of the whole, under it the loudness of the whole and of every voice, and at the bottom how fast the vehicle and its engine went. */
import { transform } from '../../src/sound/fourier';
import { course } from './levels';
import type { Heard } from './listen';

const [WIDTH, LEFT, RIGHT] = [1500, 46, 90];
/** Heights of the three parts. */
const [TALL, LOUD, SPEED] = [420, 330, 90];
/** The spectrogram: hertz from the bottom to the top, how many dB are shown, and samples that one column looks at. */
const [LOW, HIGH, RANGE, LOOK] = [30, 16000, 60, 8192];
/** The scale of the loudness, LUFS. */
const [QUIET, FULL] = [-70, -5];
const COLOURS = ['#c62828', '#1565c0', '#2e7d32', '#ef6c00', '#6a1b9a', '#00838f', '#ad1457', '#5d4037', '#9e9d24', '#283593', '#00695c', '#ff8f00', '#4527a0', '#558b2f'];

export function picture({ rate, whole, voices, log }: Heard): string {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = TALL + LOUD + SPEED + 24;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = 'white';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.font = '11px sans-serif';
  const wide = WIDTH - LEFT - RIGHT;
  const seconds = whole[0]!.length / rate;
  const mono = whole[0]!.map((v, i) => (v + whole[1]![i]!) / 2);
  pen.putImageData(spectrogram(mono, rate, wide), LEFT, 0);
  const line = (points: number[], y: (v: number) => number, colour: string, thick = 1): void => {
    pen.strokeStyle = colour;
    pen.lineWidth = thick;
    pen.beginPath();
    points.forEach((v, i) => pen.lineTo(LEFT + (i / (points.length - 1)) * wide, y(v)));
    pen.stroke();
  };
  pen.fillStyle = 'black';
  for (const hertz of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) pen.fillText(String(hertz), 4, TALL * (1 - Math.log(hertz / LOW) / Math.log(HIGH / LOW)) + 4);

  const loud = (lufs: number): number => TALL + 8 + (LOUD - 16) * (1 - (Math.max(QUIET, lufs) - QUIET) / (FULL - QUIET));
  for (let l = QUIET; l <= FULL; l += 5) {
    pen.fillText(String(l), 8, loud(l) + 4);
    line([l, l], loud, '#dddddd');
  }
  let row = 0;
  const curve = (name: string, channels: Float32Array[], colour: string, thick: number): void => {
    line(course(channels, rate), loud, colour, thick);
    pen.fillStyle = colour;
    pen.fillText(name, WIDTH - RIGHT + 8, TALL + 20 + 15 * row++);
  };
  curve('everything', whole, 'black', 2);
  Object.entries(voices).forEach(([name, channels], k) => curve(name, channels, COLOURS[k % COLOURS.length]!, 1.3));

  const base = TALL + LOUD + SPEED;
  const most = Math.max(...log.map(({ rpm }) => rpm), 1);
  line(log.map(({ mph }) => mph), (v) => base - (v / 80) * SPEED, '#1565c0', 1.5);
  line(log.map(({ rpm }) => rpm), (v) => base - (v / most) * SPEED * 0.95, '#c62828', 1.5);
  pen.fillStyle = '#1565c0';
  pen.fillText('mph, up to 80', WIDTH - RIGHT + 8, base - 50);
  pen.fillStyle = '#c62828';
  pen.fillText(`rpm, to ${most.toFixed(0)}`, WIDTH - RIGHT + 8, base - 32);
  pen.fillStyle = 'black';
  for (let t = 0; t <= seconds; t += seconds > 40 ? 5 : 2) pen.fillText(String(t), LEFT + (t / seconds) * wide - 4, base + 14);
  return canvas.toDataURL('image/png');
}

function spectrogram(x: Float32Array, rate: number, wide: number): ImageData {
  const image = new ImageData(wide, TALL);
  const [re, im] = [new Float64Array(LOOK), new Float64Array(LOOK)];
  const levels = new Float64Array(wide * TALL);
  for (let k = 0; k < wide; k++) {
    const from = Math.round((k / wide) * (x.length - LOOK));
    for (let i = 0; i < LOOK; i++) re[i] = x[from + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / LOOK));
    im.fill(0);
    transform(re, im);
    for (let y = 0; y < TALL; y++) {
      const edge = (row: number): number => (LOW * (HIGH / LOW) ** (row / TALL) * LOOK) / rate;
      const [a, b] = [Math.floor(edge(y)), Math.max(Math.floor(edge(y)) + 1, Math.floor(edge(y + 1)))];
      let sum = 0;
      for (let i = a; i < b; i++) sum += re[i]! ** 2 + im[i]! ** 2;
      levels[(TALL - 1 - y) * wide + k] = 10 * Math.log10(sum + 1e-12);
    }
  }
  let most = -Infinity;
  for (const l of levels) most = Math.max(most, l);
  levels.forEach((l, i) => {
    const v = Math.max(0, (l - most) / RANGE + 1) * 3;
    image.data.set([Math.min(1, v) * 255, Math.min(1, Math.max(0, v - 1)) * 255, Math.min(1, Math.max(0, v - 2)) * 255, 255], i * 4);
  });
  return image;
}
