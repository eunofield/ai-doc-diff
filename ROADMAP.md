# AI Doc Diff Roadmap

轻量级双机/多 Agent 协作路线图。任何协作者或 AI 助手在开工前应先 `git pull --rebase`，完成后同步更新本文件并运行 `python3 tests/smoke_test.py`。

## 正在进行（In Progress）

- [ ] 持续迭代审校阅读体验与多场景交接工作流

## 实战需求池（Backlog）

- [ ] **审阅锚定基点与清理安全提醒（UI + CLI）**：在页面顶栏与存档提示中按“是否全部 `✓ 接受`”明确区分「可推进为新对比起点并安全清理旧 diff」与「尚有未审阅/待修改项，请保留原对照基点与本文件」；并在 CLI 侧提供轻量校验，防止 AI 误将未审阅的 `git commit` 当作新基点或误删未审 diff
- [ ] **复杂 LaTeX / Markdown 表格与公式块可读性优化**：进一步提升长表格单元格内联改动与行间公式改动的视觉对照清晰度
- [ ] **多轮累计审校与意见回传体验**：优化导出审校意见的上下文锚点，便于 AI 直接定位并自动重跑下一轮 diff

## 已完成（Done）

- [x] **统一母品牌署名（Endorsed Brand）与防倒卖露出落地**：`README.md` 首屏、项目主页（`docs/index.html`）Hero 微标、CLI `--help` 说明及单文件审校 HTML 模板（侧边栏出品方与文末克制静态防倒卖页脚，打印自动隐藏）统一补充「Eunofield · 晴旷之野」署名与 `eunofield.com` / `diff.eunofield.com` 链接，保持 `--version` 机读格式不变；同步重建 `template.html` 与三份 `docs/demo*.html`
- [x] `a434e68` / `82f5b3b` **「按脉络」视图单处显式脉络独立成组与无脉络局部改动可读归组**：保留单处显式 `thread` 为独立模块（隐藏冗余顺读控件），将无脉络局部改动按提交波次或轮次自动分块；优先采用可读提交说明（去除技术前缀）作为模块标题并隐藏纯哈希占位符，同时在各自动归组模块下展示归组原因说明
- [x] **统一多项目匿名反馈接入（`ai_doc_diff/feedback.py` + 两段式确认门禁）**：新增零依赖标准库反馈模块与 `--feedback-draft` / `--feedback-submit --feedback-confirm` 两段式硬门禁、严格元数据白名单（`os`/`python_version`/`doc_format`）、本机路径/邮箱/手机号/内网 IP/密钥硬拦截、6 KB UTF-8 上限、离线草稿回退、审校页静态「反馈建议」链接、`SKILL.md` 触发与隐私确认协议，以及 `tests/test_feedback.py` 单元测试
- [x] `5dc6635` / `c34f1c6` **多模式插图改动对照、放大灯箱与矢量图白底修复**：新增「差异高亮 / 并排对照 / 滑动对比」三模式插图对照组件、点击放大全屏灯箱、合并图注逐词对照与 TikZ 图内文字变动折叠面板，并修复精简 PATH 环境下 PDF/TikZ 矢量图偶发黑底问题
- [x] **深度审阅修复、前后端模块化与无头浏览器 E2E**：拆分 `ai_doc_diff/` 与 `frontend/`（配套 `build_template.py` / `build_demos.py`），修复自保存脚本截断与 `$` 元字符/XSS 漏洞、统一视图正文搜索、`noteInstances` 未定义错误、`.mn-thread-bar` 可见性与深色模式样式；新增审阅状态筛选（`全部` / `待定` / `需修改` / `已接受`）、默认隐私保护（`--include-local-path`、`--allow-external-images`）、按需 MathJax SRI 校验、`--strict` 可修复提示（建议 `section` ID 与双向 `jumpToNotes` 片段）、`docs/` 安全响应头与沙箱 iframe，以及零依赖无头 Chrome E2E 测试（`tests/test_browser_e2e.mjs`）
- [x] `66acc6a` **无感本地版本存档协议与「📋 交给 AI」协作指令弹窗**：新增实时审阅进度统计、未保存批注拦截、一键复制白话指令、全接受右下角提醒条与深色模式适配，并在 `SKILL.md` 固化静默快照与基点推进规范
- [x] `4ab4804` **LaTeX 矢量图与本地插图内联渲染**：支持 `tikzpicture`/`pgfpicture`/`circuitikz` 与 `\includegraphics`/Markdown 图片内联嵌入单文件 HTML，并在插图变动时并排呈现「修改前 / 修改后」对照
- [x] `afa817b` / `33ed4c1` **多选批量审阅与模块级操作**：支持「☑ 多选」跨卡勾选与共享批注、按修改脉络/轮次一键接受或修改，并完成界面按钮白话化
- [x] **官网交互 Demo 扩充与主 Demo 升级**：主 Demo 升级为 `jumpToNotes` 多目标拆分跳转并预置上一轮已接受浅灰记录；新增脱敏 Word 商业方案（`demo-business.html`）与 LaTeX 学术论文（`demo-academic.html`）交互演示；新增 macOS 可选 `--reload-tab` 原地刷新浏览器标签页并同步打磨首页文案
- [x] 上下对照视觉分层（成对容器 + 修改前/后胶囊）、顶栏一体化筛选面板（含审阅状态筛选，零重叠）、板块胶囊切换、去 Git 术语化「修改时间」视图与轻量自定义悬浮提示
- [x] `0f53577` 新增 `ROADMAP.md`、自动化回归测试 `tests/smoke_test.py` 与 GitHub Actions CI
- [x] `d40c17f` 面向非技术用户重写 `docs/` 项目主页文案并折叠 CLI 参考
- [x] `a91c23d` 上线 Cloudflare Pages 项目主页与交互式演示
- [x] `8e18445` 通用文档格式支持（Word `.docx/.doc`、ODT、RTF、HTML、EPUB、RST/AsciiDoc/Org、多编码 TXT）与 `--list-sections`
- [x] `2f40328` 新增 `SKILL.md`、`sample_rules.json`、Agent 快速上手指引与 Python 3.9 兼容修复
- [x] `7bfccf0` 初始版本发布：单文件 HTML 审校面板、6 色原子意图荧光、对称双栏联动与 `--strict` 质检
