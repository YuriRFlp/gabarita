"""Path guards shared by the extraction scripts: exam content never leaves the private bank (ADR-025)."""
from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


class BankPathError(Exception):
    pass


def fail(error: BankPathError):
    print(error, file=sys.stderr)
    sys.exit(2)


def _is_inside(path: Path, root: Path) -> bool:
    # Path.is_relative_to only exists from Python 3.9 on.
    return path == root or root in path.parents


def ensure_private_bank(bank: Path, repo_root: Path = REPO_ROOT) -> None:
    """Raises BankPathError when bank contains the repository, or is inside it and not ignored by Git."""
    target = bank.resolve()
    root = repo_root.resolve()
    refused = BankPathError("A pasta do banco não pode estar versionada no Git (ADR-025)")
    # A folder above the repository would let a relative path reach versioned files.
    if target != root and _is_inside(root, target):
        raise refused
    if not _is_inside(target, root):
        return
    # Probes a file inside the folder: a "folder/" ignore rule does not match a folder that does not exist yet.
    probe = target / "papers" / "paper.json"
    try:
        ignored = subprocess.run(
            ["git", "check-ignore", "-q", "--no-index", str(probe.relative_to(root))],
            cwd=root,
            check=False,
        )
    except FileNotFoundError:
        raise refused from None
    if ignored.returncode != 0:
        raise refused


def resolve_in_bank(bank: Path, value: str, field: str) -> Path:
    """Resolves a bank-relative path; raises BankPathError for absolute paths or paths escaping the bank."""
    if Path(value).is_absolute() or value[1:3] in (":\\", ":/"):
        raise BankPathError(f"Caminho absoluto em {field}: use um caminho relativo à pasta do banco")
    root = bank.resolve()
    target = (root / value).resolve()
    if not _is_inside(target, root):
        raise BankPathError(f"{field} aponta para fora da pasta do banco")
    return target


def parse_bank_args(parser: argparse.ArgumentParser, argv: list[str] | None = None) -> tuple[Path, argparse.Namespace]:
    """Adds the required --bank option, parses, and checks the folder; exits 2 on a refused bank."""
    parser.add_argument("--bank", required=True, help="pasta do banco de questões; os demais caminhos são relativos a ela")
    args = parser.parse_args(argv)
    bank = Path(args.bank).resolve()
    try:
        ensure_private_bank(bank)
    except BankPathError as error:
        fail(error)
    return bank, args
