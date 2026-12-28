"""Splits multiple choice questions (statement and options) and the base texts before them.

Usage: parse_mc.py --bank DIR layout.txt parser_config.json out.json

parser_config:
  q_re         question start, with groups (number, rest)
  opt_re       option start, with groups (letter, rest)
  letters      "abcde" or "ABCDE"
  noise        regexes of lines to drop (headers, footers)
  header       regexes of lines that open a base text block
  first, last  question range
  start_after  regex of the line where the exam starts (optional)
  stop_at      regex of the line where the objective part ends (optional)
  opt_cont_tab true when the last option continues only on indented (\\t) lines
"""
import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bank_paths import BankPathError, fail, parse_bank_args, resolve_in_bank  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("layout")
ap.add_argument("config")
ap.add_argument("out")
bank, a = parse_bank_args(ap)
try:
    src = resolve_in_bank(bank, a.layout, "layout")
    cfgp = resolve_in_bank(bank, a.config, "config")
    out = resolve_in_bank(bank, a.out, "out")
except BankPathError as error:
    fail(error)
cfg = json.load(open(cfgp, encoding="utf-8"))
q_re = re.compile(cfg["q_re"])
opt_re = re.compile(cfg["opt_re"])
noise = [re.compile(x) for x in cfg.get("noise", [])]
header = [re.compile(x) for x in cfg.get("header", [])]
section_headers = [re.compile(x) for x in cfg.get("section_headers", [])]
letters = cfg.get("letters", "abcde")

raw = open(src, encoding="utf-8").read().splitlines()
lines = []
started = "start_after" not in cfg
page = 0
for ln in raw:
    if ln.startswith("@@PAGE"):
        page = int(ln.split()[1])
        continue
    x = None
    if cfg.get("xpos") and "|" in ln and ln.split("|", 1)[0].isdigit():
        x, ln = ln.split("|", 1)
        x = int(x)
    s = ln.strip()
    plain = s.replace("__", "").replace("**", "").replace("`", "")
    if not started:
        if re.search(cfg["start_after"], plain):
            started = True
        continue
    if "stop_at" in cfg and re.search(cfg["stop_at"], plain):
        break
    if not s or any(p.search(s.replace("__", "").replace("**", "").replace("`", "")) for p in noise):
        continue
    lines.append((page, ln.rstrip(), x))


def is_header(s):
    return any(p.search(s.strip().replace("__", "").replace("*", "").replace("`", "")) for p in header)


questions = []
stimuli = []
pending = []  # base text lines waiting for the next question
cur = None
expected = cfg["first"]
state = None  # 'stem' | ('opt', letter) | 'after'
in_text = False  # inside a base text that ends on a credit line
stim_end = re.compile(cfg["stimulus_end"]) if cfg.get("stimulus_end") else None
needs_end = re.compile(cfg["stimulus_needs_end"]) if cfg.get("stimulus_needs_end") else None

for pg, ln, x in lines:
    s = ln.lstrip("\t")
    plain_s = s.replace("__", "").replace("**", "").replace("`", "")
    if in_text:
        pending.append([x, ln])
        if stim_end.search(plain_s):
            in_text = False
        continue
    m = q_re.match(s) or q_re.match(s.replace("__", "").replace("**", "").replace("`", ""))
    if m and int(m.group(1)) == expected:
        sid = None
        if pending:
            sid = f"s{len(stimuli) + 1:02d}"
            stimuli.append({"id": sid, "lines": pending})
            pending = []
        first = m.group(2) if m.lastindex and m.lastindex >= 2 else ""
        cur = {"number": expected, "page": pg, "stimulus_id": sid, "stem": [first] if first else [], "options": {}}
        questions.append(cur)
        expected += 1
        state = "stem"
        continue
    if any(p.search(s.strip().replace("__", "").replace("*", "").replace("`", "")) for p in section_headers):
        state = "after" if cur is not None else state
        continue
    if cur is None:
        if is_header(ln) and needs_end and needs_end.search(plain_s):
            in_text = True
        pending.append([x, ln])
        continue
    mo = opt_re.match(s)
    nxt = letters[len(cur["options"])] if len(cur["options"]) < len(letters) else None
    if mo and mo.group(1) == nxt and state != "after":
        cur["options"][nxt] = [mo.group(2)]
        state = ("opt", nxt)
        continue
    if state == "after" or is_header(ln):
        if is_header(ln) and needs_end and needs_end.search(plain_s):
            in_text = True
        state = "after"
        pending.append([x, ln])
        continue
    if state == "stem":
        cur["stem"].append(s)
    elif isinstance(state, tuple):
        last = state[1] == letters[-1]
        if last and cfg.get("opt_cont_tab") and not ln.startswith("\t"):
            state = "after"
            pending.append([x, ln])
        else:
            cur["options"][state[1]].append(s)

if expected != cfg["last"] + 1:
    sys.exit(f"parou na questão {expected - 1}; esperado {cfg['last']}")
bad = [q["number"] for q in questions if len(q["options"]) != len(letters)]
json.dump({"stimuli": stimuli, "questions": questions, "trailing": pending}, open(out, "w", encoding="utf-8"),
          ensure_ascii=False, indent=1)
print(f"{len(questions)} questões, {len(stimuli)} blocos de texto; sem 5 alternativas: {bad}")
