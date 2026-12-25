# 稿件对照 · AI Doc Diff：面向 AI 协作长文审校的单文件 HTML Diff 面板

> **制作**：[Eunofield · 晴旷之野](https://eunofield.com) · **官网**：[diff.eunofield.com](https://diff.eunofield.com) · **许可协议**：[PolyForm Noncommercial 1.0.0](LICENSE)（源码公开 · 个人非商业免费 · 严禁有偿倒卖，商业使用需授权）

一个零第三方依赖的轻量级本地工具，用于审校 AI 改写、润色或结构调整后的各类文档。支持 **Word（`.docx` / `.doc`）、OpenDocument（`.odt`）、RTF（`.rtf`）、HTML（`.html` / `.htm`）、EPUB（`.epub`）、Markdown / Quarto（`.md` / `.qmd` / `.rmd`）、LaTeX（`.tex`）、reST / AsciiDoc / Org（`.rst` / `.adoc` / `.org`）、纯文本（`.txt`，自动识别 UTF-8 / UTF-16 / GB18030）与可选 PDF（`.pdf`）**，也支持跨格式对照（如 `.docx` 与 `.md`），输出单个可直接用浏览器打开的 HTML 审校面板。

- **当前版本**：`v1.0.0`（完整记录见 [`CHANGELOG.md`](CHANGELOG.md)）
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
| **轻量标记与排版** | `.md` / `.qmd` / `.rmd` / `.mdx` / `.tex` / `.ltx` | `.md`/`.qmd` 支持三级以下子标题、列表、引用块、管道表格与公式保护；`.tex` 完整渲染引用、图表、表格、列表与 MathJax 公式 |
| **技术文档标记** | `.rst` / `.adoc` / `.asciidoc` / `.org` | 自动将章节标题规范化为结构化分节并支持完整对照 |
| **纯文本与 PDF** | `.txt` / 其他文本 / `.pdf` | 纯文本自动兼容 UTF-8（含 BOM）、UTF-16 与 GB18030/GBK，无标题长文每 10 段自动分节；`.pdf` 在安装 `pdftotext`（poppler）时可直接对照 |
| **跨格式对照** | 任意组合 | 支持 `--old` 与 `--new` 使用不同格式（例如旧稿为 `.docx`、AI 改稿为 `.md`） |

## 核心特点

- **已接受浅灰印记 + 批量/整模块审阅 + 一键保存批注**：每张旁注卡片支持点击「✓ 接受」或「✎ 需修改」并直接写下修改意见，也支持顶部「☑ 多选」跨卡片批量勾选（支持 `Shift` 连选与共享批注）以及按修改脉络/修改轮次整组一键「接受/修改」。标记「✓ 接受」后，正文高亮（覆盖行内标改、左右分栏、上下对照三种视图）与右侧卡片同步退为浅灰底印记，让视线留在剩余未审或需修改的彩色高亮上。每次点选和批注都会立即暂存到浏览器本地；在 Chrome / Edge / Arc / Brave 中首次点击顶栏「💾 保存批注」选中当前 `.html` 文件后（默认完整保留原中文文件名），后续改动会自动静默写回同一份文件（Safari / Firefox 可另存为单文件）。
- **「📋 交给 AI」聚焦协作弹窗 + 无感本地版本存档**：顶栏内置「📋 交给 AI」弹窗，实时汇总当前页面的已接受/需修改/待定进度（有未写回磁盘的批注时自动拦截并提醒先保存），并按当前进度**默认只展示唯一适用的一条指令**（「继续下一轮修改」或「阶段定稿 · 本地存档并设为下一轮对比起点」），其余备用指令与使用说明收进底部折叠区，避免认知负担；配合 `SKILL.md` 中的无感版本存档协议（自动管理本地 Git 或 `.review-baselines/` 存档，绝不自动推送远端），不熟悉 Git 的写作者也能每轮定稿后一键存档、下一轮只看新增改动。
- **插图与矢量图内联渲染及多模式视觉对照**：自动将 LaTeX 矢量图（`tikzpicture` / `pgfpicture` / `circuitikz`）与本地图片（`\includegraphics`、`![alt](path)`，支持 PNG / JPG / WebP / GIF / SVG / PDF）内联嵌入单文件 HTML；插图发生修改时提供「差异高亮 / 并排对照 / 滑动对比」三模式切换、点击放大全屏灯箱、图注逐词对照及 TikZ 图内文字变动折叠面板，并支持 `--no-render-figures` 轻量回退。
- **多轮审阅继承与 AI 直接读取**：提供 `--read-review <已保存.html>` 提取 JSON 审阅摘要（明确区分已接受锁定项、批量修改组与单条批注），并提供 `--prev-review <上一轮.html>` 在下一轮生成新 Diff 时延续上一轮的已接受浅灰印记与批注；配合页面刷新持久化（macOS 可加 `--reload-tab` 自动原地刷新已打开的 Chrome / Safari / Arc / Brave 同路径标签页），AI 改完重生成后无需重新定位。
- **个人审校与团队协作皆适用**：既可结合 Git 追踪多轮改稿历史，也支持不依赖 Git 直接对比任意两份文件。输出完全自包含的单文件 `.html`，发给合作者、导师、编辑或同事后无需安装任何软件，浏览器双击即可看到正文改动、插图对照、修改理由与统一评审意见。
- **连续手稿排版与简洁下拉顶栏**：顶栏将正文三视图（「对照：行内 ▾」下拉切换行内标改 / 左右分栏 / 上下对照）与旁注三视角（「按章节 ▾」下拉切换文章顺序 / 修改脉络 / 修改时间）收拢为简洁下拉菜单，所有按钮采用清晰底色、统一 13px 字号与防位移固定宽度，并全部使用零技术门槛白话标签（「全部收起」「原始文本」「隐藏旁注」「🌙 夜间」等）；精确高亮发生增删改的字词句（同节纯移位段落不标亮），删除统一采用红色删除线，修改前与修改后配对使用同色荧光底色。
- **6 色冷暖交替荧光旁注 + 顶栏一体化筛选**：采用高色差冷暖交替 6 色序列（荧光黄 → 荧光青蓝 → 荧光玫粉 → 荧光绿 → 荧光橙 → 荧光紫）；桌面与横屏平板端将旁注搜索、修改阶段/批次筛选与视角切换整合在单行顶栏，释放右侧旁注栏完整阅读高度。
- **大段增删与跨节移位的去向/由来双向跳转**：大段删除明确告知「整段删除（不再保留）」或「已移入某节」，大段新增明确告知「全新撰写」或「由某节移入」；配置 `jumpToNote` / `jumpToNotes` 后支持一键直达目标位置核实，并自动弹出浮动「↩ 返回原处」按钮随时跳回。
- **工具与内容完全解耦 + 内置质检 + 静默版本提醒**：脚本与模板不包含任何具体文章内容；内置 `--strict` 旁注质检，自动排查重复理由、断链跳转、缺失去向/由来说明以及 `rule-general-edit` 兜底卡片；支持非阻塞、零隐私上传的版本更新检查（24 小时节流，离线静默跳过，可随时关闭）。

## 给 AI Agent 一键配置（推荐）

本仓库已开启 GitHub Template（可直接点击主页 **Use this template** 复用），并在根目录内置面向 AI Agent 的标准操作协议 [`SKILL.md`](SKILL.md)。无需手动研究 CLI 参数，只需把下面的提示词与仓库链接直接发给你的 AI Agent（Antigravity / Claude Code / Cursor / Codex / WorkBuddy / CodeBuddy / Trae 等）：

> 请阅读 `https://github.com/eunofield/ai-doc-diff` 中的 `SKILL.md`，在本机独立工具目录克隆并配置好 `ai-doc-diff`（不要把工具文件混入我的文章仓库；如无法直连 GitHub，请提醒我下载压缩包后指定本地目录）。以后每次对我改写或润色各类文档（包括 Word `.docx`/`.doc`、Markdown、LaTeX、HTML、RTF、EPUB、TXT 等）后，先用 `--list-sections` 核对章节 ID，再严格按 `SKILL.md` 的格式生成 `notes.json`（及可选 `rules.json`），运行 `--strict` 质检通过后自动重生成单文件 HTML 审校面板（macOS 下如浏览器已打开该页可加 `--reload-tab` 原地刷新），并引导我打开审阅；当我在网页中标记「✓ 接受」/「✎ 需修改」并同步写回同一份 HTML 后，请用 `--read-review` 读取这份 HTML 中的审阅意见（不要随意改动已接受段落），每次完成修改后立即通过 `--prev-review` 继承审阅状态自动重生成新一轮审校页。后续如收到新版本提醒，请按 `SKILL.md` 的更新流程升级工具并重读最新说明。

## 配置后的日常使用指南（按场景发指令）

首次配置完成后，后续无需再提路径或参数，直接按下面 4 种常见场景用自然语言吩咐 AI 助手即可：

1. **AI 改稿后自动出审校页（日常主力）**
   > 请帮我润色/修改《文件名》，改完后用 `ai-doc-diff` 生成带修改理由和修改脉络的 HTML 审校页发给我。
2. **多轮修改后的累计复盘（结合 Git）**
   > 请用 `ai-doc-diff` 把《文件名》从上次定稿节点到当前最新草稿的累计改动生成一份审校页，按修订轮次与修改脉络整理好。
3. **两份文件协作交接（不依赖 Git）**
   > 请用 `ai-doc-diff` 对比《原稿.docx》和《新稿.docx》，为主要改动写清修改理由和跨节脉络，输出单个 HTML 文件方便我发给同事/导师审阅。
4. **读取已同步 HTML 意见、进入下一轮修改**
   > 我已经在审校页里标记了「✓ 接受」和「✎ 需修改」意见并写回了 HTML，请用 `--read-review` 读取这份审校页，保留已接受段落不变、只按需修改意见继续修改，并用 `--prev-review` 生成新一轮审校页。

## 版本查看与更新

- **在 HTML 审校面板中**：左侧栏常驻显示当前版本号与「检查更新」按钮，随时可手动核对是否为最新；检测到新版本时会在左下角弹出非阻塞提示卡片，点击**「复制给 AI 助手更新」**即可复制一条完整指令，发给你的 AI 助手完成升级并同步最新 `SKILL.md`。卡片支持「忽略此版本」与「不再提醒」。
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

# 生成新一轮审校页，继承上一轮的「✓ 接受」浅灰印记与批注（macOS 可加 --reload-tab 自动原地刷新已打开标签页）
python3 generate_diff.py \
  --old draft_v1.docx \
  --new draft_v3.docx \
  --notes my_notes_r2.json \
  --prev-review review.html \
  --strict \
  --reload-tab \
  -o review_r2.html
```

### 4. 对比 Git 仓库中的两个版本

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
- `ai_doc_diff/`：模块化核心 Python 包（零第三方依赖；含 `version.py`、`updates.py`、`audit.py`、`review_state.py`、`git_ops.py`、`figures.py`、`render_md.py`、`render_tex.py`、`parsers.py`、`diff_engine.py`、`cli.py`）
- `generate_diff.py`：向后兼容的薄 CLI 入口封装，重导出 `ai_doc_diff` 符号
- `frontend/`：模块化前端源码（`base.html`、`css/01-tokens.css`..`05-modals-print.css`、`js/01-bootstrap.js`..`11-figure-diff.js`）
- `template.html`：由 `scripts/build_template.py` 构建的单文件前端模板（连续手稿三视图、6 色荧光旁注、单行顶栏一体化筛选与审阅状态过滤、已接受浅灰印记、绑定后自动静默写回、双向跳转、按需加载 MathJax 与静默更新提醒）
- `scripts/`：构建与发版辅助脚本（`build_template.py`、`build_demos.py`、`bump_version.py`）
- `docs/`：静态项目主页、静态版本清单（`version.json`）、安全响应头（`_headers`）与三类在线交互 Demo（`demo.html`、`demo-business.html`、`demo-academic.html`；Cloudflare Pages 输出目录：`docs`，自定义域名 `diff.eunofield.com`）
- `examples/`：完整脱敏示例（含主示例 `sample_*.md`/`.json`，以及 `business/` Word 方案与 `academic/` LaTeX 论文示例源码）
- `tests/`：`smoke_test.py`、`test_formats.py` 标准库回归测试集与零依赖无头浏览器 E2E 测试 `test_browser_e2e.mjs`
- `LICENSE`：PolyForm Noncommercial 1.0.0（个人非商业免费，商业使用需授权）

## 许可协议与商业授权

本项目源码公开，采用 [PolyForm Noncommercial License 1.0.0](LICENSE)（`PolyForm-Noncommercial-1.0.0`）：

- **允许（免费）**：个人日常非商业使用、学术研究、教育与公益等非商业用途免费使用、复制与修改（须保留版权声明与协议链接）。
- **禁止（未经书面商业授权）**：任何商业用途，包括有偿倒卖、改壳后挂赞赏码或付费引流分发、集成进商业产品或付费服务，以及企业商业部署。
- **商业授权联系**：`hello@eunofield.com`

## 支持项目

本项目免费提供，不设付费门槛（限个人及非商业使用），不希望费用成为思考、学习与创作的阻碍。如果对你有所帮助，欢迎分享给有需要的人，也感谢你的支持与赞赏，助力作者持续开发与维护更多优质作品，让更多人受益。

欢迎前往 [Eunofield · 晴旷之野](https://eunofield.com/support) 了解自愿赞赏与支持方式，也可以点击仓库顶部的 **Sponsor** 按钮。
