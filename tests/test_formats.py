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
                            "anchors": ["原始表述略显冗余", "精炼表述", "小结", "新列表项", "200"],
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
            self.assertIn('AI 交接指令', html)
            self.assertIn('id="btn-save-review"', html)
            self.assertIn('>导出副本<', html)
            self.assertIn('__AI_DOC_DIFF_GET_REVIEW_EXPORT__', html)
            self.assertIn('id="ai-ready-banner"', html)
            self.assertIn('复制存档指令', html)
            self.assertIn('id="ai-handoff-modal"', html)
            self.assertIn('id="ai-handoff-more"', html)
            self.assertIn('id="ai-handoff-copied-notice"', html)
            self.assertIn('id="ai-handoff-unsaved"', html)
            self.assertIn('class="tb-ico"', html)
            self.assertIn('class="tb-lbl"', html)
            self.assertIn('@media (max-width: 1439px) and (min-width: 1281px)', html)
            self.assertIn('@media (max-width: 1280px)', html)
            self.assertIn('@media (max-width: 980px)', html)
            self.assertIn('@media (max-width: 640px)', html)
            self.assertIn('id="btn-font-size"', html)
            self.assertIn('id="mn-rail-resizer"', html)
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
            self.assertIn("renderLocalBucketGroup", html_out)
            self.assertIn("scopeType: 'standalone'", html_out)
            self.assertIn("getLocalBucket", html_out)
            self.assertIn("PATH_REVIEW_STORAGE_KEY", html_out)

    def test_single_pass_template_and_script_xss_escaping(self) -> None:
        tpl = "<div>{{TITLE}}</div><script>{{DATA}}</script>"
        safe_data = gd.safe_json_for_script({"msg": "</SCRIPT><img src=x onerror=1> & {{TITLE}} \u2028\u2029"})
        rendered = gd.render_template(tpl, {"{{TITLE}}": "{{DATA}}", "{{DATA}}": safe_data})
        self.assertIn("<div>{{DATA}}</div>", rendered)
        self.assertNotIn("</SCRIPT>", rendered)
        self.assertIn("\\u003c/SCRIPT\\u003e", rendered)
        self.assertIn("\\u0026", rendered)
        self.assertIn("\\u2028", rendered)
        self.assertIn("\\u2029", rendered)

        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            old_md = td / "old.md"
            new_md = td / "new.md"
            notes_json = td / "notes.json"
            out_html = td / "xss.html"
            old_md.write_text("# 标题\n\n普通段落。\n", encoding="utf-8")
            new_md.write_text("# 标题\n\n包含 {{MARGIN_NOTES_JSON}} 与 </SCRIPT> 的段落。\n", encoding="utf-8")
            notes_json.write_text(
                json.dumps(
                    [
                        {
                            "id": "n-xss",
                            "section": "sec-1",
                            "round": "安全",
                            "kind": "mod",
                            "title": "包含 {{REUSABLE_RULES_JSON}} 占位符",
                            "anchors": ["普通段落", "包含 {{MARGIN_NOTES_JSON}}"],
                            "action": "测试 </SCRIPT> 注入",
                            "destination": "保留原位",
                            "reason": "确保单遍渲染不会二次展开占位符或提前闭合 script 标签。",
                        }
                    ],
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            self._run_cli(
                "--old", str(old_md),
                "--new", str(new_md),
                "--notes", str(notes_json),
                "--strict",
                "--no-update-check",
                "-o", str(out_html),
            )
            html_out = out_html.read_text(encoding="utf-8")
            self.assertIn("\\u003c/SCRIPT\\u003e", html_out)
            self.assertNotIn("测试 </SCRIPT> 注入", html_out)
            # Embedded JSON must remain valid JSON with literal placeholder strings
            notes_loaded = gd.extract_embedded_json_list(out_html, "margin-notes-data", "{{MARGIN_NOTES_JSON}}")
            self.assertEqual(notes_loaded[0]["title"], "包含 {{REUSABLE_RULES_JSON}} 占位符")

    def test_smart_align_sections(self) -> None:
        # 1. Section inserted in the middle
        old_secs = [
            ("sec-1", "一、引言", "引言正文内容保持稳定，讨论研究背景与核心问题。"),
            ("sec-2", "二、结论", "结论正文总结主要发现与政策建议。"),
        ]
        new_secs = [
            ("sec-1", "一、引言", "引言正文内容保持稳定，讨论研究背景与核心问题。"),
            ("sec-2", "二、方法", "全新插入的方法章节，介绍识别策略与数据来源。"),
            ("sec-3", "三、结论", "结论正文总结主要发现与政策建议。"),
        ]
        aligned = gd.align_sections(old_secs, new_secs)
        self.assertEqual(len(aligned), 3)
        self.assertEqual(aligned[0][1], "一、引言")
        self.assertEqual(aligned[1][2], "")  # newly inserted middle section has empty old_body
        self.assertEqual(aligned[1][3], new_secs[1][2])
        self.assertEqual(aligned[2][2], old_secs[1][2])
        self.assertEqual(aligned[2][3], new_secs[2][2])

        # 2. # Title prepended
        old_t = [("sec-1", "引言", "这是原本的引言段落内容。")]
        new_t = [("sec-1", "总标题", "摘要导语。"), ("sec-2", "引言", "这是原本的引言段落内容。")]
        aligned_t = gd.align_sections(old_t, new_t)
        self.assertEqual(aligned_t[0][2], "")
        self.assertEqual(aligned_t[1][2], old_t[0][2])
        self.assertEqual(aligned_t[1][3], new_t[1][2])

        # 3. Renamed section matched via body similarity
        shared_body = "本节通过随机对照实验检验干预方案对长期储蓄率的影响，并给出异质性回归结果与稳健性检验。"
        old_r = [("sec-1", "旧标题：实验设计", shared_body)]
        new_r = [("sec-1", "新标题：研究策略", shared_body + "补充安慰剂检验。")]
        aligned_r = gd.align_sections(old_r, new_r)
        self.assertEqual(len(aligned_r), 1)
        self.assertEqual(aligned_r[0][2], old_r[0][2])
        self.assertEqual(aligned_r[0][3], new_r[0][2])

    def test_md_fenced_code_blocks(self) -> None:
        md_text = (
            "# 第一节\n\n"
            "导语。\n\n"
            "```python\n"
            "# 这是代码注释不是标题\n"
            "print('hello')\n"
            "```\n\n"
            "## 第二节\n\n"
            "收尾。\n"
        )
        secs = gd.split_sections(md_text, "md")
        self.assertEqual([s[0] for s in secs], ["sec-1", "sec-2"])
        self.assertIn("# 这是代码注释不是标题", secs[0][2])

        blocks = gd.split_blocks(secs[0][2], "md")
        code_blocks = [b for b in blocks if b.startswith("```")]
        self.assertEqual(len(code_blocks), 1)
        rendered = gd.render_md_block(code_blocks[0])
        self.assertIn('<pre class="mp-code"><code', rendered)
        self.assertIn("# 这是代码注释不是标题", rendered)

    def test_latex_standalone_tikz_texttt_and_escaped_percent(self) -> None:
        # Even backslashes before % still start a LaTeX comment; odd backslashes (\%) stay literal
        cleaned = gd._strip_tex_comments("保留 10\\% 文本\\\\ % 这里是注释\n第二行 % 尾部注释")
        self.assertIn("10\\%", cleaned)
        self.assertIn("\\\\", cleaned)
        self.assertNotIn("这里是注释", cleaned)
        self.assertNotIn("尾部注释", cleaned)

        # \texttt{--strict} must not turn -- into en-dash
        inline_html = gd.render_tex_inline(r"运行 \texttt{--strict} 参数与 10--20 区间。", {})
        self.assertIn("--strict", inline_html)
        self.assertNotIn("–strict", inline_html)
        self.assertIn("10–20", inline_html)

        # Standalone tikzpicture is detected as a figure block
        tikz_src = "\\begin{tikzpicture}\n\\draw (0,0) -- (1,1);\n\\end{tikzpicture}"
        gd._init_fig_render_ctx(False, "tex", "", None)
        fig_html = gd.render_tex_block(tikz_src, {})
        self.assertIn("mp-fig", fig_html)

    def test_image_path_confinement_and_external_opt_in(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            doc_dir = root / "doc"
            doc_dir.mkdir()
            secret_svg = root / "secret.svg"
            secret_svg.write_text('<svg xmlns="http://www.w3.org/2000/svg"></svg>', encoding="utf-8")

            gd._init_fig_render_ctx(True, "md", "", doc_dir, allow_external_images=False)
            blocked_html = gd.render_md_block("![越界图](../secret.svg)")
            self.assertNotIn("data:image/svg+xml;base64,", blocked_html)

            gd._init_fig_render_ctx(True, "md", "", doc_dir, allow_external_images=True)
            allowed_html = gd.render_md_block("![允许图](../secret.svg)")
            self.assertIn("data:image/svg+xml;base64,", allowed_html)

    def test_doc_context_privacy_default_and_opt_in(self) -> None:
        import re
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            old_md = tmp / "old.md"
            new_md = tmp / "new.md"
            out_default = tmp / "default.html"
            out_opt_in = tmp / "with_path.html"
            old_md.write_text("# 章节\n\n旧文。\n", encoding="utf-8")
            new_md.write_text("# 章节\n\n新文。\n", encoding="utf-8")

            self._run_cli("--old", str(old_md), "--new", str(new_md), "--no-update-check", "-o", str(out_default))
            m_def = re.search(r'<script\s+id="doc-context-data"\s+type="application/json">\s*(.*?)\s*</script>', out_default.read_text(encoding="utf-8"), re.S)
            self.assertIsNotNone(m_def)
            ctx_def = json.loads(m_def.group(1))
            self.assertEqual(ctx_def["reviewFilePath"], "")

            self._run_cli("--old", str(old_md), "--new", str(new_md), "--include-local-path", "--no-update-check", "-o", str(out_opt_in))
            m_opt = re.search(r'<script\s+id="doc-context-data"\s+type="application/json">\s*(.*?)\s*</script>', out_opt_in.read_text(encoding="utf-8"), re.S)
            self.assertIsNotNone(m_opt)
            ctx_opt = json.loads(m_opt.group(1))
            self.assertEqual(ctx_opt["reviewFilePath"], str(out_opt_in.resolve()))

    def test_diff_rendered_html_unified_table_and_list_structure(self) -> None:
        old_tbl = '<table class="preview-table"><tbody><tr><td>A</td><td>1</td></tr><tr><td>B</td><td>2</td></tr></tbody></table>'
        new_tbl = '<table class="preview-table"><tbody><tr><td>A</td><td>1</td></tr></tbody></table>'
        diff_tbl = gd.diff_rendered_html_unified(old_tbl, new_tbl)
        self.assertNotIn("<tbody><del>", diff_tbl)
        self.assertNotIn("</tr><del>", diff_tbl)
        self.assertIn("<td><del>B</del></td>", diff_tbl)

        old_ul = '<ul class="preview-list"><li>甲</li><li>乙</li></ul>'
        new_ul = '<ul class="preview-list"><li>甲</li></ul>'
        diff_ul = gd.diff_rendered_html_unified(old_ul, new_ul)
        self.assertNotIn('<ul class="preview-list"><del>', diff_ul)
        self.assertNotIn("</li><del>", diff_ul)
        self.assertIn('<li class="mp-del-item"><del>乙</del></li>', diff_ul)

    def test_epub_encoded_paths_and_html5_unclosed_head(self) -> None:
        # HTML5 unclosed <head> followed directly by <h1>
        html_raw = b"<html><head><title>Test</title><style>.x{}</style><h1>\xe6\xad\xa3\xe6\x96\x87\xe6\xa0\x87\xe9\xa2\x98</h1><p>\xe5\x86\x85\xe5\xae\xb9</p></html>"
        extracted_html = gd.extract_html(html_raw)
        self.assertIn("# 正文标题", extracted_html)
        self.assertIn("内容", extracted_html)
        self.assertNotIn(".x{}", extracted_html)

        # EPUB with percent-encoded path & ../ relative path
        with tempfile.TemporaryDirectory() as td:
            ep = Path(td) / "book.epub"
            container = (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
                '<rootfiles><rootfile full-path="OEBPS/opf/content.opf" media-type="application/oebps-package+xml"/></rootfiles>'
                '</container>'
            )
            opf = (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<package xmlns="http://www.idpf.org/2007/opf" version="3.0">'
                '<manifest>'
                '<item id="c1" href="../Text/chapter%20one.xhtml" media-type="application/xhtml+xml"/>'
                '</manifest>'
                '<spine><itemref idref="c1"/></spine>'
                '</package>'
            )
            with zipfile.ZipFile(ep, "w") as zf:
                zf.writestr("META-INF/container.xml", container)
                zf.writestr("OEBPS/opf/content.opf", opf)
                zf.writestr("OEBPS/Text/chapter one.xhtml", "<html><body><h1>第一章</h1><p>转义路径测试。</p></body></html>")
            extracted_ep = gd.extract_epub(ep.read_bytes())
            self.assertIn("# 第一章", extracted_ep)
            self.assertIn("转义路径测试。", extracted_ep)

    def test_audit_actionable_fix_hints(self) -> None:
        notes = [
            {
                "id": "n-a",
                "section": "sec-10",
                "round": "结构",
                "kind": "move",
                "title": "移出段",
                "anchors": ["甲"],
                "action": "移至第二节",
                "provenance": "已移入第二节",
                "jumpToNotes": [{"noteId": "n-b", "label": "去目标 ↗"}],
                "reason": "移出理由说明。",
            },
            {
                "id": "n-b",
                "section": "sec-2",
                "round": "结构",
                "kind": "move",
                "title": "移入段",
                "anchors": ["乙"],
                "action": "自第一节移入",
                "provenance": "由第一节移入",
                "reason": "移入理由说明。",
            },
        ]
        warns = gd.audit_notes_and_rules(notes, [], {"sec-1", "sec-2", "sec-3"})
        joined = "\n".join(warns)
        self.assertIn("建议改用：sec-1", joined)
        self.assertIn("jumpToNotes", joined)
        self.assertIn('"noteId": "n-a"', joined)

    def test_conditional_mathjax_inclusion(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            plain_old = td_path / "p1.md"
            plain_new = td_path / "p2.md"
            plain_old.write_text("# 无公式\n\n纯文字内容。\n", encoding="utf-8")
            plain_new.write_text("# 无公式\n\n纯文字修订。\n", encoding="utf-8")

            out_plain = td_path / "plain.html"
            self._run_cli("--old", str(plain_old), "--new", str(plain_new), "--no-update-check", "-o", str(out_plain))
            plain_html = out_plain.read_text(encoding="utf-8")
            self.assertNotIn("cdn.jsdelivr.net/npm/mathjax", plain_html)
            self.assertNotIn("window.MathJax =", plain_html)

            out_forced = td_path / "forced.html"
            self._run_cli("--old", str(plain_old), "--new", str(plain_new), "--always-mathjax", "--no-update-check", "-o", str(out_forced))
            forced_html = out_forced.read_text(encoding="utf-8")
            self.assertIn("mathjax@3.2.2", forced_html)
            self.assertIn('integrity="sha384-', forced_html)
            self.assertIn('crossorigin="anonymous"', forced_html)

            math_old = td_path / "m1.md"
            math_new = td_path / "m2.md"
            math_old.write_text("# 公式\n\n原式 $x=1$。\n", encoding="utf-8")
            math_new.write_text("# 公式\n\n新式 $x=2$。\n", encoding="utf-8")
            out_math = td_path / "math.html"
            self._run_cli("--old", str(math_old), "--new", str(math_new), "--no-update-check", "-o", str(out_math))
            math_html = out_math.read_text(encoding="utf-8")
            self.assertIn("mathjax@3.2.2", math_html)
            self.assertIn('integrity="sha384-', math_html)
            self.assertIn('crossorigin="anonymous"', math_html)

    def test_pdf_to_png_stdlib_fallback_without_pypdfium2(self) -> None:
        from ai_doc_diff import figures as fig_mod

        fake_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
        with tempfile.TemporaryDirectory() as td:
            pdf_path = Path(td) / "sample.pdf"
            pdf_path.write_bytes(b"%PDF-1.4\n%%EOF\n")

            def fake_which(name: str):
                return "/usr/bin/pdftoppm" if name == "pdftoppm" else None

            def fake_run(cmd, **_kwargs):
                # pdftoppm writes <prefix>.png
                out_prefix = cmd[-1]
                Path(out_prefix + ".png").write_bytes(fake_png)
                return subprocess.CompletedProcess(cmd, 0)

            with (
                mock.patch.object(fig_mod.shutil, "which", side_effect=fake_which),
                mock.patch.object(fig_mod.subprocess, "run", side_effect=fake_run),
                mock.patch.dict(sys.modules, {"pypdfium2": None}),
                mock.patch.object(fig_mod, "_maybe_crop_png_bytes", return_value=fake_png),
            ):
                res = fig_mod._pdf_first_page_to_png_bytes(pdf_path, scale=2.0)
            self.assertEqual(res, fake_png)


    def test_visual_figure_diff_widget_caption_and_tikz_text(self) -> None:
        import base64
        import struct
        import zlib
        from ai_doc_diff.diff_engine import _build_figure_diff_widget, _extract_tikz_node_texts
        from ai_doc_diff.figures import build_visual_diff_data_uri

        try:
            import PIL  # noqa: F401
            has_pil = True
        except ImportError:
            has_pil = False

        def _chunk(ctype: bytes, data: bytes) -> bytes:
            crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
            return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)

        def _make_png_uri(box_color: tuple[int, int, int]) -> str:
            width, height = 20, 20
            raw_rows = []
            for y in range(height):
                row = bytearray([0])  # filter type 0
                for x in range(width):
                    if 6 <= x < 14 and 6 <= y < 14:
                        row.extend(box_color)
                    else:
                        row.extend((255, 255, 255))
                raw_rows.append(bytes(row))
            ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
            idat = zlib.compress(b"".join(raw_rows))
            png = b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", idat) + _chunk(b"IEND", b"")
            return "data:image/png;base64," + base64.b64encode(png).decode("ascii")

        old_uri = _make_png_uri((0, 0, 0))
        new_uri = _make_png_uri((20, 120, 220))
        old_fig = f'<figure class="mp-fig-visual"><img src="{old_uri}" alt="图1"><figcaption>图1：旧版说明</figcaption></figure>'
        new_fig = f'<figure class="mp-fig-visual"><img src="{new_uri}" alt="图1"><figcaption>图1：新版说明</figcaption></figure>'
        old_tex = r"\begin{tikzpicture}\node[draw] (a) {旧节点文本};\end{tikzpicture}"
        new_tex = r"\begin{tikzpicture}\node[draw] (a) {新节点文本};\end{tikzpicture}"

        self.assertEqual(_extract_tikz_node_texts(old_tex), ["旧节点文本"])
        widget_html = _build_figure_diff_widget(old_fig, new_fig, old_tex, new_tex, "tex", "")
        self.assertIn('class="mp-fig-diff-widget"', widget_html)
        self.assertIn('data-fig-mode="side"', widget_html)
        self.assertIn('data-fig-mode="swipe"', widget_html)
        self.assertIn("mp-fig-diff-caption", widget_html)
        self.assertIn("<del>旧</del><ins>新</ins>", widget_html)
        self.assertIn("查看图内文字变动", widget_html)

        if has_pil:
            self.assertIsNone(build_visual_diff_data_uri(old_uri, old_uri))
            diff_uri = build_visual_diff_data_uri(old_uri, new_uri)
            self.assertIsNotNone(diff_uri)
            self.assertTrue(diff_uri.startswith("data:image/png;base64,"))
            self.assertIn('data-fig-mode="highlight"', widget_html)
        else:
            self.assertIsNone(build_visual_diff_data_uri(old_uri, new_uri))
            self.assertIn('class="mp-fig-tab is-active" data-fig-mode="side"', widget_html)

    def test_quarto_headings_anchors_images_and_multifile_nav(self) -> None:
        qmd_src = (
            "# 第十一章 意志自由 {#ch-free-will .unnumbered}\n\n"
            "导语。[]{#ch-free-will-intro}\n\n"
            "## 第一节 边界 {#sec-boundary}\n\n"
            "### 小节标题 {#sub-1}\n\n"
            "正文段落。[]{#inline-anchor}\n"
        )
        secs = gd.split_sections(qmd_src, "md")
        self.assertEqual([s[1] for s in secs], ["第十一章 意志自由", "第一节 边界"])
        self.assertNotIn("{#ch-free-will", secs[0][1])

        h3_html = gd.render_md_block("### 小节标题 {#sub-1}")
        self.assertIn('<h3 class="preview-h3">小节标题</h3>', h3_html)
        self.assertNotIn("{#sub-1}", h3_html)

        p_html = gd.render_md_block("正文段落。[]{#inline-anchor}")
        self.assertNotIn("[]{#inline-anchor}", p_html)
        self.assertIn("正文段落。", p_html)

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            book_dir = root / "content" / "book"
            assets_dir = root / "content" / "assets"
            book_dir.mkdir(parents=True)
            assets_dir.mkdir(parents=True)
            (assets_dir / "fig.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>', encoding="utf-8")

            gd._init_fig_render_ctx(True, "md", "", book_dir, allow_external_images=False, repo_root=root)
            fig_html = gd.render_md_block("![装置示意](../assets/fig.svg){#fig-apparatus}")
            self.assertIn('class="mp-fig-visual"', fig_html)
            self.assertIn("data:image/svg+xml;base64,", fig_html)
            self.assertNotIn("{#fig-apparatus}", fig_html)

            old_qmd = root / "old.qmd"
            new_qmd = root / "new.qmd"
            out_html = root / "out.html"
            old_qmd.write_text(qmd_src, encoding="utf-8")
            new_qmd.write_text(qmd_src.replace("正文段落。", "修订后的正文段落。"), encoding="utf-8")
            self._run_cli("--old", str(old_qmd), "--new", str(new_qmd), "--no-update-check", "-o", str(out_html))
            html_out = out_html.read_text(encoding="utf-8")
            self.assertIn('<li class="nav-h1"><a href="#sec-1"><span class="nav-title">第十一章 意志自由</span>', html_out)
            self.assertIn('<li class="nav-h2"><a href="#sec-2"><span class="nav-title">第一节 边界</span>', html_out)

            # Verify _quarto.yml chapter & section auto-numbering (skipping {.unnumbered})
            (root / "_quarto.yml").write_text(
                "project:\n  type: book\nbook:\n  chapters:\n"
                "    - index.qmd\n    - reading-guide.qmd\n"
                "    - part: \"第一部\"\n      chapters:\n"
                "        - book/ch1.qmd\n        - book/ch2.qmd\n",
                encoding="utf-8",
            )
            (root / "content" / "index.qmd").write_text("# 首页 {.unnumbered}\n", encoding="utf-8")
            (root / "content" / "reading-guide.qmd").write_text("# 导读 {.unnumbered}\n", encoding="utf-8")
            (book_dir / "ch1.qmd").write_text("# 第一章\n\n内容。\n", encoding="utf-8")
            ch2_old = book_dir / "ch2.qmd"
            ch2_old.write_text("# 理论对话 {#ch2}\n\n导语。\n\n## 第一节讨论 {#s1}\n\n旧文。\n\n## 第二节讨论 {#s2}\n\n正文。\n", encoding="utf-8")
            ch2_new = book_dir / "ch2.qmd"
            out_qbook = root / "qbook.html"
            self._run_cli("--old", str(ch2_old), "--new", str(ch2_new), "--no-update-check", "-o", str(out_qbook))
            qbook_html = out_qbook.read_text(encoding="utf-8")
            self.assertIn('<li class="nav-h1"><a href="#sec-1"><span class="nav-title">第 2 章：理论对话</span>', qbook_html)
            self.assertIn('<li class="nav-h2"><a href="#sec-2"><span class="nav-title">2.1 第一节讨论</span>', qbook_html)
            self.assertIn('<li class="nav-h2"><a href="#sec-3"><span class="nav-title">2.2 第二节讨论</span>', qbook_html)

            # Verify automatic Quarto book sorting & order-independent file-scoped note binding
            repo = root / "gitbook"
            (repo / "content" / "book").mkdir(parents=True)
            subprocess.run(["git", "-C", str(repo), "init"], check=True, capture_output=True)
            subprocess.run(["git", "-C", str(repo), "config", "user.name", "Test"], check=True)
            subprocess.run(["git", "-C", str(repo), "config", "user.email", "test@example.com"], check=True)
            (repo / "_quarto.yml").write_text(
                "project:\n  type: book\nbook:\n  chapters:\n"
                "    - book/ch10.qmd\n    - book/ch11.qmd\n",
                encoding="utf-8",
            )
            (repo / "paper.tex").write_text("\\begin{document}\n\\section{Intro}\nOld paper.\n\\end{document}\n", encoding="utf-8")
            (repo / "content" / "book" / "ch10.qmd").write_text("# 第十章主体 {#ch10}\n\n## 讨论 {#s10}\n\n旧十。\n", encoding="utf-8")
            (repo / "content" / "book" / "ch11.qmd").write_text("# 第十一章主体 {#ch11}\n\n## 自由 {#s11}\n\n旧十一。\n", encoding="utf-8")
            subprocess.run(["git", "-C", str(repo), "add", "."], check=True)
            subprocess.run(["git", "-C", str(repo), "commit", "-m", "base"], check=True, capture_output=True)

            (repo / "paper.tex").write_text("\\begin{document}\n\\section{Intro}\nNew paper.\n\\end{document}\n", encoding="utf-8")
            (repo / "content" / "book" / "ch10.qmd").write_text("# 第十章主体 {#ch10}\n\n## 讨论 {#s10}\n\n新十。\n", encoding="utf-8")
            (repo / "content" / "book" / "ch11.qmd").write_text("# 第十一章主体 {#ch11}\n\n## 自由 {#s11}\n\n新十一。\n", encoding="utf-8")
            subprocess.run(["git", "-C", str(repo), "add", "."], check=True)
            subprocess.run(["git", "-C", str(repo), "commit", "-m", "edit"], check=True, capture_output=True)

            # Pass ch11 BEFORE ch10 on CLI; generator must auto-order ch10 -> ch11
            notes_path = root / "book_notes.json"
            notes_path.write_text(
                json.dumps(
                    [
                        {
                            "id": "n-paper",
                            "file": "paper.tex",
                            "section": "sec-1",
                            "round": "联动",
                            "kind": "mod",
                            "title": "论文主体更新",
                            "anchors": ["New paper"],
                            "action": "更新论文导语",
                            "destination": "保留原位",
                            "reason": "同步更新论文引言示例。",
                        },
                        {
                            "id": "n-ch10",
                            "file": "ch10.qmd",
                            "section": "sec-2",
                            "round": "联动",
                            "kind": "mod",
                            "title": "第10章联动修改",
                            "anchors": ["新十"],
                            "action": "更新第10章段落",
                            "destination": "保留原位",
                            "reason": "同步更新第10章示例段落。",
                        },
                        {
                            "id": "n-ch11",
                            "file": "ch11.qmd",
                            "section": "sec-2",
                            "round": "联动",
                            "kind": "mod",
                            "title": "第11章联动修改",
                            "anchors": ["新十一"],
                            "action": "更新第11章段落",
                            "destination": "保留原位",
                            "reason": "验证按文件绑定在自动排序后仍准确命中。",
                        }
                    ],
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            out_sorted = root / "sorted.html"
            self._run_cli(
                "--repo", str(repo),
                "--git-range", "HEAD~1..HEAD",
                "--file", "paper.tex",
                "--file", "content/book/ch11.qmd",
                "--file", "content/book/ch10.qmd",
                "--notes", str(notes_path),
                "--strict",
                "--no-update-check",
                "-o", str(out_sorted),
            )
            sorted_html = out_sorted.read_text(encoding="utf-8")
            self.assertLess(sorted_html.index("第 1 章：第十章主体"), sorted_html.index("第 2 章：第十一章主体"))
            self.assertNotIn("<h2>[ch11.qmd]", sorted_html)
            self.assertIn('"section": "f3-sec-2"', sorted_html)


    def test_masthead_baseline_description_dedup_and_section_ratio(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "repo"
            repo.mkdir()
            subprocess.run(["git", "-C", str(repo), "init"], check=True, capture_output=True)
            subprocess.run(["git", "-C", str(repo), "config", "user.name", "Test"], check=True)
            subprocess.run(["git", "-C", str(repo), "config", "user.email", "test@example.com"], check=True)

            doc = repo / "paper.tex"
            doc.write_text(
                "\\begin{document}\n\\section{引言}\n旧引言。\n\\section{结语}\n未改结语。\n\\end{document}\n",
                encoding="utf-8",
            )
            subprocess.run(["git", "-C", str(repo), "add", "paper.tex"], check=True)
            subprocess.run(["git", "-C", str(repo), "commit", "-m", "完成初稿基线"], check=True, capture_output=True)

            doc.write_text(
                "\\begin{document}\n\\section{引言}\n新引言。\n\\section{结语}\n未改结语。\n\\end{document}\n",
                encoding="utf-8",
            )
            subprocess.run(["git", "-C", str(repo), "add", "paper.tex"], check=True)
            subprocess.run(["git", "-C", str(repo), "commit", "-m", "精修引言"], check=True, capture_output=True)

            out_default = Path(tmp) / "default.html"
            self._run_cli(
                "--repo", str(repo),
                "--git-range", "HEAD~1..HEAD",
                "--file", "paper.tex",
                "--no-update-check",
                "-o", str(out_default),
            )
            html_def = out_default.read_text(encoding="utf-8")
            self.assertIn("「完成初稿基线」", html_def)
            self.assertIn("「精修引言」", html_def)
            self.assertIn("文件：<code>paper.tex</code>", html_def)
            self.assertIn("变动分节：<code>1 / 2</code> 节", html_def)

            # Custom subtitle that already includes filename should not duplicate 文件：
            out_custom = Path(tmp) / "custom.html"
            self._run_cli(
                "--repo", str(repo),
                "--git-range", "HEAD~1..HEAD",
                "--file", "paper.tex",
                "--subtitle", "基线 → 当前草稿 | paper.tex",
                "--no-update-check",
                "-o", str(out_custom),
            )
            html_custom = out_custom.read_text(encoding="utf-8")
            self.assertNotIn("文件：<code>paper.tex</code>", html_custom)
            self.assertIn("对比：<code>基线 → 当前草稿 | paper.tex</code>", html_custom)

    def test_milestone_archive_and_history_context(self) -> None:
        import re
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            v1 = td / "v1.md"
            v2 = td / "v2.md"
            v3 = td / "v3.md"
            v1.write_text("# 引言\n\n第一版。\n", encoding="utf-8")
            v2.write_text("# 引言\n\n第二版。\n", encoding="utf-8")
            v3.write_text("# 引言\n\n第三版。\n", encoding="utf-8")
            review_html = td / "my_review.html"

            # 1) Generate round 1 review HTML
            self._run_cli("--old", str(v1), "--new", str(v2), "--no-update-check", "-o", str(review_html))

            # 2) Archive round 1 as a named milestone
            arch_res = self._run_cli(
                "--archive-milestone", str(review_html),
                "--milestone-label", "结构收拢",
                "--milestone-commit", "abc1234",
                "--milestone-range", "v1..v2",
            )
            payload = json.loads(arch_res.stdout)
            self.assertTrue(payload["ok"])
            self.assertEqual(payload["totalMilestones"], 1)
            archived_path = Path(payload["archivedHtml"])
            manifest_path = Path(payload["manifestPath"])
            self.assertTrue(archived_path.is_file())
            self.assertTrue(manifest_path.is_file())
            self.assertEqual(manifest_path.parent.name, "my_review.history")

            # Archived HTML embeds history with isArchived=True and relative paths only (no /Users/ or temp root)
            arch_html = archived_path.read_text(encoding="utf-8")
            m_arch = re.search(
                r'<script\s+id="doc-context-data"\s+type="application/json">\s*(.*?)\s*</script>',
                arch_html,
                re.S,
            )
            self.assertIsNotNone(m_arch)
            arch_ctx = json.loads(m_arch.group(1))
            self.assertTrue(arch_ctx["history"]["isArchived"])
            self.assertEqual(arch_ctx["history"]["currentHref"], "../my_review.html")
            self.assertEqual(len(arch_ctx["history"]["milestones"]), 1)
            self.assertEqual(arch_ctx["history"]["milestones"][0]["label"], "结构收拢")
            self.assertNotIn(str(td), m_arch.group(1))

            # 3) Regenerate active review HTML for round 2: automatically embeds history with isArchived=False
            self._run_cli("--old", str(v2), "--new", str(v3), "--no-update-check", "-o", str(review_html))
            cur_html = review_html.read_text(encoding="utf-8")
            self.assertIn(".mn-actions", cur_html)
            self.assertNotIn(".mn-review-actions", cur_html)
            m_cur = re.search(
                r'<script\s+id="doc-context-data"\s+type="application/json">\s*(.*?)\s*</script>',
                cur_html,
                re.S,
            )
            self.assertIsNotNone(m_cur)
            cur_ctx = json.loads(m_cur.group(1))
            self.assertFalse(cur_ctx["history"]["isArchived"])
            self.assertEqual(len(cur_ctx["history"]["milestones"]), 1)
            self.assertTrue(cur_ctx["history"]["milestones"][0]["href"].startswith("my_review.history/"))
            self.assertNotIn(str(td), m_cur.group(1))

            # 4) Archive round 2 with special chars in label: both archived HTMLs refresh to 2 milestones with safe URL-encoded hrefs
            arch2_res = self._run_cli(
                "--archive-milestone", str(review_html),
                "--milestone-label", "二轮 #草稿?",
                "--milestone-commit", "def5678",
                "--milestone-range", "v2..v3",
            )
            payload2 = json.loads(arch2_res.stdout)
            self.assertEqual(payload2["totalMilestones"], 2)
            archived_path2 = Path(payload2["archivedHtml"])
            self.assertNotIn("#", archived_path2.name)
            self.assertNotIn("?", archived_path2.name)
            m_arch1_updated = re.search(
                r'<script\s+id="doc-context-data"\s+type="application/json">\s*(.*?)\s*</script>',
                archived_path.read_text(encoding="utf-8"),
                re.S,
            )
            self.assertIsNotNone(m_arch1_updated)
            arch1_ctx2 = json.loads(m_arch1_updated.group(1))
            self.assertEqual(len(arch1_ctx2["history"]["milestones"]), 2)


    def test_custom_notes_roundtrip_and_read_review(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            v1 = td / "v1.md"
            v2 = td / "v2.md"
            v1.write_text("# 引言\n\n这是原始表述。\n", encoding="utf-8")
            v2.write_text("# 引言\n\n这是修改后的表述，还有另一句待商榷。\n", encoding="utf-8")
            state_json = td / "prev_state.json"
            state_json.write_text(
                json.dumps(
                    {
                        "version": 1,
                        "updatedAt": "2026-12-25T10:00:00Z",
                        "notes": {},
                        "sections": {},
                        "customNotes": [
                            {
                                "id": "cn-1",
                                "section": "sec-1",
                                "secTitle": "引言",
                                "quote": "修改后的表述",
                                "prefix": "这是",
                                "suffix": "，还有",
                                "replacement": "更直接的表述",
                                "comment": "语气更干脆",
                                "createdAt": "2026-12-25T10:00:00Z",
                                "updatedAt": "2026-12-25T10:00:00Z",
                            },
                            {
                                "id": "cn-2",
                                "section": "sec-1",
                                "secTitle": "引言",
                                "quote": "待商榷",
                                "prefix": "另一句",
                                "suffix": "。",
                                "replacement": "",
                                "comment": "这里补一个例子",
                                "createdAt": "2026-12-25T10:01:00Z",
                                "updatedAt": "2026-12-25T10:01:00Z",
                            },
                            {
                                "id": "cn-3",
                                "section": "sec-1",
                                "secTitle": "引言",
                                "quote": "原始表述",
                                "prefix": "这是",
                                "suffix": "。",
                                "isDeletedRef": True,
                                "replacement": "",
                                "comment": "保留原来的措辞更好",
                                "createdAt": "2026-12-25T10:02:00Z",
                                "updatedAt": "2026-12-25T10:02:00Z",
                            },
                            {
                                "id": "cn-4",
                                "section": "sec-1",
                                "secTitle": "引言",
                                "quote": "还有另一句",
                                "prefix": "表述，",
                                "suffix": "待商榷。",
                                "isDeleteProposal": True,
                                "replacement": "",
                                "comment": "此处略显重复，请评估删去是否影响衔接",
                                "createdAt": "2026-12-25T10:03:00Z",
                                "updatedAt": "2026-12-25T10:03:00Z",
                            },
                        ],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            out_html = td / "review.html"
            self._run_cli(
                "--old", str(v1),
                "--new", str(v2),
                "--prev-review", str(state_json),
                "--no-update-check",
                "-o", str(out_html),
            )
            html_out = out_html.read_text(encoding="utf-8")
            self.assertIn("mn-user-notes-dock", html_out)
            self.assertIn("__AI_DOC_DIFF_CUSTOM_NOTES_API__", html_out)
            self.assertIn("人工考虑改写（请先评估上下文一致性再处理", html_out)
            self.assertIn("人工考虑删除（请先评估风险再处理", html_out)
            self.assertIn("上下文定位：", html_out)
            self.assertIn("reconcileAppliedCustomNotes", html_out)

            # --read-review extracts custom_notes & counts.custom_notes cleanly
            rr = self._run_cli("--read-review", str(out_html))
            summary = json.loads(rr.stdout)
            self.assertEqual(summary["counts"]["custom_notes"], 4)
            self.assertEqual(len(summary["custom_notes"]), 4)
            self.assertEqual(summary["custom_notes"][0]["kind"], "replace")
            self.assertEqual(summary["custom_notes"][0]["replacement"], "更直接的表述")
            self.assertEqual(summary["custom_notes"][1]["kind"], "comment")
            self.assertEqual(summary["custom_notes"][1]["comment"], "这里补一个例子")
            self.assertEqual(summary["custom_notes"][2]["kind"], "deleted_ref")
            self.assertTrue(summary["custom_notes"][2]["isDeletedRef"])
            self.assertEqual(summary["custom_notes"][3]["kind"], "delete_proposal")
            self.assertTrue(summary["custom_notes"][3]["isDeleteProposal"])

            # --resolve-custom-note removes only the targeted ID and bumps updatedAt
            out_resolved = td / "review_resolved.html"
            self._run_cli(
                "--old", str(v1),
                "--new", str(v2),
                "--prev-review", str(out_html),
                "--resolve-custom-note", "cn-1",
                "--no-update-check",
                "-o", str(out_resolved),
            )
            summary_res = json.loads(self._run_cli("--read-review", str(out_resolved)).stdout)
            self.assertEqual([x["id"] for x in summary_res["custom_notes"]], ["cn-2", "cn-3", "cn-4"])
            self.assertNotEqual(summary_res["updatedAt"], "2026-12-25T10:00:00Z")

            # --clear-custom-notes clears all custom notes cleanly
            out_cleared = td / "review_cleared.html"
            self._run_cli(
                "--old", str(v1),
                "--new", str(v2),
                "--prev-review", str(out_resolved),
                "--clear-custom-notes",
                "--no-update-check",
                "-o", str(out_cleared),
            )
            summary_clr = json.loads(self._run_cli("--read-review", str(out_cleared)).stdout)
            self.assertEqual(summary_clr["counts"]["custom_notes"], 0)
            self.assertEqual(summary_clr["custom_notes"], [])

            # empty_review_state() never shares mutable containers
            from ai_doc_diff.review_state import empty_review_state
            s_a = empty_review_state()
            s_b = empty_review_state()
            s_a["customNotes"].append({"id": "x"})  # type: ignore[union-attr]
            self.assertEqual(s_b["customNotes"], [])


    def test_review_summary_rejected_status(self) -> None:
        from ai_doc_diff.review_state import format_review_summary

        state = {
            "version": 1,
            "updatedAt": "2026-12-25T12:00:00Z",
            "notes": {
                "n-1": {"status": "approved", "title": "保留项", "section": "sec-1", "comment": ""},
                "n-2": {"status": "revise", "title": "待改项", "section": "sec-1", "comment": "请精简"},
                "n-3": {"status": "rejected", "title": "拒绝项", "section": "sec-2", "comment": "恢复旧表述"},
                "n-4": {"status": "rejected", "title": "无理由拒绝项", "section": "sec-2", "comment": ""},
            },
            "sections": {},
            "customNotes": [],
        }
        summary = format_review_summary(state)
        self.assertEqual(summary["counts"]["approved"], 1)
        self.assertEqual(summary["counts"]["revise"], 1)
        self.assertEqual(summary["counts"]["rejected"], 2)
        self.assertEqual([x["id"] for x in summary["rejected"]], ["n-3", "n-4"])
        self.assertEqual(summary["rejected"][0]["comment"], "恢复旧表述")

    def test_agent_collaboration_guardrails(self) -> None:
        # 1. audit_notes_and_rules catches empty section, rule- prefix on curated note id,
        # boilerplate action/reason, threadLabel without thread, missing threadLabel, and conflicting threadLabel
        drift_notes = [
            {
                "id": "rule-oops",
                "section": "",
                "round": "精修",
                "kind": "style",
                "title": "标题1",
                "anchors": ["甲"],
                "action": "局部措辞与衔接微调",
                "reason": "TBD",
                "threadLabel": "孤立标签",
            },
            {
                "id": "n-t1",
                "section": "sec-1",
                "round": "精修",
                "kind": "mod",
                "title": "标题2",
                "anchors": ["乙"],
                "action": "原词 → 新词",
                "reason": "具体理由一",
                "thread": "t-raw-only",
            },
            {
                "id": "n-t2a",
                "section": "sec-1",
                "round": "精修",
                "kind": "mod",
                "title": "标题3",
                "anchors": ["丙"],
                "action": "旧句A → 新句A",
                "reason": "具体理由二",
                "thread": "t-conflict",
                "threadLabel": "逻辑加固",
            },
            {
                "id": "n-t2b",
                "section": "sec-1",
                "round": "精修",
                "kind": "mod",
                "title": "标题4",
                "anchors": ["丁"],
                "action": "旧句B → 新句B",
                "reason": "具体理由三",
                "thread": "t-conflict",
                "threadLabel": "逻辑闭环加固",
            },
        ]
        warns = gd.audit_notes_and_rules(drift_notes, [], {"sec-1"})
        joined = "\n".join(warns)
        self.assertIn("不应以 'rule-' 开头", joined)
        self.assertIn("缺少必填字段 section", joined)
        self.assertIn("空泛模板话术", joined)
        self.assertIn("填写了 threadLabel/threadSummary 但未填写 thread", joined)
        self.assertIn("未提供可读的 threadLabel", joined)
        self.assertIn("threadLabel 在不同旁注中不一致", joined)

        # 2. CLI guardrails: in-place review-state auto-inherit, non-list notes rejection,
        # unresolved file binding rejection, and --archive-milestone unresolved-items gate
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            v1 = td / "v1.md"
            v2 = td / "v2.md"
            v1.write_text("# 引言\n\n旧文段落。\n", encoding="utf-8")
            v2.write_text("# 引言\n\n新文段落。\n", encoding="utf-8")
            out_html = td / "review.html"

            # Non-list JSON for --notes must exit cleanly with clear error
            bad_json = td / "bad_notes.json"
            bad_json.write_text('{"notes": []}', encoding="utf-8")
            res_bad = subprocess.run(
                [
                    sys.executable, str(ROOT / "generate_diff.py"),
                    "--old", str(v1), "--new", str(v2),
                    "--notes", str(bad_json), "--no-update-check", "-o", str(out_html),
                ],
                capture_output=True, text=True,
            )
            self.assertNotEqual(res_bad.returncode, 0)
            self.assertIn("顶层必须是 JSON 数组", res_bad.stderr)

            # Unresolved "file" field in notes.json must fail under --strict
            bad_file_notes = td / "bad_file_notes.json"
            bad_file_notes.write_text(
                json.dumps([
                    {
                        "id": "n-1",
                        "file": "nonexistent_chapter.qmd",
                        "section": "sec-1",
                        "round": "精修",
                        "kind": "mod",
                        "title": "更新段落",
                        "anchors": ["新文段落"],
                        "action": "旧文段落 → 新文段落",
                        "reason": "测试错误 file 字段拦截。",
                    }
                ], ensure_ascii=False),
                encoding="utf-8",
            )
            res_bf = subprocess.run(
                [
                    sys.executable, str(ROOT / "generate_diff.py"),
                    "--old", str(v1), "--new", str(v2),
                    "--notes", str(bad_file_notes), "--strict", "--no-update-check", "-o", str(out_html),
                ],
                capture_output=True, text=True,
            )
            self.assertNotEqual(res_bf.returncode, 0)
            self.assertIn("未匹配任何输入文件", res_bf.stderr)

            # In-place overwrite without --prev-review preserves embedded #review-state
            state_json = td / "state.json"
            state_json.write_text(
                json.dumps({
                    "version": 1,
                    "updatedAt": "2026-12-27T10:00:00Z",
                    "notes": {
                        "n-1": {"status": "revise", "comment": "需要更具体", "title": "更新段落", "section": "sec-1"},
                    },
                    "sections": {},
                    "customNotes": [],
                }, ensure_ascii=False),
                encoding="utf-8",
            )
            self._run_cli(
                "--old", str(v1), "--new", str(v2),
                "--prev-review", str(state_json),
                "--no-update-check", "-o", str(out_html),
            )
            # Regenerate in place WITHOUT --prev-review
            res_inplace = self._run_cli(
                "--old", str(v1), "--new", str(v2),
                "--no-update-check", "-o", str(out_html),
            )
            self.assertIn("自动继承审阅状态", res_inplace.stderr)
            rr = json.loads(self._run_cli("--read-review", str(out_html)).stdout)
            self.assertEqual(rr["counts"]["revise"], 1)

            # --archive-milestone must refuse while revise items remain unless --force-archive
            res_arch_block = subprocess.run(
                [
                    sys.executable, str(ROOT / "generate_diff.py"),
                    "--archive-milestone", str(out_html),
                    "--milestone-label", "误归档测试",
                ],
                capture_output=True, text=True,
            )
            self.assertNotEqual(res_arch_block.returncode, 0)
            self.assertIn("仍存在未结清项", res_arch_block.stderr)

            # --force-archive overrides when explicitly requested
            res_arch_force = self._run_cli(
                "--archive-milestone", str(out_html),
                "--milestone-label", "强制归档测试",
                "--force-archive",
            )
            self.assertTrue(json.loads(res_arch_force.stdout)["ok"])

            # 3. Additional AI-agent guardrails:
            # - --strict blocks 0-note diff when sections changed (unless --clear-notes)
            out_zero_notes = td / "zero_notes.html"
            res_zero = subprocess.run(
                [
                    sys.executable, str(ROOT / "generate_diff.py"),
                    "--old", str(v1), "--new", str(v2),
                    "--strict", "--no-update-check", "-o", str(out_zero_notes),
                ],
                capture_output=True, text=True,
            )
            self.assertNotEqual(res_zero.returncode, 0)
            self.assertIn("缺少旁注", res_zero.stderr)

            # - --archive-milestone blocks unreviewed (pending) curated notes even when revise=0/rejected=0
            pending_notes = td / "pending_notes.json"
            pending_notes.write_text(
                json.dumps([
                    {
                        "id": "n-pending",
                        "section": "sec-1",
                        "round": "精修",
                        "kind": "mod",
                        "title": "待审条目",
                        "anchors": ["新文段落"],
                        "action": "旧文段落 → 新文段落",
                        "reason": "验证未审旁注不可提前归档。",
                    }
                ], ensure_ascii=False),
                encoding="utf-8",
            )
            out_pending = td / "pending_review.html"
            self._run_cli(
                "--old", str(v1), "--new", str(v2),
                "--notes", str(pending_notes),
                "--strict", "--no-update-check", "-o", str(out_pending),
            )
            res_arch_pending = subprocess.run(
                [
                    sys.executable, str(ROOT / "generate_diff.py"),
                    "--archive-milestone", str(out_pending),
                    "--milestone-label", "未审误归档",
                ],
                capture_output=True, text=True,
            )
            self.assertNotEqual(res_arch_pending.returncode, 0)
            self.assertIn("未审 1 项", res_arch_pending.stderr)

            # - --resolve-custom-note with unknown ID fails under --strict
            res_bad_resolve = subprocess.run(
                [
                    sys.executable, str(ROOT / "generate_diff.py"),
                    "--old", str(v1), "--new", str(v2),
                    "--notes", str(pending_notes),
                    "--prev-review", str(out_pending),
                    "--resolve-custom-note", "nonexistent-cn-99",
                    "--strict", "--no-update-check", "-o", str(out_pending),
                ],
                capture_output=True, text=True,
            )
            self.assertNotEqual(res_bad_resolve.returncode, 0)
            self.assertIn("无效人工批注 ID", res_bad_resolve.stderr)

            # - audit_notes_and_rules catches self-loop jump, move without jump, and multi-note thread missing summary
            extra_bad = [
                {
                    "id": "n-self",
                    "section": "sec-1",
                    "round": "结构",
                    "kind": "move",
                    "title": "自环与缺摘要A",
                    "anchors": ["甲段"],
                    "action": "移动甲段",
                    "provenance": "已移至他处",
                    "jumpToNote": "n-self",
                    "reason": "验证自环跳转拦截。",
                    "thread": "t-nosum",
                    "threadLabel": "缺摘要脉络",
                },
                {
                    "id": "n-move-nolink",
                    "section": "sec-1",
                    "round": "结构",
                    "kind": "move",
                    "title": "缺跳转的移动项B",
                    "anchors": ["乙段"],
                    "action": "移动乙段",
                    "provenance": "由他处移入",
                    "reason": "验证 move 类型缺少双向跳转拦截。",
                    "thread": "t-nosum",
                    "threadLabel": "缺摘要脉络",
                },
            ]
            extra_warns = "\n".join(gd.audit_notes_and_rules(extra_bad, [], {"sec-1"}))
            self.assertIn("跳转目标指向了自身", extra_warns)
            self.assertIn("未设置 jumpToNotes/jumpToNote 双向跳转链接", extra_warns)
            self.assertIn("缺少 threadSummary 跨节整合说明", extra_warns)


    def test_init_baseline_checkpoint_and_mirror_zip_upgrade(self):
        import io
        import re
        import zipfile
        from unittest import mock
        from ai_doc_diff.updates import _extract_mirror_zip_safely, run_self_upgrade

        with tempfile.TemporaryDirectory() as td:
            work = Path(td) / "manuscript_proj"
            work.mkdir()
            draft = work / "draft.md"
            draft.write_text("# 第一节\n\n初稿内容。\n", encoding="utf-8")

            # 1. --init-baseline initializes local-only git repo + .gitignore + initial commit
            init_proc = subprocess.run(
                [sys.executable, str(ROOT / "generate_diff.py"), "--init-baseline", str(work)],
                capture_output=True, text=True, check=True,
            )
            init_data = json.loads(init_proc.stdout)
            self.assertEqual(init_data["mode"], "git")
            self.assertEqual(init_data["status"], "initialized")
            self.assertTrue((work / ".git").is_dir())
            self.assertTrue((work / ".gitignore").is_file())

            # 2. Edit draft + add unrelated scratch file, generate diff HTML
            draft.write_text("# 第一节\n\n修订后的新内容。\n", encoding="utf-8")
            (work / "scratch_untracked.txt").write_text("do not stage me", encoding="utf-8")
            notes_path = work / "review_notes.json"
            notes_path.write_text(json.dumps([{
                "id": "n-cp-1",
                "section": "sec-1",
                "round": "精修",
                "kind": "mod",
                "title": "润色首段",
                "anchors": ["修订后的新内容"],
                "action": "将「初稿内容」改为「修订后的新内容」",
                "reason": "明确首段表述。",
            }], ensure_ascii=False), encoding="utf-8")
            rev_html = work / "review.html"
            subprocess.run(
                [
                    sys.executable, str(ROOT / "generate_diff.py"),
                    "--repo", str(work), "--git-range", "HEAD..WORKTREE", "--file", "draft.md",
                    "--notes", str(notes_path), "--strict", "--no-update-check", "-o", str(rev_html),
                ],
                capture_output=True, text=True, check=True,
            )

            # 3. Re-running --init-baseline reports already_initialized & dirty_files without overwriting
            init2 = json.loads(subprocess.run(
                [sys.executable, str(ROOT / "generate_diff.py"), "--init-baseline", str(work)],
                capture_output=True, text=True, check=True,
            ).stdout)
            self.assertEqual(init2["status"], "already_initialized")
            self.assertTrue(any("draft.md" in f for f in init2["dirty_files"]))

            # 4. --checkpoint must block while note is still pending
            blocked = subprocess.run(
                [
                    sys.executable, str(ROOT / "generate_diff.py"),
                    "--checkpoint", str(rev_html), "--milestone-label", "首轮精修",
                    "--repo", str(work), "--file", "draft.md",
                ],
                capture_output=True, text=True,
            )
            self.assertNotEqual(blocked.returncode, 0)

            # 5. Mark note approved, then --checkpoint commits ONLY draft.md & archives milestone
            approved_state = {"version": 1, "notes": {"n-cp-1": {"status": "approved", "comment": ""}}, "sections": {}, "customNotes": []}
            html_txt = rev_html.read_text(encoding="utf-8")
            rev_html.write_text(
                re.sub(
                    r'(<script\s+id="review-state"\s+type="application/json">)([\s\S]*?)(</script>)',
                    lambda m: m.group(1) + "\n" + json.dumps(approved_state, ensure_ascii=False) + "\n" + m.group(3),
                    html_txt, count=1,
                ),
                encoding="utf-8",
            )
            cp_proc = subprocess.run(
                [
                    sys.executable, str(ROOT / "generate_diff.py"),
                    "--checkpoint", str(rev_html), "--milestone-label", "首轮精修",
                    "--repo", str(work), "--file", "draft.md",
                ],
                capture_output=True, text=True, check=True,
            )
            cp_data = json.loads(cp_proc.stdout)
            self.assertTrue(cp_data["checkpoint"]["committed"])
            self.assertEqual(cp_data["archive"]["milestone"]["commit"], cp_data["checkpoint"]["commit"])
            # Unrelated file must NOT have been committed
            tracked = subprocess.check_output(["git", "-C", str(work), "ls-files"], text=True).splitlines()
            self.assertNotIn("scratch_untracked.txt", tracked)

            # 6. Mirror ZIP upgrade in non-git dir + zip-slip rejection
            tool_dir = Path(td) / "zip_tool"
            tool_dir.mkdir()
            (tool_dir / "VERSION").write_text("1.2.0\n", encoding="utf-8")
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w") as zf:
                zf.writestr("VERSION", "1.3.9\n")
                zf.writestr("SKILL.md", "# updated\n")
            zip_payload = buf.getvalue()

            class _FakeResp:
                def __enter__(self_r): return self_r
                def __exit__(self_r, *a): return False
                def read(self_r): return zip_payload

            with mock.patch("urllib.request.urlopen", return_value=_FakeResp()):
                rc = run_self_upgrade(tool_dir=tool_dir)
            self.assertEqual(rc, 0)
            self.assertEqual((tool_dir / "VERSION").read_text(encoding="utf-8").strip(), "1.3.9")

            evil_buf = io.BytesIO()
            with zipfile.ZipFile(evil_buf, "w") as zf:
                zf.writestr("../escape.txt", "bad")
            with self.assertRaises(ValueError):
                _extract_mirror_zip_safely(evil_buf.getvalue(), tool_dir)


if __name__ == "__main__":
    unittest.main()
