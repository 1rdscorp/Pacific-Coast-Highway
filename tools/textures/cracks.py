#!/usr/bin/env python3
"""Draws cracks in old asphalt, for the road: public/textures/cracks.webp.

    python tools/textures/cracks.py            (needs numpy and pillow)

The picture has PANELS panels side by side. Each shows one lane from the center line (left) to the edge of the asphalt (right), 4.4 m wide and 16 m long. Every
crack ends inside its panel, so the game can put any panel next to any other, turned either way. Red is tar that seals a crack, green is an open crack. The first
panels are nearly whole, the last ones badly worn: the game picks them by the age of a stretch. Half the brightness marks the edge of a line, and the picture is
a little blurred on purpose: so the game can draw sharp edges at any distance.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[2] / "public" / "textures" / "cracks.webp"
PANELS = 8
WIDE, LONG = 4.4, 16.0  # meters
PIXELS = (256, 1024)  # of one panel
FINER = 4  # drawn this many times larger, then reduced
# Middle of each wheel track, meters from the center line: map/puddles.ts has the same numbers.
TRACKS = (0.93, 2.57)
STEP = 0.05  # meters from one corner of a crack to the next


class Panel:
    def __init__(self, seed):
        self.dice = np.random.default_rng(seed)
        size = (PIXELS[0] * FINER, PIXELS[1] * FINER)
        self.layers = [Image.new("L", size), Image.new("L", size)]
        self.pens = [ImageDraw.Draw(layer) for layer in self.layers]
        self.scale = np.array([size[0] / WIDE, size[1] / LONG])

    def walk(self, start, heading, length, wander=0.5, jagged=0.35, home=0.6):
        """A crack as a chain of points. `heading` 0 runs along the road, 90 across it. It drifts, and comes back to its heading with `home` per meter."""
        dice = self.dice
        points, drift = [np.array(start, float)], 0.0
        for _ in range(int(length / STEP)):
            drift += dice.normal(0, wander) * np.sqrt(STEP) - home * drift * STEP
            angle = np.radians(heading) + drift + dice.normal(0, jagged)
            points.append(points[-1] + STEP * np.array([np.sin(angle), np.cos(angle)]))
        inside = lambda p: 0.1 < p[0] < WIDE - 0.12 and 0.25 < p[1] < LONG - 0.25
        kept = []
        for p in points:
            if not inside(p):
                break
            kept.append(p)
        return np.array(kept)

    def draw(self, layer, points, width, ends=0.5):
        """A line of changing width, meters, that runs out to a point over `ends` meters."""
        n = len(points)
        if n < 4:
            return
        swell = np.interp(np.arange(n), np.arange(0, n + 5, 5), self.dice.uniform(0.6, 1.45, len(np.arange(0, n + 5, 5))))
        taper = np.minimum(1, np.minimum(np.arange(n), np.arange(n)[::-1]) * STEP / ends + 0.25)
        radius = np.maximum(0.5 * width * swell * taper * self.scale[0], 0.8)
        at = points * self.scale
        pen = self.pens[layer]
        for k in range(n - 1):
            for t in np.linspace(0, 1, 6, endpoint=False):
                x, y = at[k] * (1 - t) + at[k + 1] * t
                r = radius[k] * (1 - t) + radius[k + 1] * t
                pen.ellipse([x - r, y - r * self.scale[1] / self.scale[0], x + r, y + r * self.scale[1] / self.scale[0]], fill=255)

    def sealed(self, start, heading, length, forks=1, width=0.058, **how):
        """A crack filled with tar. It wanders, forks, and goes on for a while where nobody has sealed it."""
        line = self.walk(start, heading, length, **how)
        self.draw(0, line, width)
        for _ in range(forks):
            if len(line) < 20:
                return line
            k = self.dice.integers(len(line) // 5, 4 * len(line) // 5)
            turn = heading + self.dice.choice([-1, 1]) * self.dice.uniform(25, 60)
            self.draw(0, self.walk(line[k], turn, self.dice.uniform(0.15, 0.4) * length, **how), 0.8 * width)
        if len(line):
            self.open(line[-1], heading + self.dice.normal(0, 15), self.dice.uniform(0.5, 1.6))
        return line

    def open(self, start, heading, length, width=0.013, forks=1, **how):
        line = self.walk(start, heading, length, **{"wander": 0.8, "jagged": 0.55, **how})
        self.draw(1, line, width, 0.3)
        for _ in range(forks):
            if len(line) > 12:
                k = self.dice.integers(4, len(line) - 4)
                turn = heading + self.dice.choice([-1, 1]) * self.dice.uniform(30, 80)
                self.draw(1, self.walk(line[k], turn, self.dice.uniform(0.2, 0.45) * length, wander=0.8, jagged=0.55), 0.8 * width, 0.3)
        return line

    def net(self, across, along, wide, long, cell=0.17):
        """Crazed asphalt, as under wheels that were too heavy for it: cracks round pieces as large as a hand, finer at the rim."""
        dice = self.dice
        # one seed in every square of a grid, but not in its middle: two that lie close together would leave a blot between them
        columns, lines = int(1.3 * wide / cell) + 2, int(1.2 * long / cell)
        grid = np.stack(np.meshgrid(np.arange(columns), np.arange(lines)), -1).reshape(-1, 2) + dice.uniform(-0.36, 0.36, (columns * lines, 2))
        seeds = (grid - np.array([columns - 1, lines - 1]) / 2) * cell + np.array([across, along])
        x = (np.arange(PIXELS[0] * 2) + 0.5) * WIDE / PIXELS[0] / 2
        y = (np.arange(PIXELS[1] * 2) + 0.5) * LONG / PIXELS[1] / 2
        cols = np.where(np.abs(x - across) < wide)[0]
        rows = np.where(np.abs(y - along) < long)[0]
        gx, gy = np.meshgrid(x[cols], y[rows])
        wobble = [np.interp(gy + 1.7 * gx, np.arange(0, 60, 0.09), dice.normal(0, 0.012, len(np.arange(0, 60, 0.09)))) for _ in range(2)]
        gx, gy = gx + wobble[0], gy + wobble[1]
        first = np.full(gx.shape, np.inf)
        second = first.copy()
        for sx, sy in seeds:
            d = np.hypot(gx - sx, gy - sy)
            second = np.minimum(second, np.maximum(first, d))
            first = np.minimum(first, d)
        # an oval that has been eaten into from all sides
        eaten = np.interp(gy + 0.6 * gx, np.arange(0, 60, 0.45), dice.uniform(0.0, 0.8, len(np.arange(0, 60, 0.45))))
        within = ((gx - across) / (0.5 * wide)) ** 2 + ((gy - along) / (0.5 * long)) ** 2 + eaten
        broad = np.interp(np.sqrt(within), [0.5, 0.85, 1.0], [0.015, 0.01, 0.0])
        line = np.clip((broad - (second - first)) / 0.006 + 0.5, 0, 1) * (within < 1)
        patch = Image.fromarray((line * 255).astype(np.uint8)).resize((len(cols) * FINER // 2, len(rows) * FINER // 2), Image.BILINEAR)
        corner = (int(cols[0]) * FINER // 2, int(rows[0]) * FINER // 2)
        self.layers[1].paste(255, corner, patch)

    def picture(self):
        done = [layer.resize(PIXELS, Image.BOX).filter(ImageFilter.GaussianBlur(0.55)) for layer in self.layers]
        # thin lines would fade to nothing: they are made as strong as lines of a pixel's width
        done[1] = done[1].point(lambda v: min(255, int(v * 1.5)))
        return np.dstack([np.asarray(d) for d in done])


def panels():
    out = [Panel(100 + k) for k in range(PANELS)]
    a, b, c, d, e, f, g, h = out
    a.open((1.4, 5.0), 78, 1.7)
    a.open((3.3, 11.0), 8, 2.4)
    b.sealed((0.35, 7.4), 86, 3.6, forks=1)
    b.open((2.5, 12.5), 15, 1.8)
    c.sealed((2.0, 3.0), 4, 6.5, forks=2, wander=0.9, home=0.9)
    c.open((3.6, 9.0), 95, 1.5)
    d.sealed((3.9, 4.0), -84, 3.4, forks=1)
    d.sealed((1.2, 9.0), -6, 4.8, forks=1, wander=0.8)
    d.open((3.0, 11.0), 10, 2.2)
    e.net(TRACKS[1], 6.5, 0.85, 7.5)
    e.sealed((0.4, 12.0), 82, 3.5, forks=1)
    e.open((0.9, 3.0), 3, 2.8)
    f.sealed((3.55, 1.2), 2, 13.0, forks=3, wander=0.55, home=1.2)
    f.sealed((1.5, 5.0), 14, 3.2, forks=0, wander=1.0)
    f.open((3.95, 6.0), 0, 4.0)
    g.sealed((0.4, 4.4), 80, 3.4, forks=2)
    g.sealed((0.5, 11.6), 96, 3.5, forks=2)
    g.sealed((2.4, 5.0), 3, 6.0, forks=1, wander=0.9)
    g.net(TRACKS[0], 8.4, 0.6, 3.4)
    h.net(TRACKS[1], 9.0, 0.95, 10.0)
    h.net(TRACKS[0], 4.4, 0.7, 5.0, 0.14)
    h.sealed((3.6, 2.0), -2, 9.0, forks=2, wander=0.7)
    h.sealed((0.35, 13.2), 84, 3.4, forks=2)
    h.sealed((1.7, 6.6), 6, 4.0, forks=1, wander=1.0)
    return [p.picture() for p in out]


def main():
    sheet = np.concatenate(panels(), axis=1)
    picture = np.dstack([sheet, np.zeros(sheet.shape[:2], np.uint8)])
    Image.fromarray(picture).save(OUT, "WEBP", lossless=True, quality=100, method=6)
    print(f"cracks {picture.shape[1]} x {picture.shape[0]}, {OUT.stat().st_size // 1024} KB, mean of red and green {sheet.mean((0, 1)).round(2)}")


if __name__ == "__main__":
    main()
