#!/usr/bin/env python3
"""Build desensitized sample Word (.docx) files for the business proposal demo using stdlib only."""

from __future__ import annotations

import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

CONTENT_TYPES_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>"""

DOC_RELS_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
</Relationships>"""

NUMBERING_XML = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="{W_NS}">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
      <w:lvlJc w:val="left"/>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1">
    <w:abstractNumId w:val="0"/>
  </w:num>
</w:numbering>"""

RELS_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""

STYLES_XML = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="{W_NS}">
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/></w:style>
</w:styles>"""


def p(text: str, style: str = "", bullet: bool = False, bold_prefix: str = "") -> str:
    ppr_parts = []
    if style:
        ppr_parts.append(f'<w:pStyle w:val="{escape(style)}"/>')
    if bullet:
        ppr_parts.append('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>')
    ppr = f"<w:pPr>{''.join(ppr_parts)}</w:pPr>" if ppr_parts else ""
    runs = []
    if bold_prefix:
        runs.append(f"<w:r><w:rPr><w:b/></w:rPr><w:t>{escape(bold_prefix)}</w:t></w:r>")
    if text:
        runs.append(f'<w:r><w:t xml:space="preserve">{escape(text)}</w:t></w:r>')
    return f"<w:p>{ppr}{''.join(runs)}</w:p>"


def p_raw(inner_xml: str, style: str = "") -> str:
    ppr = f'<w:pPr><w:pStyle w:val="{escape(style)}"/></w:pPr>' if style else ""
    return f"<w:p>{ppr}{inner_xml}</w:p>"


def table(rows: list[list[str]]) -> str:
    tr_xml = []
    for r_idx, row in enumerate(rows):
        tc_xml = []
        for cell in row:
            if r_idx == 0:
                cell_p = f"<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>{escape(cell)}</w:t></w:r></w:p>"
            else:
                cell_p = f'<w:p><w:r><w:t xml:space="preserve">{escape(cell)}</w:t></w:r></w:p>'
            tc_xml.append(f"<w:tc>{cell_p}</w:tc>")
        tr_xml.append(f"<w:tr>{''.join(tc_xml)}</w:tr>")
    return f"<w:tbl>{''.join(tr_xml)}</w:tbl>"


def write_docx(path: Path, body_xml: str) -> None:
    doc_xml = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:document xmlns:w="{W_NS}" xmlns:r="{R_NS}"><w:body>{body_xml}</w:body></w:document>'
    )
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", CONTENT_TYPES_XML)
        zf.writestr("_rels/.rels", RELS_XML)
        zf.writestr("word/styles.xml", STYLES_XML)
        zf.writestr("word/numbering.xml", NUMBERING_XML)
        zf.writestr("word/_rels/document.xml.rels", DOC_RELS_XML)
        zf.writestr("word/document.xml", doc_xml)


def build_v1_body() -> str:
    parts = [
        p("云杉零售 2026 年 Q3 会员权益升级与门店试点方案", style="Heading1"),
        p("一、项目背景与升级目标", style="Heading2"),
        p(
            "面对当前全渠道零售竞争加剧的行业变局，本项目旨在全面赋能门店增长引擎，通过打造端到端闭环会员心智，在第三季度快速引爆核心客群复购势能。"
        ),
        p(
            "若试点期间出现单店核销异常或跨区套利风险，运营团队须在 2 小时内触发券码熔断机制，并同步向华东与华南大区负责人提交复盘简报。"
        ),
        p(
            "同时，方案拟与外部第三方生活服务平台打通会员消费标签与手机号明文接口，用于扩大联合拉新池并提升跨平台广告投放精准度。"
        ),
        p("二、权益设计与试点资源配置", style="Heading2"),
        p("核心权益组合", style="Heading3"),
        p("新会员首月赠送 2 张满 120 减 20 元门店通用券，支持线下自提与小时达合并使用。", bullet=True, bold_prefix="入门礼遇："),
        p("季度消费满 1,500 元解锁免费上门退换与专属客服通道，不设额外会员费门槛。", bullet=True, bold_prefix="高潜留存："),
        table(
            [
                ["核心指标 / 预算项", "Q3 试点口径", "备注说明"],
                ["试点门店数量", "20 家标准店", "覆盖一二线城市核心商圈"],
                ["营销与券包预算上限", "180 万元", "含券面补贴及门店物料"],
                ["90 日会员复购率目标", "32%", "较 Q2 基线（26%）提升 6 个百分点"],
            ]
        ),
        p("三、组织分工与风险控制", style="Heading2"),
        p("门店店长负责每日盘点核销异常明细，区域督导于每周五汇总至总部会员运营组。", bullet=True, bold_prefix="日常巡检："),
        p("数据中心按周输出各试点城市留存漏斗，作为 Q4 是否扩面的主要依据。", bullet=True, bold_prefix="阶段评估："),
    ]
    return "".join(parts)


def build_v2_body() -> str:
    parts = [
        p("云杉零售 2026 年 Q3 会员权益升级与门店试点方案", style="Heading1"),
        p("一、项目背景与升级目标", style="Heading2"),
        p_raw(
            '<w:r><w:t xml:space="preserve">针对当前线下客流承压与老客复购放缓的现状，本项目拟通过调整会员权益结构与门店服务体验，</w:t></w:r>'
            '<w:del w:id="1" w:author="AI-Reviewer" w:date="2026-12-18T10:00:00Z">'
            '<w:r><w:delText>在全渠道生态中全面赋能增长引擎并引爆势能，</w:delText></w:r>'
            '</w:del>'
            '<w:ins w:id="2" w:author="AI-Reviewer" w:date="2026-12-18T10:00:00Z">'
            '<w:r><w:t xml:space="preserve">在第三季度优先验证高频复购客群的留存提升效果，控制补贴投入产出比。</w:t></w:r>'
            '</w:ins>'
        ),
        p("二、权益设计与试点资源配置", style="Heading2"),
        p("核心权益组合", style="Heading3"),
        p("新会员首月赠送 2 张满 120 减 20 元门店通用券，仅限线下自提核销，暂不叠加小时达活动。", bullet=True, bold_prefix="入门礼遇："),
        p("季度消费满 1,500 元解锁免费上门退换与专属客服通道，不设额外会员费门槛。", bullet=True, bold_prefix="高潜留存："),
        table(
            [
                ["核心指标 / 预算项", "Q3 试点口径", "备注说明"],
                ["试点门店数量", "12 家精选标杆店", "优先选取日均客流稳定的核心商圈店"],
                ["营销与券包预算上限", "115 万元", "压缩无效曝光物料，集中保障核销补贴"],
                ["90 日会员复购率目标", "36%", "聚焦高潜客群后提升至较基线 +10 pct"],
            ]
        ),
        p("三、组织分工与风险控制", style="Heading2"),
        p(
            "若试点期间出现单店核销异常或跨区套利风险，运营团队须在 2 小时内触发券码熔断机制，并同步向华东与华南大区负责人提交复盘简报。"
        ),
        p("门店店长负责每日盘点核销异常明细，区域督导于每周五汇总至总部会员运营组。", bullet=True, bold_prefix="日常巡检："),
        p("数据中心按周输出各试点城市留存漏斗，作为 Q4 是否扩面的主要依据。", bullet=True, bold_prefix="阶段评估："),
        p(
            "试点分三阶段验收：第 4 周核验券包核销率与客诉率是否达标；第 8 周完成预算执行审计并决定是否追加门店；第 12 周输出最终 ROI 复盘报告，90 日复购率达到 36% 且单客补贴控制在 28 元以内方可进入 Q4 全国推广。",
            bold_prefix="里程碑与验收标准：",
        ),
    ]
    return "".join(parts)


def main() -> None:
    out_dir = Path(__file__).resolve().parent
    write_docx(out_dir / "proposal_v1.docx", build_v1_body())
    write_docx(out_dir / "proposal_v2.docx", build_v2_body())
    print(f"Built proposal_v1.docx and proposal_v2.docx in {out_dir}")


if __name__ == "__main__":
    main()
