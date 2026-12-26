"""Makes a seamless picture from the good parts of a scan, for scans in which something stands out that would come again with every repeat.

Square pieces of the scan are laid side by side, each a little over its neighbors, and cut along the line where they differ least ("image quilting" after
A. Efros and W. Freeman, 2001). Colors, bumps and heights are cut along the same lines.
"""
import numpy as np


def least_cut(cost):
    """Marks the cheapest way from the top of a strip to its bottom: 0 left of it, 1 right of it, with a soft step of a few pixels."""
    rows, columns = cost.shape
    total = cost.copy()
    for r in range(1, rows):
        before = np.pad(total[r - 1], 1, constant_values=np.inf)
        total[r] += np.minimum(np.minimum(before[:-2], before[1:-1]), before[2:])
    way = np.zeros(rows, int)
    way[-1] = np.argmin(total[-1])
    for r in range(rows - 2, -1, -1):
        c = way[r + 1]
        low = max(0, c - 1)
        way[r] = low + np.argmin(total[r, low:c + 2])
    return np.clip((np.arange(columns)[None] - way[:, None]) / 2 + 0.5, 0, 1)


def quilt(scan, free, size, pieces=6, overlap=44, tries=70, seed=5):
    """`scan`: rows x columns x channels, the first three are compared. `free` is False where nothing may be taken from. Returns size x size x channels that repeat."""
    dice = np.random.default_rng(seed)
    step = size // pieces
    assert step * pieces == size
    block = step + overlap
    # where a whole piece fits without touching anything that is not free
    bad = np.pad(np.cumsum(np.cumsum(~free, 0), 1), ((1, 0), (1, 0)))
    taken = bad[block:, block:] - bad[:-block, block:] - bad[block:, :-block] + bad[:-block, :-block]
    corners = np.argwhere(taken == 0)
    if len(corners) < 100:
        raise ValueError("there is hardly any place in this scan that a piece can be taken from")
    out = np.zeros((size, size, scan.shape[2]), np.float32)
    done = np.zeros((size, size), bool)
    for i in range(pieces):
        for j in range(pieces):
            rows = np.arange(i * step, i * step + block) % size
            columns = np.arange(j * step, j * step + block) % size
            here = np.ix_(rows, columns)
            there, known = out[here], done[here]
            best, least = None, np.inf
            for r, c in corners[dice.integers(len(corners), size=tries)]:
                piece = scan[r:r + block, c:c + block]
                error = (((piece[..., :3] - there[..., :3]) ** 2).sum(-1) * known).sum()
                if error < least:
                    best, least = piece, error
            cost = ((best[..., :3] - there[..., :3]) ** 2).sum(-1)
            keep = np.ones((block, block))  # share of the new piece
            if known[block // 2, :overlap].all():
                keep = np.minimum(keep, pad(least_cut(cost[:, :overlap]), block))
            if known[:overlap, block // 2].all():
                keep = np.minimum(keep, pad(least_cut(cost[:overlap].T), block).T)
            if known[block // 2, -overlap:].all():
                keep = np.minimum(keep, pad(least_cut(cost[:, ::-1][:, :overlap]), block)[:, ::-1])
            if known[-overlap:, block // 2].all():
                keep = np.minimum(keep, pad(least_cut(cost[::-1][:overlap].T), block).T[::-1])
            keep = np.where(known, keep, 1)[..., None]
            out[here] = there * (1 - keep) + best * keep
            done[here] = True
    return out


def pad(cut, width):
    """The cut runs through the first columns of a piece. Right of them everything is kept."""
    return np.concatenate([cut, np.ones((cut.shape[0], width - cut.shape[1]))], 1)
