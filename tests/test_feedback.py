#!/usr/bin/env python3
"""Unit and CLI tests for the zero-dependency feedback module."""

from __future__ import annotations

import io
import json
import pathlib
import platform
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ai_doc_diff import feedback


class _FakeHttpResponse:
    def __init__(self, body: str, status: int = 200) -> None:
        self._raw = body.encode("utf-8")
        self.status = status

    def read(self) -> bytes:
        return self._raw

    def __enter__(self) -> "_FakeHttpResponse":
        return self

    def __exit__(self, *args: object) -> bool:
        return False


class FeedbackModuleTest(unittest.TestCase):
    def test_safe_env_whitelist_excludes_hostname_and_user(self) -> None:
        env = feedback.collect_safe_env("DOCX")
        self.assertEqual(set(env.keys()), {"os", "python_version", "client", "doc_format"})
        self.assertEqual(env["doc_format"], "docx")
        node_name = platform.node()
        if node_name and len(node_name) >= 3:
            self.assertNotIn(node_name, json.dumps(env))

        # Unknown format string must be omitted rather than sent verbatim.
        env_unknown = feedback.collect_safe_env("secret-file.xyz")
        self.assertNotIn("doc_format", env_unknown)

    def test_pii_and_secret_hard_blocking(self) -> None:
        cases = [
            ("macos_path", "/Users/" + "alice/docs/secret.md"),
            ("linux_path", "/home/" + "bob/work/a.tex"),
            ("windows_path", "C:\\Users\\" + "carol\\paper.docx"),
            ("unc_path", "\\\\fileserver\\share\\doc.md"),
            ("file_url", "file:///tmp/review.html"),
            ("email", "author" + "@example.com"),
            ("cn_phone", "138" + "00138000"),
            ("private_ipv4", "192.168." + "1.20"),
            ("sk_key", "sk-" + "A" * 24),
            ("ghp_token", "ghp_" + "B" * 24),
            ("jwt", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk"),
            ("pem_key", "-----BEGIN RSA PRIVATE KEY-----"),
        ]
        for label, sample in cases:
            with self.subTest(label=label):
                _, issues, _ = feedback.build_feedback_payload(
                    category="bug",
                    title="Synthetic issue",
                    summary=f"Observed problem with {sample}",
                )
                self.assertTrue(issues, f"expected PII blocker for {label}")
                joined = "\n".join(issues)
                self.assertNotIn(sample, joined, "diagnostic must not echo raw secret/PII value")

    def test_utf8_byte_limit_enforced_for_cjk(self) -> None:
        payload, issues, _ = feedback.build_feedback_payload(
            category="layout",
            title="中文超长测试",
            summary="汉" * 1950,
            repro="测" * 300,
        )
        self.assertTrue(any("超过上限" in i for i in issues))
        raw_bytes = len(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        self.assertGreater(raw_bytes, feedback.MAX_FEEDBACK_BYTES)

    def test_endpoint_validation(self) -> None:
        self.assertEqual(
            feedback.resolve_feedback_endpoint("https://feedback.example.com/api/v1/submit"),
            "https://feedback.example.com/api/v1/submit",
        )
        self.assertEqual(
            feedback.resolve_feedback_endpoint("http://127.0.0.1:18788/api/v1/submit"),
            "http://127.0.0.1:18788/api/v1/submit",
        )
        with self.assertRaises(ValueError):
            feedback.resolve_feedback_endpoint("http://example.com/api/v1/submit")

    def test_submit_requires_matching_confirm_hash(self) -> None:
        payload, issues, _ = feedback.build_feedback_payload(
            category="parser",
            title="Minimal table issue",
            summary="Two-column synthetic markdown table loses alignment.",
            repro="| a | b |\n| - | - |\n| 1 | 2 |",
            doc_format="md",
        )
        self.assertEqual(issues, [])
        with mock.patch("urllib.request.urlopen") as mocked_open:
            res_missing = feedback.submit_feedback(payload, confirm_hash="")
            res_wrong = feedback.submit_feedback(payload, confirm_hash="000000000000")
            mocked_open.assert_not_called()
        self.assertFalse(res_missing["ok"])
        self.assertTrue(res_missing["blocked"])
        self.assertFalse(res_wrong["ok"])
        self.assertTrue(res_wrong["blocked"])

    def test_submit_success_mock(self) -> None:
        payload, issues, confirm_hash = feedback.build_feedback_payload(
            category="template",
            title="Dark mode border contrast",
            summary="Synthetic card border is faint in dark mode.",
            expected="Higher contrast border.",
        )
        self.assertEqual(issues, [])
        fake_resp = _FakeHttpResponse(json.dumps({"ok": True, "id": "FB-20261220-ABC123", "sanitized": False}), 201)
        with mock.patch("urllib.request.urlopen", return_value=fake_resp) as mocked_open:
            res = feedback.submit_feedback(
                payload,
                confirm_hash=confirm_hash,
                endpoint="https://feedback.eunofield.com/api/v1/submit",
            )
            mocked_open.assert_called_once()
        self.assertTrue(res["ok"])
        self.assertEqual(res["id"], "FB-20261220-ABC123")

    def test_submit_offline_and_http_error_fallback(self) -> None:
        payload, issues, confirm_hash = feedback.build_feedback_payload(
            category="ux",
            title="Filter pill wrap",
            summary="Synthetic toolbar wraps on narrow viewport.",
        )
        self.assertEqual(issues, [])

        # Explicit disabled mode
        res_disabled = feedback.submit_feedback(payload, confirm_hash=confirm_hash, disabled=True)
        self.assertFalse(res_disabled["ok"])
        self.assertTrue(res_disabled["offline_fallback"])
        self.assertIn("draft_json", res_disabled)

        # Network unreachable
        with mock.patch("urllib.request.urlopen", side_effect=urllib.error.URLError("offline")):
            res_offline = feedback.submit_feedback(payload, confirm_hash=confirm_hash)
        self.assertFalse(res_offline["ok"])
        self.assertTrue(res_offline["offline_fallback"])
        self.assertIn("draft_json", res_offline)

        # Server 500
        err_stream = io.BytesIO(json.dumps({"ok": False, "error": "boom"}).encode("utf-8"))
        http_err = urllib.error.HTTPError(
            "https://feedback.eunofield.com/api/v1/submit", 500, "Server Error", {}, err_stream
        )
        with mock.patch("urllib.request.urlopen", side_effect=http_err):
            res_500 = feedback.submit_feedback(payload, confirm_hash=confirm_hash)
        self.assertFalse(res_500["ok"])
        self.assertTrue(res_500["offline_fallback"])
        self.assertEqual(res_500["status"], 500)

    def test_cli_draft_never_connects_and_submit_blocks_bad_hash(self) -> None:
        gen = str(ROOT / "generate_diff.py")
        with tempfile.TemporaryDirectory() as tmpdir:
            draft_path = pathlib.Path(tmpdir) / "draft.json"
            proc_draft = subprocess.run(
                [
                    sys.executable,
                    gen,
                    "--feedback-draft",
                    "--feedback-category",
                    "layout",
                    "--feedback-title",
                    "Synthetic split view width",
                    "--feedback-summary",
                    "Minimal sample exhibits uneven split columns.",
                    "--feedback-doc-format",
                    "md",
                    "--feedback-out",
                    str(draft_path),
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_draft.returncode, 0, proc_draft.stderr)
            self.assertIn("尚未联网发送", proc_draft.stdout)
            saved = json.loads(draft_path.read_text(encoding="utf-8"))
            self.assertIn("confirm_hash", saved)
            self.assertEqual(len(saved["confirm_hash"]), 12)

            # Submit with wrong hash must exit non-zero cleanly without hitting network.
            proc_bad = subprocess.run(
                [
                    sys.executable,
                    gen,
                    "--feedback-submit",
                    "--feedback-file",
                    str(draft_path),
                    "--feedback-confirm",
                    "wronghash123",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertNotEqual(proc_bad.returncode, 0)
            self.assertIn("不匹配", proc_bad.stdout)

            # Submit with --no-feedback gracefully falls back with local draft JSON.
            proc_off = subprocess.run(
                [
                    sys.executable,
                    gen,
                    "--feedback-submit",
                    "--feedback-file",
                    str(draft_path),
                    "--feedback-confirm",
                    saved["confirm_hash"],
                    "--no-feedback",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertNotEqual(proc_off.returncode, 0)
            out_json = json.loads(proc_off.stdout)
            self.assertTrue(out_json["offline_fallback"])
            self.assertIn("draft_json", out_json)


if __name__ == "__main__":
    unittest.main()
