# Changelog

All notable changes to **ai-doc-diff** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **多模式插图改动对照与点击放大灯箱**：
  - `ai_doc_diff/figures.py` 新增 `build_visual_diff_data_uri()`：基于像素比对生成「差异高亮」图（未改动区域柔化淡化保留空间定位，改动区域以明亮琥珀底纹 + 外框标出且保持图内文字锐利可读）。
  - `ai_doc_diff/diff_engine.py`、`frontend/css/03-diff-views.css`、`frontend/js/11-figure-diff.js` 新增 `.mp-fig-diff-widget` 插图对照组件：支持「差异高亮 / 并排对照 / 滑动对比」三模式切换、点击任意插图或按钮打开全屏放大灯箱（支持左右方向键切换视角与 `Esc` 关闭）、单份合并的图注逐词对照，以及 LaTeX TikZ/PGF 矢量图的折叠「查看图内文字变动」明细。
  - `frontend/css/05-modals-print.css` 在 `@media print` 中隐藏 `.mp-fig-diff-bar` 与 `#fig-lightbox`，避免打印或导出 PDF 时混入交互控件。
  - `tests/test_formats.py` 扩充至 25 项单元测试，覆盖像素级差异图、多模式组件、图注对照与 TikZ 节点文字提取。

### Fixed
- **修复精简 PATH 环境下 PDF/TikZ 矢量图偶发黑底问题**：
  - `ai_doc_diff/figures.py` 新增 `_find_tool_bin()` 自动探测 Homebrew（`/opt/homebrew/bin`、`/usr/local/bin`）及 TeX 目录中的 `pdftoppm` / `gs`，将 `pypdfium2` 优先级调至 macOS `sips` 之前，并在 `_crop_pil_white_margins()` 中将 RGBA/LA 透明通道预合成到纯白画布。

## [1.1.0] - 2026-12-20

### Added
- **审阅状态筛选与模块化工程体系**：
  - 顶栏筛选面板新增「审阅状态」过滤组（`全部` / `待定` / `需修改` / `已接受`）。
  - 将原单体 `generate_diff.py` 拆分为 `ai_doc_diff/` 核心包（保留薄封装入口向后兼容），将原单体 `template.html` 拆分为 `frontend/` 模块源码并新增 `scripts/build_template.py`（支持 `--check`）。
  - 新增确定性 Demo 构建脚本 `scripts/build_demos.py`（支持 `--check`），并移除重复文件 `examples/demo_review.html`。
  - 新增零依赖无头 Chrome E2E 测试套件 `tests/test_browser_e2e.mjs`（基于 Node 内置 WebSocket + CDP），扩充 `tests/test_formats.py` 至 24 项单元测试，并在 `tests/smoke_test.py` 与 `.github/workflows/ci.yml` 中接入构建一致性、文案键对齐与浏览器 E2E 检查。
- **隐私与安全增强选项**：
  - 新增 `--include-local-path`（默认不在生成 HTML 中写入本机绝对路径 `reviewFilePath`）。
  - 新增 `--allow-external-images`（默认阻止内嵌文稿目录外的绝对路径或 `../` 越界图片，单图上限 15 MB）。
  - 新增 `--always-mathjax`（默认仅在检测到 TeX/数学公式时按需加载固定版本 `mathjax@3.2.2` 并附带 SRI `sha384` 与 `crossorigin="anonymous"`）。
  - `--strict` 质检新增可修复建议（近似 `section` ID 推荐与双向 `jumpToNotes` JSON 补齐片段）。

### Changed
- **顶栏交互精简与清晰视觉层级**：
  - 将正文三视图（`行内标改` / `左右分栏` / `上下对照`）收拢为 **`对照：行内 ▾`** 下拉菜单，将右侧旁注三视角（`文章顺序` / `修改脉络` / `修改时间`）收拢为 **`按章节 ▾`** 下拉菜单，单行顶栏更清爽。
  - 统一顶栏 13px 字号、32px 按钮高度与切换防位移固定宽度；配备浅天蓝底色与描边，与白色搜索框及一级行动按钮（`📋 交给 AI`、`💾 保存批注`）清晰分层。
  - 全面白话化顶栏标签与悬停说明：`收起各节` → `全部收起`、`格式原文` → `原始文本`、`💬 旁注` → 动态 `隐藏旁注 / 显示旁注`、`🌙` → `🌙 夜间 / ☀️ 日间`。
- **聚焦型「交给 AI」弹窗与 `docs/` 首页加固**：
  - 底部全量接受提醒条按钮精简为 **`复制存档指令`**；「发给 AI 助手」弹窗默认只展示当前唯一适用的指令，并补齐焦点锁定、背景滚动锁定、复制反馈提示与分层 `Escape` 关闭。
  - `docs/_headers` 增配 CSP / HSTS / COOP 安全响应头，`docs/index.html` 在线 Demo iframe 移除 `allow-same-origin` 实现沙箱隔离，补齐跳链、ARIA 标签、SEO 元数据与响应式样式。
- **文档解析、图表与发版脚本改进**：
  - `align_sections()` 升级为智能章节对齐（特殊章节 ID、标准化标题、正文相似度与等距空缺匹配）。
  - PDF 转 PNG 改为标准库优先链路（`pdftoppm` → `gs` → `sips` → 可选 `pypdfium2`），`xelatex` 启用 `-no-shell-escape` 与 `openin_any=p`/`openout_any=p`，图缓存移至私有目录 `~/.cache/ai-doc-diff/fig_cache`（`0o700`）。
  - `scripts/bump_version.py` 改为更新 `ai_doc_diff/version.py` 的 `FALLBACK_VERSION`，移除 `git add -A` 并改为显式文件列表与重建提示。

### Fixed
- **P0 严重缺陷修复**：
  - 修复单文件自保存后主脚本被截断的问题（在 `<script id="ai-doc-diff-app">` 首行捕获原始纯净 HTML 快照）。
  - 修复 `buildSelfSavedHtml()` 中因字符串替换导致的 `$&` / `$$` / `$3` 元字符损坏与存储型 XSS（改用回调替换与 `safeJsonForHtmlScript()`，后端单遍 `render_template()` + `safe_json_for_script()` 转义 `<`, `>`, `&`, `\u2028`, `\u2029`）。
  - 修复三处未定义变量 `noteInstances` 导致的运行时报错（统一改用 `ALL_INSTANCES`）。
  - 修复默认统一视图下正文搜索失效的问题，并支持自动展开包含命中项的折叠章节（`details.mp-fold`）。
- **P1/P2 前端与解析修复**：
  - 修复点击「💾 保存批注」弹出系统保存窗口时中文文件名出现 `%E9` 编码乱码的问题。
  - 修复 `.mn-thread-bar` 挂载在隐藏节点导致的不可见问题、深色模式 `.mn-mod-btn` 白色背景与未定义 CSS 变量 `--panel`、多批注接受态遮罩叠加、未保存状态与并发写入竞争，并清理大量死代码与滚动抖动循环。
  - 修复 Markdown 围栏代码块误切章节、LaTeX 独立 `tikzpicture` / `\texttt` 保护 / 偶反斜杠 `\\%` 注释剥离、`diff_rendered_html_unified()` 表格行与列表项孤立 `<del>` 标签、EPUB 百分号编码与 `../` 路径解析、HTML5 未闭合 `<head>` 直接衔接正文元素导致提取为空，以及打开「交给 AI」弹窗误取消固定高亮旁注的问题。
  - 修复 `examples/academic/notes.json` 锚点并补齐 `examples/business/build_docx.py` 中的关系与编号 XML。
  - `updates.py` 增加严格 SemVer 与发布 URL 白名单校验；`git_ops.py` 增加引用校验并跳过已转换格式 blame。

## [1.0.0] - 2026-12-19

### Added
- **「📋 发给 AI」协作指令弹窗与无感本地版本存档协议**：
  - 顶栏新增「📋 发给 AI」弹窗与全量接受后的右下角轻提醒条，实时统计审阅进度并自动带入当前审阅页与目标文稿路径，提供「继续下一轮修改」「阶段定稿 · 存快照并推进对照基点」「首次开启本地版本存档」三条白话指令一键复制（含未写回磁盘批注拦截提醒与深色模式适配）。
  - `SKILL.md` 新增无感版本存档规范：面向非技术用户统一使用「本地版本存档 / 阶段快照 / 推进对照基点」白话表达，自动处理首次建档与 `.gitignore` 配置（或云盘目录 `.review-baselines/` 回退），并禁止自动推送远端或使用 `git add -A`。
- **LaTeX 矢量图与本地图片内联渲染及视觉对照**：
  - 自动编译并内联嵌入 LaTeX 矢量图（`tikzpicture` / `pgfpicture` / `circuitikz`）与本地图片（`\includegraphics`、Markdown `![alt](path)`；支持 PNG / JPG / WebP / GIF / SVG / PDF），插图变更时自动生成「修改前 / 修改后」并排对照；支持磁盘缓存与 `--no-render-figures` 关闭开关。
- **多选批量审阅、模块级操作与平实中文界面**：
  - 新增「☑ 多选」模式（支持 `Shift` 连选、按脉络全选、共享修改意见与 `--read-review` `batch_revise_groups` 聚合），并在「修改脉络」与「修改时间」视角下提供整脉络/整轮次一键「✓ 接受 / ✎ 修改」操作条；界面按钮文案全面白话化（如「开启自动保存」「原文代码」「最新草稿」）。
- **版本控制与双端更新提醒**：
  - 引入 `VERSION` 单一版本号来源、`--version` / `-V` 参数、`CHANGELOG.md`、`docs/version.json` 与 `scripts/bump_version.py` 发版同步脚本。
  - CLI 端新增 `--check-update`（手动即时对比当前版本与最新版本）、`--upgrade`（在独立工具目录安全执行 `git pull --ff-only`，不触碰文章目录）与 `--no-update-check` / `AI_DOC_DIFF_NO_UPDATE_CHECK=1` 静默开关。
  - HTML 审校面板左侧栏常驻当前版本号与手动「检查更新」入口；发现新版本时在左下角弹出非阻塞卡片，展示「当前版本 → 最新版本」并提供**「复制给 AI 助手更新」**一键按钮（自动携带重读最新 `SKILL.md` 与 `CHANGELOG.md` 指令），同时支持「忽略此版本」「不再提醒」。
- **即时自动暂存与开启自动保存**：
  - 每次点击「✓ 接受」/「✎ 需修改」、勾选章节或输入意见时即时暂存；在 Chrome / Edge / Arc / Brave 中首次点击「开启自动保存」绑定当前 `.html` 文件后，后续所有操作自动防抖静默写回同一份文件，并增加未写回关闭页面提醒。
- **核心审校能力（基线版本）**：
  - 零第三方依赖（Python 3.9+ 标准库），支持 14 种常见文档格式（`.docx` / `.doc` / `.odt` / `.rtf` / `.html` / `.epub` / `.md` / `.qmd` / `.tex` / `.rst` / `.adoc` / `.org` / `.txt` / `.pdf`）与 Git 区间对比。
  - 右侧平行旁批、双向跳转核验（`jumpToNotes`）、`--strict` 旁注质检、单文件 HTML 审阅写回与继承（`--read-review` / `--prev-review`）以及 macOS `--reload-tab` 原地刷新。
