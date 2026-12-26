#!/usr/bin/env python3
"""Assemble standalone template.html deterministically from modular frontend/ sources."""

from __future__ import annotations

import argparse
import sys
import base64
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"
BASE_HTML = FRONTEND_DIR / "base.html"
CSS_DIR = FRONTEND_DIR / "css"
JS_DIR = FRONTEND_DIR / "js"
OUT_TEMPLATE = ROOT / "template.html"
SUPPORT_QR_SVG = ROOT / "docs" / "afdian-item-qr.svg"


def _svg_data_uri(path: Path) -> str:
    if not path.exists():
        return ""
    return "data:image/svg+xml;base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def build_template_text() -> str:
    base = BASE_HTML.read_text(encoding="utf-8")
    css_parts = [p.read_text(encoding="utf-8").strip() for p in sorted(CSS_DIR.glob("*.css"))]
    js_parts = [p.read_text(encoding="utf-8").strip() for p in sorted(JS_DIR.glob("*.js"))]
    css_bundle = "\n\n".join(css_parts) + "\n"
    js_bundle = "\n\n".join(js_parts) + "\n"
    fallback_qr = _svg_data_uri(SUPPORT_QR_SVG)
    qr1 = _svg_data_uri(ROOT / "docs" / "afdian-qr-1.svg") or fallback_qr
    qr5 = _svg_data_uri(ROOT / "docs" / "afdian-qr-5.svg") or fallback_qr
    qr15 = _svg_data_uri(ROOT / "docs" / "afdian-qr-15.svg") or fallback_qr
    qr30 = _svg_data_uri(ROOT / "docs" / "afdian-qr-30.svg") or fallback_qr
    return (
        base.replace("{{STYLE_BUNDLE}}", css_bundle)
        .replace("{{SCRIPT_BUNDLE}}", js_bundle)
        .replace("{{SUPPORT_QR_DATA_URI}}", fallback_qr)
        .replace("{{SUPPORT_QR_1_DATA_URI}}", qr1)
        .replace("{{SUPPORT_QR_5_DATA_URI}}", qr5)
        .replace("{{SUPPORT_QR_15_DATA_URI}}", qr15)
        .replace("{{SUPPORT_QR_30_DATA_URI}}", qr30)
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Build or verify template.html from frontend/ sources.")
    parser.add_argument("--check", action="store_true", help="Exit non-zero if template.html is out of sync with frontend/")
    args = parser.parse_args()

    built = build_template_text()
    if args.check:
        if not OUT_TEMPLATE.exists():
            print(f"[ERROR] Missing {OUT_TEMPLATE}", file=sys.stderr)
            sys.exit(1)
        current = OUT_TEMPLATE.read_text(encoding="utf-8")
        if current != built:
            print("[ERROR] template.html is out of sync with frontend/. Run: python3 scripts/build_template.py", file=sys.stderr)
            sys.exit(1)
        print(f"[OK] template.html is in sync with frontend/ ({len(built):,} bytes).")
        return

    OUT_TEMPLATE.write_text(built, encoding="utf-8")
    print(f"Built {OUT_TEMPLATE} ({len(built):,} bytes, {len(built.splitlines())} lines)")


if __name__ == "__main__":
    main()
