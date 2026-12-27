#!/usr/bin/env python3
"""Cuts the sounds of the game out of longer recordings:

    python tools/sounds/build.py [names]            (needs ffmpeg, numpy, scipy)

recipes.json says for each sound which seconds of which recording it is, and what is done to it. The recordings themselves are 85 MB and not part of the project: CREDITS.md names each of them
with the page that it comes from. Put them into tools/sounds/.cache under the names that recipes.json uses.

Everything ends up in public/sounds as MP3, equally loud, together with sounds.json, the list that the game reads. Loops carry PAD seconds of themselves at both ends, because MP3 adds a little
silence there which some browsers do not take off again. docs/SOUNDS.md tells how to put in a sound of your own.

Your own sounds are safe: a file that is not the one this script wrote last time, which it knows by the fingerprint in sounds.json ("made"), is left alone, and so are lines that you have added to the
list. Delete a file to get the one of the game back.
"""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

from cut import RATE, closed, faded, filtered, load, loudest, loudness, seam, steadied, trimmed, without

HERE = Path(__file__).resolve().parent
CACHE = HERE / ".cache"
OUT = HERE.parents[1] / "public" / "sounds"
LOUD = -23     # LUFS of every sound: STORED in src/config/sound.ts
PEAK = -1      # no sound goes higher than this, dB
PAD = 0.1      # seconds
UNDER = 0.7    # how strong a second piece is that is laid under the first


def make(recipe):
    path = CACHE / recipe["from"]
    if not path.exists():
        sys.exit(f"{recipe['from']} is missing. CREDITS.md tells where it comes from. Put it into {CACHE}.")

    def piece(start, end):
        x = load(path, start, end)
        if "quiet" in recipe:
            x = without(x, load(path, *recipe["quiet"]))
        x = filtered(x, recipe).mean(axis=1, keepdims=True)
        return steadied(x, recipe["steady"]) if "steady" in recipe else x

    x = piece(*recipe["seconds"])
    if "under" in recipe:
        y = piece(*recipe["under"])[:len(x)]
        x = x[:len(y)] + y * UNDER * np.sqrt(np.mean(x ** 2) / np.mean(y ** 2))
    if "loop" in recipe:
        x = closed(x, recipe["loop"])
    else:
        x = faded(trimmed(x), *recipe.get("fade", [0.002, 0.05]))
    level = loudness(x) if "loop" in recipe else loudest(x)
    x = x * 10 ** ((LOUD - level) / 20)
    over = 20 * np.log10(np.abs(x).max()) - PEAK
    return x * 10 ** (-max(0, over) / 20), max(0, over)


def fingerprint(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()[:16]


def write(path, x, recipe):
    if "loop" in recipe:
        n = int(PAD * RATE)
        x = np.concatenate([x[-n:], x, x[:n]])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-i", "-", "-map_metadata", "-1", "-c:a", "libmp3lame", "-q:a", str(recipe.get("quality", 4)),
                    "-ar", str(recipe["rate"]), str(path)], input=x.astype(np.float32).tobytes(), check=True)


def main(names):
    recipes = json.loads((HERE / "recipes.json").read_text())
    path = OUT / "sounds.json"
    OUT.mkdir(exist_ok=True)
    known = json.loads(path.read_text()) if path.exists() else {}
    for name in names or recipes:
        recipe = recipes[name]
        file = OUT / f"{name}.mp3"
        if file.exists() and known.get(name, {}).get("made") != fingerprint(file):
            print(f"{name:14s} kept: this is your own sound")
            continue
        x, missing = make(recipe)
        draft = OUT / f"{name}.part.mp3"
        write(draft, x, recipe)
        entry = {"about": recipe["about"], "rate": recipe["rate"], "louder": round(missing, 1)}
        if "loop" in recipe:
            entry["loop"] = round(len(x) / RATE, 2)
        # its fingerprint is in the list before the file is there: if this script is stopped halfway, the next run must not take what it left behind for yours
        known[name] = entry | {"made": fingerprint(draft)}
        listed = {n: known[n] for n in [*(n for n in recipes if n in known), *(n for n in known if n not in recipes)]}
        path.write_text("{\n" + ",\n".join(f'  "{n}": {json.dumps(e)}' for n, e in listed.items()) + "\n}\n")
        draft.replace(file)
        closes = f"closes with a step of {seam(x):.2f}" if "loop" in recipe else ""
        print(f"{name:14s} {len(x) / RATE:6.2f} s  peak {20 * np.log10(np.abs(x).max()):5.1f} dB  {file.stat().st_size / 1000:6.1f} kB  {closes}")
    print(f"{sum(f.stat().st_size for f in OUT.glob('*.mp3')) / 1e6:.2f} MB in all")


if __name__ == "__main__":
    main(sys.argv[1:])
