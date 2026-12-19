# Changelog

All notable changes to **ai-doc-diff** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- 日常迭代改动请记录于此；阶段性成熟并正式发版时，再通过 `python3 scripts/bump_version.py <X.Y.Z>` 同步版本号并触发全网更新提醒。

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
