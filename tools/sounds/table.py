#!/usr/bin/env python3
"""Writes the table of the recordings into docs/SOUNDS.md, after public/sounds/sounds.json:

    python tools/sounds/table.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MARK = "<!-- made by tools/sounds/table.py -->\n"

sounds = json.loads((ROOT / "public" / "sounds" / "sounds.json").read_text())
rows = [f"| `{name}` | {s['about']} | {'loop' if 'loop' in s else 'short'} |" for name, s in sounds.items()]
page = ROOT / "docs" / "SOUNDS.md"
text = page.read_text()
page.write_text(text[:text.index(MARK)] + MARK + "\n| Name | What it is | Kind |\n|---|---|---|\n" + "\n".join(rows) + "\n")
