"""Prints items grouped by the text or command block before them, for a visual check.

Usage: review_cebraspe.py --bank DIR parsed.json
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bank_paths import BankPathError, fail, parse_bank_args, resolve_in_bank  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("parsed")
bank, a = parse_bank_args(ap)
try:
    source = resolve_in_bank(bank, a.parsed, "parsed")
except BankPathError as error:
    fail(error)
d = json.load(open(source, encoding="utf-8"))
S = {s["id"]: s for s in d["stimuli"]}
last = None
for it in d["items"]:
    if it["stimulus_id"] != last:
        s = S.get(it["stimulus_id"], {})
        print(f"\n  [{s.get('id')}] " + s.get("text", "").replace("\n", " | ")[:400])
        last = it["stimulus_id"]
    print(f"   {it['number']}: " + " | ".join(it["lines"])[:300])
