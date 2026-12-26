#!/usr/bin/env python3
"""Puts the pictures of leaves and flowers together that the plants of the game are made of, one page for each plant.

    node tools/plants/photograph.mjs        (first, once: photographs twigs of scanned plants)
    python tools/plants/build.py [name]     (needs numpy and pillow)

It writes tools/plants/pages/<plant>.png, and pages.json, which tells what is where on each page and how large it is in life.
`npm run models -- plant` then builds the plants out of them (tools/models/parts/plants.mjs).
"""
import json
import sys
from pathlib import Path

import numpy as np

from flowers import Pen, brush, curve, daisy, finger, flat_head, fountain, poppy, spike, trumpet, vary, yellow_haze
from leaves import Sheet, pack, rooted, shot, to_image

OUT = Path(__file__).resolve().parent / "pages"

# Average colours of leaves and twigs, linear light, in the first week of June.
COYOTE = (0.078, 0.1, 0.034)
SAGE = (0.2, 0.215, 0.145)
COFFEE = (0.052, 0.082, 0.022)
LIZARD = (0.088, 0.12, 0.05)
LUPINE = (0.105, 0.135, 0.075)
MONKEY = (0.058, 0.08, 0.024)
GREEN = (0.088, 0.108, 0.04)
STRAW = (0.36, 0.285, 0.15)
GRAYWOOD = (0.17, 0.15, 0.125)
CYPRESS = (0.036, 0.052, 0.02)
PINE = (0.05, 0.074, 0.027)
ALDER = (0.072, 0.105, 0.032)


class Page:
    """Cells beside and below one another. Each has a name, and a size in pixels and in metres."""

    def __init__(self, width, height):
        self.width, self.height = width, height
        self.cells, self.list = [], {}

    def add(self, name, x, y, sheet):
        picture = sheet.done()
        self.cells.append((x, y, picture))
        self.list[name] = {"at": [x, y, picture.shape[1], picture.shape[0]], "metres": [round(sheet.metres, 4), round(sheet.tall, 4)]}

    def save(self, name):
        """As PNG, because Node, which makes the models, can read that by itself."""
        OUT.mkdir(exist_ok=True)
        to_image(pack(self.cells, self.width, self.height)).save(OUT / f"{name}.png", optimize=True)
        return {"size": [self.width, self.height], "cells": self.list}


def spray(names, colour, metres, wide, low=0.0, **more):
    """A thick tuft of twigs: two darker ones behind, one in front, and a small one at its foot. `wide` is the width of the front one, metres; `low` lifts them all."""
    s = Sheet(256, 256, metres)
    front, back = shot(names[0], colour, **more), shot(names[1], colour, **more)
    tall = front.shape[0] / front.shape[1]
    s.put(back, -0.2 * metres, low, wide * 0.72, 13, dim=0.62)
    s.put(front, 0.21 * metres, low, wide * 0.7, -15, True, 0.7)
    s.put(back, 0.02 * metres, low - 0.12 * metres, wide * 0.8, 4, True, 0.85)
    s.put(front, 0, max(low, (metres - wide * tall) * 0.55), wide)
    return s


def coyote_brush(rnd):
    page = Page(512, 640)
    for k, (names, w) in enumerate([(("dense1", "dense3"), 0.44), (("dense2", "dense1"), 0.4), (("dense4", "dense2"), 0.47), (("dense3", "dense5"), 0.41)]):
        page.add(f"leaves{k}", k % 2 * 256, k // 2 * 256, spray(names, COYOTE, 0.5, w))
    return page


def sagebrush(rnd):
    page = Page(512, 640)
    more = {"gray": 0.52, "hues": 0.25, "wood": GRAYWOOD}
    for k, (names, w) in enumerate([(("fine1", "fine3"), 0.54), (("fine2", "fine4"), 0.5), (("fine3", "fine2"), 0.5), (("fine4", "fine1"), 0.42)]):
        page.add(f"leaves{k}", k % 2 * 256, k // 2 * 256, spray(names, SAGE, 0.56, w, -0.05, **more))
    return page


def coffeeberry(rnd):
    page = Page(512, 640)
    for k, (names, w) in enumerate([(("round1", "round5"), 0.52), (("round2", "round1"), 0.54), (("round5", "round2"), 0.6), (("round4", "round3"), 0.5)]):
        page.add(f"leaves{k}", k % 2 * 256, k // 2 * 256, spray(names, COFFEE, 0.64, w))
    return page


def lizard_tail(rnd):
    page = Page(512, 640)
    green = {"gray": 0.9, "hues": 0.2}  # its thin leaves are those of the scanned rooibos, in green
    for k, n in enumerate(["fine4", "fine3"]):
        s = Sheet(256, 256, 0.42)
        for x, w, turn, dim in [(-0.1, 0.3, 14, 0.7), (0.11, 0.3, -16, 0.75), (0.0, 0.34, 0, 1), (-0.06, 0.24, 8, 1.1), (0.09, 0.22, -9, 1.1)]:
            s.put(shot(n, LIZARD, **green), x, -0.05, w, turn, x > 0, dim)
        page.add(f"leaves{k}", k * 256, 0, s)
    for k in range(2):
        s = Sheet(256, 160, 0.42)
        for q in range(5):
            s.put(shot(("fine4", "fine3")[q % 2], LIZARD, **green), -0.16 + 0.08 * q, -0.07, 0.19, (q - 2) * -8, q % 2 == 0, 0.85)
        heads = [(-0.18 + 0.36 * rnd.random(), rnd.random()) for _ in range(13)]
        for x, back in sorted(heads, key=lambda h: -h[1]):
            top = 0.1 + 0.1 * back - 1.1 * x * x
            s.put(stalk(max(0.02, top - 0.03), LIZARD), x, 0, 0.012, dim=0.7)
            s.put(flat_head(rnd, buds=0.15 + 0.35 * rnd.random()), x, top - 0.02, 0.046 + 0.02 * rnd.random(), (rnd.random() - 0.5) * 20, dim=1 - 0.25 * back)
        page.add(f"petals{k}", k * 256, 256, s)
    return page


def stalk(length, colour):
    pen = Pen(24, 0.012, length)
    pen.stem(curve(0, 0, 0, length, 0.002), 0.003, np.array(colour) * 0.9)
    return pen.piece()


def lupine(rnd):
    page = Page(512, 640)
    for k, (n, w) in enumerate([("shoot3", 0.4), ("shoot2", 0.36)]):
        page.add(f"leaves{k}", k * 256, 0, spray((n, "shoot3"), LUPINE, 0.45, w, -0.03, hues=0.25))
    for k in range(4):
        s = Sheet(128, 256, 0.16, 0.32)
        for q in range(3):
            x = (-0.045, 0.045, 0.0)[q] + (rnd.random() - 0.5) * 0.015
            low = 0.03 + 0.06 * rnd.random() + 0.035 * (q == 2)
            s.put(stalk(low + 0.03, LUPINE), x, 0, 0.012)
            s.put(spike(rnd, tall=0.18 + 0.05 * rnd.random()), x, low, 0.05 + 0.008 * rnd.random(), (rnd.random() - 0.5) * 14, dim=0.8 if q < 2 else 1)
        page.add(f"petals{k}", k * 128, 256, s)
    return page


def monkeyflower(rnd):
    page = Page(512, 640)
    for k, (n, w) in enumerate([("shoot2", 0.24), ("shoot1", 0.25)]):
        s = Sheet(256, 256, 0.4)
        for x, turn, dim, grow in [(-0.1, 22, 0.7, 1), (0.1, -24, 0.75, 1), (-0.05, 9, 0.95, 1.05), (0.06, -10, 1, 1.05), (0.0, 0, 1.1, 1.15)]:
            s.put(shot(n, MONKEY, hues=0.25), x, -0.02, w * grow * 0.72, turn, x > 0, dim)
        page.add(f"leaves{k}", k * 256, 0, s)
    for k in range(2):
        s = Sheet(256, 160, 0.4)
        for q in range(4):
            s.put(shot("shoot2", MONKEY, hues=0.25), -0.14 + 0.093 * q, -0.12, 0.15, (q - 1.5) * -10, q % 2 == 0)
        for q in range(17):
            x = (rnd.random() - 0.5) * 0.34
            s.put(trumpet(rnd), x, 0.05 + 0.15 * rnd.random() - 0.5 * x * x, 0.036 + 0.008 * rnd.random(), (rnd.random() - 0.5) * 70, rnd.random() < 0.5)
        page.add(f"petals{k}", k * 256, 256, s)
    return page


def ice_plant(rnd):
    page = Page(512, 512)
    green, tip = (0.105, 0.15, 0.04), (0.34, 0.075, 0.045)
    # the mat from above: leaves point every way, with stems and shade between them
    pen = Pen(1536, 1.0)
    pen.shape([(-0.5, 0), (0.5, 0), (0.5, 1), (-0.5, 1)], (0.045, 0.035, 0.022))
    for k in range(1500):
        x, y, a = (rnd.random() - 0.5) * 1.05, rnd.random() * 1.05, rnd.random() * 6.28
        depth = k / 1500
        finger(pen, rnd, x, y, 0.045 + 0.04 * rnd.random(), a, np.array(green) * (0.3 + 0.85 * depth), np.array(tip) * (0.35 + 0.8 * depth), 0.0115)
    s = Sheet(256, 256, 1.0)
    s.put(pen.piece(), 0, 0, 1.0)
    page.add("mat", 0, 0, s)
    for k in range(4):
        pen = Pen(900, 0.34, 0.17)
        for q in range(64):
            depth = q / 64
            x = (rnd.random() - 0.5) * 0.27
            finger(pen, rnd, x, -0.015 + 0.05 * rnd.random() * (1 - depth), 0.06 + 0.055 * rnd.random(), 1.57 - x * 2.6 + (rnd.random() - 0.5) * 1.1, np.array(green) * (0.35 + 0.8 * depth), np.array(tip) * (0.4 + 0.75 * depth), 0.0115)
        s = Sheet(256, 128, 0.34)
        s.put(pen.piece(), 0, 0, 0.34)
        page.add(f"leaves{k}", 256, k * 128, s)
    for k, (colour, heart) in enumerate([((0.72, 0.12, 0.36), (0.85, 0.62, 0.12)), ((0.86, 0.74, 0.22), (0.85, 0.6, 0.1))]):
        pen = Pen(500, 0.3, 0.3)
        for q in range(9):
            daisy(pen, rnd, -0.1 + 0.1 * (q % 3) + (rnd.random() - 0.5) * 0.03, 0.05 + 0.1 * (q // 3) + (rnd.random() - 0.5) * 0.03, 0.036 + 0.01 * rnd.random(), 30, colour, heart, tilt=0.8 + 0.2 * rnd.random())
        s = Sheet(128, 128, 0.3)
        s.put(pen.piece(), 0, 0, 0.3)
        page.add(f"petals{k}", k * 128, 256, s)
    return page


def tufts(rnd, px, metres, tall, list_, count, foot, dim=(0.7, 1.05)):
    """Many tufts side by side: [(photograph, colour, width, chance), ...]. The ones behind are darker. They stand `foot` metres above the lower edge, because the game buries as much
    of the picture; more blades fill the space below, for places where the ground falls off."""
    s = Sheet(px[0], px[1], metres, tall)
    odds = np.array([q[3] for q in list_], float)
    shots = [rooted(shot(n, c, wood=STRAW, shade=0.6, hues=0.55)) for n, c, _, _ in list_]
    for k in range(count):
        q = rnd.choice(len(list_), p=odds / odds.sum())
        w = list_[q][2] * (0.75 + 0.5 * rnd.random())
        x = (rnd.random() - 0.5) * (metres - w * 0.9)
        turn, flip, tone = (rnd.random() - 0.5) * 16, rnd.random() < 0.5, dim[0] + (dim[1] - dim[0]) * k / count
        s.put(shots[q], x, foot - 0.13 * tall, w, turn, flip, tone * 0.7)
        s.put(shots[q], x, foot - 0.02 * tall * rnd.random(), w, turn, flip, tone)
    return s


def grass(rnd):
    page = Page(512, 640)
    px, metres, tall = (512, 160), 0.95, 0.5
    dry = tuple(0.95 * v for v in STRAW)
    page.add("row0", 0, 0, tufts(rnd, px, metres, tall, [("blades3dry", dry, 0.42, 3), ("tuft1dry", dry, 0.52, 4), ("blades2dry", dry, 0.5, 2), ("stalkdry", dry, 0.25, 3), ("blades3", GREEN, 0.4, 1)], 21, 0.075))
    page.add("row1", 0, 160, tufts(rnd, px, metres, tall, [("blades3", GREEN, 0.41, 3), ("tuft1dry", dry, 0.48, 3), ("tuft1", GREEN, 0.48, 3), ("stalkdry", dry, 0.24, 2), ("blades1", GREEN, 0.44, 2)], 21, 0.075))
    page.add("row2", 0, 320, tufts(rnd, px, metres, tall, [("lawn", GREEN, 0.36, 1), ("tuft1", GREEN, 0.4, 3), ("tuft2", GREEN, 0.36, 3), ("blades2", GREEN, 0.4, 3), ("stalk", GREEN, 0.22, 2), ("tuft1dry", dry, 0.36, 1)], 21, 0.075))
    herbs = (0.075, 0.108, 0.03)
    s = tufts(rnd, px, metres, tall, [("blades2", GREEN, 0.38, 3), ("tuft1dry", dry, 0.36, 2), ("tuft2", GREEN, 0.34, 2), ("stalkdry", dry, 0.22, 1)], 13, 0.075)
    for k in range(8):
        n = ("weed1", "weed2", "shoot2", "shoot3")[k % 4]
        w = (0.36, 0.32, 0.16, 0.24)[k % 4] * (0.75 + 0.4 * rnd.random())
        s.put(shot(n, herbs, shade=0.7, only="leaves"), (rnd.random() - 0.5) * (metres - w), 0.05, w, 0, rnd.random() < 0.5, 0.8 + 0.3 * k / 9)
    page.add("row3", 0, 480, s)
    return page


def bunchgrass(rnd):
    page = Page(512, 512)
    dry = STRAW
    for k in range(2):
        page.add(f"row{k}", 0, k * 256, tufts(rnd, (512, 256), 1.25, 1.0, [("blades3dry", dry, 0.84, 3), ("stalkdry", dry, 0.52, 3), ("tuft1dry", dry, 0.8, 3), ("blades3", GREEN, 0.8, 2 + 2 * k), ("stalk", GREEN, 0.5, 1 + k)], 21, 0.13))
    return page


def wildflowers(rnd):
    page = Page(512, 512)
    px, metres, tall = (512, 128), 0.6, 0.3
    leafy = (0.09, 0.125, 0.045)
    foot = 0.05  # so much of the picture is buried

    # flowers and leaves on one picture for each kind: poppy, paintbrush, seaside daisy, yellow daisies
    rows = [
        ([("feathery", (0.1, 0.13, 0.075), 0.36), ("tuft2", GREEN, 0.2)], 5, lambda: poppy(rnd), 9, 0.05, (0.1, 0.23)),
        ([("shoot2", (0.09, 0.11, 0.05), 0.16), ("tuft1", GREEN, 0.24)], 6, lambda: brush(rnd), 11, 0.036, (0.11, 0.22)),
        ([("shoot3", leafy, 0.24), ("shoot2", leafy, 0.15)], 7, lambda: aster(rnd), 9, 0.045, (0.1, 0.19)),
        ([("feathery", leafy, 0.34), ("lawn", GREEN, 0.26)], 6, lambda: flat_head(rnd, wide=0.04, buds=0.1), 14, 0.032, (0.07, 0.17)),
    ]
    for k, (shots, count, flower, flowers, width, height) in enumerate(rows):
        s = Sheet(px[0], px[1], metres, tall)
        for q in range(count):
            n, colour, w = shots[q % len(shots)]
            leaves = rooted(shot(n, colour, shade=0.7, only="leaves"))
            x, wide, turn, flip, tone = (rnd.random() - 0.5) * (metres - w), w * (0.8 + 0.4 * rnd.random()), (rnd.random() - 0.5) * 14, rnd.random() < 0.5, 0.75 + 0.35 * q / count
            s.put(leaves, x, 0.0, wide, turn, flip, tone * 0.7)
            s.put(leaves, x, foot - 0.008, wide, turn, flip, tone)
        for q in range(flowers):
            x, top = (rnd.random() - 0.5) * (metres - 0.08), foot + height[0] + (height[1] - height[0]) * rnd.random()
            s.put(stalk(top + 0.01, leafy), x, 0, 0.01, (rnd.random() - 0.5) * 8)
            s.put(flower(), x, top - 0.012, width * (0.85 + 0.3 * rnd.random()), (rnd.random() - 0.5) * 24, rnd.random() < 0.5)
        page.add(f"row{k}", 0, k * 128, s)
    return page


def aster(rnd, colour=(0.52, 0.36, 0.62), heart=(0.75, 0.5, 0.05)):
    pen = Pen(160, 0.05, 0.045)
    daisy(pen, rnd, 0, 0.024, 0.021, 34, colour, heart, tilt=0.45 + 0.4 * rnd.random())
    return pen.piece()


def mustard(rnd):
    page = Page(256, 512)
    for k in range(2):
        s = Sheet(256, 256, 0.8, 0.95)
        for q in range(3):
            s.put(yellow_haze(rnd), (q - 1) * 0.16, 0.02, 0.55, (rnd.random() - 0.5) * 10, q % 2 == 0, 0.62 + 0.12 * q)
        for q, n in enumerate(("weed1", "tuft1", "shoot3", "tuft2", "weed2", "tuft1")):
            s.put(rooted(shot(n, (0.09, 0.12, 0.045), shade=0.7, only="leaves")), (rnd.random() - 0.5) * 0.45, 0.07, 0.24 + 0.1 * rnd.random(), (rnd.random() - 0.5) * 20, q % 2 == 0, 0.7 + 0.06 * q)
        page.add(f"petals{k}", 0, k * 256, s)
    return page


def pampas(rnd):
    page = Page(512, 1024)
    for k in range(2):
        s = Sheet(512, 512, 2.6)
        s.put(fountain(rnd), 0, 0, 2.6)
        page.add(f"row{k}", 0, k * 512, s)
    return page


def clump(rnd, names, colour, metres, grow, count, flat=1.0, droop=0.0, **more):
    """A cloud of foliage of a tree: dozens of twigs, the ones behind and below in the shade of the others. `grow` is the width of one, metres, `flat` how flat the cloud is."""
    s = Sheet(256, 256, metres)
    shots = [shot(n, colour, **more) for n in names]
    waves = [(n, rnd.random() * 6.28, 0.13 / np.sqrt(n / 2)) for n in (2, 3, 5, 7)]
    for k in range(count):
        depth = k / count
        a = rnd.random() * 2 * np.pi
        reach = np.sqrt(rnd.random()) * (0.33 + sum(h * 0.33 * np.sin(n * a + p) for n, p, h in waves)) * metres
        x, y = np.cos(a) * reach, np.sin(a) * reach * flat
        turn = -np.degrees(np.arctan2(x, y + 0.45 * metres)) * (1 - droop) - droop * np.sign(x) * 110 + (rnd.random() - 0.5) * 50
        s.put(shots[k % len(shots)], x, metres / 2 + y, grow * (0.75 + 0.5 * rnd.random()), turn, rnd.random() < 0.5, (0.35 + 0.75 * depth) * (0.8 + 0.45 * (y / metres + 0.5)), anchor=0.5)
    return s


def bark(rnd, dark, light):
    """Upright ridges with gaps between them."""
    s = Sheet(64, 248, 0.35, 1.35)
    h, w = s.data.shape[:2]
    pen = Pen(w * 3, 0.35, 1.35)
    pen.shape([(-0.18, 0), (0.18, 0), (0.18, 1.35), (-0.18, 1.35)], dark)
    for _ in range(420):
        x, y, long = (rnd.random() - 0.5) * 0.36, rnd.random() * 1.45 - 0.05, 0.08 + 0.22 * rnd.random()
        mix = rnd.random() ** 1.5
        rgb = np.array(dark) * (1 - mix) + np.array(light) * mix
        pen.stem(curve(x, y, x + (rnd.random() - 0.5) * 0.02, y + long, (rnd.random() - 0.5) * 0.012, 5), 0.004 + 0.009 * rnd.random(), vary(rnd, rgb, 0.15))
    s.put(pen.piece(), 0, 0, 0.35)
    s.data[..., 3] = 1
    return s


def tree(rnd, clumps, colour, wood, **more):
    page = Page(512, 768)
    for k, options in enumerate(clumps):
        page.add(f"leaves{k}", k * 256, 0, clump(rnd, colour=colour, **{**more, **options}))
    page.add("bark", 320, 512, bark(rnd, *wood))
    return page


def cypress(rnd):
    fine = {"names": ["fine1", "fine2", "fine3", "fine4"], "gray": 0.95, "hues": 0.15, "metres": 1.7, "grow": 0.5}
    return tree(rnd, [{"count": 60, "flat": 0.6}, {"count": 52, "flat": 0.75}], CYPRESS, ((0.05, 0.042, 0.034), (0.2, 0.18, 0.155)), **fine)


def pine(rnd):
    fine = {"names": ["fine4", "fine5", "fine3"], "gray": 0.95, "hues": 0.2, "metres": 1.7, "grow": 0.46}
    return tree(rnd, [{"count": 34}, {"count": 28}], PINE, ((0.035, 0.026, 0.02), (0.19, 0.15, 0.115)), **fine)


def alder(rnd):
    broad = {"names": ["round1", "round2", "round3", "round5"], "hues": 0.4, "metres": 1.6, "grow": 0.62}
    return tree(rnd, [{"count": 26}, {"count": 22}], ALDER, ((0.09, 0.08, 0.068), (0.4, 0.38, 0.34)), **broad)


PLANTS = {
    "coyote-brush": coyote_brush, "sagebrush": sagebrush, "coffeeberry": coffeeberry, "lizard-tail": lizard_tail, "lupine": lupine, "monkeyflower": monkeyflower,
    "ice-plant": ice_plant, "grass": grass, "bunchgrass": bunchgrass, "wildflowers": wildflowers, "mustard": mustard, "pampas": pampas,
    "cypress": cypress, "pine": pine, "alder": alder,
}


def main():
    wanted = sys.argv[1:] or list(PLANTS)
    index = OUT / "pages.json"
    known = json.loads(index.read_text()) if index.exists() else {}
    for name in wanted:
        known[name] = PLANTS[name](np.random.default_rng(7)).save(name)
        print(f"{name:16} {(OUT / f'{name}.png').stat().st_size // 1024:5} KB")
    index.write_text(json.dumps({k: known[k] for k in PLANTS if k in known}, indent=1) + "\n")


if __name__ == "__main__":
    main()
