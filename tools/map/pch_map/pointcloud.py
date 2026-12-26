"""Reads laser points from the public USGS point clouds (Entwine Point Tiles on Amazon S3, public domain).

An elevation model holds one height per square metre and is levelled wherever its makers saw water. The points it was
made from still have everything the laser hit: rocks in the sea, bridges, trees.
"""
import io
import json
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from .fetch import _get

WORKERS = 12
BATCH = 48                  # files worked on at a time, so that a long coast fits in memory
# kinds of points by the numbers of the LAS standard
NOISE = (7, 18)
WATER = 9


def _name(node):
    return "-".join(map(str, node))


class PointCloud:
    """One survey: an octree of small files, each with a share of the points of its cube."""

    def __init__(self, url, crs):
        from pyproj import Transformer
        self.folder = url.rsplit("/", 1)[0] + "/"
        info = json.loads(_get(url))
        self.corner, self.span = info["bounds"][:3], info["bounds"][3] - info["bounds"][0]
        self.to_map = Transformer.from_crs(int(info["srs"]["horizontal"]), crs, always_xy=True)
        self.counts = self._page((0, 0, 0, 0))

    def _page(self, node):
        return json.loads(_get(f"{self.folder}ept-hierarchy/{_name(node)}.json"))

    def _box(self, node):
        """The square a node covers, in map coordinates."""
        depth, i, j, _ = node
        size = self.span / 2 ** depth
        x, y = self.corner[0] + i * size, self.corner[1] + j * size
        e, n = self.to_map.transform([x, x + size, x, x + size], [y, y, y + size, y + size])
        return min(e), min(n), max(e), max(n)

    def _files(self, wanted, pool):
        """Files with points where `wanted(e0, n0, e1, n1)` says yes, found from the coarsest to the finest."""
        found, level = [], [(0, 0, 0, 0)]
        while level:
            level = [k for k in level if _name(k) in self.counts and wanted(*self._box(k))]
            for page in pool.map(self._page, [k for k in level if self.counts[_name(k)] == -1]):
                self.counts.update(page)
            found += [k for k in level if self.counts[_name(k)] > 0]
            level = [(d + 1, 2 * i + (q & 1), 2 * j + (q >> 1 & 1), 2 * k + (q >> 2 & 1)) for d, i, j, k in level for q in range(8)]
        return found

    def _points(self, node):
        import laspy
        las = laspy.read(io.BytesIO(_get(f"{self.folder}ept-data/{_name(node)}.laz")))
        kind = np.asarray(las.classification)
        keep = ~np.isin(kind, NOISE)
        e, n = self.to_map.transform(np.asarray(las.x)[keep], np.asarray(las.y)[keep])
        return e, n, np.asarray(las.z)[keep], kind[keep], np.asarray(las.point_source_id)[keep]

    def read(self, wanted):
        """Yields easting, northing, height, kind and number of the flight for all points but noise, in batches."""
        with ThreadPoolExecutor(WORKERS) as pool:
            files = self._files(wanted, pool)
            print(f"USGS point cloud: {sum(self.counts[_name(k)] for k in files) / 1e6:.0f} million points in {len(files)} files")
            for a in range(0, len(files), BATCH):
                parts = list(pool.map(self._points, files[a:a + BATCH]))
                yield tuple(np.concatenate([p[k] for p in parts]) for k in range(5))
