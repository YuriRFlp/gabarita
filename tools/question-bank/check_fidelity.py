"""Checks that statements, options and base texts appear in the text of the source PDFs.

Both sides are normalized (no emphasis marks, spaces, hyphens or quotes) before the search.
Excerpts the PDF text cannot prove (questions with a figure or transcribed from an image, and options starting
with "[imagem]") are listed apart, as "não verificáveis", and are not counted as missing.
Usage: check_fidelity.py --bank DIR papers/id.json sources/id/booklet.pdf [more.pdf ...]
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bank_paths import BankPathError, fail, parse_bank_args, resolve_in_bank  # noqa: E402


def norm(s):
    s = re.sub(r"```\w*", "", s)
    s = re.sub(r"\*\*|__|`|\*", "", s)
    s = re.sub(r"(\d)\s*[ºªoa]\b", r"\1", s)
    s = re.sub(r"\bn\s*[ºo]\s*(?=\d)", "n", s)
    s = s.replace("−", "-").replace("–", "-").replace("\uf04b", "")
    s = re.sub(r"[\s\-‐“”\"'’‘|]", "", s)
    return s.lower()


ap = argparse.ArgumentParser()
ap.add_argument("paper")
ap.add_argument("pdfs", nargs="+")
bank, a = parse_bank_args(ap)
try:
    paper_path = resolve_in_bank(bank, a.paper, "paper")
    pdfs = [str(resolve_in_bank(bank, value, "pdf")) for value in a.pdfs]
except BankPathError as error:
    fail(error)
paper = json.load(open(paper_path, encoding="utf-8"))
pdf_text = "".join(subprocess.run(["pdftotext", p, "-"], capture_output=True, text=True).stdout for p in pdfs)
pdf_text += "".join(subprocess.run(["pdftotext", "-layout", p, "-"], capture_output=True, text=True).stdout for p in pdfs)
try:
    import pdfplumber
    for p in pdfs:
        with pdfplumber.open(p) as doc:
            pdf_text += "".join((pg.extract_text(x_tolerance=1.5) or "") + "\n" for pg in doc.pages)
except Exception:  # noqa: BLE001
    # pdfplumber is an optional second reader: pdftotext above already covers the text.
    pass
hay = norm(pdf_text.replace("²", "2"))
miss = []
unverifiable = []


def check(label, text, from_image=False):
    # Checked line by line and sentence by sentence, to tolerate column reordering.
    text = (text or "").replace("²", "2")
    for part in re.split(r"\n|(?<=[.;:?!])\s+|\.\.\.[IVX]+\.\.\.|■", text):
        n = norm(part)
        if len(n) >= 12 and n not in hay:
            # pdftotext cannot read images or formulas, so these can never be proved by the PDF text.
            if from_image or part.startswith("[imagem]"):
                unverifiable.append((label, part[:90]))
            else:
                miss.append((label, part[:90]))


for st in paper["stimuli"]:
    check(st["id"], st["text"])
    check(f"{st['id']} title", st.get("title"))
for q in paper["questions"]:
    image = bool(q.get("has_figure")) or "imagem" in (q.get("review") or "").lower()
    check(f"q{q['number']}", q["statement"], image)
    check(f"q{q['number']} command", q.get("command"), image)
    for o in q.get("options") or []:
        check(f"q{q['number']}{o['key']}", o["text"], image)
print(f"{paper['id']}: {len(miss)} trechos não encontrados")
for m in miss:
    print("  ", m)
if unverifiable:
    print(f"{paper['id']}: {len(unverifiable)} trechos não verificáveis pelo PDF (imagem ou fórmula)")
    for m in unverifiable:
        print("  ", m)
