"""Small helpers for reading OpenStreetMap XML in map coordinates."""
import numpy as np
from pyproj import Transformer


class Osm:
    def __init__(self, root, crs):
        self.transform = t = Transformer.from_crs(4326, crs, always_xy=True)
        ids, lat, lon, self.node_tags = [], [], [], {}
        for n in root.findall("node"):
            ids.append(n.get("id"))
            lat.append(float(n.get("lat")))
            lon.append(float(n.get("lon")))
            tags = {x.get("k"): x.get("v") for x in n.findall("tag")}
            if tags:
                self.node_tags[ids[-1]] = tags
        e, n = t.transform(np.array(lon), np.array(lat))
        self.pos = {i: (a, b) for i, a, b in zip(ids, e, n)}
        self.lat = dict(zip(ids, lat))
        self.ways = {w.get("id"): ([x.get("ref") for x in w.findall("nd")],
                                   {x.get("k"): x.get("v") for x in w.findall("tag")}) for w in root.findall("way")}

    def locate(self, lat, lon):
        """Map coordinates of a latitude / longitude."""
        return np.array(self.transform.transform(lon, lat))

    def line(self, way_id):
        nodes, _ = self.ways[way_id]
        return np.array([self.pos[n] for n in nodes if n in self.pos])

    def route(self, ref, direction="south"):
        """Chains every highway way carrying `ref` into one ordered list of node ids + way ids."""
        ways = [w for w, (_, t) in self.ways.items() if t.get("highway") and ref in t.get("ref", "").split(";")]
        ends = {}
        for w in ways:
            nd = [n for n in self.ways[w][0] if n in self.pos]
            for n in (nd[0], nd[-1]):
                ends.setdefault(n, []).append(w)
        tips = [n for n, ws in ends.items() if len(ws) == 1]
        if len(tips) != 2:
            raise SystemExit(f"{ref}: expected one unbroken road, found {len(tips)} loose ends")
        axis, sign = {"south": (1, -1), "north": (1, 1), "west": (0, -1), "east": (0, 1)}[direction]
        here = min(tips, key=lambda n: sign * self.pos[n][axis])       # the end you would set off from
        nodes, tags, used = [here], [], set()
        while True:
            nxt = [w for w in ends[here] if w not in used]
            if not nxt:
                break
            w = nxt[0]
            used.add(w)
            nd = [n for n in self.ways[w][0] if n in self.pos]
            if nd[0] != here:
                nd = nd[::-1]
            nodes += nd[1:]
            tags += [w] * (len(nd) - 1)
            here = nd[-1]
        return nodes, tags          # tags[i] is the way joining nodes[i] and nodes[i + 1]
