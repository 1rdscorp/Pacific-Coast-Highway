"""Flowers and fat leaves for which there is no scan: drawn here, much larger than they are saved. Positions are metres from the middle of the lower edge of a picture, y up;
colours are linear light."""
import numpy as np
from PIL import Image, ImageDraw

from leaves import linear, srgb


class Pen:
    """Draws `metres` of width on a transparent picture `px` pixels wide."""

    def __init__(self, px, metres, tall=None):
        self.scale = px / metres
        self.metres = metres
        self.tall = tall or metres
        self.image = Image.new("RGBA", (px, round(self.tall * self.scale)), (0, 0, 0, 0))
        self.draw = ImageDraw.Draw(self.image)

    def at(self, x, y):
        """Metres from the middle of the lower edge, y up, in pixels."""
        return (x + self.metres / 2) * self.scale, (self.tall - y) * self.scale

    @staticmethod
    def ink(rgb):
        return tuple(int(round(v * 255)) for v in srgb(np.array(rgb, np.float32))) + (255,)

    def shape(self, points, rgb):
        self.draw.polygon([self.at(*p) for p in points], fill=self.ink(rgb))

    def egg(self, x, y, length, width, angle, rgb):
        """An ellipse with its middle at (x, y), `length` metres long in the direction `angle`."""
        t = np.linspace(0, 2 * np.pi, 14, endpoint=False)
        a, b = np.cos(t) * length / 2, np.sin(t) * width / 2
        c, s = np.cos(angle), np.sin(angle)
        self.shape(list(zip(x + a * c - b * s, y + a * s + b * c)), rgb)

    def stem(self, points, width, rgb):
        """A line through the points, `width` metres wide or [at the foot, at the tip]."""
        w0, w1 = (width, width) if np.isscalar(width) else width
        n = len(points)
        for k in range(n - 1):
            w = max(1, round((w0 + (w1 - w0) * k / max(1, n - 2)) * self.scale))
            self.draw.line([self.at(*points[k]), self.at(*points[k + 1])], fill=self.ink(rgb), width=w)

    def piece(self):
        a = np.asarray(self.image).astype(np.float32) / 255
        return np.dstack([linear(a[..., :3]) * a[..., 3:], a[..., 3]])


def vary(rnd, rgb, light=0.25, hue=0.06):
    return np.clip(np.array(rgb) * (1 + (rnd.random() - 0.5) * 2 * light) * (1 + (rnd.random(3) - 0.5) * 2 * hue), 0, 1)


def curve(x0, y0, x1, y1, bend, steps=8):
    """Points from one place to another, with the middle pushed sideways by `bend` metres."""
    t = np.linspace(0, 1, steps)
    length = np.hypot(x1 - x0, y1 - y0) or 1
    nx, ny = -(y1 - y0) / length, (x1 - x0) / length
    push = 4 * t * (1 - t) * bend
    return list(zip(x0 + (x1 - x0) * t + nx * push, y0 + (y1 - y0) * t + ny * push))


def daisy(pen, rnd, x, y, radius, petals, colour, heart, tilt=1.0, turn=0.0, heart_size=0.36):
    """An open flower. `tilt` 1 is seen from above, 0.3 nearly from the side."""
    for k in range(petals):
        a = turn + 2 * np.pi * (k + 0.3 * rnd.random()) / petals
        mid = 0.62 * radius
        px, py = np.cos(a) * mid, np.sin(a) * mid * tilt
        long = radius * 0.82 * np.hypot(np.cos(a), np.sin(a) * tilt)
        pen.egg(x + px, y + py, max(long, radius * 0.3), radius * min(0.62, 4.2 / petals) * 0.8, np.arctan2(np.sin(a) * tilt, np.cos(a)), vary(rnd, colour, 0.2 + 0.1 * (py < 0)))
    pen.egg(x, y, radius * 2 * heart_size, radius * 2 * heart_size * max(0.45, tilt), 0, vary(rnd, heart, 0.1))


def flat_head(rnd, colour=(0.86, 0.6, 0.02), buds=0.25, wide=0.062, heart=(0.75, 0.36, 0.01), under=(0.13, 0.15, 0.08)):
    """The head of a lizard tail: two or three dozen little yellow daisies side by side, on gray green stalks."""
    tall = wide * 0.62
    pen = Pen(260, wide * 1.15, tall * 1.2)
    middle = tall * 0.78
    for _ in range(16):
        x = (rnd.random() - 0.5) * wide * 0.8
        pen.stem(curve(0, 0, x, middle - 0.006, (rnd.random() - 0.5) * 0.01), 0.0016, vary(rnd, under))
        pen.egg(x, middle - 0.004, 0.009, 0.007, 1.57, vary(rnd, under, 0.3))
    spots = []
    for k in range(34):
        a, r = k * 2.39996, np.sqrt((k + 0.5) / 34) * wide / 2
        spots.append((np.cos(a) * r * (0.9 + 0.2 * rnd.random()), np.sin(a) * r * 0.3 * (0.9 + 0.2 * rnd.random())))
    for x, y in sorted(spots, key=lambda p: -p[1]):
        if rnd.random() < buds:
            pen.egg(x, middle + y, 0.0075, 0.0075, 0, vary(rnd, (0.36, 0.38, 0.12), 0.3))
        else:
            daisy(pen, rnd, x, middle + y, 0.0066, 7, vary(rnd, colour, 0.12), heart, tilt=0.7, turn=rnd.random() * 6, heart_size=0.42)
    return pen.piece()


def spike(rnd, tall=0.2, wide=0.05, colour=(0.86, 0.66, 0.16), tip=(0.42, 0.45, 0.16), stem=(0.12, 0.15, 0.07)):
    """The upright spike of a bush lupine: rings of pea flowers that get smaller towards the tip."""
    pen = Pen(200, wide * 1.2, tall * 1.04)
    pen.stem([(0, 0), (0, tall * 0.97)], [0.004, 0.0015], stem)
    rings = 15
    for k in range(rings):
        t = k / (rings - 1)
        y = tall * (0.16 + 0.82 * t)
        size = (0.014 * (1 - t) + 0.004) * (0.55 if t < 0.08 else 1)
        reach = wide * 0.42 * (1 - 0.82 * t ** 1.4)
        for q in range(7):
            u = (q + 0.5 + (rnd.random() - 0.5) * 0.5) / 7 * 2 - 1
            mix = np.clip((t - 0.72) / 0.28, 0, 1)
            rgb = np.array(colour) * (1 - mix) + np.array(tip) * mix
            pen.egg(u * reach, y - abs(u) * 0.004 + (rnd.random() - 0.5) * 0.004, size * 1.25, size * 0.8, 0.5 * u + 1.2 * np.sign(u) * abs(u) + rnd.random() * 0.4, vary(rnd, rgb * (0.72 + 0.4 * (1 - abs(u))), 0.16))
    return pen.piece()


def trumpet(rnd, colour=(0.82, 0.32, 0.05), size=0.03):
    """A sticky monkeyflower: a tube that opens into five lobes, seen a little from the side."""
    pen = Pen(150, size * 1.3)
    c, s = size * 0.72, size * 0.65
    pen.shape([(-size * 0.55, size * 0.15), (-size * 0.45, size * 0.05), (s * 0.3, c - size * 0.12), (-s * 0.25, c + size * 0.08)], vary(rnd, np.array(colour) * 0.62))
    for k in range(5):
        a = 2 * np.pi * k / 5 + 0.3
        pen.egg(np.cos(a) * size * 0.27, c + np.sin(a) * size * 0.24, size * 0.44, size * 0.36, a, vary(rnd, colour, 0.18))
    pen.egg(0, c, size * 0.16, size * 0.12, 0, np.array(colour) * 0.35)
    return pen.piece()


def finger(pen, rnd, x, y, length, angle, base, tip, width=0.011, bend=0.012):
    """A leaf of ice plant: three-sided, as thick as a finger, light on one edge, with a blunt point that is often red."""
    points = curve(x, y, x + np.cos(angle) * length, y + np.sin(angle) * length, (rnd.random() - 0.5) * 2 * bend, 7)
    n = len(points)
    outline = []
    for side in (1, -1):
        for k in (range(n) if side == 1 else range(n - 1, -1, -1)):
            t = k / (n - 1)
            a, b = points[max(0, k - 1)], points[min(n - 1, k + 1)]
            d = np.hypot(b[0] - a[0], b[1] - a[1])
            w = width / 2 * (0.75 + 0.5 * t) * np.sqrt(max(0.0, 1 - max(0, t - 0.55) ** 2 / 0.21))
            outline.append((points[k][0] - (b[1] - a[1]) / d * w * side, points[k][1] + (b[0] - a[0]) / d * w * side))
    light = 0.75 + 0.5 * rnd.random()
    pen.shape(outline, np.array(base) * light * 0.8)
    # the lit side
    half = outline[:n] if np.cos(angle) < 0 else outline[n:]
    pen.shape(list(half) + (points[::-1] if np.cos(angle) < 0 else points), np.array(base) * light * 1.2)
    red = np.array(tip) * light
    far = points[-3:]
    pen.stem(far, [width * 0.55, width * 0.35], red if rnd.random() < 0.75 else np.array(base) * light * 1.35)


def poppy(rnd, size=0.05, colour=(0.93, 0.34, 0.01)):
    pen = Pen(140, size * 1.2)
    y = size * 0.5
    for a, w in ((0.0, 1.0), (3.14, 1.0), (1.57, 0.9)):
        pen.egg(np.cos(a) * size * 0.2, y + size * 0.16 + np.sin(a) * size * 0.06, size * 0.62, size * 0.56 * w, 1.57 + (rnd.random() - 0.5) * 0.4, vary(rnd, colour, 0.16))
    pen.egg(0, y + size * 0.02, size * 0.5, size * 0.42, 0, vary(rnd, np.array(colour) * (0.8, 0.62, 0.6)))
    pen.shape([(-size * 0.07, y - size * 0.2), (size * 0.07, y - size * 0.2), (size * 0.025, 0), (-size * 0.025, 0)], (0.16, 0.2, 0.09))
    return pen.piece()


def brush(rnd, size=0.06, colour=(0.72, 0.035, 0.02)):
    """The scarlet tip of a paintbrush: narrow leaves that are red at the end."""
    pen = Pen(120, size * 0.75, size * 1.1)
    for k in range(38):
        t = rnd.random()
        a = 1.57 + (rnd.random() - 0.5) * 1.5 * (1.1 - 0.6 * t)
        y = size * (0.1 + 0.62 * t)
        l = size * 0.32
        x = (rnd.random() - 0.5) * size * 0.18
        pen.stem([(x, y), (x + np.cos(a) * l * 0.5, y + np.sin(a) * l * 0.5)], 0.0028, vary(rnd, (0.12, 0.13, 0.05)))
        pen.stem([(x + np.cos(a) * l * 0.4, y + np.sin(a) * l * 0.4), (x + np.cos(a) * l, y + np.sin(a) * l)], 0.0036, vary(rnd, colour, 0.35))
    return pen.piece()


def plume(pen, rnd, stalk, colour, dim=1.0):
    """A tattered plume of last fall around the upper part of its stalk: tufts of fine strands that point up and outwards and hang over at their ends. It is dark inside, below and on one side, and
    light at the tips above: seen from the road, all that is left of the strands is this light and shade."""
    n = len(stalk) - 1
    shaded = np.sign(rnd.random() - 0.5)
    tufts = 34
    for k in range(tufts):
        t = (k + rnd.random()) / tufts  # from its lower end to its tip
        x, y = stalk[int((1 - t) * n)] if k % 2 else stalk[int(t * n)]
        t = 1 - t if k % 2 else t
        side = np.sign(rnd.random() - 0.5)
        tone = dim * (0.5 + 0.5 * t) * (0.72 if side == shaded else 1.05) * (0.8 + 0.4 * rnd.random())
        long = 0.29 * (0.12 + t) ** 0.4 * (1.06 - t) ** 0.65 * (0.75 + 0.4 * rnd.random())  # widest below its middle, and narrow at the tip
        for q in range(17):
            a = long * (0.55 + 0.6 * rnd.random())
            out, up = side * a * (0.25 + 0.3 * rnd.random()), a * (0.95 - 0.7 * rnd.random() ** 2)
            x0, y0 = x + (rnd.random() - 0.5) * 0.012, y + (rnd.random() - 0.5) * 0.04
            points = curve(x0, y0, x0 + out, y0 + up, side * 0.13 * a, 5)
            pen.stem(points[:3], 0.0045, vary(rnd, np.array(colour) * tone * 0.62, 0.12, 0.03))
            pen.stem(points[2:], [0.004, 0.003], vary(rnd, np.array(colour) * tone * 1.1, 0.12, 0.03))


def fountain(rnd, tall=2.6, wide=2.6, leaf=(0.12, 0.145, 0.065), feather=(0.41, 0.335, 0.23), stem=(0.25, 0.2, 0.115), px=1500):
    """Pampas grass: hundreds of narrow leaves that arch over to all sides, and the plumes above them, which begin where the leaves end. Their stalks are drawn as thick as with the leaves
    around them."""
    pen = Pen(px, wide, tall)
    count = 8
    for k in range(count):  # plumes stand behind most of the leaves, and in the shade of one another
        x = (rnd.random() - 0.5) * 0.34
        tip = x * 3 + (rnd.random() - 0.5) * 0.4
        top = tall * (0.62 + 0.31 * rnd.random())
        stalk = curve(x, 0.2, tip, top, (rnd.random() - 0.5) * 0.3, 60)
        dim = 0.72 + 0.28 * k / (count - 1)
        pen.stem(stalk, [0.04, 0.012], vary(rnd, np.array(stem) * dim))
        plume(pen, rnd, stalk[25:], feather, dim)
    for k in range(560):
        depth = k / 560
        x = (rnd.random() - 0.5) * 0.34
        way = np.sign(rnd.random() - 0.5) * rnd.random() ** 0.7
        reach = way * (0.35 + 0.9 * rnd.random())
        top = 1.25 * (0.55 + 0.45 * rnd.random()) * (1 - 0.35 * abs(way))
        t = np.linspace(0, 1, 12)
        points = list(zip(x + reach * t ** 1.5, 0.02 + top * np.sin(np.pi * np.minimum(1, t * (0.55 + 0.35 * abs(way))))))
        dead = rnd.random() < 0.22
        pen.stem(points, [0.011, 0.004], vary(rnd, (0.34, 0.27, 0.15) if dead else leaf, 0.2) * (0.35 + 0.75 * depth))
    return pen.piece()


def yellow_haze(rnd, tall=0.9, wide=0.6, colour=(0.85, 0.66, 0.03), stem=(0.14, 0.18, 0.06), px=700):
    """Wild mustard: thin stalks that branch again and again, with a small tuft of yellow at every tip."""
    pen = Pen(px, wide, tall)
    tips = []

    def grow(x, y, a, length, thick, depth):
        x1, y1 = x + np.cos(a) * length, y + np.sin(a) * length
        pen.stem(curve(x, y, x1, y1, (rnd.random() - 0.5) * length * 0.15, 5), [thick, thick * 0.7], vary(rnd, stem))
        if depth == 0 or y1 > tall * 0.93:
            tips.append((x1, y1))
            return
        for _ in range(2 + (rnd.random() < 0.5)):
            grow(x1, y1, np.clip(a + (rnd.random() - 0.5) * 1.3, 0.75, 2.4), length * (0.55 + 0.3 * rnd.random()), thick * 0.7, depth - 1)
        if depth > 1:
            grow(x + (x1 - x) * 0.55, y + (y1 - y) * 0.55, np.clip(a + (rnd.random() - 0.5) * 1.8, 0.6, 2.5), length * 0.5, thick * 0.6, depth - 2)

    for k in range(5):
        x = (rnd.random() - 0.5) * wide * 0.35
        grow(x, 0, 1.57 + (rnd.random() - 0.5) * 0.5, tall * (0.3 + 0.12 * rnd.random()), 0.0055, 3)
    for x, y in tips:
        for _ in range(7):
            pen.egg(x + (rnd.random() - 0.5) * 0.03, y + (rnd.random() - 0.35) * 0.028, 0.0105, 0.0085, rnd.random() * 3, vary(rnd, colour, 0.22))
    return pen.piece()
