"""The water's edge, rocks in the sea included: how far every place is from it, and which places lie open to the swell."""
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, label

SWELL_FROM = 292            # compass direction that the swell comes from, degrees; the opposite of SWELL.towards in src/world/ocean/seaSettings.ts
SPREAD = 18                 # how far single waves stray from it, degrees
SHELTER = 2400              # land this far up the swell still gives shelter, metres
POND = 40000                # water of fewer square metres than this has no way out to the sea
NOWHERE = 1e5               # distance to a shore that does not exist, metres


def distances(ground):
    """Signed metres to the water line for every sample of a lattice of heights, positive over water."""
    lab, _ = label(ground.data < 0)
    big = np.bincount(lab.ravel()) * ground.step ** 2 > POND
    big[0] = False
    water = big[lab]
    del lab
    if water.all() or not water.any():
        return type(ground)(np.full(water.shape, NOWHERE if water.all() else -NOWHERE, np.float32), ground.x0, ground.z0, ground.step)
    out = (distance_transform_edt(water) - 0.5) * ground.step
    out = np.where(water, out, -(distance_transform_edt(~water) - 0.5) * ground.step).astype(np.float32)
    return type(ground)(out, ground.x0, ground.z0, ground.step)


def openness(land, step):
    """Share of the swell that reaches each cell past the land around it, 0 to 1. `land` is a grid of true and false, north up."""
    turns = np.linspace(-2, 2, 33)
    weights = np.exp(-0.5 * turns ** 2)
    out = np.zeros(land.shape, np.float32)
    h, w = land.shape
    for turn, weight in zip(turns, weights):
        a = np.radians(SWELL_FROM + turn * SPREAD)
        blocked = land.copy()
        reach = step                                    # what stands within `reach` up the swell; doubled every time
        while reach < SHELTER:
            dx, dz = int(round(np.sin(a) * reach / step)), int(round(-np.cos(a) * reach / step))
            if abs(dx) >= w or abs(dz) >= h:
                break
            blocked[max(-dz, 0):h - max(dz, 0), max(-dx, 0):w - max(dx, 0)] |= \
                blocked[max(dz, 0):h - max(-dz, 0), max(dx, 0):w - max(-dx, 0)].copy()
            reach *= 2
        out += weight * ~blocked
    return gaussian_filter(out / weights.sum(), 1.2)
