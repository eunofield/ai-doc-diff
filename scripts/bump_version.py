#!/usr/bin/env python3
"""Atomically bump ai-doc-diff version across VERSION, generate_diff.py, and docs/version.json."""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+$")


def main() -> None:
    parser = argparse.ArgumentParser(description="Bump ai-doc-diff SemVer across all version files.")
    parser.add_argument("version", help="New semantic version, e.g. 1.1.0")
    parser.add_argument("--summary", default="", help="Optional one-line release summary for docs/version.json")
    parser.add_argument("--date", default=date.today().isoformat(), help="Release date (YYYY-MM-DD, default: today)")
    args = parser.parse_args()

    ver = args.version.strip().lstrip("vV")
    if not SEMVER_RE.match(ver):
        sys.exit(f"Error: 版本号必须符合 X.Y.Z 格式（例如 1.1.0），当前输入：{args.version!r}")

    # 1. VERSION
    version_file = ROOT / "VERSION"
    version_file.write_text(f"{ver}\n", encoding="utf-8")

    # 2. generate_diff.py FALLBACK_VERSION
    gen_file = ROOT / "generate_diff.py"
    gen_text = gen_file.read_text(encoding="utf-8")
    updated_gen, count = re.subn(
        r'^(FALLBACK_VERSION\s*=\s*")[^"]+(")',
        rf"\g<1>{ver}\g<2>",
        gen_text,
        count=1,
        flags=re.M,
    )
    if count != 1:
        sys.exit("Error: 未在 generate_diff.py 中找到 FALLBACK_VERSION 常量")
    gen_file.write_text(updated_gen, encoding="utf-8")

    # 3. docs/version.json
    manifest_file = ROOT / "docs" / "version.json"
    manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
    manifest["version"] = ver
    manifest["released"] = args.date
    if args.summary.strip():
        manifest["summary"] = args.summary.strip()
    manifest_file.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"Updated version to v{ver} ({args.date}):")
    print("  - VERSION")
    print("  - generate_diff.py (FALLBACK_VERSION)")
    print("  - docs/version.json")
    print("\n下一步建议：")
    print(f"  1. 在 CHANGELOG.md 顶部补充 [{ver}] - {args.date} 的更新说明")
    print("  2. 运行 python3 tests/smoke_test.py 校验同步与回归")
    print(f"  3. 提交并打标签：git add -A && git commit -m 'release: v{ver}' && git tag v{ver} && git push && git push --tags")


if __name__ == "__main__":
    main()
