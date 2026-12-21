"""Reads official answer keys as text (pdftotext -layout)."""
import re


def grid_key(text):
    """Grid keys: a line of numbers followed by a line of answers (IBFC)."""
    key, nums = {}, None
    for ln in text.splitlines():
        t = ln.split()
        if t and all(x.isdigit() for x in t):
            nums = [int(x) for x in t]
            continue
        if nums:
            ans = [x for x in t if re.fullmatch(r"[A-E*]", x)]
            if len(ans) == len(nums):
                key.update(dict(zip(nums, ans)))
                nums = None
    return key


def pairs_key(text):
    """Keys as 'number letter' or 'number - letter' pairs (FCC, Fumarc)."""
    return {int(n): a for n, a in re.findall(r"\b(\d{1,3})\s*-?\s+([A-E*X])\b", text)}


def section(text, start, end=None):
    i = text.index(start)
    j = text.index(end, i + len(start)) if end else len(text)
    return text[i:j]


def cebraspe_grid_key(text):
    """Cebraspe multiple choice key: 'Questão 1 2 ...' and 'Gabarito E D ...' lines (0 = empty cell; X = annulled)."""
    key, nums = {}, None
    for ln in text.splitlines():
        t = ln.split()
        if t and t[0] == "Questão":
            nums = [int(x) for x in t[1:] if x.isdigit()]
        elif t and t[0] == "Gabarito" and nums is not None:
            for n, a in zip(nums, t[1:]):
                if n and re.fullmatch(r"[A-EX]", a):
                    key[n] = a
            nums = None
    return key
