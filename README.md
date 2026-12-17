# AI Doc Diff — 面向 AI 协作长文审校的单文件 HTML Diff 面板

一个零第三方依赖的轻量级本地工具，用于审校 AI 改写、润色或结构调整后的长文档。支持 **Markdown (`.md`)、Quarto (`.qmd`)、LaTeX (`.tex`) 与纯文本 (`.txt`)**，输出单个可直接用浏览器打开的 HTML 审校面板。

## 核心特点

- **人机协作审校闭环**：`AI 改稿 → 浏览器逐节审阅 → 右侧旁批勾选「符合意图 / 待调整」并写备注 → 一键导出 Markdown 审校意见回传给 AI`。阅读位置（章节 + 相对滚动比例）与审校状态自动保存在本地 `localStorage`。
- **连续手稿排版与三视图切换**：支持「行内标改」「左右分栏」「上下对照」三种正文视图，保持连续手稿阅读体验，不将正文拆成割裂卡片；精确高亮发生增删改的字词句（同节纯移位段落不标亮），正文文字颜色/字重与底色解耦，删除统一采用红色删除线，修改前与修改后配对使用同色荧光底色。
- **6 色冷暖交替原子意图荧光序列**：采用高色差冷暖交替 6 色序列（荧光黄 → 荧光青蓝 → 荧光玫粉 → 荧光绿 → 荧光橙 → 荧光紫），确保相邻及循环旁批卡片与正文高亮一一对应、视觉辨识度清晰。
- **对称双栏联动（「按文章顺序」vs.「按脉络顺序」）**：始终维持“左文右注”排版与可停靠目录（`☰ 目录`）。「按文章顺序」由左栏正文连续滚动主导、右栏旁注随屏出现；「按脉络顺序」由右栏按修改脉络重排（附跨章 `threadSummary` 总述）主导，点击右栏卡片或按 `↑/↓`（`[/]`）时左栏正文自动跳动定位到对应高亮段落。
- **大段增删与跨节移位的去向/由来双向跳转**：大段删除明确告知「整段删除（不再保留）」或「已移入某节」，大段新增明确告知「全新撰写」或「由某节移入」；配置 `jumpToNote` 后支持一键直达目标位置核实，并自动弹出浮动「↩ 返回原处」按钮随时跳回。
- **工具与内容完全解耦 + 内置质检**：脚本与模板不包含任何具体文章内容；内置 `--strict` 旁注质检，自动排查重复理由、断链跳转、缺失去向/由来说明以及 `rule-general-edit` 兜底卡片。

## 给 AI Agent 一键配置（推荐）

本仓库已开启 GitHub Template（可直接点击主页 **Use this template** 复用），并在根目录内置面向 AI Agent 的标准操作协议 [`SKILL.md`](SKILL.md)。无需手动研究 CLI 参数，只需把下面的提示词与仓库链接直接发给你的 AI Agent（Antigravity / Claude Code / Cursor / Codex 等）：

> 请阅读 `https://github.com/eunofield/ai-doc-diff` 中的 `SKILL.md`，在本机独立工具目录克隆并配置好 `ai-doc-diff`（不要把工具文件混入我的文章仓库）。以后每次对我改写或润色长文档后，严格按 `SKILL.md` 的格式生成 `notes.json`（及可选 `rules.json`），运行 `--strict` 质检通过后输出单文件 HTML 审校面板，并引导我打开审阅；收到我导出的 Markdown 审校意见后再按意见做下一轮修改与对照。

## 快速开始

需要 Python 3.9+（仅使用标准库，无需 `pip install`）。

### 1. 直接对比两个本地文件

```bash
python3 generate_diff.py \
  --old examples/sample_old.md \
  --new examples/sample_new.md \
  --notes examples/sample_notes.json \
  --rules examples/sample_rules.json \
  --strict \
  --title "示例审校｜城市公共图书馆与数字阅读" \
  -o examples/demo_review.html
```

### 2. 对比 Git 仓库中的两个版本

```bash
python3 generate_diff.py \
  --repo /path/to/your/repo \
  --git-range HEAD~1..HEAD \
  --file docs/chapter1.tex \
  --notes my_notes.json \
  --rules my_rules.json \
  --strict \
  -o review.html
```

## 旁注写作规范与 JSON 格式

完整字段表、`section` 编号映射与 `--strict` 质检清单见 [`SKILL.md`](SKILL.md)，可复用规则示例见 [`examples/sample_rules.json`](examples/sample_rules.json)。生成高质量审校面板时，建议遵循以下四条旁注规范：

1. **两层分离（局部旁注 vs. 脉络总述）**：单张旁注卡片只聚焦说明**本处本身**改了什么、为何改，不塞入全局背景；跨章节的完整修改脉络通过 `threadSummary` 提供整合性总述。
2. **明确大段增删与移位的去向/由来**：凡涉及整段删除（`kind: "del"`）、整段新增（`kind: "ins"`）或跨节移位（`kind: "move"`），务必填写 `provenance`（如 `"整段删除（不再保留）"`、`"全新撰写"`、`"已移入第二节"`、`"由第一节移入"`），移位双方互填 `jumpToNote` 以启用双向核验与「↩ 返回原处」。
3. **杜绝笼统兜底与重复卡片**：避免使用 `rule-general-edit` 兜底卡片，不同旁注的 `reason` 不应完全重复；跨段同类的机械修改可通过 `--rules` 具名 `ruleId` 合并为共享卡片并归入同一 `thread`。
4. **语言统一且直达意图**：正文同屏已可见具体字面增删，旁注聚焦修改意图、动机与理由，文案统一使用中文。

### `--notes` JSON 示例

```json
[
  {
    "id": "demo-s1-move-out",
    "section": "sec-2",
    "round": "结构顺排",
    "kind": "move",
    "title": "将深度阅读困境段移入第二节统一讨论",
    "anchors": ["算法推送与碎片化界面"],
    "action": "将原第一节第二段整体移至第二节末尾",
    "provenance": "已移入「二、安静空间与公共信任」末尾",
    "jumpToNote": "demo-s2-move-in",
    "reason": "该段核心在说明注意力分散，放在探讨安静空间与共同在场的第二节中衔接更紧。",
    "thread": "thread-structure",
    "threadLabel": "结构顺排与增删清理",
    "threadSummary": "本主线集中调整段落归属、删去偏题旧段并补写公共基础设施论证。"
  }
]
```

## 目录结构

- `SKILL.md`：面向 AI Agent 的一键配置、工作流与 `--notes` / `--rules` 完整 Schema 协议
- `generate_diff.py`：核心 CLI 生成脚本（支持 `.md` / `.qmd` / `.tex` / `.txt`、Git 区间与 `--strict` 旁注质检）
- `template.html`：单文件前端模板（连续手稿三视图、6 色原子意图荧光、可停靠目录、对称双栏联动与去向/由来双向跳转引擎）
- `examples/`：完整虚构示例（含 `sample_old.md`、`sample_new.md`、`sample_notes.json`、`sample_rules.json` 及生成的 `demo_review.html`）
- `LICENSE`：MIT 开源协议
