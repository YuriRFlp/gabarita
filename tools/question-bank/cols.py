"""Extracts per-column text from two-column PDFs.

Usage: cols.py --bank DIR paper.pdf out.txt [top] [bottom]
"""
import argparse
import sys
from pathlib import Path

import pdfplumber

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bank_paths import BankPathError, fail, parse_bank_args, resolve_in_bank  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("pdf")
ap.add_argument("out")
ap.add_argument("top", nargs="?", type=float, default=0)
ap.add_argument("bottom", nargs="?", type=float, default=0)
bank, a = parse_bank_args(ap)
try:
    pdf = resolve_in_bank(bank, a.pdf, "pdf")
    out = resolve_in_bank(bank, a.out, "out")
except BankPathError as error:
    fail(error)
top, bot = a.top, a.bottom
with pdfplumber.open(pdf) as p, open(out, "w") as f:
    for i, pg in enumerate(p.pages, 1):
        w, h = pg.width, pg.height
        for side, box in (("L", (0, top, w / 2, h - bot)), ("R", (w / 2, top, w, h - bot))):
            t = pg.crop(box).extract_text() or ""
            f.write(f"\n@@PAGE {i}{side} imgs={len(pg.images)}\n{t}\n")
