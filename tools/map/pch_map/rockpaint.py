"""Colour of the rocks in the sea: where the photo shows water, foam or shade on them, the nearest bare rock is painted over it."""
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter

from .searocks import ROCK, SAND

PLAIN = np.array([112, 101, 86], np.float32)        # for rocks of which the photo shows nothing but foam
FOAM_BELOW = 4.0                                    # metres above the sea: white that lies higher is what birds leave
NEAR = 30                                           # metres that a colour is carried


def _strange(rgb, height):
    """How unlike dry rock a colour is, 0 to 1: water and shade are blue or green, foam is white."""
    r, g, b = (rgb[..., k] for k in range(3))
    cold = np.clip((np.maximum(g * 0.97, b * 0.95) - r) / (0.06 * r + 3) + 0.5, 0, 1)
    dark = np.clip((42 - rgb.mean(-1)) / 16, 0, 1)
    foam = np.clip((rgb.min(-1) - 165) / 40, 0, 1) * np.clip((FOAM_BELOW + 1 - height) / 2, 0, 1)
    return np.maximum(np.maximum(cold, dark), foam)


class RockPaint:
    def __init__(self, rocks, photo):
        """`photo(x, z)` returns the colours of the photo at these places."""
        self.rocks = rocks
        self.colours = {}
        for x0, z0, h, kind in rocks.patches:
            r, c = np.nonzero(kind)
            seen = np.zeros((*h.shape, 3), np.float32)
            seen[r, c] = photo(x0 + c, z0 + r)
            good = (kind == ROCK) & (_strange(seen, h) < 0.25)
            colour = np.broadcast_to(PLAIN, seen.shape)
            if good.sum() > 5:
                away, at = distance_transform_edt(~good, return_indices=True)
                t = np.clip(away / NEAR, 0, 1)[..., None]
                near = gaussian_filter(seen[at[0], at[1]], (1.5, 1.5, 0))
                colour = near * (1 - t) + near[good].mean(0) * t
            self.colours[x0, z0] = colour.astype(np.float32)

    def __call__(self, rgb, x, z):
        out = rgb
        for x0, z0, h, kind in self.rocks.touching(x.min(), z.min(), x.max(), z.max()):
            c, r = np.round(x - x0).astype(int), np.round(z - z0).astype(int)
            hit = (c >= 0) & (r >= 0) & (c < h.shape[1]) & (r < h.shape[0])
            hit[hit] = (kind[r[hit], c[hit]] > 0) & (kind[r[hit], c[hit]] != SAND)
            if not hit.any():
                continue
            r, c, before = r[hit], c[hit], rgb[hit]
            t = _strange(before, h[r, c])[:, None]
            out = out.copy() if out is rgb else out
            out[hit] = before * (1 - t) + self.colours[x0, z0][r, c] * t
        return out
