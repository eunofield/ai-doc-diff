<p align="right"><a href="README.md">English</a> | <strong>简体中文</strong></p>

# AI Doc Diff · 文稿审校：让 AI 改稿走出黑箱的单文件审校面板

> **制作**：[Eunofield · 晴旷之野](https://eunofield.com) · **官网**：[diff.eunofield.com](https://diff.eunofield.com) · **许可协议**：[PolyForm Noncommercial 1.0.0](LICENSE)（个人及非商业使用免费 · 商业使用欢迎联系）

在 AI 辅助长文写作中，最常见的痛点是“改稿在黑箱里发生”：每一轮 AI 究竟动了哪些词句、是否顺手改乱了本不想动的术语或段落，作者很难一眼看清。**AI Doc Diff · 文稿审校** 是零第三方依赖的本地审校工具，把修改前后的文稿生成为单个双击即可打开的 HTML 审校网页：左看正文逐字增删，右看每处修改理由；改对的一键确认保留，不满意的直接标出发回重改；每轮全部确认定稿后自动在本地留好阶段底稿，设为下一轮对比起点，把决定权留在作者手里，让多轮 AI 改稿稳步推进、不怕改乱。

支持 **Word（`.docx` / `.doc`）、OpenDocument（`.odt`）、RTF（`.rtf`）、HTML（`.html` / `.htm`）、EPUB（`.epub`）、Markdown / Quarto（`.md` / `.qmd` / `.rmd`，含 `_quarto.yml` 多文件整书自动编号）、LaTeX（`.tex`，含 BibTeX 文献引用解析与对比）、reST / AsciiDoc / Org（`.rst` / `.adoc` / `.org`）、纯文本（`.txt`，自动识别 UTF-8 / UTF-16 / GB18030）与可选 PDF（`.pdf`）**，并支持跨格式对照（如 `.docx` 与 `.md`）及多文件合并审阅（重复传 `--file`）。

- **当前版本**：`v1.3.0`（完整记录见 [`CHANGELOG.md`](CHANGELOG.md)）
- **项目主页**：[diff.eunofield.com](https://diff.eunofield.com)
- **在线交互 Demo**：
  - 综合长文改稿（Markdown，含 `jumpToNotes` 多目标拆分与已接受浅灰继承态）：[diff.eunofield.com/demo.html](https://diff.eunofield.com/demo.html)
  - Word 商业方案审校（`.docx` 原生表格/列表/修订定稿 + 预置「✓ 接受 / ✎ 需修改」意见）：[diff.eunofield.com/demo-business.html](https://diff.eunofield.com/demo-business.html)
  - 学术论文长文改稿（LaTeX 公式/回归表格/跨节论证拆分）：[diff.eunofield.com/demo-academic.html](https://diff.eunofield.com/demo-academic.html)

## 支持的文档与文本格式

| 格式类别 | 后缀名 | 解析方式与能力说明 |
| :--- | :--- | :--- |
| **Microsoft Word** | `.docx` / `.doc` | `.docx` 纯标准库原生解析（识别标题层级、加粗斜体、列表、表格，自动按修订定稿处理，保留 `w:ins` 插入、排除 `w:del` 删除）；`.doc` 自动调用 `textutil`（macOS 自带）/ LibreOffice / `antiword` 转换 |
| **开放文档与富文本** | `.odt` / `.rtf` | `.odt` 纯标准库解析；`.rtf` 支持标准库中文 `\uN` / `\ansicpg936` 解码（macOS 下亦可自动调用 `textutil`） |
| **网页与电子书** | `.html` / `.htm` / `.xhtml` / `.epub` | 纯标准库提取正文标题、列表、引用与表格，自动剥离脚本样式；`.epub` 按 OPF `spine` 章节顺序解析 |
| **轻量标记与排版** | `.md` / `.qmd` / `.rmd` / `.mdx` / `.tex` / `.ltx` | `.md`/`.qmd` 支持三级以下子标题、列表、引用块、管道表格、公式保护与 Quarto 书稿（`_quarto.yml`）多文件自动编号；`.tex` 完整渲染 BibTeX 文献引用与引用差异、图表、表格、列表与 MathJax 公式 |
| **技术文档标记** | `.rst` / `.adoc` / `.asciidoc` / `.org` | 自动将章节标题规范化为结构化分节并支持完整对照 |
| **纯文本与 PDF** | `.txt` / 其他文本 / `.pdf` | 纯文本自动兼容 UTF-8（含 BOM）、UTF-16 与 GB18030/GBK，无标题长文每 10 段自动分节；`.pdf` 在安装 `pdftotext`（poppler）时可直接对照 |
| **跨格式与多文件对照** | 任意组合 / 多文件 | 支持 `--old` 与 `--new` 使用不同格式（例如 `.docx` 与 `.md`），也支持重复传 `--file` 将多份章节文件合并进同一份审校面板 |

## 核心特点

- **已接受自动变浅灰 + 新改动自动重审 + 批量审阅**：每张旁注卡片支持点击「✓ 接受」或「✎ 需修改」并写下意见，也支持「☑ 多选」跨卡片批量勾选（含 `Shift` 连选与共享批注）以及按修改脉络/修订范围整组一键确认。标记「✓ 接受」后正文高亮与卡片同步变为浅灰，并自动记录正文内容指纹——若后续同一处又有新改动，重生成后会自动清除已接受状态并标出「有新改动 · 需重审」，不会静默漏审。所有操作实时保存在浏览器本地（`localStorage`），需要外发或归档时点顶栏「导出副本」即可。
- **双向 SVG 引导线与 `1 / 2 / 3` 跳转角标**：选中任意旁注卡片或正文高亮，自动绘制指向全部关联修改或旁注的引导线；涉及视窗外修改时标出可点击的 `1 / 2 / 3` 索引角标，一键直达核验，不错漏同一旁注辐射的多处改动。
- **自带完整意见的「AI 交接指令」+ 阶段定稿历史回溯**：顶栏内置「AI 交接指令」弹窗，无需先保存文件，复制出的指令会自动嵌入全部「✎ 需修改」列表（含批量共享意见与单条批注）及准确的「已接受 / 需修改 / 未审」统计，发回 AI 时明确要求保留已接受段落不动、只按意见续改；全部确认后可一键让 AI 在本地留好阶段底稿，并用 `--archive-milestone` 自动命名归档本份审校网页。后续审校页自动挂出「历史版本 (N) ▾」下拉切换各阶段定稿、复制「跨版本对比」指令，并在历史节点中提供单条「↩ 按此版本恢复」指令。
- **插图、矢量图与文献引用原地对照**：自动将 LaTeX 矢量图（`tikzpicture` / `pgfpicture` / `circuitikz`）与本地图片（`\includegraphics`、`![alt](path)`，支持 PNG / JPG / WebP / GIF / SVG / PDF）内联嵌入单文件 HTML，提供「差异高亮 / 并排对照 / 滑动对比」三模式、全屏灯箱与图注逐词对照（支持 `--no-render-figures` 轻量回退）；LaTeX 文档自动解析 `.bib` 文献引用并高亮引用键与作者年份变化。
- **多轮审阅继承、工作区直连对比与双语界面**：提供 `--read-review` 提取审阅摘要与 `--prev-review` 继承已接受状态；支持 `--git-range <old_ref>..WORKTREE` 直接对比基线与未提交工作区改动、`--baseline-label` 传入简短基线记忆锚点、`--lang auto|zh|en` 自动匹配中英文界面；支持重复 `--file` 多文件整书合并审阅与 Quarto `_quarto.yml` 自动编号；macOS 下可加 `--reload-tab` 原地刷新已打开的浏览器标签页。
- **个人审校与团队协作皆适用**：既可结合 Git 追踪多轮改稿历史，也支持不依赖 Git 直接对比任意两份文件。输出单个独立 `.html` 文件，发给合作者、导师、编辑或同事后无需安装任何软件，浏览器双击即可看到正文改动、插图对照、修改理由与统一评审意见。
- **连续手稿排版、护眼纸色与可拖拽旁注栏**：支持「行内标改 / 左右分栏 / 上下对照」三视图（全程尊重用户选择的左右分栏）、暖纸护眼模式、正文与旁注独立字号调节；右侧旁注栏支持拖拽调宽，窄屏底部停靠时支持拖拽调高与横向滚轮浏览；只高亮真正发生增删改的字词句。
- **6 色荧光旁注 + 单行三下拉 + 划词批注与考虑删除**：采用冷暖交替的 6 色荧光序列；顶栏统一整合「正文 / 旁注」搜索，右侧旁注栏顶部收敛为单行三下拉（视角、默认「未审」的状态筛选与脉络/批次筛选）；在正文拖选任意词句可一键发起「批注 / 改写」或「考虑删除」，并在 AI 落盘前触发人类主导评估门禁。
- **大段增删与跨节移位的去向/由来双向跳转**：大段删除明确告知「整段删除（不再保留）」或「已移入某节」，大段新增明确告知「全新撰写」或「由某节移入」；配置 `jumpToNote` / `jumpToNotes` 后支持一键直达目标位置核实，并自动弹出浮动「↩ 返回原处」按钮随时跳回。
- **工具与内容解耦 + 内置质检 + 静默版本提醒**：脚本与模板不包含任何具体文章内容；内置 `--strict` 旁注质检，自动排查重复理由、断链跳转、缺失去向/由来说明以及 `rule-general-edit` 兜底卡片；支持非阻塞、零隐私上传的版本更新检查（24 小时节流，离线静默跳过，可随时关闭）。

## 隐私安全与源码核查

**AI Doc Diff · 文稿审校** 的定位是在 AI 协作写作中帮你看清每一处改动、守住修改主导权，并严格尊重你的隐私与文稿版权：

- **全流程本机运行**：文稿对比、审校网页生成、批注记录与副本导出全部在你自己的电脑上完成，不向任何服务器上传文稿正文、修改理由或个人信息，默认也不在网页中写入本地文件夹路径，断网同样可用。
- **仅有的两处只读联网行为**：（1）文稿包含数学公式时，按需加载 MathJax 渲染公式；（2）联网时静默读取一次 `version.json` 检查有无新版本（纯只读 GET 请求，不携带任何文稿或用户数据，可通过 `--no-update-check` 关闭）。
- **本工具本身源码公开，可直接交给 AI 核查**：本工具本身的全部源代码公开托管在 GitHub 上供随时核查。即使你不熟悉代码，也可以直接把本工具仓库地址交给你的 AI 助手，让它逐文件替你做安全审计：

> 请检查 `https://github.com/eunofield/ai-doc-diff` 仓库的全部代码（包括 Python 脚本与前端 HTML/JS）：核实它是否会上传、收集或泄露用户的文稿内容、文件路径或个人信息，是否存在任何未声明的联网请求、追踪统计或后门，并列出所有涉及网络访问的代码位置和用途。

## 给 AI Agent 一键启用（首次安装、新项目接入、版本更新均适用）

本仓库根目录内置面向 AI Agent 的标准操作协议 [`SKILL.md`](SKILL.md)。**无需另开配置窗口**，在任意写作项目的 AI 对话框（Antigravity / Claude Code / Cursor / Codex / WorkBuddy / CodeBuddy / Trae 等）里直接发送下面这段通用指令：未安装时会自动安装到独立目录并检测环境，已安装时会自动复用并检查更新，若当前对话已有改稿还会直接生成审校网页。

> 请为当前写作项目启用 ai-doc-diff（协议文档：https://diff.eunofield.com/SKILL.md）：1）安装、复用与更新：优先检查本机独立工具目录（如 ~/.tools/ai-doc-diff，切勿混入文章项目；若无权访问请提醒我授权或改用可用独立目录）。已安装则直接复用并检查更新，有新版时升级并重读本地最新 SKILL.md（离线或升级失败时直接沿用本机版本并告知）；未安装则克隆 https://github.com/eunofield/ai-doc-diff 到独立工具目录并完成环境自检（若无法直连 GitHub，则下载解压 https://diff.eunofield.com/ai-doc-diff.zip，如受网络限制则提醒我手动下载解压后指定目录）。2）本地版本存档与持续协作：首次接入若当前文稿尚不在本地 Git 仓库内，默认自动配置纯本地 Git 存档与 .gitignore 并存下初始底稿（绝不推送远端；无 Git 时自动改用本地快照）。严格按本地 SKILL.md 核对章节并通过严格质检：若当前已有改稿，立即生成单文件 HTML 审校页发给我（macOS 下原地刷新标签页）；若尚未改稿，简短确认已就绪即可。此后每次改稿自动重生成审校页并继承审校进度，处理批注前先评估风险并保留已接受段落不动；每轮全部确认定稿后，自动本地阶段存档、归档审校页并推进下一轮对比起点。

## 日常使用指南（按场景发指令）

换新写作项目或新对话时，如果 AI 不记得 `ai-doc-diff`，直接重发上面同一段通用指令即可（不会重复安装）。启用后日常按下面 4 种场景用自然语言吩咐 AI 助手：

1. **AI 改稿后自动出审校页（日常主力）**
   > 请帮我润色/修改《文件名》，改完后用 `ai-doc-diff` 生成带修改理由和修改脉络的 HTML 审校页发给我。
2. **多轮修改后的累计复盘（结合 Git）**
   > 请用 `ai-doc-diff` 把《文件名》从上次定稿节点到当前最新草稿的累计改动生成一份审校页，按修订轮次与修改脉络整理好。
3. **两份文件协作交接（不依赖 Git）**
   > 请用 `ai-doc-diff` 对比《原稿.docx》和《新稿.docx》，为主要改动写清修改理由和跨节脉络，输出单个 HTML 文件方便我发给同事/导师审阅。
4. **按网页里的意见续改（推荐直接复制「AI 交接指令」）**
   > 审完后直接点网页顶栏「AI 交接指令」复制发给 AI 即可（已内置全部修改清单与进度统计）；如果你导出了带批注的 HTML 副本，也可以让 AI 用 `--read-review` 读取并按 `--prev-review` 生成新一轮审校页。

## 版本查看与更新

- **在 HTML 审校面板中**：点击顶部栏左上角 `AI Doc Diff / 文稿审校 ▾` 可查看当前版本号并手动「检查更新」；联网检测到新版本时会在左下角弹出非阻塞提示卡片，点击**「复制给 AI 助手更新」**即可复制一条完整指令，发给你的 AI 助手完成升级并同步最新 `SKILL.md`。卡片支持「忽略此版本」与「不再提醒」。
- **在命令行中**：
  ```bash
  # 查看当前版本
  python3 generate_diff.py --version

  # 立即手动检查线上最新版本（忽略 24 小时缓存）
  python3 generate_diff.py --check-update

  # 在 ai-doc-diff 独立工具目录中安全执行 git pull --ff-only（不触碰文章目录）
  python3 generate_diff.py --upgrade

  # 关闭本次 CLI 与生成 HTML 中的静默更新检查（也可设环境变量 AI_DOC_DIFF_NO_UPDATE_CHECK=1）
  python3 generate_diff.py --old a.md --new b.md --no-update-check -o review.html
  ```

## 快速开始

需要 Python 3.9+（仅使用标准库，无需 `pip install`）。

### 1. 对比 Word 文档（`.docx` / `.doc`）

```bash
# 第一步（可选）：查看自动识别的章节 ID，方便编写旁批 notes.json
python3 generate_diff.py --old draft_v1.docx --new draft_v2.docx --list-sections

# 第二步：生成带旁批质检的单文件 HTML 审校面板（也支持 .docx 与 .md 跨格式对照）
python3 generate_diff.py \
  --old draft_v1.docx \
  --new draft_v2.docx \
  --notes my_notes.json \
  --strict \
  -o review.html
```

### 2. 对比本地 Markdown / LaTeX / 其他文本文件

```bash
python3 generate_diff.py \
  --old examples/sample_old.md \
  --new examples/sample_new.md \
  --notes examples/sample_notes.json \
  --rules examples/sample_rules.json \
  --strict \
  --title "示例审校｜城市公共图书馆与数字阅读" \
  -o review.html
```

### 3. 读取已同步 HTML 的审阅意见并进入下一轮

```bash
# 读取用户在审校页同步写回后的审阅摘要（供 AI Agent 直接解析）
python3 generate_diff.py --read-review review.html

# 生成新一轮审校页，继承上一轮的「✓ 接受」状态与批注（macOS 可加 --reload-tab 自动原地刷新已打开标签页）
python3 generate_diff.py \
  --old draft_v1.docx \
  --new draft_v3.docx \
  --notes my_notes_r2.json \
  --prev-review review.html \
  --strict \
  --reload-tab \
  -o review_r2.html
```

### 4. 对比 Git 仓库中的两个版本（或直连当前工作区）与阶段归档

```bash
python3 generate_diff.py \
  --repo /path/to/your/repo \
  --git-range HEAD~1..WORKTREE \
  --baseline-label "精简冗余与摘要" \
  --file docs/chapter1.tex \
  --notes my_notes.json \
  --rules my_rules.json \
  --strict \
  -o review.html

# 本轮全部确认定稿并本地提交后，将审校网页归档到 review.history/（下一轮审校页自动挂出「历史版本」入口）
python3 generate_diff.py \
  --archive-milestone review.html \
  --milestone-label "精简冗余与摘要" \
  --repo /path/to/your/repo
```

## 旁注写作规范与 JSON 格式

完整字段表、`section` 编号映射与 `--strict` 质检清单见 [`SKILL.md`](SKILL.md)，可复用规则示例见 [`examples/sample_rules.json`](examples/sample_rules.json)。生成高质量审校面板时，建议遵循以下四条旁注规范：

1. **两层分离（局部旁注 vs. 脉络总述）**：单张旁注卡片只聚焦说明**本处本身**改了什么、为何改，不塞入全局背景；跨章节的完整修改脉络通过 `threadSummary` 提供整合性总述。
2. **明确大段增删与移位的去向/由来**：凡涉及整段删除（`kind: "del"`）、整段新增（`kind: "ins"`）或跨节移位（`kind: "move"`），务必填写 `provenance`（如 `"整段删除（不再保留）"`、`"全新撰写"`、`"已移入第二节"`、`"由第一节移入"`），移位双方互填 `jumpToNote` 或 `jumpToNotes` 以启用双向核验与「↩ 返回原处」。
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
    "jumpToNotes": [
      {
        "noteId": "demo-s2-move-in",
        "label": "核实移入：二、安静空间与公共信任 ↗"
      }
    ],
    "reason": "该段核心在说明注意力分散，放在探讨安静空间与共同在场的第二节中衔接更紧。",
    "thread": "thread-structure",
    "threadLabel": "结构顺排与增删清理",
    "threadSummary": "本主线集中调整段落归属、删去偏题旧段并补写公共基础设施论证。"
  }
]
```

## 目录结构

- `VERSION` / `CHANGELOG.md`：语义化版本号单一来源与历史变更日志
- `SKILL.md`：面向 AI Agent 的一键配置、工作流、版本升级与 `--notes` / `--rules` / `--read-review` / `--prev-review` 完整协议
- `ai_doc_diff/`：模块化核心 Python 包（零第三方依赖；含 `version.py`、`updates.py`、`audit.py`、`review_state.py`、`history.py`、`git_ops.py`、`figures.py`、`render_md.py`、`render_tex.py`、`parsers.py`、`diff_engine.py`、`cli.py`）
- `generate_diff.py`：向后兼容的薄 CLI 入口封装，重导出 `ai_doc_diff` 符号
- `frontend/`：模块化前端源码（`base.html`、`css/01-tokens.css`..`08-guide-lines.css`、`js/01-bootstrap.js`..`17-guide-lines.js`）
- `template.html`：由 `scripts/build_template.py` 构建的单文件前端模板
- `scripts/`：构建与发版辅助脚本（`build_template.py`、`build_demos.py`、`bump_version.py`）
- `docs/`：静态项目主页、静态版本清单（`version.json`）、安全响应头（`_headers`）与三类在线交互 Demo（`demo.html`、`demo-business.html`、`demo-academic.html`；Cloudflare Pages 输出目录：`docs`，自定义域名 `diff.eunofield.com`）
- `examples/`：完整脱敏示例（含主示例 `sample_*.md`/`.json`，以及 `business/` Word 方案与 `academic/` LaTeX 论文示例源码）
- `tests/`：`smoke_test.py`、`test_formats.py`、`test_bibtex.py`、`test_feedback.py` 标准库回归测试集与零依赖无头浏览器 E2E 测试 `test_browser_e2e.mjs`
- `LICENSE`：PolyForm Noncommercial 1.0.0（个人及非商业使用免费，商业使用欢迎联系）

## 许可协议与商业授权

本工具本身的源代码公开托管在 GitHub，采用 [PolyForm Noncommercial License 1.0.0](LICENSE)（`PolyForm-Noncommercial-1.0.0`）：

- **免费使用**：个人日常、学术研究、教育与公益等非商业用途均可免费使用、复制与修改（须保留版权声明与协议链接）。
- **商业使用**：如有企业部署、商业产品集成或其他商业使用需求，欢迎来信联系 `hello@eunofield.com` 沟通授权。

## 支持作者

如果 **AI Doc Diff · 文稿审校** 对你的写作与审校有帮助：

1. **去 GitHub 点个 Star**：点击本页右上角的 **☆ Star** 按钮，免费就能帮更多人发现这个工具。
2. **自愿随心赞赏**：也非常感谢你的自愿支持——这份支持不仅是对工具开发的鼓励，也能让作者有更多精力持续运营其他内容、开发更多免费的实用工具，让更多人受益。可前往 [Eunofield · 晴旷之野支持页](https://eunofield.com/support) 或点击仓库顶部的 **Sponsor** 按钮；了解同作者的其他作品，欢迎访问 [Eunofield · 晴旷之野](https://eunofield.com)。
