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
        if fpath.suffix.lower() in {".png", ".jpg", ".jpeg", ".gif", ".ico", ".pdf", ".woff2", ".zip"}:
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
            "--no-update-check",
            "--title", "Smoke Test Diff",
            "-o", str(out_html),
        ])
        size = out_html.stat().st_size
        assert size > 50_000, f"Unexpectedly small output HTML: {size} bytes"
        html_text = out_html.read_text(encoding="utf-8")
        assert '<script id="review-state" type="application/json">' in html_text, "Missing #review-state script"
        assert "{{REVIEW_STATE_JSON}}" not in html_text, "Unreplaced {{REVIEW_STATE_JSON}}"
        assert "{{APP_VERSION}}" not in html_text, "Unreplaced {{APP_VERSION}}"
        assert "{{UPDATE_CONFIG_JSON}}" not in html_text, "Unreplaced {{UPDATE_CONFIG_JSON}}"
        assert '"enabled": false' in html_text, "Expected --no-update-check to disable HTML update check"
        print(f"[OK] --strict end-to-end generation passed ({size:,} bytes).")

        import json
        saved_state = {
            "version": 1,
            "updatedAt": "2026-12-18T00:00:00.000Z",
            "notes": {
                "n1": {"status": "approved", "comment": "", "title": "术语统一", "section": "sec-1"},
                "n2": {"status": "revise", "comment": "这一句例子再具体一点", "title": "论证展开", "section": "sec-2"},
            },
            "sections": {"sec-1": True},
        }
        saved_html = pathlib.Path(tmpdir) / "saved_review.html"
        saved_html.write_text(
            re.sub(
                r'(<script\s+id="review-state"\s+type="application/json">)([\s\S]*?)(</script>)',
                lambda m: m.group(1) + "\n" + json.dumps(saved_state, ensure_ascii=False, indent=2) + "\n" + m.group(3),
                html_text,
                count=1,
            ),
            encoding="utf-8",
        )
        read_proc = run([sys.executable, gen, "--read-review", str(saved_html)])
        summary = json.loads(read_proc.stdout)
        assert summary["counts"]["approved"] == 1, f"Expected 1 approved, got {summary}"
        assert summary["counts"]["revise"] == 1, f"Expected 1 revise, got {summary}"
        assert summary["counts"]["checked_sections"] == 1, f"Expected 1 checked section, got {summary}"
        assert summary["revise"][0]["comment"] == "这一句例子再具体一点"
        print("[OK] --read-review extraction passed.")

        next_html = pathlib.Path(tmpdir) / "next_round.html"
        run([
            sys.executable, gen,
            "--old", old_md,
            "--new", new_md,
            "--notes", notes,
            "--rules", rules,
            "--prev-review", str(saved_html),
            "--strict",
            "--no-update-check",
            "--title", "Next Round Diff",
            "-o", str(next_html),
        ])
        next_read = run([sys.executable, gen, "--read-review", str(next_html)])
        next_summary = json.loads(next_read.stdout)
        assert next_summary["counts"] == summary["counts"], f"Round-trip mismatch: {next_summary}"
        print("[OK] --prev-review round-trip inheritance passed.")


def check_version_and_update():
    """Verify VERSION, generate_diff.py --version, docs/version.json sync and SemVer comparison."""
    import json
    sys.path.insert(0, str(ROOT))
    import generate_diff

    ver_file = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
    manifest = json.loads((ROOT / "docs" / "version.json").read_text(encoding="utf-8"))
    cli_ver = run([sys.executable, str(ROOT / "generate_diff.py"), "--version"]).stdout.strip()

    assert ver_file == generate_diff.FALLBACK_VERSION, f"VERSION ({ver_file}) != FALLBACK_VERSION ({generate_diff.FALLBACK_VERSION})"
    assert ver_file == manifest.get("version"), f"VERSION ({ver_file}) != docs/version.json ({manifest.get('version')})"
    assert cli_ver == f"ai-doc-diff {ver_file}", f"Unexpected --version output: {cli_ver!r}"

    assert generate_diff.is_newer_version("1.0.1", "1.0.0")
    assert generate_diff.is_newer_version("1.10.0", "1.2.0")
    assert generate_diff.is_newer_version("v2.0.0", "1.9.9")
    assert not generate_diff.is_newer_version("1.0.0", "1.0.0")
    assert not generate_diff.is_newer_version("0.9.9", "1.0.0")
    assert generate_diff.check_for_update_cli(ver_file, disabled=True) is None
    prompt = generate_diff.build_ai_upgrade_prompt("1.1.0")
    assert "v1.1.0" in prompt and "SKILL.md" in prompt and "git pull --ff-only" in prompt
    print(f"[OK] Version sync, SemVer & AI upgrade prompt check passed (v{ver_file}).")


def check_inline_js_syntax():
    """Verify inline <script> blocks in demo HTML files and docs/main.js parse cleanly."""
    import shutil
    jsc = pathlib.Path("/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc")
    node = shutil.which("node")
    if not jsc.exists() and not node:
        print("[SKIP] Neither jsc nor node found for JS syntax check.")
        return

    def _check_js(code_str, label):
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
            if jsc.exists():
                f.write("function __syntaxCheck() {\n" + code_str + "\n}\n")
            else:
                f.write(code_str)
            fname = f.name
        try:
            cmd = [str(jsc), fname] if jsc.exists() else [node, "--check", fname]
            proc = subprocess.run(cmd, capture_output=True, text=True)
            if proc.returncode != 0:
                print(f"JS syntax error in {label}:\n{proc.stdout}\n{proc.stderr}")
                sys.exit(1)
        finally:
            pathlib.Path(fname).unlink(missing_ok=True)

    checked = 0
    demo_paths = [
        ROOT / "docs" / "demo.html",
        ROOT / "docs" / "demo-business.html",
        ROOT / "docs" / "demo-academic.html",
    ]
    for demo_html in demo_paths:
        if not demo_html.exists():
            continue
        html = demo_html.read_text(encoding="utf-8")
        scripts = re.findall(r'<script(?:\s+[^>]*)?>([\s\S]*?)</script>', html)
        for idx, s in enumerate(scripts):
            st = s.strip()
            if not st or st.startswith("{") or st.startswith("["):
                continue
            _check_js(st, f"{demo_html.relative_to(ROOT)} script #{idx}")
            checked += 1

    # Also verify inline JS in freshly generated HTML from template.html
    with tempfile.TemporaryDirectory() as tmpdir:
        gen_html = pathlib.Path(tmpdir) / "js_check.html"
        run([
            sys.executable, str(ROOT / "generate_diff.py"),
            "--old", str(ROOT / "examples" / "sample_old.md"),
            "--new", str(ROOT / "examples" / "sample_new.md"),
            "--no-update-check",
            "-o", str(gen_html),
        ])
        scripts = re.findall(r'<script(?:\s+[^>]*)?>([\s\S]*?)</script>', gen_html.read_text(encoding="utf-8"))
        for idx, s in enumerate(scripts):
            st = s.strip()
            if not st or st.startswith("{") or st.startswith("["):
                continue
            _check_js(st, f"generated template.html script #{idx}")
            checked += 1

    main_js = ROOT / "docs" / "main.js"
    if main_js.exists():
        _check_js(main_js.read_text(encoding="utf-8"), "docs/main.js")
        checked += 1

    print(f"[OK] Inline JS syntax check passed ({checked} scripts).")


def check_build_consistency():
    """Verify generated template.html and docs/demo*.html match modular sources."""
    run([sys.executable, str(ROOT / "scripts" / "build_template.py"), "--check"])
    print("[OK] scripts/build_template.py --check passed.")
    run([sys.executable, str(ROOT / "scripts" / "build_demos.py"), "--check"])
    print("[OK] scripts/build_demos.py --check passed.")


def check_docs_copy_parity():
    """Ensure COPY.zh and COPY.en in docs/main.js expose identical key sets."""
    main_js = ROOT / "docs" / "main.js"
    if not main_js.exists():
        return
    src = main_js.read_text(encoding="utf-8")
    m_zh = re.search(r"\bzh\s*:\s*\{([\s\S]*?)\n\s*\},\s*\n\s*en\s*:\s*\{", src)
    m_en = re.search(r"\ben\s*:\s*\{([\s\S]*?)\n\s*\}\s*\n\s*\};", src)
    assert m_zh and m_en, "Failed to locate COPY.zh / COPY.en blocks in docs/main.js"
    key_re = re.compile(r"^\s*([a-zA-Z0-9_]+)\s*:", re.M)
    zh_keys = set(key_re.findall(m_zh.group(1)))
    en_keys = set(key_re.findall(m_en.group(1)))
    missing_in_en = sorted(zh_keys - en_keys)
    missing_in_zh = sorted(en_keys - zh_keys)
    if missing_in_en or missing_in_zh:
        print("docs/main.js COPY key mismatch:")
        if missing_in_en:
            print("  Missing in en:", missing_in_en)
        if missing_in_zh:
            print("  Missing in zh:", missing_in_zh)
        sys.exit(1)
    print(f"[OK] docs/main.js COPY zh/en parity passed ({len(zh_keys)} keys).")


def _find_chrome_binary():
    import os
    import shutil
    candidates = [
        os.environ.get("CHROME_PATH"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        "/usr/bin/google-chrome",
        "/usr/bin/google-chrome-stable",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/snap/bin/chromium",
    ]
    for cand in candidates:
        if not cand:
            continue
        try:
            if pathlib.Path(cand).exists():
                return cand
        except OSError:
            continue
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        found = shutil.which(name)
        if found:
            return found
    return None


def check_browser_e2e():
    """Run headless Chrome E2E tests when Node and Chrome/Chromium are available."""
    import shutil
    e2e = ROOT / "tests" / "test_browser_e2e.mjs"
    if not e2e.exists():
        return
    node = shutil.which("node")
    chrome = _find_chrome_binary()
    if not node or not chrome:
        print("[SKIP] Node or Chrome/Chromium unavailable; skipping browser E2E test in smoke_test.py.")
        return
    run([node, str(e2e)])
    print("[OK] tests/test_browser_e2e.mjs passed.")


def check_format_tests():
    test_formats = ROOT / "tests" / "test_formats.py"
    if test_formats.exists():
        run([sys.executable, str(test_formats)])
        print("[OK] tests/test_formats.py passed.")


if __name__ == "__main__":
    check_public_hygiene()
    check_version_and_update()
    check_build_consistency()
    check_docs_copy_parity()
    check_cli_smoke()
    check_inline_js_syntax()
    check_format_tests()
    check_browser_e2e()
    print("All ai-doc-diff smoke tests passed.")
