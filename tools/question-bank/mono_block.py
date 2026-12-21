"""Rebuilds a code block (monospaced font) from a PDF region, keeping the indentation.

Usage: mono_block.py --bank DIR paper.pdf page "first line" "last line" [L|R|F] [xmin] [extra]
Finds the first and last lines by their beginning and prints the lines between them, inclusive,
with spaces computed from the average character width.
"""
import argparse
import sys
from pathlib import Path

import pdfplumber

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bank_paths import BankPathError, fail, parse_bank_args, resolve_in_bank  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("pdf")
ap.add_argument("page", type=int)
ap.add_argument("first")
ap.add_argument("last")
ap.add_argument("column", nargs="?", choices=["L", "R", "F"], default="F")
ap.add_argument("xmin", nargs="?", type=float, default=0)
ap.add_argument("extra", nargs="?", type=int, default=0)
bank, a = parse_bank_args(ap)
try:
    pdf = resolve_in_bank(bank, a.pdf, "pdf")
except BankPathError as error:
    fail(error)
page, first, last, col, xmin, extra = a.page, a.first, a.last, a.column, a.xmin, a.extra

with pdfplumber.open(pdf) as p:
    pg = p.pages[page - 1]
    mid = pg.width / 2
    chars = [c for c in pg.chars if (c["text"].strip() or c["text"] == " ") and c["x0"] >= xmin]
    if col == "L":
        chars = [c for c in chars if c["x1"] <= mid + 2]
    elif col == "R":
        chars = [c for c in chars if c["x0"] >= mid - 2]
    rows = {}
    for c in chars:
        key = round(c["top"] / 2)
        rows.setdefault(key, []).append(c)
    lines = []
    for key in sorted(rows):
        cs = sorted(rows[key], key=lambda c: c["x0"])
        while cs and not cs[0]["text"].strip():
            cs = cs[1:]
        if cs:
            lines.append(cs)

    def plain(cs):
        return "".join(c["text"] for c in cs).strip()

    start = next(i for i, cs in enumerate(lines) if plain(cs).replace(" ", "").startswith(first.replace(" ", "")))
    end = next(i for i in range(start, len(lines)) if plain(lines[i]).replace(" ", "").startswith(last.replace(" ", "")))
    block = lines[start:end + 1 + extra]
    mono = [c for cs in block for c in cs if c["text"].strip()]
    cw = sorted(c["x1"] - c["x0"] for c in mono)[len(mono) // 2]
    left = min(cs[0]["x0"] for cs in block)
    for cs in block:
        out = " " * round((cs[0]["x0"] - left) / cw)
        prev = None
        for c in cs:
            if prev is not None:
                gap = c["x0"] - prev["x1"]
                if gap > cw * 0.5:
                    out += " " * max(1, round(gap / cw))
            if c["text"] != " ":
                out += c["text"]
            elif prev is not None and prev["text"] != " ":
                pass
            prev = c if c["text"] != " " else prev
        print(out.rstrip())
