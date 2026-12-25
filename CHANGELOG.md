# Changelog

All notable changes to **ai-doc-diff** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-25

交互式使用引导、历史版本快照面板与全界面视觉锚定升级。

### Added
- **分模块交互式「使用引导」**：
  - 新增 `frontend/js/15-onboarding.js` 与 `frontend/css/06-onboarding.css`，提供 4 大模块、9 步聚光灯引导，按真实审校流程覆盖顶栏对照、右侧旁注审阅、导出副本与 AI 交接。
  - 引导气泡支持零遮挡智能避让（展开下拉菜单或旁注面板时自动贴靠正文侧），配套醒目暖琥珀呼吸框与双层雷达闪烁光点提示，面向普通读者使用平实表述（`不上传网络`）。
- **历史版本快照面板与自然语言基线护栏**：
  - 新增 `ai_doc_diff/history.py` 与 `frontend/js/14-history.js`，支持 `--archive-milestone` 归档阶段定稿审校网页，并在顶栏常驻「历史版本 (N) ▾」下拉切换历次快照、复制跨版本对比与单条恢复指令。
  - `ai_doc_diff/cli.py` 与 `SKILL.md` 新增自然语言基线标签护栏，过滤临时文件名与底层提交哈希，保证读者看到清晰可读的阶段说明。
- **全界面线性 SVG 图标与三层按钮底色层级**：
  - 顶栏、旁注栏顶部触发器、状态筛选胶囊与卡片审校操作统一配齐线性 SVG 图标，并支持桌面 / 笔记本 / 平板 / 手机多断点渐进折叠。
  - 建立三层克制底色层级：纯白保留给搜索输入框，常规按钮改用浅冷灰底（浅色 `#eef2f6` / 护眼 `#ebe3d2`），工作流与支持入口以浅松绿 / 暖琥珀锚定，`接受` / `需修改` 卡片按钮配齐轻语义底色。

### Changed
- **中英双语同步与隐私核查弹窗**：完善中英文切换时的动态文案与图标保留逻辑，优化「关于与开源核查」弹窗及内置 AI 核查指引。

## [1.0.0] - 2026-12-20

首个公开发布版本。

### Added
- **核心审校面板与多格式支持**：
  - 零第三方依赖（Python 3.9+ 标准库），支持 14 种常见文档格式（`.docx` / `.doc` / `.odt` / `.rtf` / `.html` / `.epub` / `.md` / `.qmd` / `.tex` / `.rst` / `.adoc` / `.org` / `.txt` / `.pdf`）与 Git 区间对比。
  - 支持 Quarto 书籍（`_quarto.yml`）自动读取章号/节号与同书章节书序排列、清理 `{#id .class}` 标题属性与 `[]{#...}` 空锚点、多文件侧边栏分组与章/节缩进层级，以及 `notes.json` 通过 `"file"` + 节内 `section` 实现顺序无关的批注绑定。
  - 提供「行内标改 / 左右分栏 / 上下对照」三视图、右侧平行旁注与双向跳转核验（`jumpToNotes`）、「文章顺序 / 修改脉络 / 修改时间」三视角（含单处显式脉络独立成组、无脉络局部改动按波次可读命名与归组说明）、审阅状态筛选（`全部` / `待定` / `需修改` / `已接受`）、`--strict` 旁注质检（含近似 `section` ID 推荐与双向 `jumpToNotes` 补齐片段）以及 macOS `--reload-tab` 原地刷新。
- **单文件自保存、即时暂存与批量审阅**：
  - 支持在浏览器中直接点击「✓ 接受」/「✎ 需修改」、填写意见与勾选章节，并自动暂存；在 Chrome / Edge / Arc / Brave 中首次点击「💾 保存批注」绑定当前 `.html` 文件后自动静默写回同一文件。
  - 支持「☑ 多选」模式（`Shift` 连选、按脉络全选、共享修改意见与 `--read-review` `batch_revise_groups` 聚合），以及脉络/轮次级一键批量操作。
- **「📋 交给 AI」协作指令与无感本地版本存档协议**：
  - 顶栏「📋 交给 AI」弹窗与全量接受右下角轻提醒条，实时统计审阅进度并自动带入当前审阅页与目标文稿路径，默认聚焦展示当前唯一适用的白话指令（含未保存拦截与深色模式适配）。
  - `SKILL.md` 内置无感本地版本存档规范（自动建档、`.gitignore` 与云盘 `.review-baselines/` 回退，禁止自动推送远端）。
- **多模式插图改动对照与放大灯箱**：
  - 自动内联渲染 LaTeX 矢量图（`tikzpicture` / `pgfpicture` / `circuitikz`）与本地图片（PNG / JPG / WebP / GIF / SVG / PDF）。
  - `ai_doc_diff/figures.py` 与 `frontend/js/11-figure-diff.js` 提供「差异高亮 / 并排对照 / 滑动对比」三模式插图对照、点击放大全屏灯箱（支持键盘左右切换与 `Esc` 关闭）、单份合并图注逐词对照，以及 TikZ 矢量图内文字变动折叠明细；打印模式下自动隐藏交互控件。
- **匿名反馈与双端更新提醒**：
  - 新增零依赖匿名反馈模块 `ai_doc_diff/feedback.py`（`--feedback-draft` / `--feedback-submit --feedback-confirm` 两段式确认门禁、隐私与密钥硬拦截、离线草稿回退与审校页静态「反馈建议」入口）。
  - 内置 `VERSION`、`docs/version.json`、`--version` / `--check-update` / `--upgrade` / `--no-update-check` 与审校页非阻塞更新提醒。
- **隐私与安全增强选项**：
  - 默认隐藏本机绝对路径（可通过 `--include-local-path` 显式开启）、默认阻止越界外部图片（单图上限 15 MB，可通过 `--allow-external-images` 显式开启）、默认仅在检测到数学公式时按需加载带 SRI 校验的 `mathjax@3.2.2`（`--always-mathjax` 强制开启）。
  - `docs/_headers` 配置安全响应头，`docs/index.html` 在线 Demo iframe 启用沙箱隔离。
- **模块化工程体系与自动化测试**：
  - 模块化拆分 `ai_doc_diff/` 后端包与 `frontend/` 前端源码（配套 `scripts/build_template.py`、`scripts/build_demos.py` 与 `scripts/bump_version.py`）。
  - 配备 25 项格式与图形单元测试（`tests/test_formats.py`）、反馈测试（`tests/test_feedback.py`）、综合冒烟与构建一致性检查（`tests/smoke_test.py`）以及零依赖无头 Chrome E2E 回归（`tests/test_browser_e2e.mjs`）。
