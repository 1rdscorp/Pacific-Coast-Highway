"""Pictures of twigs and tufts: reading the photographs that photograph.mjs took of scanned plants, giving them the colours of plants of this coast, and putting them together.

All colours in here are linear light, multiplied by the mask, in arrays of height x width x 4.
"""
from pathlib import Path

import numpy as np
from PIL import Image

SHOTS = Path(__file__).resolve().parent / ".cache" / "shots"
LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)
# Average brightness of the leaves on a photograph, with the shade between them, compared with that of a single leaf.
BRIGHT = 0.85
# How much every pixel is pushed away from the average around it when a sheet is finished.
CRISP = 0.7


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def spread(field, reach):
    """Average over a square of 2 x reach + 1 pixels."""
    n = 2 * reach + 1
    p = np.pad(field, ((reach + 1, reach), (reach + 1, reach)), mode="edge").cumsum(0).cumsum(1)
    return (p[n:, n:] - p[:-n, n:] - p[n:, :-n] + p[:-n, :-n]) / (n * n)


def shot(name, leaf, wood=(0.13, 0.105, 0.08), shade=0.8, hues=0.4, gray=None, only=None):
    """One photograph. Leaves get the average colour `leaf` and twigs `wood`; `hues` is how much of their own variety in hue they keep, `shade` how much darker it is between them.

    Twigs are redder than leaves. Where leaves are brown, `gray` tells them apart: twigs are at least so gray (blue / red). `only` "petals" or "leaves" leaves out the rest."""
    colour = np.asarray(Image.open(SHOTS / f"{name}_col.png").convert("RGBA")).astype(np.float32) / 255
    sky = np.asarray(Image.open(SHOTS / f"{name}_sky.png").convert("L")).astype(np.float32) / 255
    mask = colour[..., 3] > 0.5
    mask &= spread(mask.astype(np.float32), 14) > 0.045  # no crumbs that hang in the air
    c = linear(colour[..., :3])
    light = c @ LUMA
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    flower = mask & ((r > 2.2 * g) | (b > 1.6 * g))
    flower = spread(flower.astype(np.float32), 1) > 0.3
    woody = smooth(1.1, 1.3, r / np.maximum(g, 1e-4)) if gray is None else smooth(gray - 0.08, gray + 0.08, b / np.maximum(r, 1e-4))
    woody = woody * (1 - flower)
    out = np.zeros_like(c)
    for share, goal in ((1 - woody, leaf), (woody, wood)):
        w = share * mask * (1 - flower)
        if w.sum() < 20:
            continue
        mean = (c * w[..., None]).sum((0, 1)) / w.sum()
        goal = np.array(goal, np.float32)
        pattern = (light / max(mean @ LUMA, 1e-4))[..., None]
        out += share[..., None] * (hues * c / np.maximum(mean, 1e-4) * goal + (1 - hues) * pattern * goal)
    out = np.where(flower[..., None], c, out)
    seen = np.clip(sky / max(np.percentile(sky[mask], 92), 1e-3), 0, 1.1)
    dark = (1 - shade + shade * seen ** 1.3) * mask * (1 - flower)
    # the light that is lost between the leaves is given back to all of them: the game takes more away with its own shadows
    out *= np.where(flower, 0.6 + 0.4 * seen, dark * (BRIGHT / max(dark.sum() / max((mask * (1 - flower)).sum(), 1), 1e-3)))[..., None]
    if only == "petals":
        mask &= flower
    if only == "leaves":
        mask &= ~flower
    return np.dstack([out * mask[..., None], mask.astype(np.float32)])


def scaled(piece, width):
    """The piece `width` pixels wide."""
    h, w = piece.shape[:2]
    size = (max(1, round(width)), max(1, round(h * width / w)))
    how = Image.BOX if width < w else Image.BICUBIC
    return np.dstack([np.asarray(Image.fromarray(piece[..., k]).resize(size, how)) for k in range(4)]).clip(0)


def turned(piece, degrees):
    if not degrees:
        return piece
    return np.dstack([np.asarray(Image.fromarray(piece[..., k]).rotate(degrees, Image.BILINEAR, expand=True)) for k in range(4)]).clip(0)


def rooted(piece):
    """Cuts off what hangs below the foot of a tuft, so that it stands on the ground and not on its lowest blade."""
    rows = piece[..., 3].sum(1)
    low = len(rows) * 2 // 3
    foot = np.nonzero(rows[low:] > 0.4 * rows[low:].max())[0]
    return piece[:low + foot[-1] + 1] if len(foot) else piece


class Sheet:
    """A picture to put pieces on, `metres` wide, painted `fine` times larger than it is saved. x runs to the right and y up from the middle of its lower edge."""

    def __init__(self, width, height, metres, tall=None, fine=2):
        self.size = (width, height)
        self.metres = metres
        self.tall = tall or metres * height / width
        self.fine = fine
        self.data = np.zeros((height * fine, width * fine, 4), np.float32)

    def put(self, piece, x, y, width, turn=0, flip=False, dim=1.0, anchor=1.0):
        """Lays a piece on top, `width` metres wide, with the middle of its lower edge at (x, y); `anchor` 0.5 takes its middle instead. `dim` darkens it."""
        H, W = self.data.shape[:2]
        across, up = W / self.metres, H / self.tall
        if flip:
            piece = piece[:, ::-1]
        p = scaled(turned(piece, turn), width * across)
        if abs(up / across - 1) > 0.01:
            size = (p.shape[1], max(1, round(p.shape[0] * up / across)))
            p = np.dstack([np.asarray(Image.fromarray(p[..., k]).resize(size, Image.BOX if up < across else Image.BICUBIC)) for k in range(4)]).clip(0)
        h, w = p.shape[:2]
        left = round((x + self.metres / 2) * across - w / 2)
        top = round(H - y * up - h * anchor)
        x0, y0, x1, y1 = max(left, 0), max(top, 0), min(left + w, W), min(top + h, H)
        if x1 <= x0 or y1 <= y0:
            return
        q = p[y0 - top:y1 - top, x0 - left:x1 - left]
        under = self.data[y0:y1, x0:x1]
        under *= 1 - np.minimum(q[..., 3:], 1)
        under[..., :3] += q[..., :3] * dim
        under[..., 3] += q[..., 3]

    def done(self):
        w, h = self.size
        f = self.fine
        d = self.data[:h * f, :w * f].reshape(h, f, w, f, 4).mean((1, 3))
        # leaves a few pixels long need crisp edges to be seen as leaves
        blurred = np.dstack([spread(d[..., k], 1) for k in range(3)])
        d[..., :3] = np.clip(d[..., :3] + CRISP * (d[..., :3] - blurred), 0.15 * d[..., :3], None)
        return d.clip(0, 1)


def pack(cells, width, height):
    """[(x, y, picture), ...] on one page."""
    page = np.zeros((height, width, 4), np.float32)
    for x, y, p in cells:
        page[y:y + p.shape[0], x:x + p.shape[1]] = p
    return page


def to_image(page):
    """Ordinary picture colours. Those of the leaves are spread into the clear parts later, when the whole plant is on the page as well (tools/models/parts/plants/picture.mjs)."""
    alpha = page[..., 3:]
    picture = (np.dstack([srgb(page[..., :3] / np.maximum(alpha, 1e-4)), alpha]) * 255).round().astype(np.uint8)
    picture[picture[..., 3] == 0] = 0
    return Image.fromarray(picture, "RGBA")
