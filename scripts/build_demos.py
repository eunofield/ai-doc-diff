#!/usr/bin/env python3
"""Deterministically build (or verify) all interactive demo HTML files under docs/."""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Dict, List

ROOT = Path(__file__).resolve().parent.parent
GEN = ROOT / "generate_diff.py"
TOUR_CSS_PATH = ROOT / "scripts" / "demo_tour.css"
TOUR_JS_PATH = ROOT / "scripts" / "demo_tour.js"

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


def main() -> None:
    parser = argparse.ArgumentParser(description="Build or check interactive demo HTML files under docs/.")
    parser.add_argument("--check", action="store_true", help="Fail if committed docs/demo*.html differ from freshly built outputs")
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
        if stale:
            print("[ERROR] Committed demo HTML files are stale:", ", ".join(stale), file=sys.stderr)
            print("Run: python3 scripts/build_demos.py", file=sys.stderr)
            sys.exit(1)
        print(f"[OK] All {len(DEMOS)} demo HTML files are in sync with template.html and examples/.")
        return

    import shutil
    with tempfile.TemporaryDirectory() as td:
        for spec in DEMOS:
            out_path = spec["out"]  # type: ignore[assignment]
            tmp_out = Path(td) / out_path.name
            _build_one(spec, tmp_out)
            _fix_demo_context_name(tmp_out, out_path.name)
            _inject_demo_tour(tmp_out)
            shutil.copyfile(tmp_out, out_path)
            print(f"Built {out_path.relative_to(ROOT)} ({out_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
