#!/usr/bin/env python3
"""Lightweight regression smoke test & public-repo hygiene check for ai-doc-diff."""

import pathlib
import re
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent


def run(cmd, cwd=ROOT):
    proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if proc.returncode != 0:
        print(f"FAILED: {' '.join(cmd)}")
        if proc.stdout:
            print(proc.stdout)
        if proc.stderr:
            print(proc.stderr, file=sys.stderr)
        sys.exit(proc.returncode)
    return proc


def check_public_hygiene():
    """Ensure tracked text files contain no absolute local user home paths."""
    proc = run(["git", "ls-files"])
    tracked = [ROOT / line for line in proc.stdout.splitlines() if line.strip()]
    path_pat = re.compile(r"(/Users/[A-Za-z0-9._-]+/|C:\\\\Users\\\\[A-Za-z0-9._-]+\\\\)")
    allowed_examples = {"/Users/yourname/", "/Users/username/", "/Users/alice/"}
    violations = []
    for fpath in tracked:
        if fpath.suffix.lower() in {".png", ".jpg", ".jpeg", ".gif", ".ico", ".pdf", ".woff2"}:
            continue
        if not fpath.is_file():
            continue
        text = fpath.read_text(encoding="utf-8", errors="ignore")
        for idx, line in enumerate(text.splitlines(), 1):
            for m in path_pat.finditer(line):
                if m.group(1) not in allowed_examples:
                    violations.append(f"{fpath.relative_to(ROOT)}:{idx}: {m.group(1)}")
    if violations:
        print("Public hygiene check failed (absolute local home paths found):")
        for v in violations:
            print("  ", v)
        sys.exit(1)
    print("[OK] Public hygiene check passed.")


def check_cli_smoke():
    """Run --list-sections and --strict end-to-end on examples/."""
    gen = str(ROOT / "generate_diff.py")
    old_md = str(ROOT / "examples" / "sample_old.md")
    new_md = str(ROOT / "examples" / "sample_new.md")
    notes = str(ROOT / "examples" / "sample_notes.json")
    rules = str(ROOT / "examples" / "sample_rules.json")

    run([sys.executable, gen, "--old", old_md, "--new", new_md, "--list-sections"])
    print("[OK] --list-sections passed.")

    with tempfile.TemporaryDirectory() as tmpdir:
        out_html = pathlib.Path(tmpdir) / "smoke_out.html"
        run([
            sys.executable, gen,
            "--old", old_md,
            "--new", new_md,
            "--notes", notes,
            "--rules", rules,
            "--strict",
            "--title", "Smoke Test Diff",
            "-o", str(out_html),
        ])
        size = out_html.stat().st_size
        assert size > 50_000, f"Unexpectedly small output HTML: {size} bytes"
        print(f"[OK] --strict end-to-end generation passed ({size:,} bytes).")


def check_format_tests():
    test_formats = ROOT / "tests" / "test_formats.py"
    if test_formats.exists():
        run([sys.executable, str(test_formats)])
        print("[OK] tests/test_formats.py passed.")


if __name__ == "__main__":
    check_public_hygiene()
    check_cli_smoke()
    check_format_tests()
    print("All ai-doc-diff smoke tests passed.")
