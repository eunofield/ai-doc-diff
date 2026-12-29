#!/usr/bin/env python3
"""Deterministically build (or verify) all interactive demo HTML files under docs/."""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from typing import Dict, List

ROOT = Path(__file__).resolve().parent.parent
GEN = ROOT / "generate_diff.py"
TOUR_CSS_PATH = ROOT / "scripts" / "demo_tour.css"
TOUR_JS_PATH = ROOT / "scripts" / "demo_tour.js"
DOCS_SKILL_PATH = ROOT / "docs" / "SKILL.md"
DOCS_ZIP_PATH = ROOT / "docs" / "ai-doc-diff.zip"
RUNTIME_FILES = [
    "generate_diff.py",
    "template.html",
    "VERSION",
    "SKILL.md",
    "LICENSE",
    "README.md",
    "README.zh-CN.md",
]

DEMOS: List[Dict[str, object]] = [
    {
        "out": ROOT / "docs" / "demo.html",
        "old": ROOT / "examples" / "sample_old.md",
        "new": ROOT / "examples" / "sample_new.md",
        "notes": ROOT / "examples" / "sample_notes.json",
        "rules": ROOT / "examples" / "sample_rules.json",
        "prev_review": ROOT / "examples" / "sample_prev_review.json",
        "title": "示例审校｜城市公共图书馆与数字阅读",
        "subtitle": "示例 Markdown 改稿（含跨节拆分跳转与已接受浅灰继承）",
    },
    {
        "out": ROOT / "docs" / "demo-business.html",
        "old": ROOT / "examples" / "business" / "proposal_v1.docx",
        "new": ROOT / "examples" / "business" / "proposal_v2.docx",
        "notes": ROOT / "examples" / "business" / "notes.json",
        "rules": None,
        "prev_review": ROOT / "examples" / "business" / "prev_review.json",
        "title": "商业方案审校｜云杉零售 2026 年 Q3 会员权益试点",
        "subtitle": "Word (.docx) 修订定稿与预算表格对照",
    },
    {
        "out": ROOT / "docs" / "demo-academic.html",
        "old": ROOT / "examples" / "academic" / "paper_v1.tex",
        "new": ROOT / "examples" / "academic" / "paper_v2.tex",
        "notes": ROOT / "examples" / "academic" / "notes.json",
        "rules": None,
        "prev_review": ROOT / "examples" / "academic" / "prev_review.json",
        "title": "学术论文审校｜城市轨道交通可达性与通勤时空弹性",
        "subtitle": "LaTeX 公式、回归表格与跨节论证拆分对照",
    },
]


def _normalize_for_compare(html_text: str) -> str:
    """Strip checkout-dependent mtime/blame timestamps and commit metadata for deterministic freshness checks."""
    s = re.sub(r'data-ts="[^"]*"', 'data-ts="NORM"', html_text)
    s = re.sub(r'data-short-ts="[^"]*"', 'data-short-ts="NORM"', s)
    s = re.sub(r'data-epoch="\d+"', 'data-epoch="0"', s)
    s = re.sub(r'data-commit="[^"]*"', 'data-commit="NORM"', s)
    s = re.sub(r'data-commit-msg="[^"]*"', 'data-commit-msg="NORM"', s)
    return s


def _build_one(spec: Dict[str, object], target_path: Path) -> None:
    cmd = [
        sys.executable, str(GEN),
        "--old", str(spec["old"]),
        "--new", str(spec["new"]),
        "--notes", str(spec["notes"]),
        "--prev-review", str(spec["prev_review"]),
        "--strict",
        "--no-update-check",
        "--title", str(spec["title"]),
        "--subtitle", str(spec["subtitle"]),
        "-o", str(target_path),
    ]
    if spec.get("rules"):
        cmd.extend(["--rules", str(spec["rules"])])
    proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if proc.returncode != 0:
        print(f"FAILED building {spec['out']}:", file=sys.stderr)
        if proc.stdout:
            print(proc.stdout, file=sys.stderr)
        if proc.stderr:
            print(proc.stderr, file=sys.stderr)
        sys.exit(proc.returncode)


def _fix_demo_context_name(html_path: Path, display_name: str) -> None:
    """Ensure demo built into a temp path still advertises its real docs/ filename."""
    txt = html_path.read_text(encoding="utf-8")
    txt = re.sub(
        r'("reviewFileName":\s*")[^"]+(")',
        rf"\g<1>{display_name}\g<2>",
        txt,
        count=1,
    )
    html_path.write_text(txt, encoding="utf-8")


def _inject_demo_tour(html_path: Path) -> None:
    """Inject shared homepage live-demo guided tour CSS and JS before </style> and </body>."""
    txt = html_path.read_text(encoding="utf-8")
    css = TOUR_CSS_PATH.read_text(encoding="utf-8").strip()
    js = TOUR_JS_PATH.read_text(encoding="utf-8").strip()

    assert "</style>" in txt, f"Missing </style> marker in {html_path}"
    assert "</body>" in txt, f"Missing </body> marker in {html_path}"

    txt = txt.replace("</style>", f"\n\n{css}\n</style>", 1)
    body_idx = txt.rfind("</body>")
    txt = txt[:body_idx] + f"<script>\n{js}\n</script>\n" + txt[body_idx:]
    html_path.write_text(txt, encoding="utf-8")


def _collect_runtime_zip_entries() -> List[Path]:
    """Return sorted runtime-only repository files to include in docs/ai-doc-diff.zip."""
    entries: List[Path] = []
    for rel in RUNTIME_FILES:
        p = ROOT / rel
        if p.is_file():
            entries.append(p)
    pkg_dir = ROOT / "ai_doc_diff"
    if pkg_dir.is_dir():
        for p in sorted(pkg_dir.rglob("*")):
            if not p.is_file():
                continue
            if "__pycache__" in p.parts or p.suffix in {".pyc", ".pyo"}:
                continue
            entries.append(p)
    entries.sort(key=lambda path: path.relative_to(ROOT).as_posix())
    return entries


def _build_runtime_zip(target_path: Path) -> None:
    """Build a deterministic lightweight runtime ZIP for direct-mirror installation."""
    with zipfile.ZipFile(target_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for src in _collect_runtime_zip_entries():
            arcname = src.relative_to(ROOT).as_posix()
            info = zipfile.ZipInfo(filename=arcname, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, src.read_bytes())


def main() -> None:
    parser = argparse.ArgumentParser(description="Build or check interactive demo HTML files and direct mirror assets under docs/.")
    parser.add_argument("--check", action="store_true", help="Fail if committed docs/demo*.html or mirror assets differ from freshly built outputs")
    args = parser.parse_args()

    if args.check:
        stale: List[str] = []
        with tempfile.TemporaryDirectory() as td:
            for spec in DEMOS:
                out_path: Path = spec["out"]  # type: ignore[assignment]
                if not out_path.exists():
                    stale.append(f"{out_path.relative_to(ROOT)} (missing)")
                    continue
                tmp_out = Path(td) / out_path.name
                _build_one(spec, tmp_out)
                _fix_demo_context_name(tmp_out, out_path.name)
                _inject_demo_tour(tmp_out)
                if _normalize_for_compare(out_path.read_text(encoding="utf-8")) != _normalize_for_compare(tmp_out.read_text(encoding="utf-8")):
                    stale.append(str(out_path.relative_to(ROOT)))

            root_skill = ROOT / "SKILL.md"
            if not DOCS_SKILL_PATH.exists():
                stale.append("docs/SKILL.md (missing)")
            elif DOCS_SKILL_PATH.read_bytes() != root_skill.read_bytes():
                stale.append("docs/SKILL.md")

            tmp_zip = Path(td) / DOCS_ZIP_PATH.name
            _build_runtime_zip(tmp_zip)
            if not DOCS_ZIP_PATH.exists():
                stale.append("docs/ai-doc-diff.zip (missing)")
            elif DOCS_ZIP_PATH.read_bytes() != tmp_zip.read_bytes():
                stale.append("docs/ai-doc-diff.zip")

        if stale:
            print("[ERROR] Committed docs assets are stale:", ", ".join(stale), file=sys.stderr)
            print("Run: python3 scripts/build_demos.py", file=sys.stderr)
            sys.exit(1)
        print(f"[OK] All {len(DEMOS)} demo HTML files plus docs/SKILL.md and docs/ai-doc-diff.zip are in sync.")
        return

    with tempfile.TemporaryDirectory() as td:
        for spec in DEMOS:
            out_path = spec["out"]  # type: ignore[assignment]
            tmp_out = Path(td) / out_path.name
            _build_one(spec, tmp_out)
            _fix_demo_context_name(tmp_out, out_path.name)
            _inject_demo_tour(tmp_out)
            shutil.copyfile(tmp_out, out_path)
            print(f"Built {out_path.relative_to(ROOT)} ({out_path.stat().st_size:,} bytes)")

        shutil.copyfile(ROOT / "SKILL.md", DOCS_SKILL_PATH)
        print(f"Mirrored {DOCS_SKILL_PATH.relative_to(ROOT)} ({DOCS_SKILL_PATH.stat().st_size:,} bytes)")

        tmp_zip = Path(td) / DOCS_ZIP_PATH.name
        _build_runtime_zip(tmp_zip)
        shutil.copyfile(tmp_zip, DOCS_ZIP_PATH)
        print(f"Built {DOCS_ZIP_PATH.relative_to(ROOT)} ({DOCS_ZIP_PATH.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
