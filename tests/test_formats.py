#!/usr/bin/env python3
"""Stdlib test suite for multi-format extraction, cross-format diffing, and --list-sections."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import generate_diff as gd  # noqa: E402


def _make_docx(path: Path, body_xml: str) -> None:
    w_ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    styles_xml = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:styles xmlns:w="{w_ns}">'
        f'<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>'
        f'<w:style w:type="paragraph" w:styleId="2"><w:name w:val="标题 2"/></w:style>'
        f'<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/></w:style>'
        f'<w:style w:type="paragraph" w:styleId="CustomH1"><w:name w:val="MySection"/><w:basedOn w:val="Heading1"/></w:style>'
        f"</w:styles>"
    )
    doc_xml = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:document xmlns:w="{w_ns}"><w:body>{body_xml}</w:body></w:document>'
    )
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("word/styles.xml", styles_xml)
        zf.writestr("word/document.xml", doc_xml)


def _make_odt(path: Path, body_xml: str) -> None:
    office_ns = "urn:oasis:names:tc:opendocument:xmlns:office:1.0"
    text_ns = "urn:oasis:names:tc:opendocument:xmlns:text:1.0"
    table_ns = "urn:oasis:names:tc:opendocument:xmlns:table:1.0"
    content_xml = (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f'<office:document-content xmlns:office="{office_ns}" xmlns:text="{text_ns}" xmlns:table="{table_ns}">'
        f"<office:body><office:text>{body_xml}</office:text></office:body>"
        f"</office:document-content>"
    )
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("content.xml", content_xml)


def _make_epub(path: Path, chapters: list[tuple[str, str]]) -> None:
    container_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
        "<rootfiles>"
        '<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>'
        "</rootfiles></container>"
    )
    manifest_items = "\n".join(
        f'<item id="ch{i}" href="{name}" media-type="application/xhtml+xml"/>'
        for i, (name, _) in enumerate(chapters, 1)
    )
    spine_items = "\n".join(f'<itemref idref="ch{i}"/>' for i in range(1, len(chapters) + 1))
    opf_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<package xmlns="http://www.idpf.org/2007/opf" version="3.0">'
        f"<manifest>{manifest_items}</manifest>"
        f"<spine>{spine_items}</spine>"
        "</package>"
    )
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("META-INF/container.xml", container_xml)
        zf.writestr("OEBPS/content.opf", opf_xml)
        for name, xhtml in chapters:
            zf.writestr(f"OEBPS/{name}", xhtml)


class MultiFormatTests(unittest.TestCase):
    def _run_cli(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            [sys.executable, str(ROOT / "generate_diff.py"), *args],
            capture_output=True,
            text=True,
            check=True,
        )

    def test_docx_extraction_track_changes_table_and_cli(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            old_docx = td / "old.docx"
            new_docx = td / "new.docx"
            notes_json = td / "notes.json"
            out_html = td / "review.html"

            old_xml = (
                "<w:p><w:pPr><w:pStyle w:val=\"CustomH1\"/></w:pPr><w:r><w:t>研究报告</w:t></w:r></w:p>"
                "<w:p><w:pPr><w:pStyle w:val=\"2\"/></w:pPr><w:r><w:t>一、背景</w:t></w:r></w:p>"
                "<w:p><w:r><w:t>原始表述略显冗余。</w:t></w:r></w:p>"
                "<w:p><w:pPr><w:numPr><w:ilvl w:val=\"0\"/></w:numPr></w:pPr><w:r><w:t>旧列表项</w:t></w:r></w:p>"
                "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>指标</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>数值</w:t></w:r></w:p></w:tc></w:tr>"
                "<w:tr><w:tc><w:p><w:r><w:t>样本</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>100</w:t></w:r></w:p></w:tc></w:tr></w:tbl>"
            )
            new_xml = (
                "<w:p><w:pPr><w:pStyle w:val=\"CustomH1\"/></w:pPr><w:r><w:t>研究报告</w:t></w:r></w:p>"
                "<w:p><w:pPr><w:pStyle w:val=\"2\"/></w:pPr><w:r><w:t>一、背景</w:t></w:r></w:p>"
                "<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>精炼表述</w:t></w:r>"
                "<w:del><w:r><w:delText>已删修订文本</w:delText></w:r></w:del>"
                "<w:ins><w:r><w:t>直接聚焦核心结论。</w:t></w:r></w:ins></w:p>"
                "<w:p><w:pPr><w:pStyle w:val=\"Heading3\"/></w:pPr><w:r><w:t>小结</w:t></w:r></w:p>"
                "<w:p><w:pPr><w:numPr><w:ilvl w:val=\"0\"/></w:numPr></w:pPr><w:r><w:t>新列表项</w:t></w:r></w:p>"
                "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>指标</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>数值</w:t></w:r></w:p></w:tc></w:tr>"
                "<w:tr><w:tc><w:p><w:r><w:t>样本</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>200</w:t></w:r></w:p></w:tc></w:tr></w:tbl>"
            )
            _make_docx(old_docx, old_xml)
            _make_docx(new_docx, new_xml)

            extracted_new = gd.extract_docx(new_docx.read_bytes())
            self.assertIn("# 研究报告", extracted_new)
            self.assertIn("## 一、背景", extracted_new)
            self.assertIn("### 小结", extracted_new)
            self.assertIn("**精炼表述**直接聚焦核心结论。", extracted_new)
            self.assertNotIn("已删修订文本", extracted_new)
            self.assertIn("| 指标 | 数值 |", extracted_new)

            sec_res = self._run_cli("--old", str(old_docx), "--new", str(new_docx), "--list-sections")
            secs = json.loads(sec_res.stdout)
            self.assertEqual([s["section"] for s in secs], ["sec-1", "sec-2"])
            self.assertTrue(secs[1]["changed"])

            notes_json.write_text(
                json.dumps(
                    [
                        {
                            "id": "docx-s2",
                            "section": "sec-2",
                            "round": "语风精修",
                            "kind": "style",
                            "title": "收紧背景表述并更新样本数",
                            "anchors": ["精炼表述"],
                            "action": "删去冗余词并更新表格样本数",
                            "destination": "保留原位",
                            "reason": "让结论前置，样本数同步至最新统计。",
                        }
                    ],
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            self._run_cli(
                "--old", str(old_docx),
                "--new", str(new_docx),
                "--notes", str(notes_json),
                "--strict",
                "-o", str(out_html),
            )
            html_out = out_html.read_text(encoding="utf-8")
            self.assertIn("docx-s2", html_out)
            self.assertIn('<table class="preview-table">', html_out)
            self.assertIn('<h3 class="preview-h3">', html_out)
            self.assertIn("小结", html_out)

    def test_cross_format_docx_vs_md(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            old_docx = td / "draft.docx"
            new_md = td / "draft.md"
            out_html = td / "cross.html"
            _make_docx(
                old_docx,
                "<w:p><w:pPr><w:pStyle w:val=\"Heading1\"/></w:pPr><w:r><w:t>引言</w:t></w:r></w:p>"
                "<w:p><w:r><w:t>第一版文字。</w:t></w:r></w:p>",
            )
            new_md.write_text("# 引言\n\n第二版文字。\n", encoding="utf-8")
            self._run_cli("--old", str(old_docx), "--new", str(new_md), "-o", str(out_html))
            html_out = out_html.read_text(encoding="utf-8")
            self.assertIn("<del>一</del><ins>二</ins>", html_out)

    @unittest.skipUnless(shutil.which("textutil"), "macOS textutil not present")
    def test_legacy_doc_via_textutil(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            src_txt_old = td / "old.txt"
            src_txt_new = td / "new.txt"
            old_doc = td / "old.doc"
            new_doc = td / "new.doc"
            out_html = td / "doc_review.html"
            src_txt_old.write_text("旧版 Word 二进制文档第一段。\n", encoding="utf-8")
            src_txt_new.write_text("新版 Word 二进制文档第一段，补充说明。\n", encoding="utf-8")
            subprocess.run(["textutil", "-convert", "doc", "-output", str(old_doc), str(src_txt_old)], check=True)
            subprocess.run(["textutil", "-convert", "doc", "-output", str(new_doc), str(src_txt_new)], check=True)
            self._run_cli("--old", str(old_doc), "--new", str(new_doc), "-o", str(out_html))
            html_out = out_html.read_text(encoding="utf-8")
            self.assertIn("补充说明", html_out)

    def test_odt_html_epub_rtf_and_markup(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)

            # ODT
            old_odt = td / "old.odt"
            new_odt = td / "new.odt"
            _make_odt(old_odt, '<text:h text:outline-level="1">章一</text:h><text:p>旧内容</text:p>')
            _make_odt(
                new_odt,
                '<text:h text:outline-level="1">章一</text:h><text:p>新内容</text:p>'
                "<text:list><text:list-item><text:p>条目甲</text:p></text:list-item></text:list>",
            )
            self._run_cli("--old", str(old_odt), "--new", str(new_odt), "-o", str(td / "odt.html"))
            self.assertIn("条目甲", (td / "odt.html").read_text(encoding="utf-8"))

            # HTML
            old_html = td / "old.html"
            new_html = td / "new.html"
            old_html.write_text(
                "<html><head><style>body{}</style></head><body><h1>标题</h1><p>旧句</p><script>bad()</script></body></html>",
                encoding="utf-8",
            )
            new_html.write_text(
                "<html><body><h1>标题</h1><p><strong>新句</strong></p><blockquote>引文</blockquote></body></html>",
                encoding="utf-8",
            )
            self._run_cli("--old", str(old_html), "--new", str(new_html), "-o", str(td / "html.html"))
            out_h = (td / "html.html").read_text(encoding="utf-8")
            self.assertIn("<del>旧</del>", out_h)
            self.assertIn("新", out_h)
            self.assertIn("引文", out_h)
            self.assertNotIn("bad()", out_h)

            # EPUB
            old_ep = td / "old.epub"
            new_ep = td / "new.epub"
            _make_epub(old_ep, [("c1.xhtml", "<html><body><h1>第一章</h1><p>原段</p></body></html>")])
            _make_epub(new_ep, [("c1.xhtml", "<html><body><h1>第一章</h1><p>改段</p></body></html>")])
            self._run_cli("--old", str(old_ep), "--new", str(new_ep), "-o", str(td / "epub.html"))
            epub_html = (td / "epub.html").read_text(encoding="utf-8")
            self.assertIn("<del>原</del><ins>改</ins>", epub_html)
            self.assertIn("段", epub_html)

            # RTF (stdlib Chinese + codepage)
            rtf_bytes = (
                rb"{\rtf1\ansi\ansicpg936{\fonttbl{\f0 SimSun;}}{\*\generator Test;}"
                rb"\uc1 \u20013?\u25991?\'b2\'e2\'ca\'d4\par \u31532?\u20108?\u27573?\par}"
            )
            rtf_txt = gd.extract_rtf_stdlib(rtf_bytes)
            self.assertIn("中文测试", rtf_txt)
            self.assertIn("第二段", rtf_txt)
            self.assertNotIn("SimSun", rtf_txt)
            old_rtf = td / "old.rtf"
            new_rtf = td / "new.rtf"
            old_rtf.write_bytes(rb"{\rtf1\ansi\uc1 \u26087?\u25991?\par}")
            new_rtf.write_bytes(rb"{\rtf1\ansi\uc1 \u26032?\u25991?\par}")
            self._run_cli("--old", str(old_rtf), "--new", str(new_rtf), "-o", str(td / "rtf.html"))
            rtf_html = (td / "rtf.html").read_text(encoding="utf-8")
            self.assertIn("<del>旧</del><ins>新</ins>", rtf_html)
            self.assertIn("文", rtf_html)

            # RST / AsciiDoc / Org
            for ext, old_src, new_src in [
                ("rst", "Title\n=====\n\nOld text.\n", "Title\n=====\n\nNew text.\n"),
                ("adoc", "= Title\n\nOld text.\n", "= Title\n\nNew text.\n"),
                ("org", "#+TITLE: Title\n\n* Section\nOld text.\n", "#+TITLE: Title\n\n* Section\nNew text.\n"),
            ]:
                p1, p2 = td / f"a.{ext}", td / f"b.{ext}"
                p1.write_text(old_src, encoding="utf-8")
                p2.write_text(new_src, encoding="utf-8")
                self._run_cli("--old", str(p1), "--new", str(p2), "-o", str(td / f"{ext}.html"))
                self.assertIn("New", (td / f"{ext}.html").read_text(encoding="utf-8"))

            # TXT GB18030 & UTF-16
            t1 = td / "gb_old.txt"
            t2 = td / "u16_new.txt"
            t1.write_bytes("第一行中文。\n\n第二行。".encode("gb18030"))
            t2.write_bytes("第一行中文修订。\n\n第二行。".encode("utf-16"))
            self._run_cli("--old", str(t1), "--new", str(t2), "-o", str(td / "enc.html"))
            enc_html = (td / "enc.html").read_text(encoding="utf-8")
            self.assertIn("第一行中文", enc_html)
            self.assertIn("<ins>修订</ins>", enc_html)

    def test_md_rich_blocks_and_math_protection(self) -> None:
        html_list = gd.render_md_block("- 第一项\n- 第二项 $a * b$")
        self.assertIn('<ul class="preview-list">', html_list)
        self.assertIn("$a * b$", html_list)
        self.assertNotIn("<em>", html_list)

        html_quote = gd.render_md_block("> 引用 **重点**")
        self.assertIn('<blockquote class="mp-quote">', html_quote)
        self.assertIn("<strong>重点</strong>", html_quote)

    def test_reload_browser_tab_mocked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            html_file = Path(tmp) / "review out.html"
            html_file.write_text("<html></html>", encoding="utf-8")
            resolved = html_file.resolve()

            with mock.patch.object(gd.sys, "platform", "linux"), mock.patch.object(gd.subprocess, "run") as m_run:
                count, msg = gd.reload_browser_tab(html_file)
                self.assertEqual(count, 0)
                self.assertIn("仅支持 macOS", msg)
                m_run.assert_not_called()

            fake_ok = subprocess.CompletedProcess(args=["osascript"], returncode=0, stdout="1|Google Chrome\n", stderr="")
            with mock.patch.object(gd.sys, "platform", "darwin"), mock.patch.object(gd.subprocess, "run", return_value=fake_ok) as m_run:
                count, msg = gd.reload_browser_tab(html_file)
                self.assertEqual(count, 1)
                self.assertIn("Google Chrome", msg)
                cmd = m_run.call_args.args[0]
                self.assertEqual(cmd[0], "osascript")
                self.assertEqual(cmd[1], "-")
                self.assertEqual(cmd[2], resolved.as_uri())
                self.assertEqual(cmd[3], "file://" + str(resolved))
                script_text = m_run.call_args.kwargs["input"]
                self.assertNotIn("Microsoft Edge", script_text)

            with mock.patch.object(gd.sys, "platform", "darwin"), mock.patch.object(
                gd.subprocess, "run", side_effect=subprocess.TimeoutExpired(cmd=["osascript"], timeout=5)
            ):
                count, msg = gd.reload_browser_tab(html_file)
                self.assertEqual(count, 0)
                self.assertIn("超时", msg)

            fake_err = subprocess.CompletedProcess(args=["osascript"], returncode=1, stdout="", stderr="Not authorized")
            with mock.patch.object(gd.sys, "platform", "darwin"), mock.patch.object(gd.subprocess, "run", return_value=fake_err):
                count, msg = gd.reload_browser_tab(html_file)
                self.assertEqual(count, 0)
                self.assertIn("Not authorized", msg)

    def test_strict_audit_schema_validation(self) -> None:
        bad_notes = [
            {
                "id": "bad-1",
                "section": "sec-1",
                "type": "mod",
                "match": "原文",
                "provenance": {"kind": "new"},
                "reason": "仅填写了 reason 但缺少必填字段。",
            }
        ]
        bad_rules = [
            {
                "id": "rule-legacy",
                "label": "旧规则",
                "description": "缺少 ruleId / action / patterns",
            }
        ]
        warns = gd.audit_notes_and_rules(bad_notes, bad_rules, {"sec-1"})
        joined = "\n".join(warns)
        self.assertIn("'type'", joined)
        self.assertIn("'match'", joined)
        self.assertIn("缺少必填字段 title", joined)
        self.assertIn("缺少必填字段 action", joined)
        self.assertIn("provenance 必须为字符串", joined)
        self.assertIn("缺少必填字段 ruleId", joined)
        self.assertIn("缺少匹配模式", joined)

        good_notes = [
            {
                "id": "ok-1",
                "section": "sec-1",
                "round": "语风精修",
                "kind": "style",
                "title": "精简句式",
                "anchors": ["核心结论"],
                "action": "删去冗余副词",
                "destination": "保留原位",
                "reason": "让核心判断更直接清晰。",
            }
        ]
        good_rules = [
            {
                "ruleId": "rule-term-sync",
                "round": "术语升级",
                "title": "统一术语",
                "action": "替换旧术语",
                "destination": "保留原位",
                "reason": "保持全篇口径一致。",
                "patterns": ["新术语"],
            }
        ]
        self.assertEqual(gd.audit_notes_and_rules(good_notes, good_rules, {"sec-1"}), [])


    def test_read_review_batch_groups(self):
        state = {
            "version": 1,
            "updatedAt": "2026-12-19T00:00:00Z",
            "notes": {
                "n1": {"status": "revise", "comment": "统一改成更平实的表述", "batchGroup": "batch-100", "scopeType": "thread", "scopeLabel": "术语升级主线", "title": "处1", "section": "sec-1"},
                "n2": {"status": "revise", "comment": "统一改成更平实的表述", "batchGroup": "batch-100", "scopeType": "thread", "scopeLabel": "术语升级主线", "title": "处2", "section": "sec-2"},
                "n3": {"status": "revise", "comment": "补一处例证", "title": "处3", "section": "sec-3"},
                "n4": {"status": "revise", "comment": "补一处例证", "title": "处4", "section": "sec-4"},
                "n5": {"status": "revise", "comment": "单独修改意见", "title": "处5", "section": "sec-5"},
                "n6": {"status": "approved", "comment": "", "title": "处6", "section": "sec-6"},
            },
            "sections": {"sec-1": True},
        }
        summary = gd.format_review_summary(state)
        self.assertEqual(summary["counts"]["approved"], 1)
        self.assertEqual(summary["counts"]["revise"], 5)
        groups = summary.get("batch_revise_groups", [])
        self.assertEqual(len(groups), 2)
        by_comment = {g["comment"]: g for g in groups}
        self.assertEqual(by_comment["统一改成更平实的表述"]["batchGroup"], "batch-100")
        self.assertEqual(by_comment["统一改成更平实的表述"]["scopeType"], "thread")
        self.assertEqual(by_comment["统一改成更平实的表述"]["scopeLabel"], "术语升级主线")
        self.assertEqual(sorted(by_comment["统一改成更平实的表述"]["note_ids"]), ["n1", "n2"])
        self.assertEqual(by_comment["统一改成更平实的表述"]["count"], 2)
        self.assertEqual(by_comment["补一处例证"]["batchGroup"], "")
        self.assertEqual(sorted(by_comment["补一处例证"]["note_ids"]), ["n3", "n4"])


    def test_visual_image_embedding_and_fallback(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            svg_path = tmp / "diagram.svg"
            svg_path.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>', encoding="utf-8")
            gd._init_fig_render_ctx(True, "md", "", tmp)
            html_on = gd.render_md_block("![示意图](diagram.svg)")
            self.assertIn('class="mp-fig-visual"', html_on)
            self.assertIn("data:image/svg+xml;base64,", html_on)
            self.assertIn("示意图", html_on)

            # Disabled mode falls back gracefully without crashing
            gd._init_fig_render_ctx(False, "md", "", tmp)
            html_off = gd.render_md_block("![示意图](diagram.svg)")
            self.assertNotIn("data:image/svg+xml;base64,", html_off)

    def test_ai_handoff_modal_and_doc_context(self):
        import re
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            old_md = tmp / "old.md"
            new_md = tmp / "new.md"
            out_html = tmp / "review.html"
            old_md.write_text("# 第一节\n\n这是旧段落。\n", encoding="utf-8")
            new_md.write_text("# 第一节\n\n这是新段落。\n", encoding="utf-8")
            subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "generate_diff.py"),
                    "--old", str(old_md),
                    "--new", str(new_md),
                    "--out", str(out_html),
                    "--no-update-check",
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            html = out_html.read_text(encoding="utf-8")
            self.assertIn('id="btn-ai-handoff"', html)
            self.assertIn('📋 交给 AI', html)
            self.assertIn('💾 保存批注', html)
            self.assertIn('id="ai-ready-banner"', html)
            self.assertIn('复制存档指令', html)
            self.assertIn('id="ai-handoff-modal"', html)
            self.assertIn('id="ai-handoff-more"', html)
            self.assertIn('id="ai-handoff-copied-notice"', html)
            self.assertIn('id="ai-handoff-unsaved"', html)
            self.assertIn('@media (max-width: 1439px) and (min-width: 981px)', html)
            self.assertIn('@media (max-width: 640px)', html)
            self.assertIn('id="ai-handoff-save-btn"', html)
            self.assertIn('id="ai-handoff-init-details"', html)
            handoff_css_m = re.search(
                r'/\* AI Handoff Modal & All-Accepted Nudge Banner \*/(.*?)@media print',
                html,
                re.S,
            )
            self.assertIsNotNone(handoff_css_m)
            self.assertNotIn("var(--card", handoff_css_m.group(1))
            self.assertIn('id="doc-context-data"', html)
            self.assertNotIn("{{DOC_CONTEXT_JSON}}", html)
            m = re.search(
                r'<script\s+id="doc-context-data"\s+type="application/json">\s*(.*?)\s*</script>',
                html,
                re.S,
            )
            self.assertIsNotNone(m)
            ctx = json.loads(m.group(1))
            self.assertEqual(ctx["reviewFileName"], "review.html")
            self.assertFalse(ctx["isGitMode"])
            self.assertGreaterEqual(ctx["totalCount"], 1)

    def test_notes_carryover_sidecar_and_strict_guard(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            v1 = tmp_dir / "v1.md"
            v2 = tmp_dir / "v2.md"
            v1.write_text("# Intro\n\nOriginal paragraph.\n", encoding="utf-8")
            v2.write_text("# Intro\n\nUpdated paragraph.\n", encoding="utf-8")

            sample_notes = [
                {
                    "id": "n-1",
                    "section": "sec-1",
                    "round": "精修",
                    "kind": "mod",
                    "title": "更新段落表述",
                    "anchors": ["Updated paragraph"],
                    "action": "将 Original paragraph 改为 Updated paragraph",
                    "destination": "保留原位",
                    "reason": "测试自动继承与防回退保护。",
                    "thread": "t1",
                    "threadLabel": "主线精修",
                    "threadSummary": "测试修改脉络在刷新时的自动继承。",
                }
            ]
            notes_file = tmp_dir / "initial_notes.json"
            notes_file.write_text(json.dumps(sample_notes, ensure_ascii=False), encoding="utf-8")
            out_html = tmp_dir / "review.html"

            # 1) Initial build with explicit --notes
            subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "generate_diff.py"),
                    "--old", str(v1),
                    "--new", str(v2),
                    "--notes", str(notes_file),
                    "--strict",
                    "--no-update-check",
                    "-o", str(out_html),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertIn('"id": "n-1"', out_html.read_text(encoding="utf-8"))

            # 2) Regenerate WITHOUT --notes (with --prev-review): auto-carries over notes & threads
            res_carry = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "generate_diff.py"),
                    "--old", str(v1),
                    "--new", str(v2),
                    "--prev-review", str(out_html),
                    "--strict",
                    "--no-update-check",
                    "-o", str(out_html),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertIn("1 curated notes, 1 threads", res_carry.stdout)
            self.assertIn("自动继承 1 条批注", res_carry.stderr)

            # 3) Sidecar <out>.notes.json takes precedence when --notes is omitted
            sidecar = out_html.with_suffix(".notes.json")
            sidecar_notes = [dict(sample_notes[0], id="n-sidecar", title="侧车批注")]
            sidecar.write_text(json.dumps(sidecar_notes, ensure_ascii=False), encoding="utf-8")
            res_sidecar = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "generate_diff.py"),
                    "--old", str(v1),
                    "--new", str(v2),
                    "--prev-review", str(out_html),
                    "--strict",
                    "--no-update-check",
                    "-o", str(out_html),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertIn("自动加载侧车批注文件", res_sidecar.stderr)
            self.assertIn('"id": "n-sidecar"', out_html.read_text(encoding="utf-8"))
            sidecar.unlink()

            # 4) Passing empty --notes over existing notes fails under --strict
            empty_notes = tmp_dir / "empty.json"
            empty_notes.write_text("[]", encoding="utf-8")
            res_block = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "generate_diff.py"),
                    "--old", str(v1),
                    "--new", str(v2),
                    "--notes", str(empty_notes),
                    "--prev-review", str(out_html),
                    "--strict",
                    "--no-update-check",
                    "-o", str(out_html),
                ],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(res_block.returncode, 0)
            self.assertIn("--clear-notes", res_block.stderr)

            # 5) Explicit --clear-notes succeeds cleanly
            res_clear = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "generate_diff.py"),
                    "--old", str(v1),
                    "--new", str(v2),
                    "--prev-review", str(out_html),
                    "--clear-notes",
                    "--strict",
                    "--no-update-check",
                    "-o", str(out_html),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertIn("0 curated notes, 0 threads", res_clear.stdout)

    def test_multi_file_git_diff_mixed_formats(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "repo"
            repo.mkdir()
            subprocess.run(["git", "-C", str(repo), "init"], check=True, capture_output=True)
            subprocess.run(["git", "-C", str(repo), "config", "user.name", "Test"], check=True)
            subprocess.run(["git", "-C", str(repo), "config", "user.email", "test@example.com"], check=True)

            tex_file = repo / "paper.tex"
            qmd_file = repo / "book.qmd"
            tex_file.write_text(
                "\\begin{document}\n\\section{Intro}\nOld paper text.\n\\end{document}\n",
                encoding="utf-8",
            )
            qmd_file.write_text("# Chapter One\n\nOld book text.\n", encoding="utf-8")
            subprocess.run(["git", "-C", str(repo), "add", "paper.tex", "book.qmd"], check=True)
            subprocess.run(["git", "-C", str(repo), "commit", "-m", "base"], check=True, capture_output=True)

            tex_file.write_text(
                "\\begin{document}\n\\section{Intro}\nNew paper text.\n\\end{document}\n",
                encoding="utf-8",
            )
            qmd_file.write_text("# Chapter One\n\nNew book text with coin example.\n", encoding="utf-8")
            subprocess.run(["git", "-C", str(repo), "add", "paper.tex", "book.qmd"], check=True)
            subprocess.run(["git", "-C", str(repo), "commit", "-m", "edit both"], check=True, capture_output=True)

            sec_res = self._run_cli(
                "--repo", str(repo),
                "--git-range", "HEAD~1..HEAD",
                "--file", "paper.tex",
                "--file", "book.qmd",
                "--list-sections",
            )
            secs = json.loads(sec_res.stdout)
            self.assertEqual([s["section"] for s in secs], ["sec-1", "f2-sec-1"])
            self.assertEqual(secs[0]["file"], "paper.tex")
            self.assertEqual(secs[1]["file"], "book.qmd")
            self.assertIn("[book.qmd]", secs[1]["title"])

            notes_file = Path(tmp) / "multi.notes.json"
            notes_file.write_text(
                json.dumps(
                    [
                        {
                            "id": "p-1",
                            "section": "sec-1",
                            "round": "边界澄清",
                            "kind": "mod",
                            "title": "论文同步",
                            "anchors": ["New paper text"],
                            "action": "更新论文段落",
                            "destination": "保留原位",
                            "reason": "与专著联动更新论文表述。",
                            "jumpToNotes": [{"noteId": "b-1", "label": "查看专著展开 ↗"}],
                            "thread": "t-sync",
                            "threadLabel": "跨文档联动",
                            "threadSummary": "论文与专著在同一面板联动审阅。",
                        },
                        {
                            "id": "b-1",
                            "section": "f2-sec-1",
                            "round": "边界澄清",
                            "kind": "mod",
                            "title": "专著展开",
                            "anchors": ["coin example"],
                            "action": "在专著补充硬币案例",
                            "destination": "保留原位",
                            "reason": "在专著中展开更详细的例证说明。",
                            "jumpToNotes": [{"noteId": "p-1", "label": "回到论文精简版 ↗"}],
                            "thread": "t-sync",
                            "threadLabel": "跨文档联动",
                            "threadSummary": "论文与专著在同一面板联动审阅。",
                        },
                    ],
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            out_html = Path(tmp) / "multi.html"
            res = self._run_cli(
                "--repo", str(repo),
                "--git-range", "HEAD~1..HEAD",
                "--file", "paper.tex",
                "--file", "book.qmd",
                "--notes", str(notes_file),
                "--strict",
                "--no-update-check",
                "-o", str(out_html),
            )
            self.assertIn("2 sections, 2 curated notes, 1 threads, 2 jump links", res.stdout)
            html_out = out_html.read_text(encoding="utf-8")
            self.assertIn('id="sec-1"', html_out)
            self.assertIn('id="f2-sec-1"', html_out)
            self.assertIn("paper.tex", html_out)
            self.assertIn("book.qmd", html_out)

    def test_storage_key_preserved_and_standalone_action_bar(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            old_md = Path(tmp) / "old.md"
            new_md = Path(tmp) / "new.md"
            old_md.write_text("# 引言\n\n第一句。\n", encoding="utf-8")
            new_md.write_text("# 引言\n\n第一句已改写。\n", encoding="utf-8")
            out_html = Path(tmp) / "review.html"

            self._run_cli(
                "--old", str(old_md),
                "--new", str(new_md),
                "--title", "初版标题",
                "--no-update-check",
                "-o", str(out_html),
            )
            first_key = gd.extract_storage_key(out_html)
            self.assertIsNotNone(first_key)

            self._run_cli(
                "--old", str(old_md),
                "--new", str(new_md),
                "--title", "更新后标题",
                "--prev-review", str(out_html),
                "--no-update-check",
                "-o", str(out_html),
            )
            second_key = gd.extract_storage_key(out_html)
            self.assertEqual(first_key, second_key)

            html_out = out_html.read_text(encoding="utf-8")
            self.assertIn("buildModuleActionBar(standalone,", html_out)
            self.assertIn("PATH_REVIEW_STORAGE_KEY", html_out)


if __name__ == "__main__":
    unittest.main()
