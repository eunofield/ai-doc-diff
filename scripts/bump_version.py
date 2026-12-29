#!/usr/bin/env python3
"""Atomically bump ai-doc-diff version across VERSION, ai_doc_diff/version.py, and docs/version.json."""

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

    # 2. ai_doc_diff/version.py FALLBACK_VERSION
    ver_mod_file = ROOT / "ai_doc_diff" / "version.py"
    ver_mod_text = ver_mod_file.read_text(encoding="utf-8")
    updated_ver_mod, count = re.subn(
        r'^(FALLBACK_VERSION\s*=\s*")[^"]+(")',
        rf"\g<1>{ver}\g<2>",
        ver_mod_text,
        count=1,
        flags=re.M,
    )
    if count != 1:
        sys.exit("Error: 未在 ai_doc_diff/version.py 中找到 FALLBACK_VERSION 常量")
    ver_mod_file.write_text(updated_ver_mod, encoding="utf-8")

    # 3. docs/version.json
    manifest_file = ROOT / "docs" / "version.json"
    manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
    manifest["version"] = ver
    manifest["released"] = args.date
    if args.summary.strip():
        manifest["summary"] = args.summary.strip()
    manifest_file.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # 4. docs/index.html & README.md (optional version markers)
    synced_extra = []
    index_file = ROOT / "docs" / "index.html"
    if index_file.exists():
        idx_text = index_file.read_text(encoding="utf-8")
        new_idx, n_idx = re.subn(
            r'(<[^>]+data-app-version[^>]*>)v?[0-9]+\.[0-9]+\.[0-9]+(</[^>]+>)',
            rf"\g<1>v{ver}\g<2>",
            idx_text,
        )
        if n_idx:
            index_file.write_text(new_idx, encoding="utf-8")
            synced_extra.append("docs/index.html")

    for rd_name, rd_pat in (
        ("README.md", r'(\*\*Current Version\*\*:\s*`v)[0-9]+\.[0-9]+\.[0-9]+(`)'),
        ("README.zh-CN.md", r'(\*\*当前版本\*\*：`v)[0-9]+\.[0-9]+\.[0-9]+(`)'),
    ):
        readme_file = ROOT / rd_name
        if readme_file.exists():
            rd_text = readme_file.read_text(encoding="utf-8")
            new_rd, n_rd = re.subn(rd_pat, rf"\g<1>{ver}\g<2>", rd_text)
            if n_rd:
                readme_file.write_text(new_rd, encoding="utf-8")
                synced_extra.append(rd_name)

    print(f"Updated version to v{ver} ({args.date}):")
    print("  - VERSION")
    print("  - ai_doc_diff/version.py (FALLBACK_VERSION)")
    print("  - docs/version.json")
    for extra in synced_extra:
        print(f"  - {extra}")
    print("\n下一步建议：")
    print(f"  1. 在 CHANGELOG.md 顶部补充 [{ver}] - {args.date} 的更新说明")
    print("  2. 运行 python3 scripts/build_template.py 与 python3 scripts/build_demos.py 重建模板与示例页面")
    print("  3. 运行 python3 tests/smoke_test.py 校验同步、构建一致性与浏览器 E2E 回归")
    print(
        "  4. 审阅差异后显式暂存提交并打标签："
        "git add VERSION ai_doc_diff/version.py docs/version.json docs/index.html README.md README.zh-CN.md CHANGELOG.md "
        "template.html docs/demo.html docs/demo-business.html docs/demo-academic.html docs/SKILL.md docs/ai-doc-diff.zip "
        f"&& git commit -m 'release: v{ver}' && git tag -a v{ver} -m 'Release v{ver}' "
        f"&& git push origin main && git push origin v{ver}"
    )


if __name__ == "__main__":
    main()
